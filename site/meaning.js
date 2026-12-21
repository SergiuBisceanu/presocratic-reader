import {usableMeaningQuery} from './meaning-core.js';
import {capitalizeTranslationOpening} from './reader-edition.js';
import {editionText} from './dialogue.js';
import {readingWords} from './lsj.js';

const esc=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));

export function supportsMeaningSearch(runtime=globalThis){
 // The local ONNX backend needs SIMD. Probe the instruction, not the browser name.
 // This module returns i8x16.splat(i32.const 0) without loading any search assets.
 try{return typeof runtime.Worker==='function'&&typeof runtime.WebAssembly?.validate==='function'&&runtime.WebAssembly.validate(new Uint8Array([0,97,115,109,1,0,0,0,1,5,1,96,0,1,123,3,2,1,0,10,8,1,6,0,65,0,253,15,11]));}catch{return false;}
}

export function meaningLink(hit,base=import.meta.url){
 const url=new URL('./read/'+encodeURIComponent(hit.slug)+'/',base);if(hit.translationId)url.searchParams.set('translation',hit.translationId);
 url.searchParams.set('show','translation');url.hash=hit.id;return url.href;
}
// An English-only model cannot resolve a pasted Greek line. Offer the
// matching local search without loading the model or navigating on submit.
export function greekSearchLink(query,base=import.meta.url){
 const text=query.trim();
 if(!/(?=\p{L})\p{Script=Greek}/u.test(text)||/[^\p{Script=Greek}\p{M}\s\p{P}]/u.test(text))return '';
 const words=readingWords(text),url=new URL('./concordance/',base);
 if(words.length && words.length<=12 && text.length<=120 && !/…|\.{2}|\[\s*[·.]*\s*\]|[.;!?··](?=.*\p{Script=Greek})/u.test(text)){
  url.searchParams.set('q',words.map(item=>item.word).join(' '));
  if(words.length>1)url.searchParams.set('mode','phrase');
 }
 return url.href;
}

export function meaningResults(result){
 if(result.status==='zero'||!result.matches?.length)return '<p class="meaning-empty">Try a shorter phrase or <button type="button" class="text-link" data-action="search">search by wording</button>.</p>';
 return result.matches.map(hit=>{
  const atOpening = hit.start === 0;
  const text = editionText(hit.id, 'en', hit.text, hit.translationId, atOpening, hit.end === hit.sourceTextLength);
  const excerpt = atOpening ? capitalizeTranslationOpening(text) : '…' + text;
  return `<article class="meaning-hit"><header><a class="meaning-ref" href="${esc(meaningLink(hit))}">${esc(hit.author)} · ${esc(hit.reference||'DK '+hit.id.replaceAll('-',' '))} →</a></header><blockquote class="meaning-excerpt" lang="en">${esc(excerpt)}${hit.end<hit.sourceTextLength?'…':''}</blockquote><p class="meaning-credit">${esc(hit.credit)}</p></article>`;
 }).join('');
}

