import {searchText, wording, locate, matchRange, excerpt, clearMatch, revealMatch} from './text-search.js';
import {chapterArtwork,bindChapterArt} from './frontispiece.js';
import {
 findEdition, replacementForRetiredEdition, preferredEdition, readingForOption, translationReadingMarkup, translationReadingText,
 readerSearchFields, intermediaryTranslation, translationLanguages, chapterEditions,
 isDielsEdition, isEnglishAI, isDictionaryGloss, isExcerpt, isScopeDetail, editionForLanguage, matchesEdition, translationGroups, chapterTranslationIndex,
 laterPassage, passageReference, chapterSections, parseReference, matchesReference
} from './reader-edition.js';
import {pairParagraphs, paragraphAt, paragraphTarget} from './reading-layout.js';
import {readingQuotation} from './reading-quotations.js';
const $ = (q, root = document) => root.querySelector(q);
const $$ = (q, root = document) => [...root.querySelectorAll(q)];
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const norm = s => String(s || '').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/ς/g,'σ');
const compact = s => norm(s).replace(/[^\p{L}\p{N}]/gu,'');
const readStore = (k, fallback) => {try{const value=JSON.parse(localStorage.getItem('presocratic.'+k));if(value==null)return fallback;if(Array.isArray(fallback))return Array.isArray(value)?value:fallback;if(fallback&&typeof fallback==='object')return value&&typeof value==='object'&&!Array.isArray(value)?value:fallback;return value}catch{return fallback}};
function writeStore(key, value) {
 try {
  localStorage.setItem('presocratic.' + key, JSON.stringify(value));
  return true;
 } catch {
  return false;
 }
}
function storeTranslationChoices(changes) {
 if (Object.keys(changes).length) writeStore('translations', {...readStore('translations', {}), ...changes});
}
function storedBookmarks(byId) {
 return new Set(readStore('bookmarks', []).filter(id => typeof id === 'string').map(id => byId?.get(id)?.id || id));
}
const icons = {
 bookmark:'<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 3h12v18l-6-4-6 4z"/></svg>',
 link:'<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M10 13a5 5 0 0 0 7.5.5l3-3a5 5 0 0 0-7.1-7.1L11.8 5M14 11a5 5 0 0 0-7.5-.5l-3 3a5 5 0 0 0 7.1 7.1l1.6-1.6"/></svg>',
 copy:'<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="8" y="8" width="12" height="13" rx="1"/><path d="M16 8V3H3v13h5"/></svg>',
 menu:'<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 6h16M4 12h16M4 18h16"/></svg>',
 focus:'<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 3H3v5m13-5h5v5M3 16v5h5m13-5v5h-5"/></svg>'
};
const briefs = {
 1:['Ὀρφεύς','Orphic traditions','Poems and sacred writings attributed to Orpheus. These attributions span different periods and authors.'],
 3:['Ἐπιμενίδης','Crete','Cosmogonic and religious writings attributed to the Cretan seer.'],
 7:['Φερεκύδης','Syros','Fragments of a cosmogony attributed to Pherecydes of Syros.'],
 11:['Θαλῆς','Miletus','The Milesian thinker. No securely authentic written fragment survives; later reports preserve his teaching.'],
 12:['Ἀναξίμανδρος','Miletus · sixth century BCE','A sentence about coming to be and passing away, justice and the ordering of time.'],
 13:['Ἀναξιμένης','Miletus · sixth century BCE','Air, breath, and the transformations of the world through rarefaction and condensation.'],
 14:['Πυθαγόρας','Samos','Pythagoras left no securely surviving writings. His life and teaching are known through other authors.'],
 21:['Ξενοφάνης','Colophon · sixth–fifth centuries BCE','Poetry on human knowledge, the gods, and the customs by which people imagine them.'],
 22:['Ἡράκλειτος','Ephesus · around 500 BCE','Fragments on the logos, change, and the relation between opposites.'],
 23:['Ἐπίχαρμος','Syracuse','Philosophical sayings attributed to the comic poet, including material of disputed authenticity.'],
 24:['Ἀλκμαίων','Croton','The limits of human knowledge, perception, and the balance of powers in the body.'],
 28:['Παρμενίδης','Elea · early fifth century BCE','The surviving passages of Parmenides’s poem on being and knowledge.'],
 29:['Ζήνων','Elea · fifth century BCE','Arguments about plurality, magnitude, and the consequences of supposing that there are many things.'],
 30:['Μέλισσος','Samos · fifth century BCE','What is must be everlasting, unlimited, one, and unchanging.'],
 31:['Ἐμπεδοκλῆς','Acragas · fifth century BCE','Four roots and the powers of Love and Strife. The surviving verses on nature and purification.'],
 36:['Ἴων','Chios','Poetry and prose on the triad, music, and the traditions surrounding Pythagoras.'],
 44:['Φιλόλαος','Pythagorean tradition · fifth century BCE','Limiters and unlimiteds, fitted together in harmony. Number as a condition of knowledge.'],
 47:['Ἀρχύτας','Tarentum · fourth century BCE','Mathematics, sound, proportion, and the place of calculation in human life.'],
 59:['Ἀναξαγόρας','Clazomenae · fifth century BCE','All things were together. Mind, unmixed and self-ruling, sets the mixture in motion.'],
 64:['Διογένης','Apollonia · fifth century BCE','Air as the intelligent, living principle that orders the world.'],
 67:['Λεύκιππος','Atomist tradition','The early atomist, whose surviving words and doctrines are difficult to separate from those of Democritus.'],
 68:['Δημόκριτος','Abdera · fifth–fourth centuries BCE','Fragments on atomism, knowledge, and ethics, including disputed attributions.'],
 72:['Ἀνάξαρχος','Abdera · fourth century BCE','Anaxarchus of Abdera accompanied Alexander the Great in the fourth century BCE.'],
 73:['Ἑκαταῖος','Abdera','Fragments and reports about distant peoples attributed to Hecataeus.'],
 75:['Ναυσιφάνης','Teos','Philodemus preserves the argument that a student of nature can speak persuasively. B2 brings together eighteen excerpts from his discussion. The two shorter reports come from Clement and Seneca.'],
 80:['Πρωταγόρας','Abdera','Human measure, speech, and the limits of knowledge about the gods.'],
 82:['Γοργίας','Leontini','Being, persuasion, and the power of speech.'],
 84:['Πρόδικος','Ceos','Words, distinctions, and the choice of a way of life.'],
 86:['Ἱππίας','Elis','The wide-ranging sophist, known through fragments and reports of his works.'],
 87:['Ἀντιφῶν','The Sophist','Nature and law, justice, agreement, and the conditions of human life.'],
 88:['Κριτίας','Athens','Poetry, political writing, and sayings attributed to Critias.'],
 89:['','Anonymous writer','An anonymous argument preserved by Iamblichus in his Protrepticus.'],
 90:['Δισσοὶ λόγοι','Anonymous','Opposing arguments on good and bad, just and unjust, and other contested distinctions.']
};
const state = {ready:false,artworks:[],authors:[],fragments:[],originals:[],byId:new Map(),byChapter:new Map(),originalByChapter:new Map(),prefs:readStore('preferences',{theme:null,view:'both',size:22,focus:false}),bookmarks:storedBookmarks(),positions:readStore('positions',{}),currentAuthor:null,currentFragments:[],currentId:null,currentEdition:'parallel',translationSelections:readStore('translations',{}),coverage:null,observer:null,layoutObserver:null,toastTimer:null,searchTimer:null};

if (!state.translationSelections || typeof state.translationSelections !== 'object' || Array.isArray(state.translationSelections)) state.translationSelections = {};
state.prefs.theme=['night','paper'].includes(state.prefs.theme)?state.prefs.theme:null;
state.prefs.view=['both','greek','english'].includes(state.prefs.view)?state.prefs.view:'both';
state.prefs.size=Number.isFinite(state.prefs.size)?Math.min(32,Math.max(17,state.prefs.size)):22;
state.prefs.focus=state.prefs.focus===true;
state.prefs.singleKeyShortcuts=state.prefs.singleKeyShortcuts!==false;
function readSearchDraft(){
 try{
  const draft=JSON.parse(sessionStorage.getItem('presocratic.search')||'null');
  return {
   query:typeof draft?.query==='string'?draft.query.slice(0,200):'',
   scope:(['all','reading','witnesses'].includes(draft?.scope)||searchLanguage(draft?.scope))?draft.scope:'all',
   page:Number.isInteger(draft?.page)&&draft.page>=0?draft.page:0
  };
 }catch{return {query:'',scope:'all',page:0}}
}
function saveSearchDraft(query,scope,page=0){
 try{sessionStorage.setItem('presocratic.search',JSON.stringify({query,scope,page}))}catch{}
}

if((state.prefs.typographyVersion||0)<3){if([18,20,23].includes(state.prefs.size))state.prefs.size=22;state.prefs.typographyVersion=3;savePrefs()}
window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => applyPreferences());

function savePrefs(){writeStore('preferences',state.prefs)}
function syncAppearance(){
 const prefs=readStore('preferences',{});
 const theme=['night','paper'].includes(prefs.theme)?prefs.theme:null;
 const size=Number.isFinite(prefs.size)?Math.min(32,Math.max(17,prefs.size)):22;
 if(theme===state.prefs.theme&&size===state.prefs.size)return;
 state.prefs.theme=theme;
 state.prefs.size=size;
 if(state.currentId)preserveReadingLayout(applyPreferences);
 else applyPreferences();
}
window.addEventListener('storage',event=>{
 if(event.key==='presocratic.preferences'||event.key===null)syncAppearance();
});
window.addEventListener('pageshow',event=>{if(event.persisted)syncAppearance()});
function applyPreferences(){
 window.applyReaderTheme(state.prefs.theme);
 document.documentElement.style.setProperty('--text-size', Math.min(32, Math.max(17, state.prefs.size || 22)) + 'px');
 document.body.classList.toggle('focus-mode', !!state.prefs.focus && !!state.currentAuthor);
}
function toast(s){const el=$('#toast');el.textContent=s;el.classList.add('visible');clearTimeout(state.toastTimer);state.toastTimer=setTimeout(()=>el.classList.remove('visible'),2500)}
const threadPage=document.body.classList.contains('thread-page');
function routeFor(author, id, translation) {
 const chapter = '/read/' + author.slug + '/';
 if (!id) return chapter;
 const query = typeof translation === 'string' && translation ? '?translation=' + encodeURIComponent(translation) : '';
 return chapter + query + '#' + encodeURIComponent(id);
}
function fragmentLink(base, option=selectedTranslation(base), {context='',show='',witness=false,match=''}={}) {
 const inThread=base.threadVoice||(threadPage&&state.currentFragments.includes(base));
 const path=inThread?'/one-and-many/#'+encodeURIComponent(base.id):routeFor(authorFor(base.chapter),base.id);
 const at=path.indexOf('#'), query=new URLSearchParams();
 if(option?.id&&(!base.threadVoice||base.translations.length>1))query.set('translation',option.id);
 if(context)query.set('context',context);
 if(show)query.set('show',show);
 if(match)query.set('match',match);
 if(witness)query.set('witness','1');
 return query.size?path.slice(0,at)+'?'+query+path.slice(at):path;
}
function applyLinkTranslation(id){
 const url=new URL(location.href),key=url.searchParams.get('translation'),base=state.byId.get(id);
 if(!key||!base)return;
 const exact=findEdition(translationOptions(base),key);
 const option=exact || replacementForRetiredEdition(base,key);
 if(!exact && option)toast('This edition is no longer available. Showing ' + translationLabel(base,option) + '.');
 if(!option){
  if(base.contextEditions && Object.hasOwn(base.contextEditions,key)){
   url.searchParams.delete('translation');
   url.searchParams.set('context',base.contextEditions[key]);
   history.replaceState(history.state,'',url);
  }
  return;
 }
 if(key!==option.id){url.searchParams.set('translation',option.id);history.replaceState(history.state,'',url)}
 state.translationSelections[base.id]=option.id;
 const article=document.getElementById(base.id);
 if(article?.dataset.fragment&&article.dataset.translation!==option.id)refreshFragment(base);
}
function savedPosition(author) {
 const position = state.positions[author.slug];
 const passage = state.byId.get(typeof position === 'string' ? position : position?.id);
 return passage?.chapter === author.dk ? passage : null;
}
function paragraphLabel(position){
 const n=position?.paragraph;
 return Number.isInteger(n)&&n>0&&n<=999?'¶ '+n:'';
}
function withParagraph(href,position){
 if(!paragraphLabel(position))return href;
 const url=new URL(href,location.href);
 url.searchParams.set('paragraph',position.paragraph);
 if(position.side==='translation')url.searchParams.set('show','translation');
 return url.pathname+url.search+url.hash;
}
function resumeLink(author, id) {
 const saved = savedPosition(author);
 if (id || !saved) return '';
 const edition = selectedTranslation(saved, state.positions[author.slug]?.translation);
 if (!paragraphLabel(state.positions[author.slug]) && saved.id === state.currentFragments[0]?.id && edition?.id === preferredEdition(saved)?.id) return '';
 return `<a class="resume-reading" href="${esc(withParagraph(fragmentLink(saved,edition),state.positions[author.slug]))}">Resume at ${esc([passageReference(saved),paragraphLabel(state.positions[author.slug])].filter(Boolean).join(' · '))} <span aria-hidden="true">→</span></a>`;
}
function authorFor(ch){return state.authors.find(a=>a.dk===Number(ch))}
function getFragments(ch){return state.byChapter.get(ch)||[]}
function translatedCount(ch){return getFragments(ch).filter(f=>modernText(f)).length}
function getOriginals(ch){return state.originalByChapter.get(ch)||[]}
function auditFor(ch){return state.coverage?.chapters.find(c=>c.chapter===ch)}
function chapterSize(ch){return state.chapterSizes?.[ch]||getFragments(ch).length||getOriginals(ch).length}
function avail(a){return chapterSize(a.dk)>0}
function availableLabel(a){const n=translatedCount(a.dk);return n?n+' translated passages':avail(a)?'Original text':'Index entry'}
function footer(){return `<footer class="site-footer"><nav><a class="text-link" href="/catalogue/">Thinkers</a><a class="text-link" href="/attribution/#mathematical-figures">Figures</a><a class="text-link" href="/attribution/">Texts & licences</a><a class="text-link" href="/coverage/">Corpus coverage</a><a class="text-link" href="/concordance/">Greek concordance</a><a class="text-link" href="/sources/">Ancient sources</a><button class="text-link" data-action="dictionary">Greek dictionary</button><button class="text-link" data-action="help">Reading guide</button></nav><span class="site-credit">Site by Sergiu Alexandru Bîsceanu · <a class="text-link" href="https://github.com/SergiuBisceanu" rel="me" aria-label="GitHub profile of Sergiu Alexandru Bîsceanu">GitHub</a></span></footer>`}

function listedThinkers(){return state.authors.filter(avail).sort((a,b)=>a.dk-b.dk)}
function contributorNames(a,name){return [name,...(a.contributorAliases?.[name]||[])]}
function contributorMatch(a,query,fold){
 return Object.keys(a.contributors||{}).find(name=>contributorNames(a,name).some(alias=>fold(alias)===query));
}
function thinkerSearchText(a){return norm([a.name,...Object.keys(a.contributors||{}).flatMap(name=>contributorNames(a,name)),...(a.aliases||[]),briefs[a.dk]?.[0]||'',String(a.dk),'DK '+a.dk,'DK '+String(a.dk).padStart(2,'0')].join(' '))}
function bindCatalogue(){
 const input=$('#index-search');
 if(!input)return;
 const items=$$('.thinker-list .thinker'),context=$('#catalogue-context'),defaultText=context.textContent;
 const authors=new Map(), contributors=new Map(), searchTerms=new Map(items.map(item=>[item,norm(item.textContent)]));
 const fallback=document.createElement('button');
 fallback.className='catalogue-fallback';
 fallback.type='button';
 fallback.hidden=true;
 fallback.textContent='Search fragments →';
 fallback.onclick=()=>{
  openSearch();
  $('#search-scope').value='all';
  $('#global-search').value=input.value.trim();
  renderSearch($('#global-search').value);
 };
 context.after(fallback);
 input.placeholder='Name or DK number';
 input.setAttribute('aria-label','Find a thinker by name or DK number');
 input.setAttribute('aria-controls','catalogue-entries');
 input.enterKeyHint='go';
 const numbers=new Map(items.map(item=>[item,Number(item.querySelector('.thinker-number')?.textContent.match(/\d+/)?.[0])]));
 const order=document.createElement('select'),list=$('.thinker-list');
 order.className='thinker-order';
 order.setAttribute('aria-label','Order thinkers by');
 order.setAttribute('aria-controls','catalogue-entries');
 order.add(new Option('Diels–Kranz','dk'));
 order.add(new Option('Name A–Z','name'));
 const controls=document.createElement('div');
 controls.className='catalogue-options';
 context.before(controls);
 controls.append(context,order);
 const names=new Map(items.map(item=>[item,item.querySelector('.thinker-title').textContent.trim().replace(/^The /,'')]));
 function sortThinkers(){
  const byName=order.value==='name';
  items.sort((a,b)=>byName?names.get(a).localeCompare(names.get(b),'en'):numbers.get(a)-numbers.get(b));
  list.append(...items.map(item=>item.closest('li')));
  list.setAttribute('aria-label',byName?'Thinkers in alphabetical order':'Thinkers in Diels–Kranz order');
 }
 if(readStore('thinkerOrder','dk')==='name'){order.value='name';sortThinkers()}
 order.onchange=()=>{sortThinkers();filter();writeStore('thinkerOrder',order.value)};
 function filter(){
  const query=norm(input.value).trim();let count=0;
  const dk=query.match(/^(?:dk\s*)?0*(\d{1,2})$/)?.[1];
  for(const item of items){
   const matches=dk ? numbers.get(item)===Number(dk) : searchTerms.get(item).includes(query);
   if(contributors.has(item)){
    const {author,label,meta}=contributors.get(item);
    const match=contributorMatch(author,query,norm);
    item.hash=match ? author.contributors[match] : '';
    item.querySelector('.thinker-title').textContent=match||author.name;
    item.querySelector('.thinker-meta').textContent=match ? author.name : meta;
    item.setAttribute('aria-label',match ? match+' · '+author.name : label);
   }
   item.closest('li').hidden=!matches;
   if(matches)count++;
  }
  fallback.hidden=!!count;
  const ref=!count && parseReference(query,[...authors.values()],a=>briefs[a.dk]?.[0]);
  context.textContent=query?(count?`${count} of ${items.length} chapters`:ref?'Passage reference':'No matching thinkers.') : defaultText.replace(' in Diels–Kranz order.','');
 }
 filter();input.disabled=false;input.addEventListener('input',filter);
 input.addEventListener('keydown',event=>{
  if(event.isComposing || event.altKey || event.ctrlKey || event.metaKey)return;
  const first=items.find(item=>!item.closest('li').hidden);
  if(event.key==='ArrowDown' || (event.key==='Enter' && input.value.trim())){
   event.preventDefault();
   const target=first||fallback;
   if(event.key==='Enter' && !items.some(item=>item!==first && !item.closest('li').hidden))target.click();
   else target.focus();
  }else if(event.key==='Escape'){
   event.preventDefault();input.value='';filter();
  }
 });
 $('#catalogue-entries').addEventListener('keydown',event=>{
  if(!['ArrowDown','ArrowUp','Escape'].includes(event.key) || event.altKey || event.ctrlKey || event.metaKey)return;
  const visible=items.filter(item=>!item.closest('li').hidden), index=visible.indexOf(event.target);
  if(index<0)return;
  event.preventDefault();
  if(event.key==='Escape' || (!index && event.key==='ArrowUp'))input.focus();
  else visible[index+(event.key==='ArrowDown'?1:-1)]?.focus();
 });
 context.setAttribute('aria-live','polite');
 loadCatalogue().then(catalogue=>{
  for(const author of catalogue.entries)authors.set(author.slug,author);
  for(const item of items){
   const slug=new URL(item.href).pathname.split('/').filter(Boolean).pop();
   const author=authors.get(slug);
   if(author)searchTerms.set(item,thinkerSearchText(author));
   if(author?.contributors)contributors.set(item,{author,label:item.getAttribute('aria-label')||author.name,meta:item.querySelector('.thinker-meta').textContent});
  }
  filter();
  const resume=$('a[data-continue]');
  if(!resume)return;
  const initial=resume.href, title=$('strong',resume), start=title.textContent;
  const byline=document.createElement('span');
  function showLast(){
   const last=readStore('last',null);
   const author=last&&catalogue.entries.find(a=>a.dk===last.chapter);
   if(!author||!/^(?:\d+-[BSX]-[\da-z-]+|ogl-\d+-[\da-z-]+)$/i.test(last.id)){
    resume.href=initial;title.textContent=start;byline.remove();return;
   }
   resume.href=withParagraph(routeFor(author,last.id,last.translation),last);
   title.textContent='Continue reading';
   const speaker=Object.hasOwn(author.contributors||{},last.speaker)?last.speaker:author.name;
   byline.textContent=[speaker,shortReference(last.id),paragraphLabel(last)].filter(Boolean).join(' · ');
   title.after(byline);
  }
  showLast();
  window.addEventListener('pageshow',showLast);
  window.addEventListener('storage',e=>{if(e.key==='presocratic.last'||e.key===null)showLast()});
 }).catch(()=>{}); // The static name and chapter filters still work offline.
}

