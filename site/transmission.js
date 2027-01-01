import {matchesReference, passageReference, parseReference} from './reader-edition.js';

const esc=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const safeUrl=value=>/^https?:\/\//.test(value||'')?value:'#';
const scopeLabel = scope => scope === 'supporting-source-record' ? 'Supporting edition' : '';
const displayLocator = value => String(value || '').replace(/\s+([,.;)])/g, '$1').trim();
function reference(passage, entry) {
 const value = passage.reference || entry.reference;
 if (passage.id.includes('-X-')) return passageReference({id:passage.id, displayReference:value});
 return /^\d+\s/.test(value) ? 'DK ' + value : value || passage.id;
}
// Treat separators in pasted citations alike, preserving decimal locators.
const norm = value => String(value || '').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()
 .replace(/[’‘]/g, "'").replace(/[,;:·…]|\.{3}/g, ' ');
const link = (url, label) => `<a href="${esc(safeUrl(url))}" target="_blank" rel="noopener noreferrer">${esc(label)} ↗</a>`;

export function ancientSourceLink(id, base = import.meta.url) {
 const url = new URL('./sources/', base);
 url.searchParams.set('source', id);
 url.hash = 'source-' + id;
 return url.href;
}

function correspondenceMarkup(witness) {
 const items = [witness.concordanceEvidence || []].flat();
 const note = witness.concordanceNote ? '<p>' + esc(witness.concordanceNote) + '</p>' : '';
 return note + (items.length ? '<details><summary>Passage correspondence</summary>' + items.map(item => '<p>' + esc(item.excerpt) + '</p>').join('') + '</details>' : '');
}

function witnessMarkup(w, base) {
 const author = w.authorId ? `<a href="${esc(ancientSourceLink(w.authorId, base))}">${esc(w.author)}</a>` : esc(w.author);
 const location = [w.work ? '<cite>' + esc(w.work) + '</cite>' : '', esc(displayLocator(w.locator))].filter(Boolean).join(' · ');
 const citedPassage = location && w.sourceUrl
  ? `<a href="${esc(safeUrl(w.sourceUrl))}" target="_blank" rel="noopener noreferrer">${location} ↗</a>`
  : location;
 const scope = scopeLabel(w.scope);
 const context = (w.contextEvidence || []).map(item => '<p>' + esc(item.excerpt) + '</p>').join('');
 const evidence = `<details class="transmission-evidence"><summary>Edition citation</summary><p>${esc(w.citation)}</p>${context}${correspondenceMarkup(w)}${!location && w.sourceUrl ? link(w.sourceUrl, 'Cited edition') : ''}</details>`;
 const passage = w.parallelUrl ? '<p>' + link(w.parallelUrl, 'Read the source in Greek and English') + '</p>' : '';
 let excerpt = '';
 if (w.excerpt) {
  const x = w.excerpt;
  excerpt = `<details class="transmission-evidence"><summary>Greek excerpt</summary><blockquote lang="${esc(x.lang)}">${esc(x.text)}</blockquote><p>${link(x.url, x.edition)} · ${link('https://www.perseus.tufts.edu/', 'Perseus Digital Library')} · ${link(x.licenceUrl, x.licence)}</p></details>`;
 }
 return `<li><strong>${author}</strong>${citedPassage ? '<p>' + citedPassage + '</p>' : ''}${scope ? '<small>' + esc(scope) + '</small>' : ''}${w.note ? '<p>' + esc(w.note) + '</p>' : ''}${passage}${excerpt}${evidence}</li>`;
}

export function transmissionMarkup(entry, optionId, base = import.meta.url) {
 const option = entry?.options?.[optionId || entry?.defaultTranslationId];
 const witnesses = option?.witnesses || [];
 const witnessList = witnesses.length ? '<ul class="transmission-witnesses">' + witnesses.map(w => witnessMarkup(w, base)).join('') + '</ul>' : '<p class="transmission-note">Witness unidentified.</p>';
 // The comparison belongs to the passage, including when a reader changes editions.
 const comparison = entry?.comparison
  ? '<p class="witness-comparison" lang="en">' + esc(entry.comparison).replace(/[\p{Script=Greek}][\p{Script=Greek}\p{M}]*(?: [\p{Script=Greek}][\p{Script=Greek}\p{M}]*)*/gu, '<span lang="grc">$&</span>') + '</p>'
  : '';
 const body = comparison + witnessList + (option?.note ? '<p>' + esc(option.note) + '</p>' : '');
 if (!option?.edition) return body;
 const description = option.edition.description || 'Original-text edition';
 return body + `<details class="transmission-edition"><summary>Original-text edition</summary><p>${esc(description)}</p>${option.edition.url ? link(option.edition.url, 'Open edition') : ''}</details>`;
}

