import {contextFor, entriesFor, loadContext, positionOf, sensesOf, uncertainForm} from './context.js';
import {foldGreek} from './lsj.js';

const limit = 30;
const plural = (n, term) => n + ' ' + term + (n === 1 ? '' : 's');

// A free lookup can return unrelated homonyms. Only give senses from the
// article selected for this occurrence, or one unambiguous exact lemma.
function glosses(fit, lookup) {
  function matching(entries) {
    return entries.filter(entry => entry.entryKind !== 'source-fragment' &&
      (fit.entryId ? entry.entryId === fit.entryId : entry.headword.normalize('NFC') === fit.headword));
  }
  let matches = matching(entriesFor([],fit));
  if (!matches.length) {
    const result = lookup();
    if (result.match === 'exact') matches = matching(result.entries);
  }
  if (matches.length !== 1) return [];
  // Some short extracts in LSJ begin with etymologies or cross-references.
  return sensesOf(matches[0],fit).slice(0,3).filter(sense =>
    sense.length <= 48 && /^[a-zA-Z][a-zA-Z’ ,?'-]*\.?$/.test(sense) &&
    !/^(?:weorc|ibid|cf|adv|conj|prep)\b/i.test(sense)
  ).slice(0,2);
}

// The longest speeches have thousands of words. Build the occurrence
// anchors in a single pass, retaining contextFor's spelling and neighbour checks.
export function passageWords(id, buttons, dictionary, contexts, lookupWord) {
  const words = buttons.map(button => button.dataset.greekWord.normalize('NFC'));
  const byLemma = new Map();
  words.forEach((word,index) => {
    const anchor = {id,index,count:words.length,before:words[index-1] || '',after:words[index+1] || ''};
    const fit = contextFor(contexts,anchor,word,uncertainForm(buttons[index]),dictionary);
    if (!fit?.headword || fit.caution) return;
    // The same article may come from the form index or a spelling-specific
    // supplement. Keep both grammatical readings of a lemma on one row.
    const article = fit.entryId || (fit.supplement?.length === 1 ? fit.supplement[0].entryId : '');
    const key = fit.headword + '/' + article;
    if (!byLemma.has(key)) {
      const senses = glosses(fit, () => lookupWord(dictionary,word));
      byLemma.set(key, {headword:fit.headword, senses, uses:[], forms:new Set(), parse:fit.parse});
    }
    const group = byLemma.get(key);
    group.uses.push({button:buttons[index],index,word});
    group.forms.add(word);
  });
  return [...byLemma.values()];
}

// Start with vocabulary and leave frequent function words for later. Keep
// the study cards in reading order, even after choosing a later occurrence.
export function quickStudy(groups, query = '') {
  const content = groups.filter(group => !/\b(article|conjunction|particle|preposition|pronoun|relative|demonstrative)\b/.test(group.parse));
  return [...new Set([...content,...groups])].slice(0,10)
    .map(group => group.uses[preferredUse(group,query)]).sort((a,b) => a.index-b.index).map(use => use.button);
}

// Searching an inflected form should take the reader to that form even
// when the same lemma appeared in a different case earlier in the text.
function preferredUse(group, query) {
  const text = foldGreek(query);
  if (!text) return 0;
  // A printed form can itself be the lemma (πόλις after πόλεως), or
  // differ from an earlier use only in accent (ὡς and ὣς).
  const printed = query.trim().normalize('NFC');
  const exact = group.uses.findIndex(use => use.word === printed);
  if (exact >= 0) return exact;
  const folded = group.uses.findIndex(use => foldGreek(use.word) === text);
  if (folded >= 0) return folded;
  if (text === foldGreek(group.headword)) return 0;
  return Math.max(0,group.uses.findIndex(use => foldGreek(use.word).includes(text)));
}

export function matchesWord(group, query) {
  const text = foldGreek(query);
  return [group.headword,...group.forms,...group.senses].some(value => foldGreek(value).includes(text));
}

// Keep each occurrence intact. Alternative dictionary parses and the Greek
// words around it do not describe the card the reader actually saved.
export function filterSavedWords(cards, query) {
  const terms = foldGreek(query).split(/\s+/).filter(Boolean);
  if (!terms.length) return cards;
  return cards.filter(({form,fit,glosses,source}) => {
    const title = typeof source?.title === 'string' ? source.title : '';
    const text = foldGreek([form,fit?.headword,fit?.parse,...(glosses || []),title,
      title.replace(/\s+/g,'')].join(' '));
    return terms.every(term => text.includes(term));
  });
}

export function openWordList(passage, {load,lookupWord}, onStudy) {
  const scope = passage.querySelector('.parallel-text > .original-text');
  const buttons = [...(scope?.querySelectorAll('.greek-word[data-greek-word]') || [])];
  const anchor = buttons.length && positionOf(buttons[0]);
  const dialog = document.createElement('dialog');
  dialog.className = 'word-list-dialog';
  dialog.setAttribute('aria-labelledby','word-list-title');
  dialog.innerHTML = `<div class="word-list-head">
    <h2 id="word-list-title">Passage vocabulary</h2>
    <button type="button" aria-label="Close passage vocabulary" autofocus>×</button></div>
    <div class="word-list-tools">
      <input type="search" aria-label="Filter by Greek word or LSJ sense" placeholder="Greek word or English sense" hidden>
      <span role="status">Opening LSJ…</span>
      <button type="button" data-retry hidden>Try again</button>
    </div>
    <ul class="word-list-rows" aria-labelledby="word-list-title" hidden></ul>
    <div class="word-list-foot" hidden>
      <span role="status"></span>
      <button type="button" data-clear hidden>Clear</button>
      <button type="button" data-batch aria-haspopup="dialog"></button>
      <button type="button" data-study aria-haspopup="dialog" hidden></button>
    </div>`;
  const header = dialog.querySelector('.word-list-head button');
  const search = dialog.querySelector('input');
  const status = dialog.querySelector('[role=status]');
  const retry = dialog.querySelector('[data-retry]');
  const list = dialog.querySelector('ul');
  const foot = dialog.querySelector('.word-list-foot');
  const hint = foot.querySelector('[role=status]');
  const clear = foot.querySelector('[data-clear]');
  const batch = foot.querySelector('[data-batch]');
  const study = foot.querySelector('[data-study]');
  document.body.append(dialog);
  dialog.addEventListener('close', () => dialog.remove(), {once:true});
  header.onclick = () => dialog.close();
  dialog.onclick = event => {
    if (event.target !== dialog) return;
    const r = dialog.getBoundingClientRect();
    if (event.clientX < r.left || event.clientX > r.right || event.clientY < r.top || event.clientY > r.bottom) dialog.close();
  };
  dialog.showModal();
  function start(words) {
    if (!words.length || !words.every(button => button.isConnected && scope.contains(button))) {
      header.focus();
      status.textContent = 'The passage changed. Close this list and open it again.';
      search.hidden = list.hidden = foot.hidden = true;
      return;
    }
    dialog.close();
    onStudy(words);
  }
  function render(groups) {
    const words = buttons.map(button => button.textContent);
    const rows = groups.map(group => {
      const row = document.createElement('li');
      row.innerHTML = `<label><input type="checkbox">
        <span><b lang="grc"></b><span class="word-list-forms" lang="grc"></span>
        <span class="word-list-senses"></span></span></label>`;
      row.querySelector('b').textContent = group.headword;
      const forms = [...group.forms];
      if (forms.length !== 1 || forms[0] !== group.headword) {
        row.querySelector('.word-list-forms').textContent = forms.join(' · ');
      }
      row.querySelector('.word-list-senses').textContent = group.senses.join(' · ');
      const check = row.querySelector('input');
      const count = document.createElement('span');
      count.className = 'word-list-count';
      count.textContent = plural(group.uses.length,'use');
      row.append(count);
      let pick;
      if (group.uses.length > 1) {
        // The same lemma can have different functions in a single sentence.
        // Each choice keeps its exact study card, including the surrounding text.
        pick = document.createElement('select');
        pick.setAttribute('aria-label','Choose occurrence of ' + group.headword);
        for (const {index,word} of group.uses) {
          const left = words.slice(Math.max(index-2,0),index).join(' ');
          const right = words.slice(index+1,index+3).join(' ');
          pick.add(new Option(`${index+1} · ${left} ‹${word}› ${right}`));
        }
        pick.onchange = () => { check.checked = true; };
        count.append(pick);
      }
      list.append(row);
      return {row,group,check,pick,selected:() => group.uses[pick?.selectedIndex || 0]};
    });
    let quick;
    const omitted = buttons.length - groups.reduce((n,group) => n + group.uses.length,0);
    function update() {
      const n = rows.filter(item => item.check.checked).length;
      for (const {check,pick,group} of rows) {
        check.disabled = !check.checked && n >= limit;
        if (pick) {
          pick.disabled = check.disabled;
          if (!check.checked) pick.selectedIndex = preferredUse(group,search.value);
          pick.parentElement.firstChild.textContent = pick.selectedIndex || check.checked
            ? (pick.selectedIndex + 1) + ' of ' + group.uses.length : plural(group.uses.length,'use');
        }
      }
      clear.hidden = study.hidden = !n;
      batch.hidden = !!n;
      batch.disabled = !quick.length;
      study.textContent = 'Study ' + plural(n,'word');
      hint.textContent = n ? n + ' of ' + Math.min(limit,rows.length) + ' selected'
        : rows.length > limit ? 'Choose up to 30 words' : 'Choose words to study';
    }
    function filter() {
      const visible = [];
      for (const {row,group} of rows) {
        row.hidden = !matchesWord(group,search.value);
        if (!row.hidden) visible.push(group);
      }
      const n = visible.length;
      status.textContent = n ? plural(n,'headword') + ' · AI readings · LSJ senses' +
        (omitted ? ' · ' + omitted + ' omitted' : '') : 'No matching words.';
      quick = quickStudy(visible,search.value);
      batch.textContent = 'Quick study · ' + quick.length;
      list.scrollTop = 0;
      update();
    }
    list.onchange = update;
    search.oninput = filter;
    search.hidden = groups.length <= 10;
    clear.onclick = () => {
      for (const {check} of rows) check.checked = false;
      update();
      (batch.disabled ? search : batch).focus();
    };
    study.onclick = () => start(rows.filter(item => item.check.checked)
      .map(item => item.selected()).sort((a,b) => a.index-b.index).map(use => use.button));
    batch.onclick = () => start(quick);
    list.hidden = foot.hidden = false;
    filter();
  }
  async function prepare() {
    if (!anchor) {
      status.textContent = 'No Greek words in this passage.';
      return;
    }
    if (!retry.hidden) header.focus();
    retry.hidden = true;
    status.textContent = 'Opening LSJ…';
    const [dictionary,contexts] = await Promise.all([load().catch(() => null),loadContext()]);
    if (!dialog.open) return;
    if (!dictionary || !contexts) {
      status.textContent = 'Could not load the dictionary or Greek readings.';
      retry.hidden = false;
      return;
    }
    const groups = passageWords(anchor.id,buttons,dictionary,contexts,lookupWord);
    if (!groups.length) {
      status.textContent = 'No contextual readings for these words.';
      return;
    }
    render(groups);
  }
  retry.onclick = prepare;
  prepare();
}