function sidebar(a){return `<dialog id="contents-dialog" class="contents-dialog" aria-label="Choose a thinker"><aside class="reader-sidebar" aria-label="Thinkers"><div class="sidebar-heading"><a href="/catalogue/" class="eyebrow">THINKERS</a><button class="icon mobile-contents" data-action="contents" aria-label="Close contents">×</button></div><input class="sidebar-search" type="search" placeholder="Find a thinker…" aria-label="Find a thinker in contents"><div class="sidebar-authors">${listedThinkers().map(x=>`<a class="sidebar-author ${x.dk===a.dk?'active':''}" href="${routeFor(x)}" data-chapter="${x.dk}" data-author-name="${esc(thinkerSearchText(x))}" ${x.dk===a.dk?'aria-current="page"':''}><small>${String(x.dk).padStart(2,'0')}</small><span>${esc(x.name)}</span><span class="small-count">${chapterSize(x.dk)}</span></a>`).join('')}</div><div class="sidebar-divider"><button class="text-link" data-action="sources">Texts & licences ↗</button></div></aside></dialog>`}
function markupLanguage(code){
 const aliases={deu:'de',ger:'de',lat:'la',fre:'fr',fra:'fr',eng:'en',mixed:'mul'};
 return aliases[code] || (['grc','la','de','fr','en','it','es','pt','mul','und','syr','he','ar'].includes(code)?code:'');
}
function safeTextHtml(html,text){if(!html)return '<p>'+esc(text||'')+'</p>';const t=document.createElement('template');t.innerHTML=html;const allowed=new Set(['P','I','EM','B','STRONG','BR','SUP','SUB','SPAN']);for(const el of [...t.content.querySelectorAll('*')]){if(!allowed.has(el.tagName)){el.replaceWith(...el.childNodes);continue}const cls=el.getAttribute('class'),language=markupLanguage(el.getAttribute('lang'));for(const at of [...el.attributes])el.removeAttribute(at.name);if(language)el.lang=language;if(cls&&['witness-label','editorial-heading','editorial-language','ancient-quotation','verse','restored-word'].includes(cls))el.className=cls}return t.innerHTML}
function textMarkup(f,side){let html=safeTextHtml(f[side+'Html'],f[side]);if(f.sourceId==='forage')html=html.replace(/(<p>)\s*\/\s*/g,'$1').replace(/\s+\/\s*/g,'<br>');return html}

function modernText(f){return translationReadingText(f)}
function languageName(code){return translationLanguages[code]||code}
function shortCredit(translator,edition){return [translator,edition?.match(/\b(?:1[4-9]|20)\d{2}\b/)?.[0]].filter(Boolean).join(' · ')}
const translationLanguageOrder=Object.keys(translationLanguages);
const optionCache=new WeakMap();
function translationOptions(fragment){
 if(!optionCache.has(fragment)){
  const stored=Array.isArray(fragment.translations)?fragment.translations:[];
  const options=stored.filter(option=>option&&typeof option.id==='string'&&option.reading&&modernText({...fragment,...option.reading}));
  optionCache.set(fragment,options);
 }
 return optionCache.get(fragment);
}
function facsimileImages(parts){
 return (parts||[]).filter(part=>part.image).map(part=>{
  const alt=esc(part.alt||'Printed witness'),image=esc(part.image);
  const size=part.width>0&&part.height>0?` width="${Number(part.width)}" height="${Number(part.height)}"`:'';
  return `<a href="${image}" target="_blank" rel="noopener noreferrer" aria-label="Open full-size image · ${alt}"><img src="${image}"${size} alt="${alt}" loading="lazy" decoding="async"></a>`;
 }).join('');
}
function originalMarkup(fragment){
 const record=fragment.originalFacsimile,images=record&&facsimileImages(record.parts);
 const text=fragment.greek?textMarkup(fragment,'greek'):'';
 if(!images)return text||`<p class="unavailable-text" lang="en">${esc(fragment.originalNotice||'See the source notes for this editorial reference.')}</p>`;
 const pages=[...new Set(record.parts.map(part=>part.page).filter(Boolean))];
 const location=pages.length?' · '+(pages.length===1?'p. ':'pp. ')+pages.join(', '):'';
 const source=record.sourceUrl||fragment.sourceUrl,credit=esc((record.credit||'Printed witness')+location);
 const caption=source?`<a href="${esc(source)}" target="_blank" rel="noopener noreferrer">${credit} ↗</a>`:credit;
 const rubric=facsimileImages(record.rubric);
 const note=record.attributionNote?`<p>${esc(record.attributionNote)}</p>`:'';
 const attribution=note||rubric?`<details class="facsimile-attribution"><summary>Manuscript attribution</summary>${note}${rubric?`<div class="facsimile-rubric">${rubric}</div>`:''}</details>`:'';
 const plate=`<figure class="original-facsimile" lang="en" dir="ltr"><div class="facsimile-text">${images}</div><figcaption class="facsimile-credit">${caption}</figcaption></figure>`+(attribution?`<div lang="en" dir="ltr">${attribution}</div>`:'');
 return text?text+`<details class="printed-witness" lang="en" dir="ltr"><summary>Printed witness</summary>${plate}</details>`:plate;
}
function fullSourceContext(fragment, reading) {
 const context=fragment.witnessContext,intermediary=fragment.translationIntermediary;
 if(!context&&!intermediary&&!reading.witnessEnglish?.text)return '';
 const full=intermediary?intermediaryTranslation(intermediary,reading):reading.witnessEnglish;
 const fullMarkup=full?readingQuotation(safeTextHtml(full.html,full.text),reading.selectedTranslationId||fragment.defaultTranslationId,{witness:true,markup:true}):'';
 if(intermediary){
  const language=markupLanguage(intermediary.language)||'de',name=languageName(language);
  const translation=full?`<div class="witness-text intermediary-translation" lang="${esc(full.language||'en')}"><span class="source-label" lang="en">${esc(languageName(full.language||'en'))} translation of the intermediary${full.translator?' · '+esc(full.translator):''}</span>${fullMarkup}</div>`:'';
  const link=intermediary.sourceUrl?`<p class="intermediary-source"><a href="${esc(intermediary.sourceUrl)}" target="_blank" rel="noopener noreferrer">${esc(name)} edition ↗</a></p>`:'';
  return `<details class="translation-intermediary"><summary>${esc(name)} intermediary</summary>${intermediary.note?`<p>${esc(intermediary.note)}</p>`:''}<div class="witness-text intermediary-text" lang="${esc(language)}">${safeTextHtml(intermediary.html,intermediary.text)}</div>${translation}${link}</details>`;
 }
 const translation=full?`<div class="witness-text" lang="${esc(full.language||'en')}">${fullMarkup}<span class="source-label" lang="en">${esc(full.translator)}</span></div>`:'';
 if(!context)return `<details class="witness-context"><summary>Full printed translation</summary>${translation}</details>`;
 const language=markupLanguage(context.originalLanguage)||'grc';
 return `<details class="witness-context"><summary>Full source context</summary><p>${esc(context.note)}</p><div class="witness-text" lang="${esc(language)}">${textMarkup(context,'greek')}</div>${translation}</details>`;
}
function editionScope(reading) {
 return reading.editionScopeNote ? '<p class="edition-scope-note" lang="en">'+esc(reading.editionScopeNote)+'</p>' : '';
}
const dielsPrintLabels = {
 'no-parallel-translation': 'No parallel German',
 'catalogue-title': 'Untranslated title',
 'other-translator': 'German by another translator',
 'later-edition-translation': 'German in a later edition',
 'later-edition-reference': 'Later edition',
 'cross-reference': 'Cross-reference',
 'editorial-notice': 'Editorial note'
};
function dielsInPrint(fragment) {
 const record = fragment.dielsReference;
 if (!record) return '';
 const link = record.sourceUrl ? `<a href="${esc(record.sourceUrl)}" target="_blank" rel="noopener noreferrer">Open the printed edition ↗</a>` : '';
 const label = translationOptions(fragment).some(isDielsEdition) ? '' : dielsPrintLabels[record.status];
 const related = record.related;
 const commentary = related ? `<p class="diels-related">${esc(related.note)} <a href="${esc(related.sourceUrl)}" target="_blank" rel="noopener noreferrer">${esc(related.label)} ↗</a></p>` : '';
 const plate = record.plate;
 const figure = plate ? `<figure><a href="${esc(plate.image)}"><img loading="lazy" decoding="async" src="${esc(plate.image)}" alt="${esc(plate.label)}"></a><figcaption>${esc(plate.label)}</figcaption></figure>` : '';
 return `<details class="diels-facsimile"><summary>Diels in print${label ? ' · ' + label : ''}</summary><p>${esc(record.note)}</p>${link}${figure}${commentary}</details>`;
}
function editionWitness(fragment, option) {
 const witness = option?.reading;
 if (fragment.translationIntermediary&&witness?.originalLanguage===fragment.translationIntermediary.language) return '';
 if (fragment.witnessContext && witness?.greek === fragment.witnessContext.greek && witness.sourceUrl === fragment.sourceUrl) return '';
 if (!witness?.greek || (witness.greek === fragment.greek && witness.sourceUrl === fragment.sourceUrl)) return '';
 const language = markupLanguage(witness.originalLanguage) || 'grc';
 return `<details class="edition-witness"><summary>Original used in this edition</summary><div class="witness-text" lang="${esc(language)}">${textMarkup({...fragment,...witness},'greek')}</div>${witness.sourceUrl?`<p><a href="${esc(witness.sourceUrl)}" target="_blank" rel="noopener noreferrer">Edition source ↗</a></p>`:''}${witness.originalLicense?`<p>${esc(witness.originalLicense)}</p>`:''}</details>`;
}
function selectedTranslation(f,id){
 const options=translationOptions(f);
 const saved=state.translationSelections[f.id];
 return findEdition(options,id) || replacementForRetiredEdition(f,id) || findEdition(options,saved) || preferredEdition(f,options);
}
function readingFor(f,id){return readingForOption(f,selectedTranslation(f,id))}
function translationLanguage(f){return f.english?'en':f.fallbackTranslation?.language||''}
// Full credits stay below the text and in the control's title. In the compact
// menu, shorten unambiguous personal names and expand any colliding labels.
function menuName(translator) {
 if(translator==='Charles Gordon Browne and James Edward Swallow')return 'Browne & Swallow';
 if(translator?.includes(', revised by William W. Goodwin'))return menuName(translator.split(',')[0]);
 if (translator?.startsWith('Henry George Liddell and Robert Scott')) return 'Liddell & Scott';
 if (translator==='Robert B. English') return 'R. B. English';
 if (translator==='José Ortiz y Sanz') return 'Ortiz y Sanz';
 if (!translator || /[,;()·]|\b(and|de|van|von)\b/i.test(translator)) return translator;
 const parts = translator.split(' ');
 return parts.length > 1 && parts.every(word=>/^\p{Lu}[\p{L}.’-]*$/u.test(word)) ? parts.at(-1) : translator;
}
function translationLabel(f,option,full=false){
 const r=readingForOption(f,option),t=!r.english&&r.fallbackTranslation;
 const translator=t?.translator||r.translator||r.englishCredit;
 const edition=t?.edition||r.translationEdition;
 const credit=full?[translator,edition].filter(Boolean).join(' · '):r.translationKind==='ai'?'AI':menuName(translator);
 const label=[languageName(option?.language||translationLanguage(r)),credit].filter(Boolean).join(' — ');
 if(isDictionaryGloss(r))return label+(r.partialTranslation?' (word only)':' (lexical gloss)');
 if(r.translationForm==='transcription')return label+' (Greek term)';
 return r.partialTranslation||t?.partial ? label+' (excerpt)' : label;
}
function editionLabels(fragment,options){
 const short=options.map(option=>translationLabel(fragment,option));
 const labels=short.map((label,i)=>short.indexOf(label)===short.lastIndexOf(label)?label:translationLabel(fragment,options[i],true));
 return labels.map((label,i)=>{
  if(labels.indexOf(label)===labels.lastIndexOf(label))return label;
  const reading=options[i].reading,scope=reading.translationScope||reading.fallbackTranslation?.scope;
  if(scope)return short[i]+' — '+scope;
  const number=labels.slice(0,i+1).filter(value=>value===label).length;
  return label+' · '+number;
 });
}
function translationControl(f){const options=translationOptions(f),selected=selectedTranslation(f),label=passageReference(f);if(options.length>1){const labels=editionLabels(f,options);return `<select class="translation-select" data-translation-select="${esc(f.id)}" aria-label="Translation and edition for ${esc(label)}" title="${esc(translationLabel(f,selected,true))}">${options.map((t,i)=>`<option value="${esc(t.id)}" ${t.id===selected.id?'selected':''}>${esc(labels[i])}</option>`).join('')}</select>`}const r=readingForOption(f,selected),language=selected?.language||translationLanguage(r);return language?`<span class="translation-available" title="${esc(translationLabel(f,selected,true))}">${esc(translationLabel(f,selected))}</span>`:''}
function chooseTranslation(id,translationId,{render=true,focus=false}={}){
 const fragment=state.byId.get(id);
 const option=fragment&&findEdition(translationOptions(fragment),translationId);
 if(!option)return false;
 const previous=selectedTranslation(fragment);
 if(focus)clearMatch();
 if(focus&&$('.reader-body.view-greek')){
  preserveReadingLayout(()=>displayView('both'));
 }
 if(focus&&(threadPage||state.currentAuthor?.dk===fragment.chapter)&&previous.id!==option.id){
  const oldUrl=new URL(location.href),same=oldUrl.hash==='#'+encodeURIComponent(fragment.id);
  if(same&&!oldUrl.searchParams.has('translation')){
   oldUrl.searchParams.set('translation',previous.id);
   history.replaceState(history.state,'',oldUrl);
  }
  const nextUrl=new URL(fragmentLink(fragment,option,{show:'translation'}),location.href);
  if(same&&oldUrl.searchParams.get('witness')==='1')nextUrl.searchParams.set('witness','1');
  history.pushState(null,'',nextUrl);
 }
 state.translationSelections[fragment.id]=option.id;
 storeTranslationChoices({[fragment.id]: option.id});
 if(render)refreshFragment(fragment,focus);
 return true;
}
function refreshFragment(f,focus=false,observe=true){const old=document.getElementById(f.id);if(!old?.classList.contains('fragment'))return;if(observe)state.observer?.disconnect();const top=focus?old.getBoundingClientRect().top:0,target=old.classList.contains('target'),open=new Map(['.transmission','.fragment-notes','.witness-context','.diels-facsimile','.translation-intermediary','.source-dossier','.edition-witness','.translation-review'].map(selector=>[selector,!!old.querySelector(selector)?.open]));const template=document.createElement('template');template.innerHTML=fragmentCard(f);const next=template.content.firstElementChild;
 if(threadPage){
  const heading=old.querySelector('.thread-heading');
  if(heading){
   const chapter=heading.querySelector('a');
   if(chapter)chapter.href=routeFor(authorFor(f.chapter),f.id,selectedTranslation(f)?.id);
   next.prepend(heading);
  }
 }
 const original=old.querySelector('.parallel-text > .original-text');if(original)next.querySelector('.parallel-text > .original-text').replaceWith(original);pairParagraphs(next);old.replaceWith(next);next.classList.toggle('target',target);for(const [selector,isOpen] of open){const panel=next.querySelector(selector);if(panel)panel.open=isOpen;}if(focus){next.querySelector('[data-translation-select]')?.focus({preventScroll:true});window.scrollBy({top:next.getBoundingClientRect().top-top,behavior:'instant'})}if(observe)observeFragments()}