export function sourcePassageLink(p, entry, authors, base = import.meta.url) {
 const author = authors.get(Number(p.chapter || entry?.chapter));
 if (!author) return null;
 const url = new URL('./read/' + encodeURIComponent(author.slug) + '/', base);
 if (p.translationId) url.searchParams.set('translation', p.translationId);
 url.searchParams.set('witness', '1');
 url.hash = p.translationId && p.translationId !== entry?.defaultTranslationId
  ? 'edition-' + p.id + '-' + p.translationId : p.id;
 return url.href;
}

function witnessLocations(entry, passage, source) {
 const witnesses = entry.options[passage.translationId || entry.defaultTranslationId]?.witnesses || [];
 return [...new Set(witnesses.filter(w => w.authorId === source).map(w => [w.work, displayLocator(w.locator)].filter(Boolean).join(' · ')).filter(Boolean))];
}

export function sourceGroups(data, authors, {query = '', chapter = '', source = ''} = {}) {
 const ref = parseReference(query, authors.values());
 const words = ref ? [] : norm(query.trim()).split(/\s+/).filter(Boolean);
 const groups = [];
 for (const s of data.sources || []) {
  if (source && s.id !== source) continue;
  const preferred = new Map();
  for (const p of s.passages || []) {
   const e = data.entries[p.id], author = authors.get(Number(p.chapter));
   if (!e || !author || (chapter && Number(p.chapter) !== Number(chapter))) continue;
   if (ref && !matchesReference(p, ref)) continue;
   const locations = witnessLocations(e, p, s.id);
   const fields = norm([s.name, author.name, ...(author.aliases || []), reference(p, e), p.id, ...locations].join(' '));
   if (words.some(word => !fields.includes(word))) continue;
   const rank = (p.translationId === e.defaultTranslationId ? 2 : 0) + (p.scope === 'selected-reading' ? 1 : 0);
   // A single passage can have two DK numbers. Match either citation, but
   // count it once and link to the same reader card from both searches.
   const id=e.aliasOf||p.id;
   const previous = preferred.get(id);
   if (!previous || rank > previous.rank) preferred.set(id, {...p, id, locations, rank});
  }
  const passages = [...preferred.values()].sort((a, b) => Number(a.chapter) - Number(b.chapter) || a.id.localeCompare(b.id, 'en', {numeric:true, sensitivity:'base'}));
  if (passages.length) groups.push({...s, passages});
 }
 return groups.sort((a, b) => a.name.localeCompare(b.name, 'en'));
}

export function sourceDirectoryMarkup(groups, data, authors, expand = false, base = import.meta.url) {
 return groups.map(group => {
  const links = group.passages.map(p => {
   const entry = data.entries[p.id], author = authors.get(Number(p.chapter));
   const location = p.locations || witnessLocations(entry, p, group.id);
   const detail = [...location, scopeLabel(p.scope)].filter(Boolean).join(' · ');
   return `<li><a href="${esc(sourcePassageLink(p, entry, authors, base))}">${esc(author.name)} · ${esc(reference(p, entry))}</a>${detail ? '<small>' + esc(detail) + '</small>' : ''}</li>`;
  }).join('');
  return `<details class="source-group" id="source-${esc(group.id)}" ${expand ? 'open' : ''}><summary><strong>${esc(group.name)}</strong><span>${group.passages.length} passage${group.passages.length === 1 ? '' : 's'}</span></summary><ul class="source-passages">${links}</ul></details>`;
 }).join('');
}

