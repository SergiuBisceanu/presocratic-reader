import {loadContext} from './context.js';
import {createResearchIndex, searchResearch, suggestLemmas, repeatedPhrases, tokenizeGreek} from './research-core.js';
import {formatAnalysis, logeionTools, lookupWord} from './lsj.js';

const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const grammarKeys = ['case','number','tense','mood','voice','gender'];
const modes = ['lemma','surface','phrase','repeated'];
const pageSize = 30;

export function greekPassageCounts(passages){
  const counts=new Map();
  for(const passage of passages){
    if(!/(?=\p{L})\p{Script=Greek}/u.test(passage.greek||''))continue;
    for(const key of ['',String(passage.chapter)])counts.set(key,(counts.get(key)||0)+1);
  }
  return counts;
}

export function catalogueUrl(base=import.meta.url){
  return new URL('./catalogue/',base).href;
}

export function researchExcerpt(text, matches, radius = 100, extra = 80) {
  const first = matches[0];
  let start = Math.max(0, (first?.start || 0) - radius);
  let end = Math.min(text.length, Math.max(start + 2*radius+extra, first?.end || 0));
  // Avoid clipping a restored spelling, a word or a combining accent.
  while(start>0 && !/\s/u.test(text[start-1]))start--;
  while(end<text.length && !/\s/u.test(text[end]))end++;
  const ranges = matches.filter(m => m.start < end && m.end > start).sort((a,b) => a.start-b.start);
  let cursor = start, html = start ? '…' : '';
  for (const range of ranges) {
    const left = Math.max(cursor, range.start), right = Math.min(end, range.end);
    if (left >= right) continue;
    html += esc(text.slice(cursor,left)) + '<mark>' + esc(text.slice(left,right)) + '</mark>';
    cursor = right;
  }
  return html + esc(text.slice(cursor,end)) + (end < text.length ? '…' : '');
}

function passageUrl(hit,match=hit.matches[0],base=import.meta.url) {
  const url=new URL('./read/'+encodeURIComponent(hit.slug)+'/',base);
  // The Greek is common to every edition. Keep the reader’s chosen translation.
  url.searchParams.set('show','original');
  if (match?.position){
    url.searchParams.set('word',match.last ? match.position+'-'+match.last : match.position);
    url.searchParams.set('match',match.first||match.form);
  }
  url.hash=hit.id;
  return url.href;
}

export function occurrenceLinks(hit,base=import.meta.url) {
  return hit.matches.map(match=>{
    const label=match.last>match.position ? `Words ${match.position}–${match.last}` : `Word ${match.position}`;
    return `<li><a href="${esc(passageUrl(hit,match,base))}"><span>${label} ↗</span><span lang="grc">${researchExcerpt(hit.text,[match],34,16)}</span></a></li>`;
  }).join('');
}