function chapterLanguageMenu(fragments, id='chapter-language') {
 const counts = new Map(), excerpts = new Map();
 let hasChoice = false;
 for (const fragment of fragments) {
  const options = translationOptions(fragment);
  if (options.length > 1) hasChoice = true;
  const available = new Set(options.map(option => option.language));
  if (options.some(isDielsEdition)) available.add('diels');
  if (options.some(isEnglishAI)) available.add('ai');
  for (const language of available) {
   counts.set(language, (counts.get(language) || 0) + 1);
   if (isExcerpt(editionForLanguage(fragment, language))) excerpts.set(language, (excerpts.get(language) || 0) + 1);
  }
 }
 if (!hasChoice || counts.size < 2) return '';
 function group(label, choices) {
  const options = Object.entries(choices).filter(([code]) => counts.has(code)).map(([code, name]) => {
   const n = excerpts.get(code);
   const detail = n ? `, incl. ${n} ${n === 1 ? 'excerpt' : 'excerpts'}` : '';
   return `<option value="${code}">${name} (${counts.get(code)}${detail})</option>`;
  });
  return options.length ? `<optgroup label="${label}">${options.join('')}</optgroup>` : '';
 }
 return `<label class="chapter-language">${threadPage?'Thread':'Chapter'} translation<select id="${id}" aria-describedby="${id}-note"><option value="">Choose a translation…</option>${group('Language',translationLanguages)}${group('Edition',chapterEditions)}</select></label><small id="${id}-note" class="chapter-language-note">Passages without this edition keep their current translation.</small>`;
}
function applyChapterLanguage(language) {
 clearMatch();
 const passage = state.byId.get(state.currentId);
 const place = capturePlace(passage?.id);
 let count = 0;
 const changes = {};
 state.observer?.disconnect();
 for (const fragment of state.currentFragments) {
  const current = selectedTranslation(fragment);
  // English returns to a published edition where possible after selecting AI.
  const remembered = current && state.translationSelections[fragment.id] === current.id
   && !(language === 'en' && isEnglishAI(current)) ? current : null;
  const chosen = editionForLanguage(fragment, language, remembered);
  if (!chosen) continue;
  count++;
  if (current?.id === chosen.id) continue;
  changes[fragment.id] = chosen.id;
  state.translationSelections[fragment.id] = chosen.id;
  refreshFragment(fragment, false, false);
 }
 storeTranslationChoices(changes);
 if (count&&$('.reader-body.view-greek')) displayView('both');
 if (passage && place) {
  restorePlace(place);
  history.replaceState(null, '', fragmentLink(passage,selectedTranslation(passage),{show:'translation'}));
 }
 observeFragments();
 const unchanged = state.currentFragments.length - count;
 toast(`${chapterEditions[language] || languageName(language)} selected for ${count} ${count===1?'passage':'passages'}.${unchanged ? ' ' + unchanged + ' unchanged.' : ''}`);
}
function translationAvailability(){const supplied=state.coverage?.summary.availableTranslationEntries;if(supplied&&typeof supplied==='object')return supplied;const counts={};for(const f of state.fragments){const options=translationOptions(f),languages=new Set(options.length?options.map(t=>t.language):[translationLanguage(f)].filter(Boolean));for(const language of languages)counts[language]=(counts[language]||0)+1}return counts}
function availableLanguageCodes(){const counts=translationAvailability();return [...translationLanguageOrder,...Object.keys(counts).filter(k=>!translationLanguageOrder.includes(k))].filter(k=>counts[k]>0)}
function defaultLanguageCounts(){const summary=state.coverage?.summary;if(summary)return {en:summary.availableTranslationEntries.en,de:summary.germanFallbackEntries,fr:summary.frenchFallbackEntries,it:summary.italianFallbackEntries,es:summary.spanishFallbackEntries,pt:summary.portugueseFallbackEntries};const counts={};for(const f of state.fragments){const language=translationLanguage(defaultReading(f));if(language)counts[language]=(counts[language]||0)+1}return counts}
function translationOptionCount(){return state.coverage?.summary.translationOptions??state.fragments.reduce((n,f)=>n+(translationOptions(f).length||(modernText(f)?1:0)),0)}
function multilingualEntryCount(){return state.coverage?.summary.multilingualEntries??state.fragments.filter(f=>new Set(translationOptions(f).map(t=>t.language)).size>1).length}
function reviewMarkup(f){
 const review=f.translationReview;
 if(f.threadVoice && review)return `<details class="translation-review"><summary>Three AI translation checks</summary><ol>${review.checks.map(note=>'<li>'+esc(note)+'</li>').join('')}</ol></details>`;
 if(!review)return '';
 const edition=[review.translator,review.edition].filter(Boolean).join(' · ');
 return `<p>${review.basis==='source edition'?'Translation basis':'Historical comparison'} · <a href="${esc(review.url)}" target="_blank" rel="noopener noreferrer">${esc(edition)} ↗</a></p><details class="translation-review"><summary>Three AI translation checks</summary><ol>${review.checks.map(note=>'<li>'+esc(note)+'</li>').join('')}</ol>${review.revision?'<p>'+esc(review.revision)+'</p>':''}</details>`;
}
function externalEnglish(f) {
 const editions=f.externalEnglishEditions || [];
 if (!editions.length) return '';
 const links=editions.map(e=>`<a href="${esc(e.url)}" target="_blank" rel="noopener noreferrer">${esc(e.translator+' · '+e.year+' · '+e.locator)} ↗</a>`);
 const variants=editions.filter(e=>e.variantText).map(e=>
  `<details class="edition-witness"><summary>Different punctuation · ${esc(e.translator)}</summary><p lang="en">${esc(e.variantText)}</p><p>${esc(e.check)}</p></details>`
 );
 return '<p class="external-english"><strong>English in other editions</strong> · '+links.join(' · ')+'</p>'+variants.join('');
}
function textForCopy(markup) {
 const template = document.createElement('template');
 template.innerHTML = markup;
 // Keep verse lines and paragraph breaks, and collapse ordinary HTML indentation.
 const line = '\u2028', paragraph = '\u2029';
 for (const br of template.content.querySelectorAll('br')) br.replaceWith(line);
 for (const p of template.content.querySelectorAll('p')) p.append(paragraph);
 for (const span of template.content.querySelectorAll('.verse, .ancient-quotation')) {
  const walker = document.createTreeWalker(span, NodeFilter.SHOW_TEXT);
  while (walker.nextNode()) walker.currentNode.data = walker.currentNode.data.replace(/\r\n?|\n/g, line);
 }
 return template.content.textContent.split(paragraph).map(block =>
  block.split(line).map(text => text.replace(/\s+/gu, ' ').trim()).filter(Boolean).join('\n')
 ).filter(Boolean).join('\n\n');
}
function originalTextForCopy(f) { return f.greekHtml ? textForCopy(textMarkup(f, 'greek')) : f.greek || ''; }
function copyReadingText(f){
 if(f.threadVoice)return [f.threadVoice+' — '+f.sourceCitation,f.greek,modernText(f),['English',f.translator,f.translationEdition].filter(Boolean).join(' · '),f.sourceUrl,f.translationSourceUrl].filter(Boolean).join('\n\n');
 const t=!f.english&&f.fallbackTranslation,language=t?.language||'en';const credit=t?[t.translator,t.edition].filter(Boolean).join(' · '):[f.translator,f.translationEdition].filter(Boolean).join(' · ')||f.englishCredit;const parts=[`${voiceName(f)} — ${passageReference(f)}`,originalTextForCopy(f)||(f.originalFacsimile?'Printed witness · '+(f.originalFacsimile.credit||f.originalFacsimile.sourceUrl):f.originalNotice)||'',partialLabel(f)?partialLabel(f)+(f.translationScope?' · '+f.translationScope:''):'',modernText(f)?textForCopy(translationMarkup(f)):'No translation included',f.editionScopeNote||'',f.sourceUrl?'Original source: '+f.sourceUrl:''];if(modernText(f)){parts.push(languageName(language)+': '+(credit||'Published translation'));const source=t?.sourceUrl||f.translationSourceUrl;if(source)parts.push(source);parts.push(languageName(language)+' rights: '+(t?.license||f.translationLicense||'See the credited source for rights'));const licenseUrl=t?.licenseUrl||f.translationLicenseUrl;if(licenseUrl)parts.push(licenseUrl);if(t?.copyrightNotice)parts.push(t.copyrightNotice)}parts.push('Ancient-text dataset: CC BY-SA 4.0 except where separately licensed; public-domain sources retain that status.');if(f.translationReview){const r=f.translationReview;parts.push((r.basis==='source edition'?'Source edition: ':'Historical comparison: ')+[r.translator,r.edition,r.url].filter(Boolean).join(' · '));if(r.basis!=='paired text'&&r.basis!=='source edition')parts.push('Translation basis: '+r.basis);parts.push(...(f.translationNotes||[]))}if(f.originalLicense)parts.push('Original edition: '+f.originalLicense);if(f.originalLicenseUrl)parts.push(f.originalLicenseUrl);if(f.copyrightNotice)parts.push(f.copyrightNotice);return parts.filter(Boolean).join('\n\n')}