if(typeof document!=='undefined'&&document.querySelector('[data-meaning-page]')){
 const $=selector=>document.querySelector(selector),form=$('#meaning-form'),input=$('#meaning-query'),status=$('#meaning-status'),results=$('#meaning-results'),progress=$('#meaning-progress');
 const supported=supportsMeaningSearch();
 let worker,requestId=0,currentQuery='';
 const reset=document.createElement('button');
 reset.type='button';reset.className='search-reset';reset.textContent='Reset';
 reset.hidden=true;
 $('.discovery-heading').append(reset);
 function remember(search) {
  try { history.replaceState({...history.state, meaningSearch:search},''); } catch { /* History storage is optional. */ }
 }
 function showResult(result) {
  reset.hidden=false;
  progress.hidden=true;results.setAttribute('aria-busy','false');form.querySelector('button[type=submit]').textContent='Find matches';
  status.textContent=result.status==='zero'||!result.matches?.length?'No close English match.':`${result.matches.length} possible match${result.matches.length===1?'':'es'}`;
  results.innerHTML=meaningResults(result);
 }
 function showUnsupported(){status.textContent='This browser cannot run paraphrase search.';results.innerHTML='<p><button type="button" class="text-link" data-action="search">Search by word or reference</button></p>';progress.hidden=true;results.setAttribute('aria-busy','false');form.querySelector('button[type=submit]').disabled=true;}
 function showError(){status.textContent='Search could not finish in this browser.';results.innerHTML='<p><button type="button" class="text-link" data-action="search">Search by word or reference</button></p><button type="button" data-meaning-retry>Try again</button>';progress.hidden=true;results.setAttribute('aria-busy','false');form.querySelector('button[type=submit]').textContent='Find matches';}
 function getWorker(){
  if(worker)return worker;
  worker=new Worker(new URL('./meaning-worker.js',import.meta.url),{type:'module'});
  const activeWorker=worker;
  worker.addEventListener('message',event=>{
   const message=event.data;if(worker!==activeWorker||message.requestId!==requestId)return;
   if(message.type==='progress'){status.textContent=message.stage==='searching'?'Comparing passages…':'Preparing search…';return;}
   if(message.type==='error'){activeWorker.terminate();worker=null;showError();return;}
   if(message.type!=='result')return;
   showResult(message);
   remember({query:currentQuery,result:message});
  });
  worker.addEventListener('error',()=>{if(worker!==activeWorker)return;activeWorker.terminate();worker=null;showError();});
  return worker;
 }
 function search(){
  if(!supported){showUnsupported();return;}
  reset.hidden=false;
  const query=input.value.trim();requestId++;remember(null);
  const greek=greekSearchLink(query);
  if(greek||!usableMeaningQuery(query)){
   status.textContent=greek?'Paraphrase search uses English.':'Enter a distinctive English word or phrase.';
   results.innerHTML=greek?'<a class="text-link" href="'+esc(greek)+'">Search the Greek concordance →</a>':'';
   progress.hidden=true;results.setAttribute('aria-busy','false');form.querySelector('button[type=submit]').textContent='Find matches';
   if(greek)results.querySelector('a').focus();else input.focus();
   return;
  }
  currentQuery=query;results.innerHTML='';results.setAttribute('aria-busy','true');progress.hidden=false;status.textContent='Preparing search…';form.querySelector('button[type=submit]').textContent='Searching…';
  try{getWorker().postMessage({type:'search',requestId,query});}catch{worker?.terminate();worker=null;showError();}
 }
 form.addEventListener('submit',event=>{event.preventDefault();search();});
 input.addEventListener('input',()=>{reset.hidden=!input.value&&!status.textContent;});
 input.addEventListener('keydown',event=>{
  if(event.key==='Enter'&&(event.metaKey||event.ctrlKey)&&!event.isComposing){
   event.preventDefault();form.requestSubmit();
  }
 });
 reset.addEventListener('click',()=>{
  requestId++;remember(null);
  if(!progress.hidden){worker?.terminate();worker=null;}
  progress.hidden=true;results.setAttribute('aria-busy','false');
  form.querySelector('button[type=submit]').textContent='Find matches';
  results.replaceChildren();status.textContent='';input.value='';currentQuery='';
  reset.hidden=true;input.focus();
 });
 document.querySelector('[data-meaning-page]').addEventListener('click',event=>{
  const example=event.target.closest('[data-meaning-example]');if(example){input.value=example.dataset.meaningExample;search();}
  if(event.target.closest('[data-meaning-retry]')){if(!input.value.trim())input.value=currentQuery;search();}
 });
 window.addEventListener('pagehide',()=>{worker?.terminate();worker=null;if(!progress.hidden){requestId++;progress.hidden=true;results.setAttribute('aria-busy','false');status.textContent='Search paused. Submit the phrase again to continue.';form.querySelector('button[type=submit]').textContent='Find matches';}});
 const saved=history.state?.meaningSearch;
 if(supported&&saved?.result&&typeof saved.query==='string'){input.value=saved.query;currentQuery=saved.query;showResult(saved.result);}
 else if(!supported)showUnsupported();
}
