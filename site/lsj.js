// Historical LSJ excerpts and build-time morphological analyses, served locally.
import {bindStudy} from './study.js';
import {grammarHelp} from './grammar.js';
import {positionOf, uncertainForm, loadContext, contextFor, contextMarkup, entriesFor, sensesOf} from './context.js';
// Dataset provenance and licences are recorded in data/lsj.json and the credits.
export const greekTokens = text => [...text.matchAll(/(?=\p{L})\p{Script=Greek}(?:(?=\p{L})\p{Script=Greek}|\p{M})*(?:[’'᾽᾿ʼ])?/gu)];
export const foldGreek = text => text.replace(/[’᾽᾿ʼ]/g,"'").normalize('NFD').toLowerCase().replace(/\p{M}/gu,'').replace(/ς/g,'σ').normalize('NFC').trim();
const cleanWord = text => text.normalize('NFC').trim();
const escapeHtml = text => String(text??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const safeUrl = url => /^https:\/\//.test(url||'')?url:'#';
const own=(object,key)=>Object.hasOwn(object,key)?object[key]:undefined;
const scopes='.original-text,.witness-text,.poem-original,.papyrus-greek';
const wordButtons='.greek-word,.latin-word';

// In δικα[ιοσ]ύνη and γίνοντ(αι) a bracket falls within one word.
// Retain the offsets of the printed form, including its editorial marks.
export function readingWords(text, latin=false){
 const matches=latin?text.matchAll(/\p{Script=Latin}[\p{Script=Latin}\p{M}]*/gu):greekTokens(text);
 const words=[];
 for(const {0:part,index} of matches){
  const prev=words.at(-1),end=index+part.length;
  if(prev && /^[\[\]〈〉⟨⟩〈〉()]$/u.test(text.slice(prev.end,index))){
   prev.word+=part;prev.end=end;
  }else words.push({word:part,index,end});
 }
 return words.filter(item=>{
  const {index,end}=item;
  // Avoid looking up broken traces such as [...]η as standalone words.
  if(text[index-1]===']' && /\[[.·…]+\]$/u.test(text.slice(0,index)))return false;
  if(text[end]==='[' && /^\[[.·…]+\]/u.test(text.slice(end)))return false;
  // Preserve the elision in [ἀλλ]’ and the closing mark in γίνοντ(αι).
  if(/[\]〉⟩〉)]/u.test(text[end])){
   if(!latin && /[’'᾽᾿ʼ]/u.test(text[end+1])){
    item.word+=text[end+1];item.end+=2;
   }else if(/[\[〈⟨〈(]/u.test(text.slice(index,end)))item.end++;
  }
  if(/[\[〈⟨〈(]/u.test(text[index-1]) && /[\]〉⟩〉)]/u.test(text.slice(index,item.end)))item.index--;
  return true;
 });
}

// Allow a single word to be pasted directly from the text. Leave phrases
// intact because LSJ also contains headwords such as οὐ γάρ.
export function dictionaryQuery(value){
 const text=value.trim(),words=readingWords(text);
 if(words.length!==1)return text;
 const {word,index,end}=words[0];
 if(/^[([{«“‘⟨〈〈]*$/u.test(text.slice(0,index)) && /^[.,;:!?··”»〉⟩〉)\]}]*$/u.test(text.slice(end)))return word;
 return text;
}

// Keep accents, breathings and iota subscripts. LSJ marks vowel length on
// some headwords, but Logeion indexes them without the macron or breve.
function logeionWord(text,latin) {
 const word=text.trim().normalize('NFD').replace(/[\u0304\u0306]/g,'').normalize('NFC').replace(/[’᾽᾿ʼ]/g,"'");
 if(latin)return /^\p{Script=Latin}[\p{Script=Latin}\p{M}]*$/u.test(word)?word:'';
 return word && greekTokens(word)[0]?.[0]===word ? word : '';
}

export function logeionUrl(form, morpho = false, latin = false) {
 const word=logeionWord(form,latin);
 if(!word)return '';
 const path=encodeURIComponent(word).replace(/'/g,'%27');
 return 'https://logeion.uchicago.edu/'+(morpho?'morpho/':'')+path;
}

export function logeionTools(form, headwords=[],latin=false) {
 const word=logeionWord(form,latin);
 if(!word)return '';
 const words=[...new Set(headwords.map(headword=>logeionWord(headword,latin)).filter(Boolean))];
 if(!words.length)words.push(word);
 // These are ordinary links. No passage, query or referrer is sent while reading.
 function link(term, morpho=false) {
  const url=logeionUrl(term,morpho,latin);
  const label=escapeHtml(morpho?`Analyse ${term} in Morpho`:`Look up ${term} in Logeion`);
  if(latin)return `<a href="${url}" target="_blank" rel="noopener noreferrer" aria-label="${label} (opens in a new tab)">${morpho?'Morpho · Grammar':'Logeion · Dictionaries'} ↗</a>`;
  const name=morpho?'Morpho':words.length===1?'Logeion':'';
  return `<a href="${url}" target="_blank" rel="noopener noreferrer" aria-label="${label} (opens in a new tab)" title="${label}">${name?`<span class="logeion-label">${name}</span>`:''}<span lang="grc">${escapeHtml(term)}</span><span aria-hidden="true">↗</span></a>`;
 }
 return `<div class="logeion-tools" role="group" aria-label="University of Chicago dictionaries"><div>${words.length>1?'Logeion ':''}${words.map(term=>link(term)).join('')}</div>${link(word,true)}</div>`;
}
// A restored word may cross several bracket spans. Keep its transcription
// visible and never join letters across a lacuna or an unreadable trace.
export function papyrusForm(text) {
 const form=text.replace(/[\[\]⸌⸍\u0323]/gu,'').replace(/[,.;·]$/u,'');
 return form && greekTokens(form)[0]?.[0]===form ? form.normalize('NFC') : '';
}
export function definitionMarkup(entry,fit){
 if(entry.entryKind==='source-fragment')return '<p>This source record is a fragment of another dictionary article, not a separate word definition. Follow the source link for context.</p>';
 const definitions=sensesOf(entry,fit);
 return definitions.length?`<ul class="lsj-senses">${definitions.map(definition=>`<li>${escapeHtml(definition)}</li>`).join('')}</ul>`:'<p>This entry has no short definition. Follow the source link for the complete article.</p>';
}
export function setWordTabStop(word){
 const scope=word.closest(scopes);if(!scope)return;
 for(const item of scope.querySelectorAll(wordButtons))item.tabIndex=item===word?0:-1;
}
export function concordanceLink(headword,baseUrl=import.meta.url,contextual=false){
 const url=new URL('./concordance/',baseUrl);url.searchParams.set('mode','lemma');url.searchParams.set('q',headword);
 if(contextual)url.searchParams.set('context','1');
 return url.href;
}

export function findHeadwords(index,word){
 const exact=cleanWord(word),direct=own(index.headwords,exact);
 if(direct?.length)return {match:'headword',records:direct};
 const keys=own(index.foldedHeadwords,foldGreek(exact))||[];
 return {match:'folded',records:keys.flatMap(key=>index.headwords[key]||[])};
}
export function suggestHeadwords(index,word,limit=8){
 const prefix=foldGreek(cleanWord(word));if(prefix.length<2)return [];
 const result=[];
 for(const key of Object.keys(index.foldedHeadwords)){
  if(!key.startsWith(prefix)||key===prefix)continue;
  for(const headword of index.foldedHeadwords[key]){
   if(!result.includes(headword))result.push(headword);
   if(result.length===limit)return result;
  }
 }
 return result;
}
const grammar={pres:'present',imperf:'imperfect',fut:'future',aor:'aorist',perf:'perfect',plup:'pluperfect',futperf:'future perfect',ind:'indicative',subj:'subjunctive',opt:'optative',imperat:'imperative',inf:'infinitive',part:'participle',act:'active',mid:'middle',pass:'passive',mp:'middle/passive','1st':'first person','2nd':'second person','3rd':'third person',sg:'singular',dual:'dual',pl:'plural',nom:'nominative',gen:'genitive',dat:'dative',acc:'accusative',voc:'vocative',masc:'masculine',fem:'feminine',neut:'neuter',comp:'comparative',superl:'superlative',attic:'Attic',ionic:'Ionic',doric:'Doric',aeolic:'Aeolic',epic:'epic',homeric:'Homeric',poetic:'poetic',contr:'contracted',unaugmented:'unaugmented',nu_movable:'movable nu'};
// Keep grammatical labels for indeclinable words such as γάρ and καὶ.
// The parser also supplies internal stem classes, which we intentionally omit.
Object.assign(grammar,{
 adverb:'adverb',adverbial:'adverbial',prep:'preposition',conj:'conjunction',
 particle:'particle',article:'article',relative:'relative',interrog:'interrogative',
 numeral:'numeral',exclam:'exclamation',enclitic:'enclitic',proclitic:'proclitic',indecl:'indeclinable'
});
export function formatAnalysis(value){
 return [...new Set(value.split(/\s+/).map(token=>token.split('/').every(part=>own(grammar,part))?token.split('/').map(part=>grammar[part]).join('/'):'').filter(Boolean))].join(' · ');
}

export function lookupWord(data,word){
 const exact=cleanWord(word),direct=own(data.forms,exact);
 let candidates=direct?.length?direct:[],match='exact';
 const fallback=data.fallbackForms&&own(data.fallbackForms,exact);
 if(!candidates.length&&fallback?.length){candidates=fallback;match='folded';}
 if(!candidates.length){
  const forms=own(data.foldedForms,foldGreek(exact))||[];
  candidates=forms.flatMap(form=>data.forms[form]||[]);match='folded';
 }
 // A dictionary headword can be entered even if it is not a surface form here.
 if(!candidates.length){
  candidates=Object.entries(data.entries).filter(([,entry])=>foldGreek(entry.headword)===foldGreek(exact)).map(([entryId,entry])=>({entryId,lemma:entry.headword,analyses:[]}));
  match='headword';
 }
 const unique=new Map();
 for(const candidate of candidates){
  const entry=data.entries[candidate.entryId];if(!entry)continue;
  if(!unique.has(candidate.entryId))unique.set(candidate.entryId,{...entry,entryId:candidate.entryId,analyses:[]});
  const found=unique.get(candidate.entryId);found.analyses=[...new Set([...found.analyses,...(candidate.analyses||[])])];
 }
 return {word:exact,match,entries:[...unique.values()]};
}

// A headword can also be an inflected form of another lemma (e.g. ὥρα).
// Keep the full dictionary order while retaining form-specific analyses.
export function combineLookups(surface,headwords){
 if(headwords.match==='headword' && surface.match!=='exact')return headwords;
 const entries=new Map(headwords.entries.map(entry=>[entry.entryId,entry]));
 for(const entry of surface.entries){
  const headword=entries.get(entry.entryId);
  entries.set(entry.entryId,headword?{...headword,analyses:entry.analyses}:entry);
 }
 return {...headwords,entries:[...entries.values()]};
}

if(typeof document!=='undefined'){
 const main=document.getElementById('main'),dialog=document.getElementById('lsj-dialog');
 if(main&&dialog){
  const content=document.getElementById('lsj-content'),title=document.getElementById('lsj-title'),input=document.getElementById('lsj-query');
  const readingRoots=[main,document.getElementById('info-content')].filter(Boolean);
  let dataset,pending,index,indexPending,activeRequest=0,origin,lastFull=false;
  const trail=[];
  const wordNav=document.createElement('nav');
  wordNav.className='lsj-word-nav';wordNav.hidden=true;wordNav.setAttribute('aria-label','Words in this passage');
  wordNav.innerHTML='<button type="button" data-lsj-step="-1">← Previous word</button><span class="lsj-word-position"></span><button type="button" data-lsj-step="1">Next word →</button>';
  content.before(wordNav);
  const passageWords=()=>origin?.matches(wordButtons)&&origin.isConnected?[...origin.closest(scopes).querySelectorAll(wordButtons)]:[];
  const updateWordNav=()=>{
   const words=passageWords(),at=words.indexOf(origin);
   study.dictionaryActions(wordNav, lastFull ? null : origin);
   if(trail.length && !lastFull){
    const back=document.createElement('button');
    back.type='button';back.dataset.fitBack='';
    back.textContent='← '+trail.at(-1).textContent;
    back.setAttribute('aria-label','Back to '+trail.at(-1).textContent);
    wordNav.querySelector('.study-dictionary')?.prepend(back);
   }
   wordNav.hidden=at<0 || lastFull;
   if(at<0)return;
   wordNav.querySelector('.lsj-word-position').textContent=`Word ${at+1} of ${words.length}`;
   for(const button of wordNav.querySelectorAll('[data-lsj-step]')){
    const next=words[at+Number(button.dataset.lsjStep)];button.disabled=!next;
    button.setAttribute('aria-label',(Number(button.dataset.lsjStep)<0?'Previous word':'Next word')+(next?': '+next.textContent:''));
   }
  };
  const openDialog=()=>{
   const originDialog=origin?.closest('dialog');
   for(const other of document.querySelectorAll('dialog[open]'))if(other!==dialog&&other!==originDialog)other.close();
   if(!dialog.open)dialog.showModal();
   dialog.scrollTop=0;
  };
  const setLatin=latin=>{
   dialog.classList.toggle('lsj-latin',latin);
   dialog.querySelector('.lsj-kicker').textContent=latin?'LATIN · UNIVERSITY OF CHICAGO':'LIDDELL · SCOTT · JONES';
  };
  const openDictionary=button=>{
   setLatin(false);
   activeRequest++;origin=button;lastFull=false;title.textContent='Greek dictionary';title.lang='en';input.value='';
   content.innerHTML='<p>Enter a Greek word or its first letters. Accents are optional.</p><a class="lsj-source" href="https://logeion.uchicago.edu/" target="_blank" rel="noopener noreferrer">Browse Logeion ↗</a>';
   content.setAttribute('aria-busy','false');updateWordNav();openDialog();input.focus({preventScroll:true});
  };
  const load=()=>dataset?Promise.resolve(dataset):(pending??=fetch(new URL('./data/lsj.json',import.meta.url)).then(r=>{if(!r.ok)throw new Error('Dictionary unavailable');return r.json()}).then(data=>{if(!data.entries||!data.forms||!data.foldedForms)throw new Error('Dictionary incomplete');dataset=data;return data}).catch(e=>{pending=null;throw e}));
  const readJson=async url=>{const response=await fetch(url);if(!response.ok)throw new Error('Dictionary unavailable');return response.json()};
  const loadIndex=()=>index?Promise.resolve(index):(indexPending??=readJson(new URL('./data/lsj-index.json',import.meta.url)).then(data=>{if(!data.headwords||!data.foldedHeadwords||!data.shards)throw new Error('Dictionary index incomplete');index=data;return data}).catch(e=>{indexPending=null;throw e}));
  const shardCache=new Map();
  const loadShard=(dictionary,key)=>{
   const path=dictionary.shards[key];
   if(!/^lsj-entries\/[\w-]+\.json$/.test(path||''))return Promise.reject(new Error('Dictionary entry unavailable'));
   if(!shardCache.has(key))shardCache.set(key,readJson(new URL('./data/'+path,import.meta.url)).then(data=>{if(!data.entries)throw new Error('Dictionary entry incomplete');return data.entries}).catch(e=>{shardCache.delete(key);throw e}));
   return shardCache.get(key);
  };
  const readHeadwords=async(dictionary,found,word)=>{
   const keys=[...new Set(found.records.map(record=>record.shard))],shards=await Promise.all(keys.map(key=>loadShard(dictionary,key))),entries=new Map();
   for(const record of found.records){const entry=shards[keys.indexOf(record.shard)][record.entryId];if(entry)entries.set(record.entryId,{...entry,entryId:record.entryId,analyses:[]})}
   if(!entries.size)throw new Error('Dictionary entry unavailable');
   return {word,match:found.match,entries:[...entries.values()]};
  };
  const render=(result,uncertain,fit)=>{
   if(fit?.caution){
    content.innerHTML=contextMarkup(fit)+logeionTools(result.word,[]);
    return;
   }
   const entries=entriesFor(result.entries,fit);
   const supplemented=entries.length>result.entries.length;
   result={...result,entries};
   const headwords=result.entries.filter(e=>e.entryKind!=='source-fragment').map(e=>e.headword);
   // A proper name and a common noun may share a spelling. A match for
   // the printed form alone need not define the lemma in the passage.
   const unmatched=fit?.reason && !entries.some(e=>e.entryId===fit.entryId ||
     e.headword.normalize('NFC')===fit.headword.normalize('NFC'));
   const links=unmatched?[fit.headword]:fit?.reason?[fit.headword,...headwords]:headwords;
   const tools=contextMarkup(fit,true)+(fit?grammarHelp([fit.parse]):'')+logeionTools(result.word,links)+(uncertain?'<p class="lsj-match-note">This reading includes supplied or uncertain letters.</p>':'');
   if(!result.entries.length){
    const suggestions=result.suggestions||[];
    content.innerHTML=tools+'<p class="lsj-status" role="status">No LSJ match. Try a headword or its first letters.</p>'+(suggestions.length?`<div class="lsj-suggestions"><p>Headwords beginning with these letters</p><div>${suggestions.map(word=>`<button type="button" lang="grc" data-lsj-lemma="${escapeHtml(word)}">${escapeHtml(word)}</button>`).join('')}</div></div>`:'');
    return;
   }
    const note=unmatched?'These LSJ entries are for other headwords.':supplemented?'Headword from the passage note shown first.':result.match==='folded'?'Approximate accent match.':new Set(headwords).size>1?
    (fit?.entryId?'Best match first. Other headwords follow.':'Several headwords are possible.'):'';
   content.innerHTML=tools+`<p class="${note?'lsj-match-note':'visually-hidden'}" role="status">${note||'Selected LSJ senses'}</p>`+result.entries.map(entry=>{
    const analyses=[...new Set((entry.analyses||[]).map(formatAnalysis).filter(Boolean))];
    const contextual=fit?.reason&&(entry.entryId===fit.entryId||entry.headword.normalize('NFC')===fit.headword.normalize('NFC'));
    const matches=concordanceLink(contextual?fit.headword:entry.headword,import.meta.url,contextual);
    return `<section class="lsj-entry"><h3 lang="grc">${escapeHtml(entry.headword)}</h3>${definitionMarkup(entry,fit)}${analyses.length?`<details class="lsj-analysis"><summary>Possible grammatical forms</summary><ul>${analyses.map(a=>`<li>${escapeHtml(a)}</li>`).join('')}</ul></details>`:''}<a class="lsj-source" href="${escapeHtml(safeUrl(entry.sourceUrl))}" target="_blank" rel="noopener noreferrer">Full LSJ entry ↗</a><a class="lsj-concordance" href="${escapeHtml(matches)}">Find in the fragments →</a></section>`;
   }).join('');
  };
  const show=async(word,{full=false,latin=false}={})=>{
   if(full || !dialog.open)trail.length=0;
   const request=++activeRequest;lastFull=full;title.textContent=word;title.lang=latin?'la':'grc';input.value=word;
   setLatin(latin);
   if(latin){
    content.innerHTML=logeionTools(word,[],true);
    content.setAttribute('aria-busy','false');updateWordNav();openDialog();return;
   }
   content.innerHTML='<p class="lsj-status" role="status">Opening LSJ…</p>';content.setAttribute('aria-busy','true');
   updateWordNav();openDialog();
   try{
    const anchor=!full && origin?.dataset.greekWord===word ? positionOf(origin) : null;
    const [data,contexts]=await Promise.all([load(),anchor?loadContext():null]);
    const uncertain=!full && origin?.dataset.greekWord===word && uncertainForm(origin);
    const fit=contextFor(contexts,anchor,word,uncertain,data);
    let result=lookupWord(data,word);
    // An approximate hit can point to an unrelated word. The full index
    // distinguishes e.g. ποῦ (where?) from που (somewhere).
    if(!fit?.caution && (full||result.match!=='exact')){
     try{
      const dictionary=await loadIndex(),found=findHeadwords(dictionary,word);
      if(found.records.length&&(found.match==='headword'||!result.entries.length||result.match!=='exact'))result=combineLookups(result,await readHeadwords(dictionary,found,word));
      else if(!result.entries.length)result.suggestions=suggestHeadwords(dictionary,word);
     }catch(error){if(!result.entries.length)throw error;}
    }
    if(request!==activeRequest||!dialog.open)return;
    render(result,uncertain,fit);
   }
   catch{if(request===activeRequest)content.innerHTML=logeionTools(word)+'<p class="lsj-status" role="status">The local dictionary could not load.</p><button class="lsj-retry" type="button">Try again</button>';}
   finally{if(request===activeRequest)content.setAttribute('aria-busy','false');}
  };
  function wordButton(word,first,latin=false){
   const button=document.createElement('button');
   button.type='button';button.className=latin?'latin-word':'greek-word';
   button.dataset[latin?'latinWord':'greekWord']=word;
   button.title=latin?'Look up in Logeion':'Look up in LSJ and Logeion';
   button.setAttribute('aria-haspopup','dialog');button.setAttribute('aria-controls','lsj-dialog');
   button.tabIndex=first?0:-1;
   return button;
  }
  function enhancePapyrus(line){
   if(line.querySelector('.greek-word'))return;
   const result=document.createDocumentFragment(),parts=document.createDocumentFragment();
   let first=true;
   function finishWord(){
    if(!parts.firstChild)return;
    const form=papyrusForm(parts.textContent);
    if(!form){result.append(parts);return;}
    const button=wordButton(form,first);first=false;
    button.append(parts);result.append(button);
   }
   for(const node of line.childNodes){
    for(const text of node.textContent.split(/(\s+)/u)){
     if(!text)continue;
     const space=/^\s/u.test(text);
     if(space)finishWord();
     const part=node.cloneNode(false);part.textContent=text;
     (space?result:parts).append(part);
    }
   }
   finishWord();line.replaceChildren(result);
  }
  // Keep large chapters as ordinary text until a passage approaches the viewport.
  function enhance(scope){
   if(scope.matches('.papyrus-greek')){enhancePapyrus(scope);return;}
   const walker=document.createTreeWalker(scope,NodeFilter.SHOW_TEXT),nodes=[];
   while(walker.nextNode())if(!walker.currentNode.parentElement.closest('button,a,script,style,.source-label,sup'))nodes.push(walker.currentNode);
   let hasTabStop=!!scope.querySelector(':is(.greek-word,.latin-word)[tabindex="0"]');
   // A restoration may span several words and even several lines.
   let supplied=0;
   const scan=text=>{
    for(const ch of text){
     if('[⟨〈〈'.includes(ch))supplied++;
     if(']⟩〉〉'.includes(ch))supplied=Math.max(0,supplied-1);
    }
   };
   for(const node of nodes){
    // Philolaus 44 B6 contains Greek and Latin paragraphs in one passage.
    const latin=node.parentElement.closest('[lang]')?.lang==='la';
    const text=node.nodeValue,matches=readingWords(text,latin);if(!matches.length){scan(text);continue;}
    let scanned=0;
    const fragment=document.createDocumentFragment();let cursor=0;
    for(const {word,index,end} of matches){
     const before=text.slice(cursor,index);
     const opening=before.match(/[([{«“‘⟨〈〈]+$/u)?.[0] || '';
     const closing=text.slice(end).match(/^[.,;:!?··…’)”»〉⟩〉\]\}]+/u)?.[0] || '';
     fragment.append(document.createTextNode(before.slice(0,before.length-opening.length)));
     const button=wordButton(word,!hasTabStop,latin);button.textContent=text.slice(index,end);hasTabStop=true;
     scan(text.slice(scanned,index));scanned=index;
     if(supplied || /[\[\]〈〉⟨⟩〈〉]/u.test(opening+button.textContent+closing) || /[()]/u.test(button.textContent))button.dataset.editorial='';
     if(opening || closing){
      const unit=document.createElement('span');
      unit.className='word-unit';
      unit.append(opening,button,closing);
      fragment.append(unit);
     }else fragment.append(button);
     cursor=end+closing.length;
    }
    scan(text.slice(scanned));
    fragment.append(document.createTextNode(text.slice(cursor)));node.replaceWith(fragment);
   }
  }
  const nearby=new IntersectionObserver(entries=>{
   for(const entry of entries){
    if(!entry.isIntersecting)continue;
    nearby.unobserve(entry.target);
    if(entry.target.isConnected)enhance(entry.target);
   }
  },{rootMargin:'600px 0px'});
  function trackScopes(node,attached){
   if(node.nodeType!==Node.ELEMENT_NODE||node.matches(wordButtons))return;
   const items=node.matches(scopes)?[node]:node.querySelectorAll(scopes);
   for(const item of items)attached?nearby.observe(item):nearby.unobserve(item);
  }
  const observer=new MutationObserver(mutations=>{
   for(const mutation of mutations){
    if(mutation.target.closest?.(scopes))continue;
    mutation.removedNodes.forEach(node=>trackScopes(node,false));
    mutation.addedNodes.forEach(node=>trackScopes(node,true));
   }
  });
  for(const root of readingRoots){trackScopes(root,true);observer.observe(root,{childList:true,subtree:true});}
  function selectWord(button){
   origin=button;setWordTabStop(button);
   show(button.dataset.latinWord||button.dataset.greekWord,{latin:!!button.dataset.latinWord});
  }
  const study=bindStudy({main,dialog,scopes,load,lookupWord,formatAnalysis,logeionUrl,setWordTabStop,enhance});
  document.addEventListener('click',event=>{
   const opener=event.target.closest('[data-action="dictionary"]');
   if(opener){openDictionary(opener);return;}
   const peer=event.target.closest('[data-fit-peer]');
   const back=event.target.closest('[data-fit-back]');
   if((peer&&content.contains(peer)) || (back&&wordNav.contains(back))){
    const words=passageWords().filter(word=>word.dataset.greekWord);
    const next=back?trail.pop():words[Number(peer.dataset.fitPeer)];
    if(!next || !words.includes(next) || (peer && next.dataset.greekWord.normalize('NFC')!==peer.textContent.normalize('NFC')))return;
    if(peer){
     if(next===trail.at(-1))trail.pop();
     else trail.push(origin);
    }
    selectWord(next);
    (wordNav.querySelector('[data-fit-back]') || dialog.querySelector('.lsj-heading button')).focus({preventScroll:true});
    return;
   }
   const step=event.target.closest('[data-lsj-step]');
   if(step&&wordNav.contains(step)){
    const words=passageWords(),at=words.indexOf(origin),next=at>=0&&words[at+Number(step.dataset.lsjStep)];
    if(!next)return;
    trail.length=0;
    selectWord(next);
    if(step.disabled)wordNav.querySelector('[data-lsj-step]:not(:disabled)')?.focus({preventScroll:true});
    return;
   }
   const word=event.target.closest(wordButtons);
   if(word){if(window.getSelection()?.toString().trim()||study.pick(word))return;selectWord(word);}
   const headword=event.target.closest('[data-lsj-lemma]');if(headword)show(headword.dataset.lsjLemma,{full:true});
   if(event.target.closest('.lsj-retry'))show(input.value,{full:lastFull});
  });
  document.addEventListener('keydown',event=>{
   if(event.altKey||event.ctrlKey||event.metaKey)return;
   const word=event.target.closest(wordButtons);if(!word||!['ArrowLeft','ArrowRight','Home','End'].includes(event.key))return;
   const words=[...word.closest(scopes).querySelectorAll(wordButtons)],i=words.indexOf(word);
   const next=event.key==='Home'?0:event.key==='End'?words.length-1:Math.max(0,Math.min(words.length-1,i+(event.key==='ArrowRight'?1:-1)));
   event.preventDefault();setWordTabStop(words[next]);words[next].focus();
  });
  document.getElementById('lsj-form').addEventListener('submit',event=>{event.preventDefault();const value=dictionaryQuery(input.value);if(value)show(value,{full:true})});
  document.addEventListener('keydown',event=>{if(event.key==='Escape'&&dialog.open){event.preventDefault();event.stopImmediatePropagation();dialog.close()}},true);
  dialog.addEventListener('cancel',event=>{event.preventDefault();dialog.close()});
  dialog.addEventListener('close',()=>{activeRequest++;requestAnimationFrame(()=>{if(origin?.isConnected&&!(document.body.classList.contains('selecting-greek')&&document.activeElement?.matches(wordButtons))&&(!document.querySelector('dialog[open]')||origin.closest('dialog[open]')))origin.focus({preventScroll:true})});});
  dialog.addEventListener('click',event=>{if(event.target!==dialog)return;const r=dialog.getBoundingClientRect();if(event.clientX<r.left||event.clientX>r.right||event.clientY<r.top||event.clientY>r.bottom)dialog.close()});
 }
}