function partialLabel(f){return f.english&&f.partialTranslation?'PARTIAL ENGLISH':!f.english&&f.fallbackTranslation?.partial?'PARTIAL '+languageName(f.fallbackTranslation.language).toUpperCase():''}
function translationMarkup(f) {
 const t = !f.english && f.fallbackTranslation;
 const markup = t ? safeTextHtml(t.html, t.text) : textMarkup(f, 'english');
 return translationReadingMarkup(f, markup);
}
function lexicalNotes(f){const g=f.lexicalGloss;return g?`<p><strong>Historical English lexical gloss</strong></p><p><span lang="grc">${esc(g.dictionaryHeadword)}</span> — “${esc(g.englishGloss)}”. Cited form: <span lang="grc">${esc(g.quotedGreekForm)}</span>. ${esc(g.senseCitation)}</p>${g.notes.map(n=>`<p>${esc(n)}</p>`).join('')}<p>${esc(g.scope)}</p><p>${esc(g.sourceCredit)}. ${esc(g.sourceEdition)}. <a href="${esc(g.sourceUrl)}" target="_blank" rel="noopener noreferrer">Historical dictionary ↗</a>. ${esc(g.sourceLicense)}.</p>`:''}
function fallbackNotes(f){const t=f.fallbackTranslation;return t?`${(t.notes||[]).map(n=>`<p>${esc(n)}</p>`).join('')}<p>${languageName(t.language)}: ${esc(t.translator)} · ${esc(t.edition)} <a href="${esc(t.sourceUrl)}" target="_blank" rel="noopener noreferrer">${f.translationKind==='ai'?'Translation method':'Published translation'} ↗</a></p><p>${esc(t.license)}${t.licenseUrl?` · <a href="${esc(t.licenseUrl)}" target="_blank" rel="noopener noreferrer">Licence terms ↗</a>`:''}${t.copyrightNotice?' · '+esc(t.copyrightNotice):''}</p>`:''}
// These belong to the passage, independently of the selected translation.
function passageMarkup(selector) {
 return new Map($$('article > ' + selector).map(el => [el.closest('article').id, el.outerHTML]));
}
const papyrusParallels = passageMarkup('.papyrus-parallels');
const argumentFigures = passageMarkup('.argument-figure');
const chapterEvidence = new Map($$('article > .witness-evidence').map(note => [
 note.closest('article').id, {group: note.dataset.group, markup: note.outerHTML}
]));
function chapterCards(sections) {
 return sections.map(({key, label, members, intro}, index) => {
  const cards = members.map(fragmentCard).join('');
  if (key === 'main') return cards;
  const note = intro ? `<p class="reader-summary">${esc(intro)}</p>` : '';
  return `<details class="witness-section" data-group="${key}"${index ? '' : ' open'}><summary>${label} <span>(${members.length})</span></summary>${note}${cards}</details>`;
 }).join('');
}
function chapterAppendices(sections) {
 const links = sections.filter(section => section.key !== 'main').map(({label, members}) =>
  `<a href="#${esc(members[0].id)}">${label} (${members.length})</a>`
 );
 return links.length ? '<button class="appendices-toggle" aria-expanded="false" aria-controls="chapter-appendices">More in this chapter</button><nav class="chapter-appendices" id="chapter-appendices" aria-label="Chapter appendices">' + links.join('') + '</nav>' : '';
}
function contributorLinks(a) {
 if(!a.contributors)return '';
 const links=Object.entries(a.contributors).map(([name,id])=>`<a href="#${esc(id)}">${esc(name)}</a>`);
 if(a.dk===10)links.push('<a href="/read/thales/">Thales ↗</a>');
 return `<nav class="chapter-contributors" aria-label="${esc(a.name)}">${links.join('')}</nav>`;
}
function chapterExtentLinks(a) {
 if(a.dk===72)return '<a href="/read/the-seven-sages/#10-X-33">Anacharsis the Scythian ↗</a>';
 const poem = a.dk === 28 ? '<a class="poem-link" href="/read/parmenides/poem/">Read the surviving poem <span aria-hidden="true">→</span></a>' : '';
 const papyri = a.dk === 31 ? '<a class="poem-link" href="/read/empedocles/papyri/">Read the papyrus fragments <span aria-hidden="true">→</span></a>' : '';
 const extent = [22, 28, 31].includes(a.dk) ? `<a href="/coverage/#extent-${a.dk}">What survives</a>` : '';
 const lunar = a.dk === 22 ? '<a href="/read/heraclitus/#22-X-1">Lunar papyrus</a>' : '';
 return poem + papyri + extent + lunar;
}
function editionNotes(f) {
 const notes = [...(f.notes || []), ...(f.originalEditorialNotes || []), f.editorialNote,
  ...[f.translationNotes].flat(), f.authenticityNote];
 return [...new Set(notes.filter(note => note && note !== f.editionScopeNote))];
}
function relatedPassages(fragment) {
 const links=(fragment.crossReferences||[]).map(id=>{
  const target=state.byId.get(id)||state.related?.get(id);
  if(!target)return '';
  const author=authorFor(target.chapter);
  const title=(target.chapter===fragment.chapter?'':author.name+' · ')+passageReference(target);
  return `<a href="${esc(routeFor(author,target.id))}">${esc(title)}</a>`;
 }).filter(Boolean);
 return links.length?`<p>Related passages: ${links.join(' · ')}</p>`:'';
}
function fragmentCard(base){const f=readingFor(base);const saved=state.bookmarks.has(f.id);const isOriginal=!modernText(f);const fallback=!f.english&&f.fallbackTranslation;const lang=(f.originalLanguage==='mixed'?'mul':f.originalLanguage)||(/^[^\u0370-\u03ff\u1f00-\u1fff]*$/.test(f.greek||'')?'la':'grc');const sourceCredit=f.englishCredit||'Published translation';const label=passageReference(f);const notes=editionNotes(f);return `<article class="fragment ${f.threadVoice?'thread-later':''} ${isOriginal?'no-translation':''}" id="${esc(f.id)}" data-fragment="${esc(f.id)}" data-translation="${esc(f.selectedTranslationId||'')}" aria-label="${esc(label)}"><div class="fragment-top"><a href="${fragmentLink(base)}" class="fragment-ref">${esc(label)}${partialLabel(f)?`<span class="tag">${partialLabel(f)}</span>`:''}${f.editionVariant?'<span class="tag">Textual variant</span>':''}${f.originalLabel?`<span class="tag">${esc(f.originalLabel)}</span>`:lang==='la'?'<span class="tag">Latin witness</span>':''}${f.authenticity==='reassigned'?'<span class="tag">Reassigned</span>':f.authenticity==='spurious'?'<span class="tag">Spurious</span>':f.authenticity==='doubtful'||f.status==='doubtful'?'<span class="tag">Doubtful</span>':''}</a><div class="fragment-edition">${translationControl(base)}<button class="icon ${saved?'saved':''}" data-action="save" data-id="${esc(f.id)}" aria-label="${saved?'Unsave':'Save'} ${esc(label)}" aria-pressed="${saved}" title="${saved?'Remove saved fragment':'Save fragment'}">${icons.bookmark}</button></div></div>${papyrusParallels.get(base.id) || ''}${chapterEvidence.get(base.id)?.markup || ''}${base.supplement?editionScope(f):''}${argumentFigures.get(base.id)||''}<div class="parallel-text"${partialLabel(f)?' data-excerpt':''}><div class="original-text" lang="${lang}">${originalMarkup(base)}</div><div class="translation-text" lang="${fallback?fallback.language:'en'}">${isOriginal?'<p class="unavailable-text">No modern-language translation is included for this entry.</p>':translationMarkup(f)}<span class="source-label" lang="en">${isDictionaryGloss(f)?'Lexical gloss · ':''}${isOriginal?'Original-language text':fallback?esc(shortCredit(fallback.translator,fallback.edition)):esc(f.translator?shortCredit(f.translator,f.translationEdition):sourceCredit)}</span>${base.supplement?'':editionScope(f)}</div></div><div class="fragment-details">${fullSourceContext(base,f)}${dielsInPrint(base)}${f.threadVoice?'':`<details class="transmission" data-transmission-id="${esc(f.id)}" data-transmission-option="${esc(f.selectedTranslationId||'')}"><summary>Ancient sources</summary><div class="transmission-content"><p>Opening the source record…</p></div></details>`}<details class="fragment-notes"><summary>${base.externalEnglishEditions?.length?'Notes & English sources':notes.length?'Notes & source':'Source & edition'}</summary>${externalEnglish(base)}${reviewMarkup(f)}${editionWitness(base,selectedTranslation(base))}${notes.map(n=>`<p>${esc(n)}</p>`).join('')}${isScopeDetail(f.translationScope)&&f.translationScope!==f.editionScopeNote&&!notes.includes(f.translationScope)?`<p><strong>Translation scope:</strong> ${esc(f.translationScope)}</p>`:''}${fallbackNotes(f)}${lexicalNotes(f)}<p>${f.sourceId==='forage'?'Greek text from Diels (1903), as transcribed by Forage.':esc(f.sourceDescription||'Hermann Diels, Die Fragmente der Vorsokratiker (1922). Digital edition: Open Greek and Latin, First1KGreek.')} <a href="${esc(f.sourceUrl)}" target="_blank" rel="noopener noreferrer">View original source ↗</a></p>${f.attributionCorrectionSourceUrl?`<p><a href="${esc(f.attributionCorrectionSourceUrl)}" target="_blank" rel="noopener noreferrer">DK attribution correction ↗</a></p>`:''}${relatedPassages(f)}${f.withheldCrossReferences?.length?`<p>Related entries awaiting translation: ${f.withheldCrossReferences.map(id=>`<a href="/coverage/#untranslated-${esc(id)}">${esc(id)}</a>`).join(' · ')}</p>`:''}${f.english&&f.translationSourceUrl?`<p>English: ${esc(f.translator)} · ${esc(f.translationEdition)} <a href="${esc(f.translationSourceUrl)}" target="_blank" rel="noopener noreferrer">${f.translationReview?'AI translation method':'Published translation'} ↗</a></p>`:""}${f.translationSources?.length?`<p>Additional translation sources: ${f.translationSources.map(s=>`<a href="${esc(s.url)}" target="_blank" rel="noopener noreferrer">${esc([s.translator,s.passage].filter(Boolean).join(' · ')||'Source')}</a>`).join(' · ')}</p>`:''}${f.translationSourceUrls?.length?`<p>Source pages: ${f.translationSourceUrls.map((u,i)=>`<a href="${esc(u)}" target="_blank" rel="noopener noreferrer">${i+1}</a>`).join(' · ')}</p>`:''}${f.sourceDossier&&(!f.translationIntermediary||f.sourceDossier.originalLanguage!==f.translationIntermediary.language)?`<details class="source-dossier"><summary>Additional original-language witness</summary>${f.sourceDossier.sourceDescription?`<p>${esc(f.sourceDossier.sourceDescription)}</p>`:""}${(f.sourceDossier.originalEditorialNotes||[]).map(n=>`<p>${esc(n)}</p>`).join("")}<div class="witness-text" lang="${esc(f.sourceDossier.originalLanguage||'grc')}">${textMarkup(f.sourceDossier,'greek')}</div><a href="${esc(f.sourceDossier.sourceUrl)}" target="_blank" rel="noopener noreferrer">Witness source ↗</a>${f.sourceDossier.originalLicense?`<p>${esc(f.sourceDossier.originalLicense)}${f.sourceDossier.originalLicenseUrl?` · <a href="${esc(f.sourceDossier.originalLicenseUrl)}" target="_blank" rel="noopener noreferrer">Licence terms ↗</a>`:""}</p>`:""}</details>`:''}${f.copyrightNotice?`<p>${esc(f.copyrightNotice)}</p>`:''}${f.originalLicense?`<p>Original edition: ${esc(f.originalLicense)}${f.originalLicenseUrl?` · <a href="${esc(f.originalLicenseUrl)}" target="_blank" rel="noopener noreferrer">Licence terms ↗</a>`:''}</p>`:''}${f.english&&f.translationLicense?`<p>English translation: ${esc(f.translationLicense)}${f.translationLicenseUrl?` · <a href="${esc(f.translationLicenseUrl)}" target="_blank" rel="noopener noreferrer">Licence terms ↗</a>`:''}</p>`:''}</details><div class="fragment-tools">${translationOptions(base).length>1?`<button class="compare-button" data-action="compare" data-id="${esc(f.id)}" aria-label="Compare translations of ${esc(label)}">Compare</button>`:''}<button class="icon" data-action="copy-text" data-id="${esc(f.id)}" aria-label="Copy text and citation for ${esc(label)}" title="Copy text and citation">${icons.copy}</button><button class="icon" data-action="copy-link" data-id="${esc(f.id)}" aria-label="Copy link to ${esc(label)}" title="Copy fragment link">${icons.link}</button></div></div></article>`}
function artworkFigure(a){const art=state.artworks.find(x=>x.chapter===a.dk);return art?chapterArtwork(art,'/attribution/#art-'+art.id):''}
function renderReader(a,id){
 state.observer?.disconnect();state.layoutObserver?.disconnect();state.currentAuthor=a;const exact=id&&state.byId.get(id);state.currentEdition=exact?.originalEdition?'original':getFragments(a.dk).length?'parallel':'original';
 const sections = chapterSections(state.currentEdition==='original' ? getOriginals(a.dk) : getFragments(a.dk), chapterEvidence);
 state.currentFragments = sections.flatMap(section => section.members);
 state.currentId=null;state.awaitingResume=!id&&!!savedPosition(a);const renderId=state.renderId=(state.renderId||0)+1;
 document.title=a.name+' · The Presocratic Reader';document.body.classList.remove('home-page','attribution-document');document.body.classList.add('reader-page');$('.progress')?.remove();$('.reading-position')?.remove();document.body.insertAdjacentHTML('beforeend','<div class="progress" aria-hidden="true"><span></span></div>');
 const n=state.currentFragments.length,b=briefs[a.dk]||[],art=artworkFigure(a);const choices=getFragments(a.dk).length&&getOriginals(a.dk).length?`<select class="edition-select" id="edition-select" aria-label="Text edition"><option value="parallel" ${state.currentEdition==='parallel'?'selected':''}>Reading collection</option><option value="original" ${state.currentEdition==='original'?'selected':''}>Diels 1922</option></select>`:'';
 $('#main').innerHTML=`<div class="reader-layout">${sidebar(a)}<div class="reader-body view-${state.prefs.view||'both'}"><section class="reader-intro ${art?'with-art':''}"><div class="reader-heading"><div class="reader-title-line"><h1>${esc(a.name)}</h1>${b[0]?`<span class="author-greek" lang="grc">${esc(b[0])}</span>`:''}<span class="eyebrow">DK ${a.dk}</span></div>${art&&b[2]?`<p class="reader-summary">${esc(b[2])}</p>`:''}${contributorLinks(a)}<div class="coverage-line">${chapterExtentLinks(a)}${choices}<a href="/sources/?chapter=${a.dk}">Ancient sources</a><button data-action="chapter-translations" aria-haspopup="dialog">Translations</button></div>${resumeLink(a,id)}${chapterAppendices(sections)}</div>${art}</section>${n?'<p class="dictionary-tip">Select a Greek or Latin word to look it up.</p>'+readerContent(a,sections):emptyAuthor(a)}</div></div>`;
 $('#site-footer').innerHTML=footer();applyPreferences();bindReader();
 const appendices=$('.appendices-toggle');
 if(appendices)appendices.onclick=()=>appendices.setAttribute('aria-expanded',appendices.getAttribute('aria-expanded')!=='true');
 if(n){const target=id&&state.currentFragments.find(f=>f.id===id)?id:null;document.fonts.ready.then(()=>{requestAnimationFrame(()=>{if(renderId!==state.renderId||state.currentAuthor?.dk!==a.dk)return;if(target){openLinkedPassage(target)}else window.scrollTo(0,0);observeFragments()})})}else{window.scrollTo(0,0);$('.reading-location').textContent=''}
}
// The thread borrows chapter passages by identity. Its later texts are indexed
// for navigation and saved items only, never as new DK chapters or search hits.
let laterRequest, laterLoaded=false;
function retiredReading(id){
 return laterLoaded && id.startsWith('one-') && !state.byId.has(id);
}
function loadLaterTexts(){
 return laterRequest??=readJson('/one-and-many/later.json').then(rows=>{
  for(const row of rows)state.byId.set(row.id,laterPassage(row));
  laterLoaded=true;
 }).catch(error=>{laterRequest=null;throw error});
}
function openThreadContents(){
 const index=$('.thread-index').cloneNode(true);
 $('summary',index).remove();
 let current;
 const positions=new Map(state.currentFragments.map((base,i)=>[base.id,i+1]));
 for(const link of $$('nav a',index)){
  const id=link.hash.slice(1);
  if(positions.get(id)<=positions.get(state.currentId))current=link;
  // A bare hash would carry the last query, language or witness into a new reading.
  link.href=fragmentLink(state.byId.get(id));
  link.dataset.closeDialog='';
 }
 current?.setAttribute('aria-current','location');
 openInfo('The One and the Many',`<div class="thread-toc">
  <input type="search" aria-label="Search The One and the Many" placeholder="Name, passage number or phrase">
  ${index.innerHTML}<div role="status"></div><nav hidden aria-label="Matching passages"></nav></div>`);
 const box=$('.thread-toc'), field=$('input',box), info=$('p',box), count=$('[role=status]',box);
 const [contents,results]=$$('nav',box);
 const items=state.currentFragments.map(base=>{
  const selected=selectedTranslation(base);
  const versions=[selected,...translationOptions(base).filter(o=>o.id!==selected.id)].map(option=>{
   const text=modernText(readingForOption(base,option));
   return {option,text,folded:searchText(text)};
  });
  const title=jumpLabel(base);
  return {base,title,versions,number:positions.get(base.id),original:searchText(base.greek),
   workRef:base.threadVoice?compact(passageReference(base)):null,
   labels:[title,base.sourceCitation,briefs[base.chapter]?.[0]].filter(Boolean).map(compact)};
 });
 const showCurrent=()=> $('[aria-current]',contents)?.scrollIntoView({block:'nearest'});
 field.oninput=()=>{
  const {q,exact}=wording(field.value), needle=searchText(q), key=compact(q);
  const number=!exact&&/^#?\d+$/.test(q)?Number(q.replace('#','')):null;
  const ref=!exact && (parseReference(q,state.authors,a=>briefs[a.dk]?.[0]) ||
   (/^[bβ]\s*\d+[a-z]?$/i.test(q) && {section:'B',number:key.slice(1)}));
  contents.hidden=info.hidden=!!needle;
  results.hidden=!needle;
  count.textContent='';
  results.replaceChildren();
  if(!needle){showCurrent();return}
  const matches=value=>{const hit=locate(value,needle);return hit&&(!exact||hit.whole)};
  for(const item of items){
   const {base,title,versions}=item;
   // “Parmenides 137c” is a Platonic citation as well as a possible DK shorthand.
   const byTitle=number!==null?item.number===number:ref?item.workRef===key||matchesReference(base,ref):
    !exact&&key&&item.labels.some(label=>label.includes(key));
   if(!byTitle&&(number!==null||ref))continue;
   const original=!byTitle&&matches(item.original);
   const hit=byTitle||original?versions[0]:versions.find(v=>matches(v.folded));
   if(!hit)continue;
   const link=document.createElement('a');
   link.dataset.closeDialog='';
   link.href=fragmentLink(base,hit.option,byTitle?{}:{show:original?'original':'translation',match:q});
   const sample=excerpt(original?base.greek:hit.text,byTitle?'':q,120);
   const lang=original?markupLanguage(base.originalLanguage):hit.option.language;
   const credit=original?({grc:'Greek',la:'Latin',mul:'Greek and Latin'}[lang]||'Original'):translationLabel(base,hit.option);
   link.innerHTML=`<span class="thread-range">${item.number}</span><span>${esc(title)}</span>
    <small lang="${esc(lang)}">${byTitle?esc(sample):highlight(sample,q)}</small>
    <span class="thread-credit">${esc(credit)}</span>`;
   results.append(link);
  }
  const n=results.childElementCount;
  count.textContent=n===1?'1 passage':n?n+' passages':'No matching passages';
  results.scrollTop=0;
 };
 box.onkeydown=e=>{
  if(e.isComposing||e.altKey||e.ctrlKey||e.metaKey||e.shiftKey)return;
  if(e.target===field&&e.key==='Enter'&&results.firstElementChild){
   e.preventDefault();results.firstElementChild.click();return;
  }
  const list=results.hidden?contents:results;
  const row=e.target.closest('a');
  const next=e.key==='ArrowDown'?(row?row.nextElementSibling:list.firstElementChild):
   e.key==='ArrowUp'&&row?(row.previousElementSibling||field):null;
  if(next){e.preventDefault();next.focus()}
 };
 // Leave the contents visible above a phone's on-screen keyboard until a tap.
 if(!matchMedia('(pointer:coarse)').matches)field.focus({preventScroll:true});
 showCurrent();
}

function threadRoute(){
 if(!state.authors.length)return;
 const cards=$$('.fragments article.fragment');
 const target=cards.find(card=>'#'+card.id===location.hash);
 if(!state.currentAuthor){
  const passages=cards.map(card=>state.byId.get(card.id));
  if(!passages.length||passages.some(f=>!f))return;
  state.currentAuthor={name:'The One and the Many',slug:'one-and-many'};
  state.currentFragments=passages;
  const saved=state.positions['one-and-many'];
  const resume=!location.hash&&passages.find((p,i)=>(i>0||paragraphLabel(saved))&&p.id===saved?.id);
  if(resume){
   const link=document.createElement('a');
   link.className='resume-reading';
   link.href=withParagraph(fragmentLink(resume,selectedTranslation(resume,saved.translation)),saved);
   link.textContent='Resume at '+voiceName(resume)+' · '+[passageReference(resume),paragraphLabel(saved)].filter(Boolean).join(' · ')+' →';
   $('.thread-intro').append(link);
   state.awaitingResume=true;
  }
  document.body.insertAdjacentHTML('beforeend','<div class="progress" aria-hidden="true"><span></span></div>');
  $('.fragments').insertAdjacentHTML('beforebegin',readerToolbar(state.currentAuthor));
  for(const f of passages)refreshFragment(f,false,false);
  $('.thread-index').hidden=true;
  refreshBookmarkButtons();
  applyPreferences();
  displayView(state.prefs.view);
  bindReader();
 }
 const renderId=state.renderId=(state.renderId||0)+1;
 if(target)applyLinkTranslation(target.id);
 document.fonts.ready.then(()=>requestAnimationFrame(()=>{
  if(renderId!==state.renderId)return;
  if(target)openLinkedPassage(target.id);
  else if(retiredReading(location.hash.slice(1))){
   history.replaceState(null,'',location.pathname);
   window.scrollTo(0,0);
   toast('This passage is no longer in The One and the Many.');
  }else if(!location.hash||location.hash==='#main')window.scrollTo(0,0);
  observeFragments();
 }));
}
function voiceName(f){
 if(f.chapter===44 && ['44-B-8','44-B-10','44-B-11','44-B-20'].includes(f.id))return 'Attributed to Philolaus';
 if(f.id==='58-B-1a')return 'Pythagorean Memoirs';
 return f.threadVoice||authorFor(f.chapter)?.name||'';
}
function jumpLabel(f){
 return threadPage?voiceName(f)+' · '+passageReference(f):passageReference(f);
}
// A supplement's full title belongs in the list. Keep the speaker and
// reference visible even on a narrow phone, far below the chapter title.
function shortReference(id){
 const parts=id.match(/^\d+-([BSX])-([\da-z-]+)$/i);
 if(!parts)return id.startsWith('ogl-')?'Diels 1922 · '+id.split('-').slice(2).join('-'):'';
 const [,section,number]=parts;
 if(section==='X')return 'X'+number;
 if(section==='S')return '§ '+number;
 return id==='31-B-77'||id==='31-B-78'?'B 77–78':'B '+number;
}
function showLocation(f,index,total){
 const label=$('.reading-location');
 if(!label||label.dataset.current===f.id)return;
 label.dataset.current=f.id;
 const name=f.speaker||voiceName(f);
 const reference=f.threadVoice?'':f.supplement||f.originalEdition?shortReference(f.id):passageReference(f);
 const heading=document.createElement('span');
 heading.textContent=name;
 label.replaceChildren(heading, [reference,(index+1)+' / '+total].filter(Boolean).join(' · '));
 const jump=$('#fragment-jump');
 jump.setAttribute('aria-description',name+' · '+(index+1)+' of '+total);
}
function modeControl(){
 if(threadPage)return `<button class="icon mobile-contents" data-action="chronology" aria-label="Contents in chronological order" title="Chronological contents" aria-haspopup="dialog" aria-controls="info-dialog"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 5h2m4 0h12M3 12h2m4 0h12M3 19h2m4 0h12"/></svg><span>Contents</span></button>`;
 return `<button class="icon mobile-contents" data-action="contents" aria-label="Open contents" aria-haspopup="dialog" aria-controls="contents-dialog">${icons.menu}</button>`;
}
function switchEdition(edition){
 const list=edition==='original'?getOriginals(state.currentAuthor.dk):getFragments(state.currentAuthor.dk);
 if(!list.length)return;
 const current=state.currentFragments.find(f=>'#'+f.id===location.hash)||state.byId.get(state.currentId);
 // The two editions have independent numbering. Use only explicit crosswalks.
 const ids=(edition==='original'?current?.originalIds:current?.canonicalIds)||[];
 const candidates=list.filter(f=>ids.includes(f.id));
 const exact=candidates.filter(f=>compact(f.greek)===compact(current.greek));
 const paired=exact.length===1?exact[0]:candidates.length===1?candidates[0]:null;
 location.href=routeFor(state.currentAuthor,(paired||list[0]).id);
}

