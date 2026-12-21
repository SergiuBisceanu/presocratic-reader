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
  const [key,tag,reason] = pick;
  const parse = data.tags[tag];
  const entryId = Object.hasOwn(dictionary.entries,key) ? key : null;
  const headword = entryId ? dictionary.entries[entryId]?.headword : key;
  if (!parse || !headword || !/\p{Script=Greek}/u.test(headword)) return;
  return {entryId,headword,parse,reason};
}

export function contextMarkup(fit) {
  if (!fit) return '';
  const {headword,parse,reason} = fit;
  return `<div class="word-fit">
    <div class="fit-label"><strong>${reason ? 'In context' : 'Likely here'}</strong>
      <span>${reason ? 'AI note' : 'Automated suggestion'}</span></div>
    <div class="fit-reading"><b lang="grc">${esc(headword)}</b> <span>${esc(parse)}</span></div>
    ${reason ? `<p>${esc(reason)}</p>` : ''}
  </div>`;
}

// Some LSJ articles include isolated alphabetic sense labels in their glosses.
export const sensesOf = entry => (entry.definitions || []).filter(value => value && !/^[a-z]$/i.test(value));