if(typeof document!=='undefined'){
 let data,pending;
 const load=()=>data?Promise.resolve(data):(pending??=fetch(new URL('./data/transmission.json',import.meta.url)).then(r=>{if(!r.ok)throw Error('Source records unavailable');return r.json();}).then(value=>{if(!value.entries||!Array.isArray(value.sources))throw Error('Source records incomplete');data=value;return value;}).catch(error=>{pending=null;throw error;}));
 async function fill(details){
  const id=details.dataset.transmissionId,option=details.dataset.transmissionOption||'',target=details.querySelector('.transmission-content');if(!target)return;
  if (target.querySelector('.transmission-edition, .transmission-witnesses')) return;
  target.setAttribute('aria-busy','true');
  try{const records=await load();if(details.isConnected&&details.dataset.transmissionId===id&&(details.dataset.transmissionOption||'')===option)target.innerHTML=transmissionMarkup(records.entries[id],option);}
  catch{target.innerHTML='<p>The source record could not load.</p><button type="button" data-transmission-retry>Try again</button>';}
  finally{target.setAttribute('aria-busy','false');}
 }
 document.addEventListener('toggle',event=>{const target=event.target;if(target.matches?.('details.transmission')&&target.open)fill(target);},true);
 document.addEventListener('click',event=>{const retry=event.target.closest('[data-transmission-retry]');if(retry)fill(retry.closest('.transmission'));});
 if(document.querySelector('[data-sources-page]')){
  const input=document.getElementById('source-filter'),select=document.getElementById('source-thinker'),status=document.getElementById('source-status'),directory=document.getElementById('source-directory');
  const params=new URLSearchParams(location.search),source=params.get('source')||'';
  let chapter=params.get('chapter')||'',filtersEdited=false,authors,timer,initializing=false;
  input.value=(params.get('q')||'').slice(0,100);
  const reset=document.createElement('button');
  reset.type='button';reset.className='search-reset';reset.textContent='Reset';
  reset.hidden=!input.value&&!chapter;
  document.querySelector('.discovery-heading').append(reset);
  function render(save=true){
   reset.hidden=!input.value&&!select.value;
   const groups=sourceGroups(data,authors,{query:input.value,chapter:select.value,source}),count=new Set(groups.flatMap(s=>s.passages.map(p=>p.id))).size;
   status.textContent=`${groups.length} source${groups.length===1?'':'s'} · ${count.toLocaleString('en-GB')} linked passage${count===1?'':'s'}`;
   directory.innerHTML=sourceDirectoryMarkup(groups,data,authors,!!source||groups.length===1||(input.value.trim()&&count<=12))||'<p class="source-empty">No source records match these filters.</p>';
   if(source)status.innerHTML+=` · <a href="${esc(new URL('./sources/',import.meta.url).href)}">All sources</a>`;
   if(save){const url=new URL(location.href);url.search='';if(input.value.trim())url.searchParams.set('q',input.value.trim());if(select.value)url.searchParams.set('chapter',select.value);if(source)url.searchParams.set('source',source);history.replaceState(null,'',url.href);}
  }
  async function initialize(){
   if(initializing)return;
   initializing=true;
   status.textContent='Opening the source records…';
   try{
    const [records,catalogue]=await Promise.all([load(),fetch(new URL('./data/catalogue.json',import.meta.url)).then(r=>{if(!r.ok)throw Error('Catalogue unavailable');return r.json();})]);
    authors=new Map(catalogue.entries.map(a=>[a.dk,a]));
    const chapters=[...new Set(records.sources.flatMap(s=>s.passages.map(p=>p.chapter)))].sort((a,b)=>a-b);
    select.innerHTML='<option value="">All thinkers</option>'+chapters.filter(ch=>authors.has(ch)).map(ch=>`<option value="${ch}">DK ${ch} · ${esc(authors.get(ch).name)}</option>`).join('');
    select.value=chapter;
    if(select.selectedIndex<0)select.value='';
    render(filtersEdited);
   } catch {
    status.textContent = 'Filtering is unavailable. Browse the sources below. ';
    const retry = document.createElement('button');
    retry.type = 'button';
    retry.textContent = 'Try again';
    retry.addEventListener('click', initialize, {once:true});
    status.append(retry);
   } finally {initializing=false;}
  }
  function applyFilters(){if(authors)render();else initialize();}
  reset.addEventListener('click',()=>{
   clearTimeout(timer);
   input.value='';chapter='';select.value='';filtersEdited=true;
   input.focus();applyFilters();
  });
  input.addEventListener('input',()=>{filtersEdited=true;clearTimeout(timer);timer=setTimeout(applyFilters,100);});
  select.addEventListener('change',()=>{chapter=select.value;filtersEdited=true;clearTimeout(timer);applyFilters();});
  // Browsing the complete directory needs only the groups already in the HTML.
  if(source||chapter||input.value||!directory.querySelector('.source-group'))initialize();
 }
}