function readerToolbar(a){const fs=state.currentFragments;return `<div class="reader-toolbar">${modeControl()}<div class="view-switch" role="group" aria-label="Reading language"><button data-view="both" aria-pressed="${state.prefs.view==='both'}"  aria-label="Side by side"><span class="desktop-label">Side by side</span><span class="mobile-label">Both</span></button><button data-view="greek" aria-pressed="${state.prefs.view==='greek'}">Original</button><button data-view="english" aria-pressed="${state.prefs.view==='english'}" >Translation</button></div><nav class="reading-position" aria-label="Passage navigation"><button data-action="previous-fragment" aria-label="Previous fragment" title="Previous fragment (K)">←</button><label class="jump-label"><span class="reading-location" aria-hidden="true"></span><select id="fragment-jump" aria-label="Jump to fragment"><option value="">Jump to…</option>${fs.map(f=>`<option value="${esc(f.id)}">${esc(jumpLabel(f))}</option>`).join('')}</select></label><button data-action="next-fragment" aria-label="Next fragment" title="Next fragment (J)">→</button></nav><div class="reading-options"><div class="type-tools"><div class="font-buttons"><button data-action="smaller" aria-label="Decrease text size" title="Smaller type">A−</button><button data-action="larger" aria-label="Increase text size" title="Larger type">A+</button></div><button class="icon focus-toggle" data-action="focus" aria-label="Toggle focused reading" aria-pressed="${!!state.prefs.focus}" title="Focused reading">${icons.focus}</button></div><details class="reader-tools-menu"><summary aria-label="Reading tools" title="Reading tools">•••</summary><div class="reader-tools-panel">${chapterLanguageMenu(fs)}${a.sourceLabel?.startsWith('Freeman,')?`<a href="${esc(a.sourceUrl)}" rel="external">Freeman’s English chapter ↗</a>`:''}${threadPage?'<button data-action="chronology">Contents</button>':'<button data-action="coverage">Editions &amp; coverage</button>'}${chapterFigureControl(fs)}${threadPage?'<a href="/catalogue/">All thinkers</a>':'<a data-thread-entry href="/one-and-many/">The One and the Many</a>'}<a href="/find/">Find a saying</a><a href="/concordance/">Greek concordance</a><button data-action="dictionary">Greek dictionary</button><button data-action="study" data-study-toggle aria-pressed="false">Study Greek</button><button data-action="word-list" aria-haspopup="dialog">Passage vocabulary</button>${threadPage?'<button data-vocabulary data-action="saved-words" aria-haspopup="dialog" hidden></button>':''}<button data-action="print">Print / save PDF</button><button data-action="help">Reading guide</button><button data-action="reader-top">Back to the top</button></div></details></div></div><div class="column-heads"><span>${state.currentEdition==='original'?'Original text · Diels 1922':'Original text'}</span><span>Translation</span></div>`}
function readerContent(a,sections){return `${readerToolbar(a)}<div class="fragments">${chapterCards(sections)}</div>${readerEnd(a)}`}
function emptyAuthor(a){const audit=auditFor(a.dk),hasExpected=(audit?.expectedCount||0)>0;return `<section class="empty-state"><div class="eyebrow">DK ${a.dk} · ${hasExpected?'COVERAGE NOTE':'TESTIMONIA & TRADITION'}</div><h2>${hasExpected?'A text still to be checked':'No B fragments in this chapter'}</h2><p>${hasExpected?'This chapter has entries in the B inventory that still require a checked source text. The coverage audit lists them.':'Diels–Kranz records no B fragments in this chapter. The ancient testimonia belong to section A, which is not yet included in this reader.'}</p><a class="text-link" href="/coverage/">Read the coverage audit ↗</a><a class="text-link" href="${esc(a.sourceUrl)}" target="_blank" rel="noopener noreferrer">Open the reference chapter ↗</a><div><a class="inline-cta" href="${routeFor(authorFor(22))}">Read Heraclitus <span>→</span></a></div></section>${readerEnd(a)}`}
function readerEnd(a){const active=listedThinkers();let before=active.filter(x=>x.dk<a.dk).at(-1),after=active.find(x=>x.dk>a.dk);return `<nav class="reader-end" aria-label="Continue reading"><div>${before?`<small>PREVIOUS THINKER</small><a href="${routeFor(before)}">← ${esc(before.name)}</a>`:'<a href="/catalogue/">← The collection</a>'}</div><div class="next-author">${after?`<small>NEXT THINKER</small><a href="${routeFor(after)}">${esc(after.name)} →</a>`:'<small>THE COLLECTION</small><a href="/catalogue/">Back to the index →</a>'}</div></nav>`}
function toggleContents(){const dialog=$('#contents-dialog');if(!dialog)return;if(dialog.open){dialog.close();return}dialog.showModal();$('.sidebar-search')?.focus();const selected=$('.sidebar-author.active');if(selected)$('.reader-sidebar').scrollTop=Math.max(0,selected.offsetTop-150)}
// Use one set of controls in both layouts so the selected view and size
// survive rotation. On phones the jump selector lives between the arrows.
const compactReader=matchMedia('(max-width: 860px)');
function placeTypeTools(){
 const tools=$('.type-tools'), menu=$('.reader-tools-menu');
 if(!tools||!menu)return;
 if(compactReader.matches)menu.querySelector('.reader-tools-panel').prepend(tools);
 else menu.before(tools);
}
compactReader.addEventListener('change',placeTypeTools);
function bindReader(){
 $$('.fragment').forEach(pairParagraphs);
 placeTypeTools();
 const menu=$('.reader-tools-menu');
 menu?.addEventListener('toggle',()=>{
  if(!menu.open)return;
  paragraphTools(menu);
  const panel=menu.querySelector('.reader-tools-panel');
  panel.scrollTop=0;
  // A chapter heading can push the menu below the fold on a short screen.
  const space=innerHeight-panel.getBoundingClientRect().top-16;
  if(space<panel.scrollHeight){
   const top=$('.reader-toolbar').getBoundingClientRect().top;
   const sticky=parseFloat(getComputedStyle($('.reader-toolbar')).top)||0;
   if(top>sticky)window.scrollBy({top:top-sticky,behavior:'instant'});
  }
 });

 bindChapterArt();
 for (const section of $$('.witness-section')) section.addEventListener('toggle', observeFragments);
 const drawer=$('#contents-dialog');drawer?.addEventListener('click',e=>{if(e.target===drawer){const r=drawer.getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)drawer.close()}});
 const contributors=new Map(state.authors.filter(a=>a.contributors).map(a=>[a.dk,a]));
 $('.sidebar-search')?.addEventListener('input',e=>{
  const q=norm(e.target.value).trim();
  for(const link of $$('.sidebar-author')){
   link.hidden=!link.dataset.authorName.includes(q);
   const chapter=contributors.get(Number(link.dataset.chapter));
   if(!chapter)continue;
   const speaker=contributorMatch(chapter,q,norm);
   link.hash=speaker ? chapter.contributors[speaker] : '';
   link.querySelector('span').textContent=speaker||chapter.name;
   link.querySelector('.small-count').hidden=!!speaker;
  }
 });
 $('#fragment-jump')?.addEventListener('change',e=>{if(e.target.value)jumpTo(e.target.value,true,true)});$('#edition-select')?.addEventListener('change',e=>switchEdition(e.target.value));const selected=$('.sidebar-author.active');if(selected&&selected.offsetTop>400)$('.reader-sidebar').scrollTop=selected.offsetTop-200;const toolbar=$('.reader-toolbar'),header=$('.masthead');const updateOffset=()=>document.documentElement.style.setProperty('--reader-offset',readingTop()+'px');updateOffset();state.layoutObserver=new ResizeObserver(updateOffset);for(const element of [header,toolbar])if(element)state.layoutObserver.observe(element);}

function readingTop(){const header=$('.masthead'),toolbar=$('.reader-toolbar');const fixed=header&&['fixed','sticky'].includes(getComputedStyle(header).position);return Math.min(Math.max(0,innerHeight-80),(fixed?header.getBoundingClientRect().height:0)+(toolbar?.getBoundingClientRect().height||0)+12)}
// The introductory attribution belongs to the first passage in its section.
// The jump target and the scroll tracker must agree about where it starts.
function passageStart(el){
 return el.previousElementSibling?.classList.contains('reader-summary')
  ? el.closest('.witness-section') || el : el;
}
function observeFragments(){
 state.observer?.disconnect();const elements=$$('.fragment').filter(el=>!el.closest('.witness-section:not([open])'));if(!elements.length)return;let frame=0;
 const update=()=>{
  frame=0;
  if(state.printing||!state.currentAuthor||!elements.length)return;
  const line=readingTop();
  // A short final section can reach the foot of the page before the
  // requested passage reaches the toolbar. Keep the explicit selection.
  if(scrollY+innerHeight>=document.documentElement.scrollHeight-1){
   const target=document.getElementById(state.currentId);
   if(target?.classList.contains('target') && elements.includes(target) && target.getBoundingClientRect().top>=line-1){
    setReadingPosition(target.dataset.fragment);
    return;
   }
  }
  let low=0,high=elements.length;
  while(low<high){
   const mid=(low+high)>>1;
   if(passageStart(elements[mid]).getBoundingClientRect().top<=line+1)low=mid+1;
   else high=mid;
  }
  const element=elements[Math.max(0,low-1)];
  setReadingPosition(element.dataset.fragment,element.getBoundingClientRect().top<innerHeight*.8);
 };
 const schedule=()=>{if(!frame)frame=requestAnimationFrame(update)};
 window.addEventListener('scroll',schedule,{passive:true});window.addEventListener('resize',schedule);
 state.observer={disconnect(){window.removeEventListener('scroll',schedule);window.removeEventListener('resize',schedule);cancelAnimationFrame(frame)}};update();
}
function setReadingPosition(id,remember=true){
 const f=state.byId.get(id);if(!f||!state.currentAuthor)return;const i=state.currentFragments.findIndex(x=>x.id===id),n=state.currentFragments.length;if(i<0||!n)return;
 state.currentId=id;
 const bar=$('.progress span');if(bar)bar.style.width=((i+1)/n*100)+'%';
 showLocation(f,i,n);
 if(state.thread?.length){
  const entry=$('[data-thread-entry]');
  if(entry){
   const key=state.thread.includes(id)?id:state.thread[0];
   // A shared edition can differ from both the default and the saved preference.
   const edition=key===id?selectedTranslation(f)?.id:null;
   const href='/one-and-many/'+(edition?'?translation='+encodeURIComponent(edition):'')+'#'+key;
   if(entry.getAttribute('href')!==href)entry.setAttribute('href',href);
  }
 }
 const previous=$('[data-action=previous-fragment]'),next=$('[data-action=next-fragment]');if(previous)previous.disabled=i===0;if(next)next.disabled=i===n-1;
 const jump=$('#fragment-jump');if(jump)jump.value=id;
 const spot=remember&&paragraphAt(document.getElementById(id),readingTop());
 const paragraph=spot&&(spot.paragraph>1||spot.side==='translation')?spot.paragraph:undefined;
 const side=paragraph?spot.side:undefined;
 if(state.awaitingResume&&(i>0||paragraph))state.awaitingResume=false;
 if(!remember||state.awaitingResume)return;
 const chapter = state.currentAuthor;
 const translation = selectedTranslation(f)?.id;
 const previousPosition = state.positions[chapter.slug];
 if (previousPosition?.id !== id || previousPosition.translation !== translation ||
     previousPosition.paragraph !== paragraph || previousPosition.side !== side) {
  // Another tab may have advanced in a different chapter since this one loaded.
  state.positions = {...readStore('positions',{}), [chapter.slug]:{id, translation, paragraph, side}};
  writeStore('positions',state.positions);
 }
 if(threadPage)return;
 if (state.lastSavedId !== id || state.lastSavedEdition !== translation ||
     state.lastParagraph !== paragraph || state.lastSide !== side) {
  writeStore('last',{chapter:chapter.dk, id, translation, speaker:f.speaker, paragraph, side});
  state.lastParagraph = paragraph;
  state.lastSide = side;
  state.lastSavedId = id;
  state.lastSavedEdition = translation;
 }
}
function jumpTo(id,update=true,focusPassage=false){
 clearMatch();
 const el=document.getElementById(id);if(!el)return;
 const section=el.closest('.witness-section');if(section)section.open=true;
 state.awaitingResume=false;
 $$('.fragment.target').forEach(x=>x.classList.remove('target'));
 el.classList.add('target');
 if(focusPassage){el.tabIndex=-1;el.focus({preventScroll:true})}
 passageStart(el).scrollIntoView({behavior:'instant',block:'start'});
 setReadingPosition(id);
 if(update){
  const href=fragmentLink(state.byId.get(id));
  if(new URL(href,location.href).href!==location.href)history.pushState(null,'',href);
 }
}
function stepFragment(direction,moveFocus=false){
 const i=state.currentFragments.findIndex(f=>f.id===state.currentId),next=i+direction;
 if(next<0||next>=state.currentFragments.length)return;
 const atBoundary=next===0||next===state.currentFragments.length-1;
 jumpTo(state.currentFragments[next].id,true,moveFocus||atBoundary);
}
function capturePlace(id){
 const el=id&&document.getElementById(id);
 if(!el)return;
 const line=readingTop(), spot=paragraphAt(el,line);
 return {id,top:el.getBoundingClientRect().top,spot,
  fraction:spot?Math.max(0,Math.min(1,(line-spot.top)/(spot.bottom-spot.top))):0};
}
function restorePlace(place){
 const el=place&&document.getElementById(place.id);
 if(!el)return;
 const {spot,fraction}=place;
 const target=spot&&paragraphTarget(el,spot.paragraph,spot.side);
 const rect=(target||el).getBoundingClientRect();
 const top=target?rect.top+rect.height*fraction-readingTop():rect.top-place.top;
 window.scrollBy({top,behavior:'instant'});
}
function preserveReadingLayout(change){
 const place=capturePlace(state.currentId);
 state.observer?.disconnect();
 change();
 restorePlace(place);
 requestAnimationFrame(()=>observeFragments());
}

function paragraphTools(menu){
 menu.querySelector('.paragraph-tools')?.remove();
 const article=document.getElementById(state.currentId);
 const pair=article?.querySelector(':scope > [data-pairs]');
 if(!pair)return;
 const base=state.byId.get(article.id),spot=paragraphAt(article,readingTop());
 const row=spot?.paragraph||1;
 const side=spot?.side||($('.view-english')?'translation':'original');
 const tools=document.createElement('div');
 tools.className='paragraph-tools';
 tools.innerHTML='<label>Jump to paragraph<select></select></label><button type="button">Copy link to paragraph '+row+'</button>';
 const select=$('select',tools);
 for(let i=1;i<=Number(pair.dataset.pairs);i++){
  const text=paragraphTarget(article,i,side).textContent.trim().replace(/\s+/gu,' ');
  select.add(new Option(i+' · '+text.slice(0,50)+(text.length>50?'…':''),i,false,i===row));
 }
 const href=n=>withParagraph(fragmentLink(base),{paragraph:n,side});
 select.onchange=()=>{
  const n=Number(select.value);
  closeReadingTools(menu,true);
  history.pushState(null,'',href(n));
  openLinkedPassage(article.id);
  const target=paragraphTarget(article,n,side);
  if(target){target.tabIndex=-1;target.focus({preventScroll:true})}
 };
 $('button',tools).onclick=()=>{
  closeReadingTools(menu,true);
  copy(location.origin+href(row),'Paragraph link copied');
 };
 $('.reader-tools-panel',menu).prepend(tools);
}
function displayView(view){
 const body=$('.reader-body');
 if(body){body.classList.remove('view-both','view-greek','view-english');body.classList.add('view-'+view)}
 $$('[data-view]').forEach(button=>button.setAttribute('aria-pressed',String(button.dataset.view===view)));
}
function setView(view){
 if(!['both','greek','english'].includes(view))return;
 preserveReadingLayout(()=>{
  displayView(view);state.prefs.view=view;savePrefs();
  const url=new URL(location.href);
  if(url.searchParams.has('show')){
   clearMatch();
   for(const key of ['show','word','match'])url.searchParams.delete(key);
   history.replaceState(history.state,'',url);
  }
 });
}
// Print the selected texts with their inline editorial and source notes. Only
// disclosures opened here are restored afterwards, including when printing is
// cancelled. These hooks also apply to the browser's own Print command.
let printDisclosures=null;
function preparePrint(){
 if(printDisclosures!==null)return;
 state.printing=true;
 printDisclosures=$$('.reader-body .fragment-notes:not([open]), .reader-body .fragment-notes details:not([open])');
 for(const detail of printDisclosures)detail.open=true;
}
function finishPrint(){
 if(printDisclosures===null)return;
 for(const detail of printDisclosures)if(detail.isConnected)detail.open=false;
 printDisclosures=null;
 state.printing=false;
}
function openInfo(title,html){
 const dialog=$('#info-dialog'),content=$('#info-content');
 $$('dialog[open]').forEach(other=>{if(other!==dialog)other.close()});
 if(dialog.open&&content.contains(document.activeElement))dialog.querySelector('.dialog-top button').focus({preventScroll:true});
 dialog.classList.remove('comparison-dialog');
 $('#info-title').textContent=title;
 content.innerHTML=html;
 if(!dialog.open)dialog.showModal();
 dialog.scrollTop=0;
}
function chapterFigureControl(fragments){
 return fragments.some(f=>argumentFigures.has(f.id))
  ? '<button data-action="chapter-figures">Figures</button>'
  : '<a href="/attribution/#mathematical-figures">All figures</a>';
}
function showChapterFigures(){
 const links=[];
 for(const passage of state.currentFragments){
  if(!argumentFigures.has(passage.id))continue;
  const figure=document.getElementById(passage.id)?.querySelector('.argument-figure');
  if(!figure)continue;
  const title=figure.querySelector('strong').textContent;
  const src=figure.querySelector('img').getAttribute('src');
  links.push('<a class="figure-entry" data-close-dialog href="'+esc(fragmentLink(passage))+'">'+
    '<img src="'+esc(src)+'" alt="" width="90" height="70">'+
    '<span>'+esc(title)+'<small>'+esc(passageReference(passage))+'</small></span></a>');
 }
 openInfo(state.currentAuthor.name+' · Figures','<nav class="chapter-figures" aria-label="Illustrated passages">'+
   links.join('')+'</nav><a class="all-figures" href="/attribution/#mathematical-figures">Browse all figures</a>');
}
function enlargeFigure(link, refocus=false){
 const figure=link.closest('figure');
 const caption=figure.querySelector('figcaption').cloneNode(true);
 const heading=caption.querySelector('strong');
 const title=heading.textContent;
 heading.remove();
 // When two editions draw the same proof, credit only the selected scan here.
 const scans=Array.from(figure.querySelectorAll('.figure-zoom'));
 const index=scans.indexOf(link);
 caption.querySelectorAll('.figure-sources a').forEach((a,i)=>{if(i!==index)a.remove()});
 const full=document.createElement('a');
 full.href=link.href;
 full.title='Open full-size scan';
 full.target='_blank';
 full.rel='noopener noreferrer';
 const img=link.querySelector('img').cloneNode();
 img.loading='eager';
 full.append(img);
 openInfo(title,'<figure class="enlarged-figure">'+full.outerHTML+caption.outerHTML+'</figure>');
 if(scans.length>1){
  const nav=document.createElement('div');
  nav.className='figure-switch';
  nav.setAttribute('role','group');
  nav.setAttribute('aria-label','Illustrations for this passage');
  scans.forEach((scan,i)=>{
   const button=document.createElement('button');
   button.type='button';
   button.setAttribute('aria-pressed',String(i===index));
   button.textContent='Figure '+(i+1);
   if(i!==index)button.addEventListener('click',()=>enlargeFigure(scan,true));
   nav.append(button);
  });
  $('#info-content .enlarged-figure').before(nav);
  if(refocus)nav.children[index].focus({preventScroll:true});
 }
}
function comparisonPanel(base,side){
 const option=selectedTranslation(base,state.comparison[side]),reading=readingForOption(base,option);
 const options=translationOptions(base),sameLanguage=options.every(t=>t.language===option.language);
 const labels=editionLabels(base,options).map(label=>sameLanguage?label.replace(/^[^—]+ — /,''):label);
 const label=side==='left'?'First edition':'Second edition';
 return `<section class="comparison-panel"><label>${label}<select data-comparison-side="${side}" aria-label="${label}">${options.map((t,i)=>`<option value="${esc(t.id)}" ${option.id===t.id?'selected':''}>${esc(labels[i])}</option>`).join('')}</select></label><div class="comparison-translation"><p class="eyebrow">${esc(languageName(option.language))}${reading.translationReview?' · AI translation':''}</p><div class="translation-text" lang="${esc(option.language)}">${translationMarkup(reading)}</div></div>${editionScope(reading)}<p class="comparison-credit">${esc(translationLabel(base,option,true))}${partialLabel(reading)?'<br>'+esc(reading.translationScope||partialLabel(reading)):''}</p><div class="comparison-actions"><a class="text-link" href="${esc(fragmentLink(base,option,{show:'translation',witness:true}))}" data-translation-id="${esc(option.id)}" data-fragment-id="${esc(base.id)}" data-close-dialog>Open edition &amp; sources →</a><button class="text-link" data-comparison-copy="${side}">Copy text &amp; citation</button></div></section>`;
}
function renderComparison(focusSide){
 const base=state.byId.get(state.comparison?.id);if(!base)return;
 if(focusSide){
  const selector='[data-comparison-side="'+focusSide+'"]';
  const panel=$(selector)?.closest('.comparison-panel');
  if(panel){
   panel.outerHTML=comparisonPanel(base,focusSide);
   $(selector)?.focus({preventScroll:true});
   return;
  }
 }
 const language=markupLanguage(base.originalLanguage) || 'grc';
 const original=originalMarkup(base);
 $('#info-content').innerHTML='<details class="comparison-original" data-passage-id="'+esc(base.id)+'"><summary>View original</summary><div class="original-text" lang="'+esc(language)+'">'+original+'</div></details><div class="comparison-grid">'+comparisonPanel(base,'left')+comparisonPanel(base,'right')+'</div>';
}
function openComparison(base){
 const options=translationOptions(base);if(options.length<2)return;
 const left=selectedTranslation(base),right=options.find(t=>t.id!==left.id);
 state.comparison={id:base.id,left:left.id,right:right.id};
 openInfo(voiceName(base)+' · '+passageReference(base),'');$('#info-dialog').classList.add('comparison-dialog');renderComparison();
}

