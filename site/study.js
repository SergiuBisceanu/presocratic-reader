import {canExportAnki, downloadAnki} from './anki.js';
import {filterSavedWords, openWordList} from './word-list.js';
import {startPractice} from './practice.js';
import {grammarHelp} from './grammar.js';
import {positionOf, uncertainForm, loadContext, contextFor, contextMarkup, entriesFor, sensesOf} from './context.js';
import {clearMatch, revealMatch} from './text-search.js';

const key = 'presocratic.vocabulary';
const word = '.greek-word[data-greek-word]';
const limit = 30;
const esc = value => String(value).replace(/[&<>"']/g, ch =>
  ({'&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;'})[ch]);

// Use the original text nodes, including punctuation, gaps and editorial signs.
// A <br> must separate words in a poem even though textContent omits it.
function excerpt(range, before) {
  const part = range.cloneContents();
  for (const br of part.querySelectorAll('br')) br.replaceWith(' ');
  const pieces = part.textContent.replace(/\s+/gu, ' ').match(/\s+|\S+/gu) || [];
  if (pieces.length <= 9) return pieces.join('');
  return before ? '…\u00a0' + pieces.slice(-9).join('').trimStart() : pieces.slice(0,9).join('').trimEnd() + '\u00a0…';
}

function sourceOf(button) {
  const passage = button.closest('.fragment,.poem-passage,.papyrus-line');
  if (!passage) return;
  const ref = passage.querySelector('.fragment-ref, h3 a, .verse-number');
  if (!ref) return;
  const url = new URL(ref.href);
  const chapter = new URL('./read/',import.meta.url);
  const thread = new URL('./one-and-many/',import.meta.url);
  if (url.origin===thread.origin && url.pathname===thread.pathname) {
    return {path:'one-and-many',hash:url.hash,title:passage.querySelector('.thread-heading')?.firstElementChild.textContent.replace('↗','').trim()+' · '+ref.textContent};
  }
  if (!url.href.startsWith(chapter.href)) return;
  const path = url.pathname.slice(chapter.pathname.length);
  const label = passage.getAttribute('aria-label') || ref.getAttribute('aria-label') || ref.textContent;
  return {path, hash:url.hash, title:document.querySelector('main h1')?.textContent + ' · ' + label};
}

// Rebuild links from the reader's own paths. Never treat stored data as a URL.
export function sourceLink(source,card) {
  if (!source || (source.path!=='one-and-many' && !/^[a-z0-9-]+\/(?:poem\/|papyri\/)?$/.test(source.path)) ||
      !/^#[\w%.-]+$/.test(source.hash) || typeof source.title !== 'string') return '';
  const url = new URL(source.path==='one-and-many'?'./one-and-many/':'./read/' + source.path,import.meta.url);
  url.searchParams.set('show','original');
  // The poem's context records distinguish poem-b8 from the printed heading #b8.
  const passage = (source.path.endsWith('/poem/') ? 'poem-' : '') + source.hash.slice(1);
  const anchor=card?.anchor;
  if(anchor && anchor.id===passage && Number.isInteger(anchor.index) &&
      anchor.index>=0 && anchor.index<10000 && typeof card.form==='string'){
    url.searchParams.set('word',anchor.index+1);
    url.searchParams.set('match',card.form);
  }
  url.hash = source.hash;
  return `<a class="study-source" data-close-dialog href="${esc(url.href)}">${esc(source.title)} →</a>`;
}

// The poem and papyri use native fragment navigation, without the chapter
// router. A saved occurrence may be many screens below the poem heading.
function restoreStandaloneWord(main, tools) {
  const {hash, searchParams} = new URL(location.href);
  const poem = main.querySelector('#show-originals');
  // An explicit choice survives a return visit. A link from Saved words
  // can show the Greek for this visit without changing that preference.
  const controls = main.querySelector('.poem-controls,.text-view');
  for (const input of controls.querySelectorAll('input')) {
    const key = 'presocratic.' + (input.name || input.id);
    try {
      const selected = localStorage.getItem(key);
      if (selected === input.id) input.checked = true;
      if (input.type === 'checkbox' && selected === 'off') input.checked = false;
    } catch {}
    input.addEventListener('change', () => {
      try { localStorage.setItem(key, input.checked ? input.id : 'off'); } catch {}
    });
  }
  if (searchParams.get('show') !== 'original') return;
  if (poem) poem.checked = true;
  else if (main.querySelector('#view-en:checked')) main.querySelector('#view-both').checked = true;
  const number = searchParams.get('word'), form = searchParams.get('match');
  if (!hash || !/^[1-9]\d{0,4}$/.test(number) || !form || form.length > 200) return;
  // Bare section links inherit the query. Only mark an explicit study link.
  const savedHashes = new Set([hash]);
  const reveal = () => {
    clearMatch();
    if (!savedHashes.has(location.hash)) return;
    const target = document.getElementById(location.hash.slice(1));
    const scope = poem ? target?.closest('.poem-passage')?.querySelector('.poem-original')
      : target?.matches('.papyrus-line') && target.querySelector('.papyrus-greek');
    if (!scope || !main.contains(scope)) return;
    // An off-screen passage may still be plain text. Do not substitute
    // another occurrence or accept a change of accent in a revised text.
    if (!scope.querySelector(word)) tools.enhance(scope);
    const button = scope.querySelectorAll(word)[Number(number)-1];
    if (button?.dataset.greekWord.normalize('NFC') !== form.normalize('NFC')) return;
    tools.setWordTabStop(button);
    revealMatch(scope, form, number);
    return button;
  };
  window.addEventListener('hashchange', reveal);
  // Two lines may have the same form at the same position. Moving between
  // them changes only the hash. Revisiting one fires no hashchange at all.
  document.addEventListener('click', event => {
    const link = event.target.closest('a.study-source');
    if (!link || link.pathname !== location.pathname || link.search !== location.search ||
        event.defaultPrevented || event.button || event.metaKey ||
        event.ctrlKey || event.shiftKey || event.altKey) return;
    link.closest('dialog')?.close();
    savedHashes.add(link.hash);
    if (link.hash === location.hash) {
      event.preventDefault();
      reveal()?.focus({preventScroll:true});
    }
  });
  // Wait for the browser to position the heading and lay out the Greek font.
  document.fonts.ready.then(() => requestAnimationFrame(reveal));
}

function occurrence(button, scopes) {
  const parent = button.closest(scopes);
  const scope = button.closest('p');
  const range = document.createRange();
  range.selectNodeContents(scope && parent.contains(scope) ? scope : parent);
  const after = range.cloneRange();
  range.setEndBefore(button);
  after.setStartAfter(button);
  return {
    form: button.dataset.greekWord.normalize('NFC'),
    printed: button.textContent,
    source: sourceOf(button),
    contextBefore: excerpt(range, true),
    contextAfter: excerpt(after, false),
    anchor: positionOf(button),
    uncertain: uncertainForm(button)
  };
}

// A form can play two quite different roles even within a single sentence.
const wordKey = ({form,anchor}) => anchor ? JSON.stringify([form,anchor.id,anchor.index]) : form;
export function readVocabulary(json, logeionUrl) {
  const records = new Map();
  try {
    for (const item of JSON.parse(json)) {
      // Earlier cards for Democritus B225 put the diaeresis on omega.
      // The form is also a neighbour in the preceding word's anchor.
      if (item?.anchor?.id === '68-B-225') {
        for (const [object,fields] of [[item,['form','printed','contextAfter']],[item.anchor,['after']]]) {
          for (const key of fields) if (typeof object[key] === 'string') {
            object[key] = object[key].replace('λώ\u0308ιον','λώϊον');
          }
        }
      }
      if (typeof item?.form !== 'string' || !logeionUrl(item.form, true)) continue;
      if (!['printed','contextBefore','contextAfter'].every(k => typeof item[k] === 'string')) continue;
      records.set(wordKey(item), item);
    }
  } catch { /* Missing or damaged browser data */ }
  return records;
}

// Review intervals use local calendar days. Extra repetitions on the
// same day never promote a card through several intervals.
const intervals = [1,3,7,14,30,60,120];
export function studyDay(date = new Date()) {
  return Date.UTC(date.getFullYear(),date.getMonth(),date.getDate()) / 86400000;
}
function validReview(review) {
  return Number.isInteger(review?.due) && Number.isInteger(review.level) &&
    review.level>=-1 && review.level<intervals.length;
}
export function nextReview(previous, known, today = studyDay()) {
  if (!known) return {level:-1,due:today};
  const prior = validReview(previous) ? previous : null;
  if (prior?.due > today) return prior;
  const level = Math.min((prior?.level ?? -1)+1, intervals.length-1);
  return {level,due:today+intervals[level]};
}
export function dueCards(cards, today=studyDay()) {
  const due = card => validReview(card.review) ? card.review.due : today+1;
  return cards.filter(card=>card.ready && (!validReview(card.review) || due(card)<=today))
    .sort((a,b)=>due(a)-due(b));
}

export function vocabulary(logeionUrl, storage = () => localStorage, getLocks = () => globalThis.navigator?.locks) {
  let records = new Map();
  const pending = new Map();
  const observers = new Set();
  let temporary = false;
  function notify() { for (const update of observers) update(); }
  function refresh() {
    if (!temporary) {
      try { records = readVocabulary(storage().getItem(key) || '[]', logeionUrl); }
      catch { temporary = true; }
    }
    for (const [id, card] of pending) {
      if (!card) records.delete(id);
      else if (card.grade) {
        const old=records.get(id);
        if (old) records.set(id,{...old,review:nextReview(old.review,card.grade.known,card.grade.today)});
      } else if (!records.has(id)) records.set(id,card);
    }
  }
  function flush() {
    if (!pending.size) return;
    refresh();
    pending.clear();
    if (temporary) return;
    try { storage().setItem(key, JSON.stringify([...records.values()])); }
    catch { temporary = true; }
    notify();
  }
  // Another tab can change this list while a dictionary or notebook is open.
  // Re-read inside the lock and apply the requested action even if the
  // corresponding storage event has not arrived yet.
  function set(item, keep) {
    const {form,printed,contextBefore,contextAfter,uncertain,source,anchor} = item;
    pending.set(wordKey(item), keep ? {form,printed,contextBefore,contextAfter,uncertain,source,anchor} : null);
    return commit();
  }
  function grade(item,known) {
    const id=wordKey(item);
    if (!records.has(id)) return;
    if (pending.has(id)) flush();
    pending.set(id,{grade:{known,today:studyDay()}});
    return commit();
  }
  async function commit() {
    // Keep rapid clicks responsive while the browser grants the lock.
    refresh();
    notify();
    if (!temporary) {
      try {
        const locks = getLocks();
        if (locks) return await locks.request(key, flush);
      } catch { /* Storage may still work without Web Locks. */ }
    }
    flush();
  }
  return {
    refresh, set, grade,
    // A navigation can discard the tab before an asynchronous lock is granted.
    flush,
    observe(update) {
      observers.add(update);
      return () => observers.delete(update);
    },
    notify,
    get items() { return [...records.values()]; },
    get temporary() { return temporary; },
    has: item => records.has(wordKey(item))
  };
}

export function readingMarkup(card, result, formatAnalysis, logeionUrl, analyses = [], fit) {
  if (fit?.caution) return contextMarkup(fit);
  const {form,uncertain} = card;
  const entries = entriesFor(result?.entries.filter(entry => entry.entryKind !== 'source-fragment') || [],fit);
  const note = uncertain ? '<p class="study-note">Includes supplied or uncertain letters.</p>' : '';
  const approx = entries.length && result?.match === 'folded' ? '<p class="study-note">Approximate accent match.</p>' : '';
  const morpho = logeionUrl(form, true);
  const link = morpho ? `<a class="to-morpho" href="${esc(morpho)}" target="_blank" rel="noopener noreferrer" aria-label="Analyse ${esc(form)} in Morpho (opens in a new tab)">Morpho ↗</a>` : '';
  if (fit) analyses.push(fit.parse);
  const senses = entries.map(entry => {
    const parses = [...new Set((entry.analyses || []).map(formatAnalysis).filter(Boolean))];
    if (!fit) analyses.push(...parses);
    const meanings = sensesOf(entry,fit).slice(0,3).map(esc);
    const lemma = logeionUrl(entry.headword);
    const name = `<span lang="grc">${esc(entry.headword)}</span>`;
    const label = lemma ? `<a href="${esc(lemma)}" target="_blank" rel="noopener noreferrer" aria-label="Look up ${esc(entry.headword)} in Logeion (opens in a new tab)">${name} ↗</a>` : name;
    return `<div class="study-lemma">${label} ${meanings.join(' · ')}</div>` +
      (parses.length ? `<ul>${parses.map(p => `<li>${esc(p)}</li>`).join('')}</ul>` : '<p class="study-note">No local parse for this headword.</p>');
  }).join('');
  if (fit) {
    const matches = senses ? `<details class="other-readings"><summary>LSJ senses and possible forms</summary>${approx}${senses}</details>` : '';
    return contextMarkup(fit) + link + matches;
  }
  return link + note + approx + (senses || `<p>${result ? 'No local reading for this form.' : 'The local dictionary could not load.'}</p>`);
}

function showStudy(cards, saved, {load, lookupWord, formatAnalysis, logeionUrl}, practice, notebook) {
  const dialog = document.createElement('dialog');
  dialog.className = 'study-dialog';
  dialog.setAttribute('aria-labelledby', 'study-title');
  dialog.innerHTML = `<div class="study-header">
    <h2 id="study-title">${notebook ? 'Saved words' : 'Greek word study'}</h2>
    <button type="button" aria-label="Close word study" autofocus>×</button></div>
    <input type="search" class="study-filter" placeholder="Word, sense, case or source"
      aria-label="Filter saved words by word, sense, grammar or source" spellcheck="false" hidden>
    <div class="study-content"><p role="status">Opening LSJ…</p></div>`;
  document.body.append(dialog);
  const stopWatching = saved.observe(refreshList);
  dialog.addEventListener('close', () => { stopWatching(); dialog.remove(); }, {once: true});
  dialog.querySelector('.study-header button').onclick = () => dialog.close();
  dialog.onclick = event => {
    if (event.target !== dialog) return;
    const r = dialog.getBoundingClientRect();
    if (event.clientX < r.left || event.clientX > r.right || event.clientY < r.top || event.clientY > r.bottom) dialog.close();
  };
  dialog.showModal();
  const content = dialog.querySelector('.study-content');
  const search = dialog.querySelector('.study-filter');
  const rows = new WeakMap();
  search.oninput = () => renderList(!data);
  let data, contexts, updateButtons = [];
  const run = (group=cards,dueOnly=false) => {
    search.hidden = true;
    const ready=dueOnly ? dueCards(group) : group.filter(card=>card.ready);
    startPractice(content,ready,()=>{
      if (notebook) {
        cards = prepare(saved.items);
        if (!cards.length) return dialog.close();
      }
      renderList(!data);
      (content.querySelector('[data-practise]:not([hidden])') || search).focus();
    },dueOnly?0:group.length-ready.length,saved.grade);
  };
  function renderList(failed = false) {
    content.scrollTop = 0;
    search.hidden = !notebook || (cards.length < 2 && !search.value);
    const group = search.hidden ? cards : filterSavedWords(cards,search.value);
    const count = search.value.trim() ? group.length + ' of ' + cards.length + (cards.length === 1 ? ' word' : ' words')
      : cards.length + (cards.length === 1 ? ' word' : ' words') + ' · Grammar & senses';
    updateButtons = [];
    content.innerHTML = `<div class="study-intro">
      <span role="status">${failed ? 'Dictionary unavailable' : count}</span>
      <button type="button" data-practise>${failed ? 'Try again' : 'Practice'}</button>
      </div>${grammarHelp(group.flatMap(card => card.analyses))}<ol class="study-list"></ol>`;
    const action=content.querySelector('[data-practise]');
    action.onclick = failed ? () => analyse(practice) : () => run(group);
    if (!failed) {
      const tools = document.createElement('div');
      tools.className='study-actions';
      function tool(label, name, click) {
        const button=document.createElement('button');
        button.type='button';
        button.dataset[name]='';
        button.textContent=label;
        button.onclick=click;
        tools.append(button);
        return button;
      }
      if (notebook) {
        const due=dueCards(group);
        const scheduled=group.filter(card=>card.ready && validReview(card.review));
        if (scheduled.length && due.length) tool('Review due ('+due.length+')','due',()=>run(group,true));
        if (scheduled.length && !due.length) {
          const days=Math.min(...scheduled.map(card=>card.review.due))-studyDay();
          const info=document.createElement('span');
          info.textContent=days===1?'Next review tomorrow':'Next review in '+days+' days';
          tools.append(info);
        }
      } else if (cards.length>1) {
        const saveAll=tool('Save all','saveAll',async()=>{
          for (const card of cards) if (!saved.has(card)) await saved.set(card,true);
        });
        updateButtons.push(()=>{
          const complete=cards.every(card=>saved.has(card));
          saveAll.textContent=complete?saved.temporary?'Saved for this visit':'All saved':'Save all';
          saveAll.disabled=complete;
        });
      }
      const available=group.filter(canExportAnki).length;
      if (available) {
        const button=tool('Export to Anki'+(available<group.length?' ('+available+')':''),'anki',()=>downloadAnki(group));
        button.title='Download a tab-separated file with contextual readings for Anki';
      }
      if (tools.children.length) content.querySelector('.study-intro').after(tools);
    }
    if (!failed && !group.some(card=>card.ready)) {
      action.hidden=true;
      content.querySelector('.study-intro span').textContent=!group.length ? 'No matching words.' : group.some(card=>card.caution)
        ? 'No secure readings to practise.' : 'No local answers for these words. Try Morpho.';
    }
    const list = content.querySelector('ol');
    updateButtons.forEach(update=>update());
    group.forEach((card, i) => {
      // Preserve open dictionary details and avoid parsing every answer
      // again as a large saved list is narrowed one letter at a time.
      if (rows.has(card)) {
        const row = rows.get(card);
        row.querySelector('[data-save]').dataset.save = i;
        list.append(row);
        return;
      }
      const row = document.createElement('li');
      const context = notebook ? `${sourceLink(card.source,card)}<p class="study-context" lang="grc">${esc(card.contextBefore)}<b>${esc(card.printed)}</b>${esc(card.contextAfter)}</p>` : '';
      const heading = card.printed.replace(/^\[([^\]]+)$/u,'$1').replace(/^([^\[]+)\]$/u,'$1');
      row.innerHTML = `<div class="study-row"><h3 lang="grc">${esc(heading)}</h3>
        <button type="button" data-save="${i}"></button></div>${context}<div class="study-answer">${card.answer}</div>`;
      if (notebook && card.ready) {
        const label=document.createElement('span');
        label.className='study-next';
        const days=validReview(card.review)?card.review.due-studyDay():null;
        label.textContent=days===null?'New':days<=0?'Due':days===1?'Tomorrow':'In '+days+' days';
        row.querySelector('h3').after(label);
      }
      const button = row.querySelector('button');
      button.onclick = () => saved.set(card, !notebook && button.getAttribute('aria-pressed') !== 'true');
      function update() {
        const present = saved.has(card);
        button.textContent = notebook ? 'Remove' : present ? (saved.temporary ? 'This visit ✓' : 'Saved ✓') : 'Save word';
        button.setAttribute('aria-label', button.textContent + ' · ' + card.form);
        if (!notebook) button.setAttribute('aria-pressed', present);
      }
      list.append(row);
      if (notebook) rows.set(card,row);
      else updateButtons.push(update);
      update();
    });
  }
  function refreshList() {
    // Keep an active practice round intact until the reader returns to the list.
    if (!dialog.open || !content.querySelector('.study-list')) return;
    if (!notebook) return updateButtons.forEach(update => update());
    const items = saved.items;
    if (!items.length) return dialog.close();
    if (items.length === cards.length && items.every((item,i) => wordKey(item) === wordKey(cards[i]) && item.review?.due===cards[i].review?.due)) return;
    const offset = content.scrollTop;
    const index = document.activeElement?.dataset.save;
    cards = prepare(items);
    renderList(!data);
    content.scrollTop = offset;
    if (index != null) {
      const buttons = content.querySelectorAll('[data-save]');
      (buttons[Math.min(index,buttons.length-1)] || search).focus();
    }
  }
  function prepare(items) {
    return items.map(card => {
      const analyses = [];
      const fit = contextFor(contexts,card.anchor,card.form,card.uncertain,data);
      const result=data && lookupWord(data, card.form);
      const answer = readingMarkup(card,result,formatAnalysis,logeionUrl,analyses,fit);
      const caution=!!fit?.caution;
      const ready=!caution && (analyses.length>0 || !!result?.entries.some(entry=>
        entry.entryKind!=='source-fragment' && sensesOf(entry).length));
      const matches = fit?.headword && !caution ? entriesFor(result?.entries || [],fit).filter(entry=>
        fit.entryId ? entry.entryId===fit.entryId : entry.headword.normalize('NFC')===fit.headword) : [];
      const glosses=matches.length===1?sensesOf(matches[0],fit).slice(0,3):[];
      return {...card, answer, analyses,ready,caution,fit,glosses};
    });
  }
  async function analyse(direct) {
    [data,contexts] = await Promise.all([load().catch(() => null),loadContext()]);
    if (!dialog.open) return;
    cards = prepare(notebook ? saved.items : cards);
    if (!cards.length) return dialog.close();
    if (direct && cards.some(card=>card.ready)) run();
    else renderList(!data);
  }
  analyse(practice);
}

export function bindStudy(tools) {
  const {main,dialog,scopes,logeionUrl,setWordTabStop} = tools;
  const saved = vocabulary(logeionUrl);
  let updateDictionary;
  if (main.querySelector('.poem-controls,.text-view')) restoreStandaloneWord(main, tools);
  const chosen = new Set();
  let active = false;
  let highlighted = [];
  let opener;
  const tray = document.createElement('div');
  tray.className = 'study-tray';
  tray.hidden = true;
  tray.setAttribute('role','group');
  tray.setAttribute('aria-label','Study selected Greek words');
  tray.innerHTML = `<span role="status"></span>
    <button type="button" data-open-list aria-haspopup="dialog" hidden>Passage vocabulary</button>
    <button type="button" data-analyse aria-haspopup="dialog">Analyse</button>
    <button type="button" data-quiz aria-haspopup="dialog">Practice</button>
    <button type="button" data-stop aria-label="End word selection">×</button>`;
  document.body.append(tray);
  const status = tray.querySelector('[role=status]');
  const analyse = tray.querySelector('[data-analyse]');
  const quiz = tray.querySelector('[data-quiz]');

  function refresh() {
    const count = saved.items.length;
    for (const button of main.querySelectorAll('[data-vocabulary]')) {
      button.hidden = !count;
      button.textContent = `${saved.temporary ? 'Words this visit' : 'Saved words'} (${count})`;
    }
    updateDictionary?.();
  }
  saved.observe(refresh);
  function setup() {
    let tip = main.querySelector('.dictionary-tip');
    const poem = main.querySelector('.poem-controls,.text-view');
    if (!tip && poem) {
      tip = document.createElement('div');
      tip.className = 'dictionary-tip';
      poem.after(tip);
    }
    const nav = tip || main.querySelector('.home-opening .collection-links');
    if (!nav || nav.querySelector('[data-vocabulary]')) return;
    if (tip) {
      tip.innerHTML = `<button type="button" data-action="study" data-study-toggle aria-pressed="false">
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 6Q7 3 2 5v14q5-2 10 1 5-3 10-1V5q-5-2-10 1v14"/></svg>Study Greek</button>
        <span>Tap a word for grammar and meanings.</span>`;
    }
    nav.insertAdjacentHTML('beforeend','<button type="button" data-vocabulary aria-haspopup="dialog" hidden></button>');
    refresh();
  }
  function syncSaved() {
    saved.refresh();
    saved.notify();
  }
  syncSaved();
  setup();
  // Compare renders a second copy of the Greek outside the reader. A saved
  // word or a selection must point back to the same occurrence in the chapter.
  function matchingOriginal(button) {
    const anchor=positionOf(button);
    if (!anchor) return;
    const card=document.getElementById(anchor.id);
    const scope=card && main.contains(card) && card.querySelector('.parallel-text > .original-text');
    if (!scope) return;
    if (!scope.querySelector(word)) tools.enhance(scope);
    const replacement=scope.querySelectorAll(word)[anchor.index];
    const at=replacement && positionOf(replacement);
    if (at && at.id===anchor.id && at.count===anchor.count &&
        at.before===anchor.before && at.after===anchor.after &&
        replacement.dataset.greekWord.normalize('NFC')===button.dataset.greekWord.normalize('NFC') &&
        uncertainForm(button)===uncertainForm(replacement)) return replacement;
  }
  // Readers can select the printed Greek before the chapter download
  // finishes. The interactive chapter replaces those buttons. A translation
  // change can do the same for just one fragment. Restore by occurrence,
  // never by matching a word elsewhere in the new text.
  function restoreSelection() {
    const previous=active ? [...chosen] : highlighted;
    const next=[];
    for (const button of previous) {
      if (main.contains(button)) { next.push(button); continue; }
      const replacement=matchingOriginal(button);
      if (!replacement) return stop();
      next.push(replacement);
    }
    if (next.length>limit) return stop();
    clearWords();
    begin(main.querySelector('[data-study-toggle]') || next[0]);
    for (const button of next) pick(button);
  }
  new MutationObserver(changes=>{
    const replaced=changes.some(change=>change.target===main);
    if (replaced) setup();
    else if (changes.some(change=>[...change.addedNodes].some(el=>el.matches?.('.reader-toolbar')))) refresh();
    if (!active && !highlighted.length) return;
    if (replaced || [...chosen,...highlighted].some(button=>!main.contains(button))) restoreSelection();
  }).observe(main, {childList:true,subtree:true});
  window.addEventListener('pageshow',syncSaved);
  window.addEventListener('pagehide',saved.flush);
  window.addEventListener('storage',event => { if (!event.key || event.key === key) syncSaved(); });

  function updateTray() {
    const n = active ? chosen.size : highlighted.length;
    const valid = n > 0 && n <= limit;
    tray.hidden = !active && !n;
    document.body.classList.toggle('selecting-greek',active);
    document.body.classList.toggle('has-study-tray',!tray.hidden);
    analyse.hidden = quiz.hidden = !valid;
    const offerList = active && !n && !!main.querySelector('#fragment-jump');
    tray.querySelector('[data-open-list]').hidden=!offerList;
    status.textContent = n > limit ? 'Select up to ' + limit + ' words' :
      n ? n + (n === 1 ? ' word' : ' words') : offerList ? 'Tap words or browse' : 'Tap Greek words to study them together.';
    for (const button of main.querySelectorAll('[data-study-toggle]')) {
      button.setAttribute('aria-pressed',active);
    }
    const hint = main.querySelector('.dictionary-tip span');
    if (hint) hint.textContent = active ? 'Select words, then analyse or practice.' : 'Tap a word for grammar and meanings.';
  }
  function clearWords() {
    for (const button of chosen) button.removeAttribute('aria-pressed');
    chosen.clear();
  }
  function stop() {
    const target = main.contains(opener) && opener.getClientRects().length ? opener : chosen.values().next().value;
    if (tray.contains(document.activeElement)) target?.focus({preventScroll:true});
    clearWords();
    active = false;
    highlighted = [];
    opener = null;
    updateTray();
  }
  function begin(button) {
    opener = button;
    window.getSelection()?.removeAllRanges();
    highlighted = [];
    active = true;
    updateTray();
  }
  function pick(button) {
    if (!active || !main.contains(button) || !button.matches(word)) return false;
    setWordTabStop(button);
    if (chosen.has(button)) {
      chosen.delete(button);
      button.removeAttribute('aria-pressed');
    } else {
      if (chosen.size >= limit) { status.textContent = 'Up to ' + limit + ' words'; return true; }
      chosen.add(button);
      button.setAttribute('aria-pressed','true');
    }
    updateTray();
    return true;
  }
  function dictionaryActions(nav, origin) {
    updateDictionary = null;
    nav.querySelector('.study-dictionary')?.remove();
    nav.querySelector('.word-excerpt')?.remove();
    if (!origin?.matches(word)) return;
    const comparison = origin.closest('.comparison-original')?.closest('dialog');
    const button = comparison ? matchingOriginal(origin) : origin;
    if (!button || !main.contains(button)) return;
    const controls = document.createElement('div');
    controls.className = 'study-dictionary';
    controls.innerHTML = '<button type="button" data-add>Select more words</button><button type="button" data-keep></button>';
    nav.append(controls);
    const keep = controls.querySelector('[data-keep]');
    const item = occurrence(button,scopes);
    if (item.contextBefore.trim() || item.contextAfter.trim()) {
      const line = document.createElement('p');
      line.className = 'word-excerpt';
      line.lang = 'grc';
      const mark = document.createElement('mark');
      mark.textContent = item.printed;
      line.append(item.contextBefore,mark,item.contextAfter);
      nav.append(line);
    }
    const update = () => {
      keep.textContent = saved.has(item) ? saved.temporary ? 'Saved for this visit' : 'Saved ✓' : 'Save word';
      keep.setAttribute('aria-pressed',saved.has(item));
    };
    update();
    updateDictionary = update;
    keep.onclick = () => saved.set(item, keep.getAttribute('aria-pressed') !== 'true');
    controls.querySelector('[data-add]').onclick = () => {
      dialog.close();
      if (comparison) {
        comparison.close();
        // The reader can be in translation-only view behind Compare.
        if (!active) main.querySelector('[data-study-toggle]')?.click();
        button.scrollIntoView({block:'center',behavior:'instant'});
      }
      button.focus({preventScroll:true});
      if (!active) begin(button);
      if (!chosen.has(button)) pick(button);
    };
  }
  function open(practice) {
    if (highlighted.length && highlighted.length <= limit) {
      const selection = highlighted;
      begin(selection[0]);
      for (const button of selection) pick(button);
    }
    const items = [...chosen].filter(button => main.contains(button))
      .sort((a,b) => a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1);
    if (!items.length) { stop(); return; }
    showStudy(items.map(button => occurrence(button, scopes)), saved, tools, practice, false);
  }
  function listWords() {
    const passage=document.getElementById(main.querySelector('#fragment-jump')?.value);
    if (!passage) return;
    const scope=passage.querySelector('.parallel-text > .original-text');
    if (scope && !scope.querySelector('.greek-word')) tools.enhance(scope);
    stop();
    passage.tabIndex=-1;
    passage.focus({preventScroll:true});
    openWordList(passage,tools,buttons=>showStudy(buttons.map(b=>occurrence(b,scopes)),saved,tools,false,false));
  }
  tray.querySelector('[data-open-list]').onclick = listWords;
  analyse.onclick = () => open(false);
  quiz.onclick = () => open(true);
  tray.querySelector('[data-stop]').onclick = () => { stop(); window.getSelection()?.removeAllRanges(); };
  main.addEventListener('click', event => {
    if (event.target.closest('[data-action="word-list"]')) return listWords();
    const button = event.target.closest('[data-study-toggle]');
    if (button) {
      if (active) stop();
      else begin(button);
    }
    if (event.target.closest('[data-vocabulary]')) {
      syncSaved();
      if (saved.items.length) showStudy(saved.items,saved,tools,false,true);
    }
    if (event.target.closest('[data-view="english"],#view-en,#show-originals') && active) stop();
  });
  document.addEventListener('keydown', event => {
    if (event.defaultPrevented || tray.hidden || document.querySelector('dialog[open]')) return;
    if (event.key === 'Escape') {
      stop();
      window.getSelection()?.removeAllRanges();
    } else if (event.key === 'Enter' && event.shiftKey && !analyse.hidden && event.target.closest(word)) {
      event.preventDefault();
      open(false);
    }
  });

  // Preserve native selection and copying. Only offer the actions for a Greek
  // range within one passage, never for a selection spanning a translation.
  function selectionWords() {
    const selection = window.getSelection();
    if (!selection?.rangeCount || selection.isCollapsed || !main.contains(selection.anchorNode)) return [];
    const scopeFor = node => (node.nodeType === 1 ? node : node.parentElement)?.closest(scopes);
    const range = selection.getRangeAt(0);
    const left = scopeFor(range.startContainer), right = scopeFor(range.endContainer);
    if (!left || left !== right) return [];
    const words = [...left.querySelectorAll(word)].filter(button => range.intersectsNode(button));
    return words.length > 1 ? words : [];
  }
  let frame;
  document.addEventListener('selectionchange', () => {
    if (active || document.querySelector('dialog[open]')) return;
    cancelAnimationFrame(frame);
    frame = requestAnimationFrame(() => {
      if (active || tray.contains(document.activeElement)) return;
      const selection = selectionWords();
      if (selection.length || highlighted.length) {
        highlighted = selection;
        updateTray();
      }
    });
  });
  return {pick, dictionaryActions};
}
