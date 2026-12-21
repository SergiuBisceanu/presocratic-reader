// An analysis belongs to one occurrence in one edition. Free searches,
// witness quotations and older vocabulary cards have no passage anchor.
const normalized = button => button.dataset.greekWord.normalize('NFC');
const esc = value => String(value).replace(/[&<>"']/g, ch =>
  ({'&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;'})[ch]);

export function positionOf(button) {
  const scope = button.closest('.original-text,.poem-original,.papyrus-greek,.witness-text');
  if (!scope || scope.matches('.witness-text')) return;
  let id;
  if (scope.matches('.poem-original')) id = 'poem-' + scope.closest('.poem-passage')?.getAttribute('aria-labelledby');
  else if (scope.matches('.papyrus-greek')) id = scope.closest('.papyrus-line')?.id;
  else if (scope.matches('.parallel-text > .original-text')) id = scope.closest('.fragment')?.id;
  if (!id) return;
  const words = [...scope.querySelectorAll('.greek-word[data-greek-word]')];
  const index = words.indexOf(button);
  if (index < 0) return;
  return {id,index,count:words.length,
    before:index ? normalized(words[index-1]) : '',
    after:index+1 < words.length ? normalized(words[index+1]) : ''};
}

export const uncertainForm = button => !!(button.querySelector('.papyrus-brackets') ||
  button.hasAttribute('data-editorial') || /[⸌⸍\u0323]/u.test(button.textContent));

// Load on the first Greek lookup. A failed optional download must leave
// both the local dictionary and the external resources usable.
let pending;
export function loadContext() {
  if (!pending) {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 6500);
    pending = fetch(new URL('./data/greek-context.json',import.meta.url), {signal:controller.signal})
      .then(response => response.ok ? response.json() : Promise.reject())
      .then(data => {
        if (!data.passages || !Array.isArray(data.tags)) throw new Error('Missing context data');
        return data;
      })
      .catch(() => { pending = undefined; return null; })
      .finally(() => clearTimeout(timeout));
  }
  return pending;
}

export function contextFor(data, anchor, form, uncertain, dictionary) {
  if (!data || !dictionary || !anchor || uncertain) return;
  const {id,index,count,before,after} = anchor;
  if (typeof id !== 'string' || !Object.hasOwn(data.passages,id) || !Number.isInteger(index) || index < 0) return;
  const passage = data.passages[id];
  const words = passage?.words;
  if (!Array.isArray(words) || words.length !== count || words[index] !== form.normalize('NFC') ||
      before !== (words[index-1] || '') || after !== (words[index+1] || '')) return;
  const pick = passage.picks?.[index];
  if (!Array.isArray(pick)) return;
  const [key,tag,note,supplementalId] = pick;
  const reason = typeof note==='string' ? note : undefined;
  const hint = typeof note?.why==='string' && Number.isInteger(note.peer) &&
    words[note.peer] && note.peer!==index ? note : undefined;
  const parse = data.tags[tag];
  const localId = Object.hasOwn(dictionary.entries,key) ? key : null;
  const headword = localId ? dictionary.entries[localId]?.headword : key;
  if (!parse || !headword || !/\p{Script=Greek}/u.test(headword)) return;
  const supplement = reason && !localId ? data.supplements?.[headword] : undefined;
  const entryId = localId || (supplementalId && supplement?.some(e=>e.entryId===supplementalId) ? supplementalId : null);
  // A note may explain a whole construction. Keep the actual positions
  // so even identical forms lead to their own readings in this edition.
  let first = index, last = index;
  if (reason) {
    while (first > 0 && passage.picks[first - 1]?.[2] === reason) first--;
    while (last + 1 < words.length && passage.picks[last + 1]?.[2] === reason) last++;
  }
  const group = first < last && last-first < 6
    ? words.slice(first,last+1).map((_,i)=>first+i) : undefined;
  return {entryId,headword,parse,reason,hint,index,words,supplement,group};
}

// Keep the LSJ lookup for the printed spelling alongside a passage-specific
// lemma. A different accent can lead to a completely unrelated article.
export function entriesFor(entries, fit) {
  if (!fit) return entries;
  const extra = (fit.supplement || []).filter(e=>e.headword.normalize('NFC')===fit.headword &&
    !entries.some(existing=>existing.entryId===e.entryId));
  const combined = extra.length ? [...extra,...entries] : entries;
  // Dictionary and study cards should lead with the same sense. Never
  // change the order of the underlying free lookup or other occurrences.
  const index = fit.entryId ? combined.findIndex(e=>e.entryId===fit.entryId) : -1;
  if (index<=0) return combined;
  return [combined[index],...combined.slice(0,index),...combined.slice(index+1)];
}

function peerButton(index, word) {
  const label = `Look up ${esc(word)} in this passage`;
  return `<button type="button" class="fit-peer" data-fit-peer="${index}" title="${label}" aria-label="${label}"><span lang="grc">${esc(word)}</span></button>`;
}

function sharedPhrase({group,words,index}) {
  if (!group) return '';
  const phrase = group.map(i => i === index
    ? `<strong lang="grc">${esc(words[i])}</strong>` : peerButton(i, words[i]));
  return `<div class="fit-group"><span>Read together</span> ${phrase.join(' ')}</div>`;
}

// Link only an exact, identifiable neighbour. A headword, a spelling from
// another edition or an example in a note need not occur in the passage.
function explanation(fit, interactive) {
  const {words,index,hint,reason}=fit;
  const text=reason || hint?.why;
  if (!text) return '';
  const parts=text.split(/(\p{Script=Greek}[\p{Script=Greek}\p{M}]*[’'᾽᾿ʼ]?)/gu);
  return '<p>'+parts.map((part,n)=>{
    if (n%2===0) return esc(part);
    const form=part.normalize('NFC');
    let peer = hint?.peer;
    if (interactive && reason && words && words[index]!==form) {
      const start=Math.max(0,index-12);
      const near=words.slice(start,index+13);
      if (near.includes(form) && near.indexOf(form)===near.lastIndexOf(form)) peer=start+near.indexOf(form);
    }
    if (interactive && words?.[peer]===form && peer!==index) {
      return peerButton(peer,part);
    }
    return `<span lang="grc">${esc(part)}</span>`;
  }).join('')+'</p>';
}

export function contextMarkup(fit, interactive=false) {
  if (!fit) return '';
  const {headword,parse,reason} = fit;
  return `<div class="word-fit">
    <div class="fit-label"><strong>${reason ? 'In context' : 'Likely here'}</strong>
      <span>${reason ? 'AI note' : 'Automated suggestion'}</span></div>
    <div class="fit-reading"><b lang="grc">${esc(headword)}</b> <span>${esc(parse)}</span></div>
    ${interactive ? sharedPhrase(fit) : ''}
    ${explanation(fit,interactive)}
  </div>`;
}

// Some LSJ articles include isolated alphabetic sense labels in their glosses.
export const sensesOf = entry => (entry.definitions || []).filter(value => value && !/^[a-z]$/i.test(value));