function about(){openInfo('About the reader',`<p>Original texts in Diels–Kranz order, with historical translations in six languages. AI translations are labelled and available only in English. Each passage credits its sources.</p><p><a href="/coverage/" data-close-dialog>Corpus coverage</a> · <a href="/attribution/" data-close-dialog>Texts &amp; licences</a></p>`)}
function sources(){location.assign('/attribution/')}

function coverage(){
 const a=state.currentAuthor;
 if(!a){location.assign('/coverage/');return}
 const c=auditFor(a.dk), originals=getOriginals(a.dk).length;
 const extra = getFragments(a.dk).filter(f => f.supplement).length;
 if(c?.expectedCount===0&&extra){
  openInfo(a.name+' · Coverage',`<p>DK ${a.dk} has no numbered B section. The reader includes ${extra} separately numbered passages with English translations.</p><p><a href="/sources/?chapter=${a.dk}">Ancient sources</a> · <a href="/coverage/#chapter-${a.dk}">Full inventory</a></p>`);
  return;
 }
 openInfo(a.name+' · Coverage',`<p>DK ${a.dk} · ${c?`${c.includedCount} of ${c.expectedCount} references included. ${c.includedCount} have English translations.`:`${getFragments(a.dk).length} reading passages.`}</p>${extra ? `<p>${extra} additional ${extra===1?'passage':'passages'} outside the DK fragment numbering.</p>` : ''}${(c?.excludedIds?.length||c?.excludedSourceIds?.length)?`<p><a href="/coverage/#non-fragments-${a.dk}">References outside the reader</a></p>`:''}${c?.withheldIds.length?`<p><a href="/coverage/#gaps-${a.dk}" data-close-dialog>View ${c.withheldIds.length} omitted reference${c.withheldIds.length===1?'':'s'}</a></p>`:''}${originals?`<p>Diels 1922 supplies ${originals} overlapping source passage${originals===1?'':'s'} with its own numbering.</p>`:''}<p>${a.sourceLabel?.startsWith('Freeman,')?`<a href="${esc(a.sourceUrl)}" rel="external">Freeman’s English chapter ↗</a>`:''}</p><p><a href="/attribution/#editions" data-close-dialog>Text editions</a> · <a href="/coverage/" data-close-dialog>Full inventory</a></p>`);
}
function renderCoverage(){
 if(!$('#coverage-content')){location.assign('/coverage/');return}
 state.currentAuthor=null;state.currentFragments=[];state.observer?.disconnect();state.layoutObserver?.disconnect();document.body.classList.remove('reader-page','focus-mode','home-page','attribution-document');$('.progress')?.remove();$('.reading-position')?.remove();document.title='Corpus coverage · The Presocratic Reader';$('#site-footer').innerHTML=footer();applyPreferences();
 let id;try{id=decodeURIComponent(location.hash.slice(1))}catch{}
 const target=id&&document.getElementById(id);if(target){const detail=target.closest('details');if(detail)detail.open=true;requestAnimationFrame(()=>target.scrollIntoView({block:'start'}))}
}
function help(){openInfo('Reading guide',`
 <p><strong>DK 22 B 50</strong> means chapter 22 (Heraclitus), section B, fragment 50. Chapters 89–90 use section numbers, such as DK 90 §5. <strong>X</strong> marks an additional quotation or attributed saying. Search by thinker and number, e.g. <strong>Thales X1</strong>.</p>
 <p><a href="/one-and-many/" data-close-dialog>The One and the Many</a> follows one question across the centuries. Search its contents by name, reference or wording in any edition. Linked names lead back to the full chapters.</p>
 <h3>Read and compare</h3><p>Choose an edition beside the passage. In <strong>Reading tools</strong>, select a language, Hermann Diels or AI English for the chapter. Passages without that option keep their current translation. <strong>Compare</strong> shows two translations of the same original. <strong>Ancient sources</strong> identifies its witnesses. <strong>Notes &amp; source</strong> gives translation credits and AI review records.</p>
 <h3>Find a passage</h3><p>Try <strong>22 B1–B3</strong> or put a word in quotes for whole-word matches. In the <a href="/concordance/" data-close-dialog>Greek concordance</a>, choose <strong>In context</strong> to filter by the AI reading of each occurrence. <a href="/find/" data-close-dialog>Find a saying</a> matches an English paraphrase.</p>
 <h3>Look up a word</h3><p>Select a Greek or Latin word. Logeion compares dictionaries and Morpho analyses the selected form. Both open in a new tab. Greek words also show LSJ senses here.</p><p>Tab to the original, move with ← or → and press Enter.</p>
 <h3>Study Greek</h3><p>Drag across a phrase, or choose <strong>Study Greek</strong> and tap individual words. Follow underlined Greek in an AI note to inspect a related word. Use the back arrow to return. Practice skips readings marked <strong>Uncertain text</strong>. <a href="/attribution/#dictionary" data-close-dialog>How readings are chosen</a></p>
 <p>Open <strong>Passage vocabulary</strong> in Reading tools. Pick individual words or use <strong>Quick study</strong> for up to ten. In <strong>Practice</strong>, try <strong>Fill the gap</strong> to supply the missing Greek word.</p>
 <p><strong>Saved words</strong> keeps each occurrence and its review date in this browser. Practise due words or export cards with a clear contextual reading to Anki.</p>
 <h3>Keep a passage</h3><p>Bookmarks keep the selected edition in this browser. Search <strong>Saved fragments</strong> and download the matching texts with citations. In long parallel readings, <strong>Reading tools</strong> lets you jump to a paragraph or copy its link.</p>
 <label><input id="single-key-shortcuts" type="checkbox" ${state.prefs.singleKeyShortcuts?'checked':''}> Enable single-key shortcuts (/, J, K)</label>
 <table class="source-table"><tr><th>Shortcut</th><th>Action</th></tr><tr><td>/ or Ctrl/⌘ K</td><td>Search</td></tr><tr><td>J / K</td><td>Next / previous fragment</td></tr><tr><td>Esc</td><td>Close dialog</td></tr></table>`)}
async function openBookmarks(){
 state.bookmarks=storedBookmarks(state.byId);
 if([...state.bookmarks].some(id=>id.startsWith('one-')&&!state.byId.has(id))){
  try{await loadLaterTexts()}catch{toast('Some saved passages could not load. Reopen Saved fragments to try again.')}
 }
 if((state.ready&&!state.originalsUnavailable)||[...state.bookmarks].every(id=>state.byId.has(id))){bookmarks();return}
 openInfo('Saved fragments','<p>Loading saved fragments…</p>');
 await loadCollection();
 if($('#info-dialog').open&&$('#info-title').textContent==='Saved fragments'){
  if(state.ready)bookmarks();else $('#info-content').innerHTML='<p>Saved fragments could not load.</p><button class="text-link" data-action="reload">Reload</button>';
 }
}
function bookmarks(){
 const items=[...state.bookmarks].map(id=>state.byId.get(id)).filter(Boolean);
 const retired=[...state.bookmarks].filter(retiredReading);
 const unavailable=items.length+retired.length<state.bookmarks.size;
 const archived=retired.map(id=>{
  const label=esc(id.slice(4).replaceAll('-',' '));
  return `<div class="bookmark-item"><span>The One and the Many · ${label}<small>No longer in the selection</small></span><button class="icon saved" data-action="save" data-id="${esc(id)}" aria-label="Remove ${label} from saved fragments">${icons.bookmark}</button></div>`;
 }).join('');
 const notice=unavailable?'<p role="status">Some saved source passages could not load.</p><button class="text-link" data-action="bookmarks">Try again</button>':'';
 const editions={...readStore('translations',{}),...readStore('bookmarkEditions',{})};
 const entries=items.map(base=>{
  const option=selectedTranslation(base,editions[base.id]);
  const f=readingForOption(base,option);
  const title=voiceName(f)+' · '+passageReference(f);
  const credit=option?translationLabel(base,option):'Original';
  const author=authorFor(f.chapter);
  const names=author&&f.speaker?contributorNames(author,f.speaker):[];
  const labels=[title,...names,shortReference(f.id),briefs[f.chapter]?.[0],credit].filter(Boolean).join(' ');
  const translation=modernText(f)||'', original=f.greek||'';
  return {base,option,title,credit,translation,original,
   index:searchText([labels,compact(passageReference(f)),compact(f.id),translation,original].join(' '))};
 });
 const query=$('#bookmark-search')?.value||'';
 const tools=entries.length?`<div class="bookmark-tools">
  <input id="bookmark-search" type="search" aria-label="Search saved fragments" placeholder="Word, thinker or reference" maxlength="160" autocomplete="off">
  <div><span role="status"></span><button class="text-link" type="button" data-download-readings>Download texts &amp; citations</button></div>
 </div><div class="bookmark-list"></div>`:'';
 const empty='<div class="empty-state" style="padding:30px 0"><h3>No saved fragments</h3><p>Bookmark a fragment to keep it here after you close the tab.</p></div>';
 openInfo('Saved fragments',notice+(tools+archived||(!unavailable?empty:'')));
 if(!entries.length)return;
 const field=$('#bookmark-search'),list=$('.bookmark-list'),status=$('.bookmark-tools [role=status]');
 const download=$('[data-download-readings]');
 let matches;
 function filter(){
  const q=field.value.trim(),needle=searchText(q),terms=needle.split(' ');
  const reference=parseReference(q,state.authors,a=>briefs[a.dk]?.[0]);
  matches=entries.filter(item=>reference&&!item.base.originalEdition
   ?matchesReference(item.base,reference):terms.every(term=>item.index.includes(term)));
  status.textContent=matches.length+(needle?' of '+entries.length:entries.length===1?' passage':' passages');
  download.disabled=!matches.length||download.hasAttribute('aria-busy');
  list.innerHTML=matches.map(({base,option,title,credit,translation,original})=>{
   const hit=!reference&&needle&&[q,...terms].find(term=>searchText(translation).includes(searchText(term))||searchText(original).includes(searchText(term)));
   const translated=translation&&(!hit||searchText(translation).includes(searchText(hit)));
   const text=translated?translation:original;
   const lang=translated?option?.language:markupLanguage(base.originalLanguage)||'grc';
   const preview=excerpt(text,hit||'',125);
   const href=fragmentLink(base,option,{show:translated?'translation':'original',match:hit||''});
   return `<div class="bookmark-item"><a data-close-dialog href="${esc(href)}">${esc(title)}<span>${esc(credit)}</span><small lang="${esc(lang)}" dir="auto">${hit?highlight(preview,hit):esc(preview)}</small></a><button class="icon saved" data-action="save" data-id="${esc(base.id)}" aria-label="Remove ${esc(title)} from saved fragments">${icons.bookmark}</button></div>`;
  }).join('')||'<p class="muted">No saved fragments match.</p>';
 }
 field.value=query;
 field.oninput=filter;
 field.onkeydown=e=>{
  if(e.key==='Enter'&&!e.isComposing&&matches.length===1)list.querySelector('a').click();
 };
 download.onclick=async()=>{
  download.disabled=true;download.setAttribute('aria-busy','true');
  download.textContent='Preparing texts…';
  try{await downloadReadings(matches)}
  catch{status.textContent='Could not load all texts. Try again.'}
  finally{
   download.removeAttribute('aria-busy');
   download.disabled=!matches.length;
   download.textContent='Download texts & citations';
  }
 };
 filter();
}