if (typeof document !== 'undefined' && document.querySelector('[data-research-page]')) {
  const $ = selector => document.querySelector(selector);
  const form = $('#research-form'), results = $('#research-results'), status = $('#research-status');
  const queryInput = $('#research-query');
  const reset = document.createElement('button');
  reset.type='button';reset.className='search-reset';reset.textContent='Reset';
  $('.research-heading').append(reset);
  let index, collectionRequest, indexRequest, request = 0, lemmaId = '', offset = 0;
  let initialChapter = '';
  const readJson = async path => {
    const response = await fetch(new URL(path,import.meta.url));
    if (!response.ok) throw new Error('Concordance data could not load.');
    return response.json();
  };
  function loadCollection() {
    return collectionRequest ??= Promise.all([
      readJson($('[data-research-page]').dataset.collection), readJson('./data/catalogue.json')
    ]).then(([corpus, catalogue]) => {
      const passages = corpus.fragments.filter(f => !f.aliasOf && !f.originalEdition);
      const counts=greekPassageCounts(passages);
      const authors = catalogue.entries.filter(a => counts.has(String(a.dk))).sort((a,b) => a.dk-b.dk);
      const select = $('#research-chapter');
      const current = select.value || initialChapter;
      select.innerHTML = '<option value="">All thinkers</option>' + authors.map(a => `<option value="${a.dk}">DK ${a.dk} · ${esc(a.name)}</option>`).join('');
      if (counts.has(current)) select.value = current;
      initialChapter='';
      modeControls();
      return {passages, authors, counts};
    }).catch(error => {collectionRequest=null;throw error;});
  }
  let dictionary, contextualIndex;
  async function loadIndex(collection, contextual) {
    if(contextual&&contextualIndex)return contextualIndex;
    if(!contextual&&index)return index;
    dictionary ??= await (indexRequest ??= readJson('./data/lsj.json').catch(error=>{
      indexRequest=null;
      throw error;
    }));
    if(!contextual)return index ??= createResearchIndex(collection.passages,dictionary,collection.authors);
    const data=await loadContext();
    if(!data)throw new Error('Passage readings unavailable.');
    return contextualIndex ??= createResearchIndex(collection.passages,dictionary,collection.authors,data);
  }

  function readControls() {
    return {mode:$('#research-mode').value, query:$('#research-query').value.trim(), chapter:$('#research-chapter').value,
      grammar:Object.fromEntries(grammarKeys.map(key=>[key,$('#research-'+key)?.value || ''])),
      contextual:!$('#research-context-label').hidden&&$('#research-context').checked,
      includeAmbiguous:$('#research-ambiguous').checked,crossAuthors:$('#research-cross').checked,lemmaId,offset,limit:pageSize};
  }
  function modeControls() {
    const mode = $('#research-mode').value, grammatical = mode==='lemma'||mode==='surface';
    $('#research-grammar').hidden = !grammatical;
    const activeFilters=grammarKeys.map(key=>$('#research-'+key)).filter(field=>field.value).map(field=>field.selectedOptions[0].textContent);
    $('#research-grammar summary').textContent=['Grammatical filters',...activeFilters].join(' · ');
    const contextual=grammatical&&$('#research-context').checked;
    $('#research-context-label').hidden=!grammatical;
    $('#research-context-help').hidden=!contextual;
    $('#research-ambiguity-label').hidden=mode!=='lemma'||contextual;
    $('#research-cross-label').hidden = mode!=='repeated';
    reset.hidden = !contextual && !queryInput.value && mode === 'lemma' && !activeFilters.length && !$('#research-chapter').value && !initialChapter && $('#research-ambiguous').checked;
    form.querySelector('button[type=submit]').textContent = mode==='repeated'?'Browse phrases':'Find passages';
    $('#research-query-note').textContent = mode==='repeated' ? 'Enter Greek to narrow the recurring three- and four-word phrases.' : mode==='phrase' ? 'Matches words in order within a sentence. Accents are optional.' : mode==='surface' ? 'Matches the whole written form. Accents are optional.' : 'Includes inflected forms. Accents are optional. Leave blank to filter by grammar.';
  }
  function restoreUrl() {
    const params = new URLSearchParams(location.search);
    if(!collectionRequest)initialChapter=params.get('chapter')||'';
    $('#research-mode').value = modes.includes(params.get('mode'))?params.get('mode'):'lemma';
    $('#research-query').value = (params.get('q')||'').slice(0,120);
    for(const key of ['chapter',...grammarKeys]){
      const select=$('#research-'+key);
      select.value=params.get(key)||'';
      if(select.selectedIndex<0)select.value='';
    }
    $('#research-ambiguous').checked = params.get('ambiguous')!=='0';
    $('#research-context').checked = params.get('context')==='1';
    $('#research-cross').checked = params.get('cross')!=='0';
    lemmaId=params.get('lemma')||'';
    const page=Number(params.get('page'));offset=(Number.isFinite(page)&&page>=1?Math.floor(page)-1:0)*pageSize;
    modeControls();
  }
  function writeUrl(options) {
    const url=new URL(location.href);url.search='';
    if(options.query)url.searchParams.set('q',options.query);
    if(options.mode!=='lemma')url.searchParams.set('mode',options.mode);
    if(options.chapter)url.searchParams.set('chapter',options.chapter);
    if(options.mode==='lemma'||options.mode==='surface')for(const [key,value]of Object.entries(options.grammar))if(value)url.searchParams.set(key,value);
    if(options.contextual)url.searchParams.set('context','1');
    else if(options.mode==='lemma'&&!options.includeAmbiguous)url.searchParams.set('ambiguous','0');
    if(options.mode==='repeated'&&!options.crossAuthors)url.searchParams.set('cross','0');
    if(options.mode==='lemma'&&lemmaId)url.searchParams.set('lemma',lemmaId);
    if(offset)url.searchParams.set('page',String(Math.floor(offset/pageSize)+1));
    if(url.href!==location.href)history.pushState(null,'',url.href);
  }
  function pagination(total) {
    const nav=$('#research-pagination');nav.hidden=total<=pageSize;
    nav.innerHTML=total>pageSize?`<button type="button" data-research-page="${Math.max(0,offset-pageSize)}" ${offset===0?'disabled':''}>← Previous</button><span>${offset+1}–${Math.min(offset+pageSize,total)} of ${total}</span><button type="button" data-research-page="${offset+pageSize}" ${offset+pageSize>=total?'disabled':''}>Next →</button>`:'';
  }
  function noteLink(hit,match){
    return `<li><a href="${esc(passageUrl(hit,match))}"><span lang="grc">${esc(match.form)} → ${esc(match.lemmas[0])}</span> <span>Word ${match.position} ↗</span></a>
      <span class="occurrence-parse">${esc(match.parse)}</span><p>${esc(match.reason)}</p></li>`;
  }
  function contextNotes(hit){
    const [first,...rest]=hit.matches;
    return `<div class="occurrence-notes"><small>In context · AI</small><ul>${noteLink(hit,first)}</ul>${rest.length?
      `<details><summary>${rest.length} more in this passage</summary><ul>${rest.map(match=>noteLink(hit,match)).join('')}</ul></details>`:''}</div>`;
  }
  function renderHits(found,index) {
    status.textContent=found.error||`${found.totalOccurrences.toLocaleString('en-GB')} occurrence${found.totalOccurrences===1?'':'s'} in ${found.totalPassages.toLocaleString('en-GB')} passage${found.totalPassages===1?'':'s'}.`;
    if(!found.error && found.query && found.mode!=='phrase'){
      const form=tokenizeGreek(found.query)[0].form;
      const lemmas=found.mode==='surface'
        ? lookupWord(index.dictionary,form).entries.map(entry=>entry.headword)
        : found.queryCandidates.map(candidate=>candidate.lemma);
      status.insertAdjacentHTML('afterend',logeionTools(form,lemmas));
    }
    $('#research-author-counts').innerHTML=found.authors.length>1?'<details class="research-distribution"><summary>Occurrences by thinker ('+found.authors.length+')</summary><div>'+found.authors.map(a=>`<button type="button" data-research-chapter="${a.chapter}">${esc(a.author)} <span>${a.occurrences}</span></button>`).join('')+'</div></details>':'';
    const suggestions=found.error?[]:found.queryCandidates.length>1?found.queryCandidates:!found.results.length&&found.mode==='lemma'?suggestLemmas(index,found.query):[];
    const words=tokenizeGreek(found.query).length;
    $('#research-suggestions').innerHTML=found.error && found.mode!=='phrase' && words>1 && words<=12
      ? '<button type="button" data-research-as-phrase>Search as a phrase →</button>'
      : suggestions.length?'<p>'+ (found.queryCandidates.length>1?'Choose a headword to narrow the results.':'Headwords in this collection')+'</p>'+suggestions.map(l=>`<button type="button" data-research-lemma="${esc(l.entryId)}" data-headword="${esc(l.lemma)}"><span lang="grc">${esc(l.lemma)}</span> · ${l.passages} passage${l.passages===1?'':'s'}</button>`).join(''):'';
    results.innerHTML=found.results.map((hit,i)=>{
      const multiple=!index.contextual && hit.occurrences>1;
      const count=multiple
        ? `<button type="button" class="research-toggle" aria-expanded="false" aria-controls="occurrences-${i}">${hit.occurrences} matches</button>`
        : `<span>${hit.occurrences} match${hit.occurrences===1?'':'es'}</span>`;
      const list=multiple ? `<ul class="research-positions" id="occurrences-${i}" hidden></ul>` : '';
      const forms=[...new Map(hit.matches.map(m=>[m.form+'|'+m.lemmas.join(','),m])).values()];
      return `<article class="research-hit"><header><a class="research-ref" href="${esc(passageUrl(hit))}">${esc(hit.author)} · ${esc(hit.reference)} →</a>${count}</header><p class="research-excerpt" lang="grc">${researchExcerpt(hit.text,hit.matches,index.contextual?42:100)}</p>${list}${index.contextual?contextNotes(hit):forms.some(m=>m.lemmas.length)?`<details><summary>Matched forms &amp; possible analyses</summary><ul>${forms.map(m=>`<li><span lang="grc">${esc(m.form)}</span>${m.lemmas.length?' → <span lang="grc">'+esc(m.lemmas.join(' / '))+'</span>':''}${m.ambiguous?' <span class="research-match-note">(multiple possible dictionary entries)</span>':''}${m.match==='folded'?' <span class="research-match-note">(accent fallback)</span>':''}${m.analyses.length?'<p>'+esc([...new Set(m.analyses.map(formatAnalysis).filter(Boolean))].join('; '))+'</p>':''}</li>`).join('')}</ul></details>`:''}</article>`;
    }).join('') || (found.error?'':'<p class="research-empty">No matching passages. Try another form, remove a grammatical filter, or search the word as written.</p>');
    // Common words can have hundreds of hits on a page. Build their links
    // only when the reader opens a specific passage.
    for (const [i,article] of results.querySelectorAll('.research-hit').entries()) {
      const toggle=article.querySelector('.research-toggle');
      if (!toggle) continue;
      toggle.addEventListener('click',()=>{
        const list=article.querySelector('.research-positions'), opening=list.hidden;
        if (opening && !list.childElementCount) list.innerHTML=occurrenceLinks(found.results[i]);
        article.querySelector('.research-excerpt').hidden=opening;
        list.hidden=!opening;
        toggle.setAttribute('aria-expanded',String(opening));
      });
    }
    pagination(found.totalPassages);
  }
  function renderPhrases(found) {
    status.textContent=found.error||`${found.totalPhrases.toLocaleString('en-GB')} recurring word sequence${found.totalPhrases===1?'':'s'}.`;
    $('#research-suggestions').innerHTML='';$('#research-author-counts').innerHTML='';
    results.innerHTML=found.results.map(p=>`<button type="button" class="research-phrase" data-research-phrase="${esc(p.phrase)}"><strong lang="grc">${esc(p.phrase)}</strong><span>${p.occurrences} occurrences · ${p.passages} passages · ${p.authors.length} thinker${p.authors.length===1?'':'s'}</span></button>`).join('')||(found.error?'':'<p class="research-empty">No recurring phrases match these filters.</p>');
    pagination(found.totalPhrases);
  }
  async function run({save=true,focus=false}={}) {
    const current=++request,query=$('#research-query').value.trim();
    document.querySelector('#research-status + .logeion-tools')?.remove();
    modeControls();status.textContent=index?'Searching…':'Opening the concordance…';results.setAttribute('aria-busy','true');
    try {
      const collection=await loadCollection();
      if(current!==request)return;
      // Let the loading message paint before indexing recurring sequences.
      await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
      if(current!==request)return;
      const options={...readControls(),query};
      const grammatical=Object.values(options.grammar).some(Boolean)&&(options.mode==='lemma'||options.mode==='surface');
      if(!options.query&&options.mode!=='repeated'&&!grammatical){
        const count=collection.counts.get(options.chapter)||0;
        status.textContent=`${count.toLocaleString('en-GB')} passage${count===1?'':'s'} with Greek text.`;
        results.innerHTML='';$('#research-pagination').hidden=true;$('#research-suggestions').innerHTML='';$('#research-author-counts').innerHTML='';
      }else{
        const index=await loadIndex(collection,options.contextual);
        if(current!==request)return;
        if(options.mode==='repeated'){
          let found=repeatedPhrases(index,{...options,minWords:3,maxWords:4});
          if(offset>=found.totalPhrases&&offset){offset=0;found=repeatedPhrases(index,{...options,offset:0,minWords:3,maxWords:4});}
          renderPhrases(found);
        }else{
          let found=searchResearch(index,options);
          if(offset>=found.totalPassages&&offset){offset=0;found=searchResearch(index,{...options,offset:0});}
          renderHits(found,index);
        }
      }
      form.classList.toggle('has-query',!!query||grammatical||options.mode==='repeated');
      if(save)writeUrl(options);
      if(focus){
        results.focus({preventScroll:true});
        (offset?results:status).scrollIntoView({behavior:'instant',block:'start'});
      }
    }catch(error){
      if(current!==request)return;
      status.textContent=readControls().contextual?'Context notes could not load. Retry or turn off In context.':'The concordance could not load.';
      $('#research-pagination').hidden=true;
      $('#research-suggestions').replaceChildren();
      $('#research-author-counts').replaceChildren();
      results.innerHTML='<button type="button" data-research-retry>Try again</button> · <a href="'+esc(catalogueUrl())+'">Browse thinkers</a>';
    }finally{if(current===request)results.setAttribute('aria-busy','false');}
  }
  reset.addEventListener('click',()=>{
    initialChapter='';form.reset();$('#research-grammar').open=false;
    offset=0;lemmaId='';queryInput.focus();run();
  });
  queryInput.addEventListener('input',()=>{
    lemmaId='';
    if(queryInput.value)reset.hidden=false;
    else {offset=0;run();}
  });
  form.addEventListener('submit',event=>{event.preventDefault();offset=0;run({focus:true});});
  form.addEventListener('change',event=>{if(event.target.id==='research-query')return;offset=0;if(['research-mode','research-context'].includes(event.target.id))lemmaId='';run();});
  document.querySelector('[data-research-page]').addEventListener('click',event=>{
    const target=event.target.closest('button');if(!target)return;
    if(target.hasAttribute('data-research-page')){offset=Number(target.dataset.researchPage);run({focus:true});return;}
    if(target.hasAttribute('data-research-chapter')){$('#research-chapter').value=target.dataset.researchChapter;offset=0;run();return;}
    if(target.hasAttribute('data-research-lemma')){lemmaId=target.dataset.researchLemma;$('#research-query').value=target.dataset.headword;offset=0;run();return;}
    if(target.hasAttribute('data-research-as-phrase')){$('#research-mode').value='phrase';queryInput.focus();}
    else if(target.hasAttribute('data-research-example')){$('#research-query').value=target.dataset.researchExample;$('#research-mode').value='lemma';}
    else if(target.hasAttribute('data-research-phrase')){$('#research-query').value=target.dataset.researchPhrase;$('#research-mode').value='phrase';$('#research-chapter').value='';}
    else if(target.hasAttribute('data-research-repeated')){$('#research-query').value='';$('#research-mode').value='repeated';}
    else if(!target.hasAttribute('data-research-retry'))return;
    offset=0;lemmaId='';run();
  });
  window.addEventListener('popstate',()=>{restoreUrl();run({save:false});});
  restoreUrl();run({save:false});
}