async function downloadReadings(entries){
 // Search uses a compact text index. On export fetch the full cited editions
 // only for the chapters needed, keeping the bookmarked edition and order.
 const full=new Map();
 if(searchFile.endsWith('/word-search.json')){
  const chapters=new Set(entries.filter(({base})=>!base.originalEdition&&!base.threadVoice&&!base.sourceId).map(({base})=>base.chapter));
  await Promise.all([...chapters].map(async chapter=>{
   const {fragments}=await readJson('/data/chapters/'+authorFor(chapter).slug+'.json');
   for(const f of fragments)full.set(f.id,f);
  }));
 }
 const texts=entries.map(({base,option})=>{
  const source=full.get(base.id)||base;
  const edition=option&&findEdition(translationOptions(source),option.id);
  if((option&&!edition)||(!source.threadVoice&&!source.sourceId))throw Error('Missing edition');
  return copyReadingText(readingForOption(source,edition))+'\n\n'+location.origin+fragmentLink(base,option);
 });
 const link=document.createElement('a');
 link.download='presocratic-reader.txt';
 link.href=URL.createObjectURL(new Blob([texts.join('\n\n————\n\n')+'\n'],{type:'text/plain;charset=utf-8'}));
 link.click();
 setTimeout(()=>URL.revokeObjectURL(link.href),30000);
}
function refreshBookmarkButtons(){
 for(const button of $$('.fragment-edition [data-action=save]')){
  const passage=state.byId.get(button.dataset.id);
  if(!passage)continue;
  const saved=state.bookmarks.has(passage.id);
  if(button.getAttribute('aria-pressed')===String(saved))continue;
  const label=passageReference(passage);
  button.classList.toggle('saved',saved);
  button.setAttribute('aria-pressed',String(saved));
  button.setAttribute('aria-label',(saved?'Unsave ':'Save ')+label);
  button.title=saved?'Remove saved fragment':'Save fragment';
 }
}
function syncBookmarks(){
 state.bookmarks=storedBookmarks(state.byId);
 refreshBookmarkButtons();
 if($('#info-dialog')?.open&&$('#info-title').textContent==='Saved fragments')openBookmarks();
}
window.addEventListener('storage',event=>{
 if(event.key==='presocratic.bookmarks'||event.key===null)syncBookmarks();
});
window.addEventListener('pageshow',event=>{if(event.persisted)syncBookmarks()});
async function saveFragment(id){
 const passage=state.byId.get(id);
 const removing=state.bookmarks.has(id);
 if(!passage&&!(removing&&retiredReading(id)))return;
 const edition=removing?null:selectedTranslation(passage);
 function persist(){
  const next=storedBookmarks(state.byId);
  if(removing)next.delete(id);else next.add(id);
  if(!writeStore('bookmarks',[...next]))return false;
  const savedEditions=readStore('bookmarkEditions',{});
  if(removing)delete savedEditions[id];
  else if(edition)savedEditions[id]=edition.id;
  writeStore('bookmarkEditions',savedEditions);
  if(!removing&&edition){
   state.translationSelections[id]=edition.id;
   storeTranslationChoices({[id]: edition.id});
  }
  state.bookmarks=next;
  return true;
 }
 // Tabs saving different passages share the same ordered list.
 let saved;
 try {
  saved=navigator.locks ? await navigator.locks.request('presocratic.bookmarks',persist) : persist();
 } catch {
  saved=false;
 }
 if(!saved){
  toast(removing?'This browser could not remove the bookmark.':'This browser could not save the bookmark. Copy the fragment link to keep it.');
  return;
 }
 refreshBookmarkButtons();
 toast(removing?'Removed from saved fragments':'Fragment saved');
 const dialog=$('#info-dialog');
 if(dialog.open&&$('#info-title').textContent==='Saved fragments'){
  const previous=$$('.bookmark-item [data-action=save]',dialog).findIndex(button=>button.dataset.id===id);
  bookmarks();
  const remaining=$$('.bookmark-item [data-action=save]',dialog);
  const target=remaining[Math.min(previous,remaining.length-1)]||$('#bookmark-search')||$('.dialog-top button',dialog);
  target?.focus({preventScroll:true});
  target?.scrollIntoView({block:'nearest'});
 }
}
async function copy(text,success){try{await navigator.clipboard.writeText(text);toast(success)}catch{openInfo('Copy this text',`<p class="muted">Select and copy the text below.</p><textarea readonly aria-label="Text to copy" style="width:100%;min-height:180px;background:var(--surface);color:var(--ink);padding:15px;border:1px solid var(--rule)">${esc(text)}</textarea>`)}}
const editionScopes = {human:'English · human translations', ai:chapterEditions.ai, diels:chapterEditions.diels};
function searchLanguage(scope) {
 if (scope==='human'||scope==='ai'||scope==='english') return 'en';
 if (scope==='diels') return 'de';
 return translationLanguageOrder.includes(scope) ? scope : '';
}
function searchEdition(scope){
 return Object.hasOwn(editionScopes,scope)?scope:searchLanguage(scope);
}
function openSearch(){$('#lsj-dialog')?.close();
 const scopes = $('#search-scope');
 if (!scopes.querySelector('option[value="pt"]')) {
  const reading = scopes.querySelector('option[value="reading"]');
  scopes.querySelector('option[value="witnesses"]').textContent='Diels 1922 · source texts';
  $('#global-search').placeholder='Word, name or DK';
  $('#search-hint').textContent='Accents optional. Use “quotes” for whole words.';
  for (const [code,label] of Object.entries(editionScopes)) scopes.add(new Option(label, code), reading);
  for (const language of translationLanguageOrder.filter(code => code !== 'en')) {
   scopes.add(new Option(languageName(language) + ' translations', language), reading);
  }
 }
 loadCollection();
 loadPapyrusSearch();
 clearTimeout(state.searchTimer);
 $$('dialog[open]').forEach(d=>{if(d.id!=='search-dialog')d.close()});
 const dialog=$('#search-dialog');
 if(!dialog.open){const draft=readSearchDraft();$('#global-search').value=draft.query;$('#search-scope').value=draft.scope;dialog.showModal();renderSearch(draft.query)}
 $('#global-search').focus();
}
function highlight(text,q){const range=matchRange(text,q);return range?esc(text.slice(0,range[0]))+'<mark>'+esc(text.slice(range[0],range[1]))+'</mark>'+esc(text.slice(range[1])):esc(text)}
const searchCache=new WeakMap();
function searchVariants(base){
 if(searchCache.has(base))return searchCache.get(base);
 const options=translationOptions(base),folded=new Map();
 const variants=(options.length?options:[null]).map(option=>{
  const f=readingForOption(base,option),sources=readerSearchFields(base,option,f),fields={};
  for(const [kind,field] of Object.entries(sources)){
   if(!folded.has(field.text))folded.set(field.text,searchText(field.text));
   fields[kind]={...field,value:folded.get(field.text)};
  }
  return {f,option,fields};
 });
 searchCache.set(base,variants);return variants;
}
function searchReading(base,nq,reference,scope,exact){
 const language=searchLanguage(scope),code=searchEdition(scope);
 if(!nq&&!reference)return null;
 const variants=searchVariants(base).filter(v=>!language||matchesEdition(v.option,code)||
  !reference&&code===language&&(v.fields.intermediary?.language===language||v.fields['intermediary-translation']?.language===language));
 if(!variants.length)return null;
 const selected=language ? editionForLanguage(base,code) : selectedTranslation(base);
 const first=variants.find(v=>v.option===selected) || variants[0];
 const ordered=[first,...variants.filter(v=>v!==first)];
 if(reference)return {...first,kind:'reference',text:modernText(first.f)||first.f.greek||''};
 const kinds=code!==language ? ['translation']
  : language ? ['translation','intermediary','intermediary-translation']
  : ['translation','original','context','context-translation','intermediary','intermediary-translation','dossier','edition','gloss'];
 let partial;
 for(const kind of kinds)for(const variant of ordered){
  const field=variant.fields[kind];
  if(!field||(language&&field.language!==language))continue;
  const found=locate(field.value,nq);
  if(!found)continue;
  if(found.whole)return {...variant,kind,text:field.text,language:field.language};
  if(!exact&&!partial)partial={...variant,kind,text:field.text,language:field.language,partial:true};
 }
 if(partial)return partial;
 if(!exact&&!language&&searchText(base.supplement ? passageReference(base) : base.displayReference||base.dk||'').includes(nq))return {...first,kind:'reference',text:modernText(first.f)||first.f.greek||''};
 return null;
}
let papyrusSearchRequest, papyrusTexts;
function loadPapyrusSearch(){
 if (!papyrusSearchRequest) {
  papyrusSearchRequest=readJson('/data/empedocles-papyri.json').then(edition=>{
   papyrusTexts=edition;
   // A slow papyrus request must not collapse an open author or move keyboard focus.
   const scope=$('#search-scope').value;
   if (!$('#search-dialog').open) return;
   if (searchLanguage(scope)&&!$('#global-search').value.trim()) {
    if (['english','ai'].includes(scope)) addPapyrusLinks(scope);
   } else if (['all','english','reading','ai'].includes(scope)) refreshOpenSearch();
  }).catch(()=>{papyrusSearchRequest=null;});
 }
}
function searchPapyri(query, scope, exact){
 const english=scope==='english'||scope==='ai';
 if (!papyrusTexts || (!english && !['all','reading'].includes(scope))) return [];
 const results=[];
 for (const [slug,witness] of Object.entries(papyrusTexts)) {
  const name=slug[0].toUpperCase()+slug.slice(1);
  const title=name+' papyrus';
  const titleMatch=query ? locate(searchText('Empedocles '+name+' papyrus papyri '+witness.inventory),query) : {whole:true};
  if (titleMatch&&(!exact||titleMatch.whole)) {
   results.push({papyrus:slug, label:title, text:witness.inventory, language:'en', partial:!titleMatch.whole});
   continue;
  }
  for (const section of witness.sections) {
   for (const line of section.lines) {
    const en=locate(searchText(line.en),query),grc=!english&&locate(searchText(line.grc),query);
    const language=en?.whole?'en':grc?.whole?'grc':exact?null:en?'en':grc?'grc':null;
    if (language) results.push({partial:!(en?.whole||grc?.whole),papyrus:slug+'-'+section.id+'-'+line.n, label:name+' · '+section.title+' · '+line.n,
     text:language==='en'?line.en:line.grc, language});
   }
  }
 }
 return results;
}
function searchCollection(query,scope='all'){
 const {q,exact}=wording(query),nq=searchText(q);
 const language=searchLanguage(scope);
 const namedThinker=!exact&&(language||scope==='witnesses')&&state.authors.find(a=>[a.name,...(a.aliases||[]),briefs[a.dk]?.[0]].some(name=>name&&searchText(name)===nq));
 let reference=exact?null:parseReference(q,state.authors,a=>briefs[a.dk]?.[0])||(namedThinker?{chapter:namedThinker.dk}:null);
 // Diels's 1922 numbering is separate. Only a chapter, never a DK B number,
 // can safely identify a group of witnesses in this collection.
 const witnessChapter=scope==='witnesses'&&reference&&(namedThinker||/^dk\s*\d+$/i.test(q));
 if(!exact&&scope!=='witnesses'&&!reference){
  for(const author of state.authors){
   const speaker=contributorMatch(author,nq,searchText);
   if(!language&&!author.contributorAliases?.[speaker])continue;
   if(speaker){reference={chapter:author.dk,speaker};break}
  }
 }
 if(!/[\p{L}\p{N}]/u.test(nq))return {q,reference,authors:[],hits:[],valid:false};
 const authors=exact||reference||language||scope==='witnesses'?[]:state.authors.filter(a=>[a.name,...(a.aliases||[]),briefs[a.dk]?.[0]].some(name=>searchText(name).includes(nq)));
 const texts=scope==='reading'?state.fragments:scope==='witnesses'?state.originals:[...state.fragments,...state.originals];
 const hits=[];
 for(const base of texts){
  // A thinker spans both collections. A numbered DK reference does not.
  if(namedThinker||witnessChapter ? base.chapter!==reference.chapter : reference&&!matchesReference(base,reference))continue;
  const hit=searchReading(base,nq,reference,scope,exact);
  if(hit)hits.push(hit);
 }
 const withheld=reference&&scope!=='witnesses'&&!language?(state.coverage?.untranslatedEntries||[]).filter(g=>matchesReference({id:g.id},reference)):[];
 return {q,reference,authors,hits,withheld,papyri:reference&&namedThinker?.dk!==31?[]:searchPapyri(namedThinker?'empedocles':nq,scope,exact),valid:true};
}
const SEARCH_PAGE_SIZE=40;
function searchEntries(result){
 const texts=[...(result.papyri||[]),...result.hits];
 return [...result.authors.map(a=>({author:a})),...texts.filter(t=>!t.partial),...texts.filter(t=>t.partial)];
}
function searchPage(result,page=0){const entries=searchEntries(result),pages=Math.max(1,Math.ceil(entries.length/SEARCH_PAGE_SIZE)),current=Math.min(pages-1,Math.max(0,page));return {items:entries.slice(current*SEARCH_PAGE_SIZE,(current+1)*SEARCH_PAGE_SIZE),page:current,pages,total:entries.length}}
function searchResultLink(hit,q,reference,scope){
  if(hit.papyrus)return `<a class="result" data-close-dialog href="/read/empedocles/papyri/#${esc(hit.papyrus)}"><div class="result-ref">Empedocles · ${esc(hit.label)}${hit.language==='en'?' · AI English':''}</div><p lang="${esc(hit.language)}">${highlight(hit.text,q)}</p></a>`;
  if(hit.author){const a=hit.author,available=avail(a);return `<a class="result" data-close-dialog href="${available?routeFor(a):'/coverage/#chapter-'+a.dk}"><div class="result-ref">${available?'THINKER':'INVENTORY'} · DK ${a.dk} · ${available?availableLabel(a):'No included entries · See coverage'}</div><p>${highlight(a.name,q)}</p></a>`}
  const {f,option,kind,text}=hit,a=authorFor(f.chapter),label=passageReference(f);
  const section=searchSections[kind],language=hit.language||translationLanguage(f)||markupLanguage(f.originalLanguage);
  const show=kind==='original'?'original':kind==='translation'||kind==='reference'&&searchLanguage(scope)?'translation':'';
  const credit=['translation','reference','edition'].includes(kind)&&modernText(f)?translationLabel(f,option):'';
  return `<a class="result" data-close-dialog data-fragment-id="${esc(f.id)}" data-search-kind="${kind}" ${option?`data-translation-id="${esc(option.id)}"`:''} href="${esc(fragmentLink(f,option,{context:section?kind:'',show,match:kind==='reference'?'':q}))}"><div class="result-ref">${esc(a.name)} · ${esc(label)}${f.originalEdition?' · Diels 1922 witness':''}${credit?' · '+esc(credit):''}${section?' · '+esc(section.label):kind==='original'?' · Original text':''}</div><p lang="${esc(language)}">${reference?esc(excerpt(text,'')):highlight(excerpt(text,q),q)}</p></a>`;
}

// Build previews only for the open thinker. Browsing a language does not
// require folding the Greek and all its witnesses into a full-text index.
function browseTranslations(scope) {
 const code=searchEdition(scope);
 const chapters=translationGroups([...state.fragments,...state.originals],code);
 const results=$('#search-results');
 const entries=[...chapters.values()].flatMap(group=>group.entries);
 const witnesses=entries.filter(entry=>entry.fragment.originalEdition).length;
 const readings=entries.length-witnesses;
 $('#search-status').textContent=chapters.size+' thinkers · '+readings.toLocaleString('en-GB')+' passages'+
  (witnesses?' · '+witnesses+(witnesses===1?' witness':' witnesses'):'')+
  (state.originalsUnavailable?' · Diels 1922 unavailable':'');
 results.replaceChildren();
 for(const author of state.authors){
  const group=chapters.get(author.dk);
  if(!group)continue;
  const count=group.entries.length;
  const details=document.createElement('details');
  details.className='browse-author';
  details.dataset.chapter=author.dk;
  const excerpts=group.excerpts?' · '+group.excerpts+(group.excerpts===1?' excerpt':' excerpts'):'';
  details.innerHTML=`<summary><span>${esc(author.name)}</span><small>${count}${excerpts}</small></summary>`;
  details.addEventListener('toggle',()=>{
   if(!details.open||details.querySelector('[data-fragment-id]'))return;
   const links=group.entries.map(({fragment,option})=>{
    const f=readingForOption(fragment,option);
    return searchResultLink({f,option,kind:'reference',text:modernText(f)},'',true,scope);
   });
   details.firstElementChild.insertAdjacentHTML('afterend',links.join(''));
  });
  results.append(details);
 }
 addPapyrusLinks(scope);
}
function addPapyrusLinks(scope){
 const group=$('#search-results .browse-author[data-chapter="31"]');
 if(!group)return;
 const papers=searchPapyri('',scope);
 if(!papers.length)return;
 $('#search-status').textContent+=' · '+papers.length+' papyri';
 $('summary small',group).textContent+=' + '+papers.length+' papyri';
 group.insertAdjacentHTML('beforeend',papers.map(hit=>searchResultLink(hit,'',true,scope)).join(''));
}

function renderSearchPage(page=0,focus=false){
 const result=state.searchResult,{q,reference,authors,hits}=result,paged=searchPage(result,page);state.searchPage=paged.page;
 saveSearchDraft($('#global-search').value,$('#search-scope').value,paged.page);
 const witnessCount=hits.filter(h=>h.f.originalEdition).length,readingCount=hits.length-witnessCount;
 const scope=$('#search-scope').value;
 const counts=[authors.length?authors.length+' thinker'+(authors.length===1?'':'s'):null,scope==='witnesses'?null:readingCount+' reading passage'+(readingCount===1?'':'s'),witnessCount||scope==='witnesses'?witnessCount+' source witness'+(witnessCount===1?'':'es'):null].filter(Boolean);
 if(result.papyri?.length)counts.push(result.papyri.length+' papyrus '+(result.papyri.length===1?'match':'matches'));
 $('#search-status').textContent=(result.valid?counts.join(' · '):'Enter a word, a name, or a reference.')+(state.originalsUnavailable&&$('#search-scope').value!=='reading'?' · Diels 1922 could not load; results cover the reading collection only.':'');
 $('#search-results').innerHTML=paged.items.map(hit=>searchResultLink(hit,q,reference,scope)).join('')||(!result.valid?'':searchLanguage(scope)?`<div class="no-results">No matches in ${esc(editionScopes[scope]||languageName(searchLanguage(scope))+' translations')}. <button class="text-link" data-action="search-all">Search all texts</button>${['english','human'].includes(scope)&&reference&&reference.section!=='X'&&authorFor(reference.chapter)?.sourceLabel?.startsWith('Freeman,')?` · <a href="${esc(authorFor(reference.chapter).sourceUrl)}" rel="external">Freeman’s English chapter ↗</a>`:''}</div>`:result.withheld?.length?`<div class="no-results">${esc(result.withheld[0].reason)} <a data-close-dialog href="/coverage/#untranslated-${esc(result.withheld[0].id)}">See the source record ↗</a></div>`:reference&&$('#search-scope').value==='witnesses'?'<div class="no-results">These references use the reading edition. Choose All collections or Reading collection above.</div>':'<div class="no-results">No matches. Try a shorter phrase, an unaccented Greek form, or a reference such as 22 B 50.</div>');
 const nav=$('#search-pagination');nav.hidden=paged.pages===1;
 nav.innerHTML=paged.pages>1?`<button data-search-page="${paged.page-1}" ${paged.page===0?'disabled':''} aria-label="Previous search results">← Previous</button><span>${paged.page*SEARCH_PAGE_SIZE+1}–${Math.min((paged.page+1)*SEARCH_PAGE_SIZE,paged.total)} of ${paged.total.toLocaleString('en-GB')}</span><button data-search-page="${paged.page+1}" ${paged.page===paged.pages-1?'disabled':''} aria-label="Next search results">Next →</button>`:'';
 $('#search-results').scrollTop=0;if(focus)$('#search-results').focus({preventScroll:true});
}
function renderSearch(q){
 const draft=readSearchDraft(),scope=$('#search-scope').value;
 const page=q===draft.query&&scope===draft.scope ? draft.page : 0;
 saveSearchDraft(q,scope,page);
 clearTimeout(state.searchTimer);$('#search-pagination').hidden=true;$('#search-results').scrollTop=0;
 if(!state.ready || (state.originalsUnavailable && $('#search-scope').value==='witnesses')){
  state.searchResult=null;
  const failed=state.loadError || state.ready;
  $('#search-status').textContent=!failed?'Loading the collection…':state.ready?'Diels 1922 could not load.':'Search could not load.';
  $('#search-results').innerHTML=failed?'<div class="no-results"><button class="text-link" data-action="retry-search">Try again</button></div>':'';
  return;
 }
 if(!q.trim()){
  state.searchResult=null;
  if(searchLanguage(scope))return browseTranslations(scope);
  $('#search-status').textContent=state.originalsUnavailable&&$('#search-scope').value==='all'?'Diels 1922 could not load; search covers the reading collection only.':'';
  const languages=scope==='all'?translationLanguageOrder.map(code=>
   `<button data-browse-language="${code==='en'?'english':code}">${languageName(code)}</button>`).join(''):'';
  const examples=['logos','nature','soul','mind','22 B 50','Heraclitus B50','φύσις'].map(s=>
   `<button data-search-suggestion="${esc(s)}">${esc(s)}</button>`).join('');
  $('#search-results').innerHTML=(languages?`<div class="search-suggestions"><div class="eyebrow">Browse translations</div>${languages}</div>`:'')+
   `<div class="search-suggestions"><div class="eyebrow">Try a word or reference</div>${examples}</div>`;
  return;
 }
 state.searchResult=searchCollection(q,scope);renderSearchPage(page);
}
const searchSections={
 intermediary:{label:'German intermediary',selector:'.translation-intermediary'},
 'intermediary-translation':{label:'Translation of the intermediary',selector:'.translation-intermediary',part:'.intermediary-translation'},
 context:{label:'Full source context',selector:'.witness-context'},
 'context-translation':{label:'Full source in translation',selector:'.witness-context'},
 dossier:{label:'Additional original-language witness',selector:'.source-dossier'},
 edition:{label:'Original used in this edition',selector:'.edition-witness'},
 gloss:{label:'Historical lexical gloss in source notes',selector:'.fragment-notes'}
};
function openLinkedPassage(id){
 const query=new URLSearchParams(location.search),context=query.get('context'),show=query.get('show');
 const view=state.prefs.view||'both';
 displayView((show==='original'&&view==='english')||(show==='translation'&&view==='greek')?'both':view);
 jumpTo(id,false);
 const selector=query.get('witness')==='1'?(state.byId.get(id)?.threadVoice?'.fragment-notes':'.transmission'):context==='notes'?'.fragment-notes':Object.hasOwn(searchSections,context)?searchSections[context].selector:'';
 const article=document.getElementById(id),match=query.get('match');
 if(!selector){
  if(!match&&!query.has('word')&&query.has('paragraph')){
   const target=paragraphTarget(article,Number(query.get('paragraph')),show);
   if(target){
    window.scrollBy({top:target.getBoundingClientRect().top-readingTop(),behavior:'instant'});
    setReadingPosition(id);
    return;
   }
  }
  const column=show==='original'?'.original-text':show==='translation'?'.translation-text':null;
  if(column)revealMatch(article?.querySelector('.parallel-text > '+column),match,show==='original'?query.get('word'):null);
  return;
 }
 const section=article?.querySelector(selector);
 if(!section)return;
 for(let detail=section;detail;detail=detail.parentElement?.closest('details'))detail.open=true;
 if(!show||context){
  const part=searchSections[context]?.part;
  (part&&section.querySelector(part)||section).scrollIntoView({behavior:'instant',block:'start'});
  const text=section.querySelector(part||(context==='context-translation'?'.witness-text:last-of-type':'.witness-text'));
  revealMatch(text||section,match);

 }
}
function showOriginalLoadError(a,id){
 state.observer?.disconnect();state.layoutObserver?.disconnect();state.currentAuthor=a;state.currentFragments=[];state.currentId=null;state.currentEdition='original-unavailable';
 $('.progress')?.remove();$('.reading-position')?.remove();applyPreferences();
 let notice=document.getElementById('edition-load-error');
 if(!notice){notice=document.createElement('section');notice.id='edition-load-error';notice.className='reader-note';notice.setAttribute('role','alert');notice.tabIndex=-1;$('#main').prepend(notice);}
 const target=document.getElementById(id),section=target?.closest('.original-edition-sources');if(section)section.open=true;
 notice.innerHTML='<h2>Diels 1922 could not load</h2><p>This source passage is temporarily unavailable in the interactive reader. The text already on this page remains available. Static source passages below use their default editions.</p><p><button class="text-link" data-action="reload">Reload this page</button> · <a href="'+routeFor(a)+'">Open the reading collection</a>'+(target?' · <a href="#'+encodeURIComponent(id)+'">Read this source passage’s default text</a>':'')+'</p>';
 notice.focus({preventScroll:true});notice.scrollIntoView({behavior:'instant',block:'start'});
}
function inventoryReference(anchor, chapter) {
 const record = auditFor(chapter);
 if (!anchor || !record) return;
 return [...(record.excludedIds || []), ...(record.excludedSourceIds || [])].find(id =>
  anchor === id || anchor.startsWith('edition-' + id + '-')
 );
}
function resolveEditionAnchor(id,author){
 if(!id.startsWith('edition-'))return id;
 // Static reading pages link directly to each alternate edition inside a disclosure.
 const key=id.slice('edition-'.length);
 for(const passage of state.byId.values()){
  if(passage.chapter!==author.dk || !key.startsWith(passage.id+'-'))continue;
  const optionId=key.slice(passage.id.length+1);
  const option=findEdition(translationOptions(passage),optionId);
  if(option || replacementForRetiredEdition(passage,optionId) || (passage.contextEditions && Object.hasOwn(passage.contextEditions,optionId))){
   const url=new URL(location.href);
   url.searchParams.set('translation',option?.id||optionId);url.hash=passage.id;
   history.replaceState(history.state,'',url);
   return passage.id;
  }
 }
 return id;
}
function handleRoute(){
 if(threadPage)return threadRoute();
 $('#contents-dialog')?.close();const legacy=location.hash.startsWith('#/');let parts=(legacy?location.hash.slice(2):location.pathname.replace(/^\/|\/$/g,'')).split('/').map(s=>{try{return decodeURIComponent(s)}catch{return s}});if(!legacy&&parts[0]==='read'&&location.hash)parts.push((()=>{try{return decodeURIComponent(location.hash.slice(1))}catch{return location.hash.slice(1)}})());if(legacy){const a=parts[0]==='read'&&state.authors.find(a=>a.slug===parts[1]);const target=a?routeFor(a,parts.slice(2).join('/')||undefined):parts[0]==='catalogue'?'/catalogue/':parts[0]==='coverage'?'/coverage/':'/';location.replace(target);return} if(parts[0]==='read'){const a=state.authors.find(a=>a.slug===parts[1]);if(a){const anchor=parts.slice(2).join('/');const retired=inventoryReference(anchor,a.dk);if(retired){location.replace('/coverage/#excluded-'+encodeURIComponent(retired));return}let id=resolveEditionAnchor(anchor,a);id=state.byId.get(id)?.id||id;if(state.originalsUnavailable&&id.startsWith('ogl-')&&!state.byId.has(id)){showOriginalLoadError(a,id);return}applyLinkTranslation(id);if(id&&(state.coverage?.untranslatedEntries||[]).some(g=>g.id===id)){location.replace('/coverage/#untranslated-'+encodeURIComponent(id));return}if(!avail(a)){location.replace('/coverage/#chapter-'+a.dk);return}if(state.currentAuthor?.dk===a.dk&&(id?state.currentFragments.some(f=>f.id===id):state.currentEdition===(getFragments(a.dk).length?'parallel':'original'))){state.renderId=(state.renderId||0)+1;if(id){openLinkedPassage(id)}else window.scrollTo(0,0);observeFragments();$('.reader-sidebar')?.classList.remove('open');return}renderReader(a,id);return}}
 if(['find','sources'].includes(parts[0])){state.currentAuthor=null;state.currentFragments=[];state.observer?.disconnect();state.layoutObserver?.disconnect();document.body.classList.remove('reader-page','home-page','focus-mode','attribution-document','research-page');document.body.classList.add(parts[0]==='find'?'meaning-page':'sources-page');$('#site-footer').innerHTML=footer();applyPreferences();return}
 if(parts[0]==='concordance'){state.currentAuthor=null;state.currentFragments=[];state.observer?.disconnect();state.layoutObserver?.disconnect();document.body.classList.remove('reader-page','home-page','focus-mode','attribution-document');document.body.classList.add('research-page');$('#site-footer').innerHTML=footer();applyPreferences();return}
 if(parts[0]==='attribution'){state.currentAuthor=null;state.currentFragments=[];state.observer?.disconnect();state.layoutObserver?.disconnect();document.body.classList.remove('reader-page','home-page','focus-mode');document.body.classList.add('attribution-document');$('#site-footer').innerHTML=footer();applyPreferences();return}
 if(parts[0]==='coverage')renderCoverage();
}
document.addEventListener('focusin',event=>{
 const menu=$('.reader-tools-menu[open]');
 if(menu&&!menu.contains(event.target))closeReadingTools(menu,false);
 const panel=event.target.closest('.reader-tools-panel');
 if(panel){
  const item=event.target.getBoundingClientRect(),box=panel.getBoundingClientRect();
  if(item.bottom>box.bottom-4)panel.scrollTop+=item.bottom-box.bottom+4;
  else if(item.top<box.top+4)panel.scrollTop-=box.top-item.top+4;
 }
});
function closeReadingTools(menu,restoreFocus){
 if(!menu?.open)return;
 menu.open=false;
 if(restoreFocus)menu.querySelector('summary')?.focus({preventScroll:true});
}
document.addEventListener('click',async e=>{
 if(e.target.closest('.skip')){e.preventDefault();$('#main').focus();$('#main').scrollIntoView();return}const action=e.target.closest('[data-action]');if(action)closeReadingTools(action.closest('.reader-tools-menu'),true);const view=e.target.closest('[data-view]');const close=e.target.closest('[data-close-dialog]');const suggestion=e.target.closest('[data-search-suggestion]');
 const localLink=e.target.closest('a[href]');
 const follow=localLink&&!e.metaKey&&!e.ctrlKey&&!e.altKey&&!e.shiftKey&&e.button===0&&(!localLink.target||localLink.target==='_self');
 if(follow&&localLink.classList.contains('figure-zoom')){
  e.preventDefault();
  enlargeFigure(localLink);
  return;
 }
 if(close&&(!localLink||follow)){
  if(close.dataset.translationId)chooseTranslation(close.dataset.fragmentId,close.dataset.translationId,{render:false});
  $$('dialog[open]').forEach(dialog=>dialog.close());
 }
 if(follow&&state.currentAuthor&&localLink.origin===location.origin&&localLink.pathname===location.pathname&&localLink.hash){
  let id;try{id=decodeURIComponent(localLink.hash.slice(1))}catch{}
  if(state.byId.has(id)){
   e.preventDefault();
   if(localLink.href!==location.href)history.pushState(null,'',localLink.href);
   handleRoute();
   const target=document.getElementById(state.byId.get(id).id);
   if(target){target.setAttribute('tabindex','-1');target.focus({preventScroll:true})}
   return;
  }
 }
 const page=e.target.closest('[data-search-page]');if(page&&state.searchResult){clearTimeout(state.searchTimer);renderSearchPage(Number(page.dataset.searchPage),true);return}
 const browse=e.target.closest('[data-browse-language]');
 if(browse){
  $('#search-scope').value=browse.dataset.browseLanguage;
  renderSearch('');
  $('#search-scope').focus();
  return;
 }
 if(suggestion){$('#global-search').value=suggestion.dataset.searchSuggestion;renderSearch(suggestion.dataset.searchSuggestion);return}
 if(view){setView(view.dataset.view);return}
 const comparisonCopy=e.target.closest('[data-comparison-copy]');if(comparisonCopy&&state.comparison){const base=state.byId.get(state.comparison.id);if(base)await copy(copyReadingText(readingFor(base,state.comparison[comparisonCopy.dataset.comparisonCopy])),'Text and citation copied');return}
 if(!action)return;const id=action.dataset.id,base=id&&state.byId.get(id),f=base&&readingFor(base);
 switch(action.dataset.action){
  case 'search':openSearch();break;
  case 'retry-search':
   $('#global-search').focus();
   $('#search-status').textContent='Loading the collection…';
   $('#search-results').replaceChildren();
   await loadCollection();
   break;
  case 'chapter-translations':
   if(state.currentAuthor)openInfo(state.currentAuthor.name+' · Translations',
    chapterLanguageMenu(state.currentFragments, 'dialog-chapter-language') + chapterTranslationIndex(state.currentFragments));
   break;
  case 'search-all':$('#search-scope').value='all';renderSearch($('#global-search').value);$('#global-search').focus();break;
  case 'reload':location.reload();break;
  case 'about':about();break;
  case 'sources':sources();break;
  case 'coverage':coverage();break;
  case 'chapter-figures':showChapterFigures();break;
  case 'help':help();break;
  case 'bookmarks':await openBookmarks();break;
  case 'theme':state.prefs.theme=document.documentElement.dataset.theme==='night'?'paper':'night';applyPreferences();savePrefs();break;
  case 'save':await saveFragment(id);break;
  case 'compare':if(base)openComparison(base);break;
  case 'copy-link':if(base)await copy(location.origin+fragmentLink(base),'Fragment and translation link copied');break;
  case 'copy-text':if(f)await copy(copyReadingText(f),'Text and citation copied');break;
  case 'smaller':preserveReadingLayout(()=>{state.prefs.size=Math.max(17,state.prefs.size-1);applyPreferences();savePrefs()});break;
  case 'larger':preserveReadingLayout(()=>{state.prefs.size=Math.min(32,state.prefs.size+1);applyPreferences();savePrefs()});break;
  case 'focus':preserveReadingLayout(()=>{state.prefs.focus=!state.prefs.focus;applyPreferences();savePrefs();action.setAttribute('aria-pressed',String(state.prefs.focus))});break;
  case 'study':
   if(action.getAttribute('aria-pressed')==='true'&&$('.reader-body.view-english'))preserveReadingLayout(()=>displayView('both'));
   break;
  case 'chronology':openThreadContents();break;
  case 'contents':toggleContents();break;
  case 'previous-fragment':stepFragment(-1);break;
  case 'next-fragment':stepFragment(1);break;
  case 'print':window.print();break;
  case 'reader-top':window.scrollTo({top:0,behavior:'instant'});break;
 }
});
document.addEventListener('change',e=>{
 if(e.target.matches('.chapter-language select')){
  if(e.target.value){
   e.target.closest('dialog')?.close();
   closeReadingTools(e.target.closest('.reader-tools-menu'),true);
   applyChapterLanguage(e.target.value);
   e.target.value='';
  }
  return;
 }
 if(e.target.id==='single-key-shortcuts'){state.prefs.singleKeyShortcuts=e.target.checked;savePrefs();return}
 const comparison=e.target.closest('[data-comparison-side]');if(comparison&&state.comparison){
 const side=comparison.dataset.comparisonSide,other=side==='left'?'right':'left';
 const prior=state.comparison[side],swap=comparison.value===state.comparison[other];
 state.comparison[side]=comparison.value;
 if(swap){state.comparison[other]=prior;renderComparison(other)}
 renderComparison(side);return
}const select=e.target.closest('[data-translation-select]');if(select)chooseTranslation(select.dataset.translationSelect,select.value,{focus:true})});
$('#global-search').addEventListener('input',e=>{clearTimeout(state.searchTimer);if(!e.isComposing)state.searchTimer=setTimeout(()=>renderSearch(e.target.value),100)});
function searchLinks(){
 return $$('#search-results summary, #search-results a.result, #search-results .no-results a')
  .filter(el=>el.getClientRects().length);
}
$('#global-search').addEventListener('keydown',e=>{
 if(e.isComposing||!['Enter','ArrowDown'].includes(e.key))return;
 e.preventDefault();
 renderSearch(e.target.value);
 const first=searchLinks()[0];
 if(e.key==='Enter')first?.click();else first?.focus();
});
$('#search-results').addEventListener('keydown',e=>{
 if(e.altKey||e.ctrlKey||e.metaKey||!['ArrowUp','ArrowDown'].includes(e.key))return;
 const links=searchLinks(),i=links.indexOf(e.target);
 if(i<0&&e.target!==e.currentTarget)return;
 e.preventDefault();
 if(i<=0&&e.key==='ArrowUp')$('#global-search').focus();
 else links[i+(e.key==='ArrowDown'?1:-1)]?.focus();
});
$('#search-scope').addEventListener('change',()=>renderSearch($('#global-search').value));
$('#search-dialog').addEventListener('close',()=>clearTimeout(state.searchTimer));
document.addEventListener('keydown',e=>{const typing=/INPUT|TEXTAREA|SELECT/.test(e.target.tagName)||e.target.isContentEditable;if((e.metaKey||e.ctrlKey)&&e.key.toLowerCase()==='k'){e.preventDefault();openSearch();return}if(e.key==='Escape'){
 const dialog=e.target.closest('dialog[open]')||$('dialog[open]');
 if(dialog){e.preventDefault();dialog.close()}else {const menu=$('.reader-tools-menu[open]');closeReadingTools(menu,menu?.contains(document.activeElement))}
 return
}if(!state.prefs.singleKeyShortcuts||e.metaKey||e.ctrlKey||e.altKey||e.isComposing||typing||$('dialog[open]'))return;if(e.key==='/'){e.preventDefault();openSearch()}if(state.currentAuthor&&['j','k'].includes(e.key.toLowerCase())){e.preventDefault();stepFragment(e.key.toLowerCase()==='j'?1:-1,true)}});
document.addEventListener('click',e=>{if(!e.target.closest('.reader-tools-menu'))$('.reader-tools-menu[open]')?.removeAttribute('open')});

$$('dialog').forEach(d=>d.addEventListener('click',e=>{if(e.target===d){const r=d.getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)d.close()}}));
window.addEventListener('hashchange',handleRoute);
window.addEventListener('popstate',handleRoute);
window.addEventListener('beforeprint',preparePrint);
window.addEventListener('afterprint',finishPrint);
function readJson(url){
 return fetch(url).then(response=>{
  if(!response.ok)throw new Error('Could not load '+url);
  return response.json();
 });
}
const searchFile = '/data/corpus.json';
let catalogueRequest, metadataRequest, collectionRequest, originalsRequest;
function loadCatalogue(){
 return catalogueRequest??=readJson('/data/catalogue.json').catch(error=>{catalogueRequest=null;throw error;});
}
function loadMetadata(){
 return metadataRequest??=Promise.all([
  loadCatalogue(),readJson('/data/coverage.json').catch(()=>null),readJson('/data/artworks.json').catch(()=>({artworks:[]}))
 ]).then(([catalogue,coverage,art])=>{
  state.authors=catalogue.entries;state.coverage=coverage;state.artworks=art.artworks;
 }).catch(error=>{metadataRequest=null;throw error});
}
function indexPassages(passages){
 const migrated={};
 for(const f of passages){
  if(f.aliasOf||state.byId.has(f.id))continue;
  state.byId.set(f.id,f);
  for(const alias of f.aliases||[])state.byId.set(alias,f);
  const chapters=f.originalEdition?state.originalByChapter:state.byChapter;
  if(!chapters.has(f.chapter))chapters.set(f.chapter,[]);
  chapters.get(f.chapter).push(f);
  const key=state.translationSelections[f.id];
  const option=key && (findEdition(f.translations||[],key) || replacementForRetiredEdition(f,key));
  if(option&&key!==option.id){state.translationSelections[f.id]=option.id;migrated[f.id]=option.id}
 }
 state.bookmarks=storedBookmarks(state.byId);
 storeTranslationChoices(migrated);
 for(const rows of state.byChapter.values())rows.sort((a,b)=>String(a.number).localeCompare(String(b.number),undefined,{numeric:true}));
}
function loadOriginalEditions(){
 if(originalsRequest)return originalsRequest;
 originalsRequest=readJson('/data/originals.json').then(data=>{
  if(!Array.isArray(data.fragments))throw new Error('Diels 1922 incomplete');
  indexPassages(data.fragments);
  state.originals=data.fragments.map(f=>state.byId.get(f.id));
  state.originalsUnavailable=false;
 }).catch(()=>{
  state.originalsUnavailable=true;
  originalsRequest=null;
 });
 return originalsRequest;
}
function refreshOpenSearch(){
 if($('#search-dialog').open)renderSearch($('#global-search').value);
}
function loadCollection(){
 if(collectionRequest){
  if(state.ready&&state.originalsUnavailable)return loadOriginalEditions().then(refreshOpenSearch);
  return collectionRequest;
 }
 state.loadError=false;
 // A chapter fallback needs complete readings, including plates, source
 // panels and formatted HTML. A search must never populate that chapter first.
 const needsChapter=!state.currentAuthor&&(document.body.classList.contains('reader-page')||location.hash.startsWith('#/'));
 collectionRequest=Promise.all([
  loadMetadata(),readJson(needsChapter?'/data/corpus.json':searchFile),loadOriginalEditions(),threadPage?loadLaterTexts():null
 ]).then(([,corpus])=>{
  indexPassages(corpus.fragments);
  state.fragments=corpus.fragments.filter(f=>!f.aliasOf).map(f=>state.byId.get(f.id));
  state.ready=true;
  if(!state.currentAuthor&&(document.body.classList.contains('reader-page')||location.hash.startsWith('#/')))handleRoute();
 }).catch(error=>{
  state.loadError=true;collectionRequest=null;
  toast('Collection could not load. Reopen search or reload to try again.');console.error(error);
 }).finally(refreshOpenSearch);
 return collectionRequest;
}
async function loadCurrentChapter(url){
 try{
  const [,chapter]=await Promise.all([loadMetadata(),readJson(url),threadPage?loadLaterTexts():null]);
  state.thread=chapter.thread;
  if(state.ready&&!state.originalsUnavailable)return;
  state.chapterSizes=chapter.sizes;
  state.related=new Map(Object.entries(chapter.related||{}));
  indexPassages([...chapter.fragments,...chapter.originals]);
  handleRoute();
 }catch{
  // A stale or missing chapter file can still use the full edition register.
  await loadCollection();
 }
}
const searchShortcut = $('.masthead [data-action="search"] kbd');
if (searchShortcut) searchShortcut.textContent = /Mac|iPhone|iPad|iPod/.test(navigator.platform) ? '⌘ K' : 'Ctrl K';
applyPreferences();
bindCatalogue();
if(document.body.dataset.chapterSrc&&!location.hash.startsWith('#/'))loadCurrentChapter(document.body.dataset.chapterSrc);
else if(document.body.classList.contains('reader-page')||location.hash.startsWith('#/'))loadCollection();
else if($('#coverage-content'))renderCoverage();
