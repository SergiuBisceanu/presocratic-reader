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
  else if (scope.matches('.comparison-original > .original-text')) id = scope.parentElement.dataset.passageId;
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

// A supplied span may cross spaces or lines. Both the offline index and
// concordance must exclude the same uncertain positions as the reader.
export function editorialMask(text, words) {
  let supplied = 0;
  const scan = text => {
    for (const ch of text) {
      if ('[⟨〈〈'.includes(ch)) supplied++;
      if (']⟩〉〉'.includes(ch)) supplied = Math.max(0,supplied-1);
    }
  };
  let last = 0;
  const uncertain = [];
  for (const {index,end} of words) {
    const gap = text.slice(last,index);
    scan(gap);
    const printed = text.slice(index,end);
    uncertain.push(supplied>0 || /[\[\]〈〉⟨⟩〈〉⸌⸍()\u0323]/u.test(printed));
    scan(printed);
    last=end;
  }
  return uncertain;
}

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
  const caution = passage.cautions?.[index];
  if (typeof caution==='string' && caution) return {caution,index,words};
  if (!Array.isArray(pick)) return;
  const [key,tag,note,supplementalId] = pick;
  const reason = typeof note==='string' ? note : undefined;
  const hint = typeof note?.why==='string' && Number.isInteger(note.peer) &&
    words[note.peer] && note.peer!==index ? note : undefined;
  const parse = data.tags[tag];
  const localId = Object.hasOwn(dictionary.entries,key) ? key : null;
  const headword = localId ? dictionary.entries[localId]?.headword : key;
  if (!parse || !headword || !/\p{Script=Greek}/u.test(headword)) return;
  // An explicit choice can be in the local lexicon but absent from this
  // spelling's form index. Supply the record without inventing a form analysis.
  const supplement = localId && reason ? [{...dictionary.entries[localId],entryId:localId}]
    : reason ? data.supplements?.[headword] : undefined;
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
  if (fit.caution) return [];
  const lemma = fit.headword?.normalize('NFC');
  const extra = (fit.supplement || []).filter(e=>(e.entryId===fit.entryId || e.headword.normalize('NFC')===lemma) &&
    !entries.some(existing=>existing.entryId===e.entryId));
  const combined = extra.length ? [...extra,...entries] : entries;
  // Dictionary and study cards should lead with the same sense. Never
  // change the order of the underlying free lookup or other occurrences.
  const index = fit.entryId ? combined.findIndex(e=>e.entryId===fit.entryId)
    : combined.findIndex(e=>e.headword.normalize('NFC')===lemma);
  if (index<0) return combined;
  const first = combined[index];
  // These two imported keys have the accent on the wrong syllable.
  // Keep the passage spelling and the original LSJ record link together.
  const correctAccent = (first.entryId==='n20563' && lemma==='βουκόλος') ||
    (first.entryId==='n112716' && lemma==='φυσιολόγος');
  if (index===0 && !correctAccent) return combined;
  return [correctAccent ? {...first,headword:lemma} : first,
    ...combined.slice(0,index),...combined.slice(index+1)];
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
  if (fit.caution) return `<div class="word-fit">
    <div class="fit-label"><strong>Uncertain text</strong><span>AI note</span></div>
    ${explanation({reason:fit.caution},false)}
  </div>`;
  const {headword,parse,reason} = fit;
  return `<div class="word-fit">
    <div class="fit-label"><strong>${reason ? 'In context' : 'Likely here'}</strong>
      <span>${reason ? 'AI note' : 'Automated suggestion'}</span></div>
    <div class="fit-reading"><b lang="grc">${esc(headword)}</b> <span>${esc(parse)}</span></div>
    ${interactive ? sharedPhrase(fit) : ''}
    ${explanation(fit,interactive)}
  </div>`;
}

// A few short extracts contain an etymological comparison (Latin sum or
// ibo), a citation, or part of a word in place of the Greek sense. Key
// corrections to the LSJ article, since e.g. the two ἄπειμι differ.
const shortSenses = {
  n11709:['be away, be absent'], n11710:['go away, depart'],
  n88971:['be present, belong to'], n88972:['approach, come towards'],
  n79223:['be present, be at hand'], n79224:['pass by, come forward'],
  n67068:['be among, have a share in'], n67069:['go after, pursue'],
  n99858:['be with, associate with'], n99859:['come together, assemble'],
  n98561:['be present together'], n98562:['march alongside'],
  n11583:['all, the whole'], n29881:['of himself, herself or itself'],
  n64310:['lamp'], n12641:['die, be killed'], n2244:['Hades, the underworld'],
  n4927:['passable by wagons', 'carriage road'], n51498:['fish'],
  n112720:['nature, constitution'], n95661:['wise, skilled'], n63772:['word, account'],
  n70911:['thought'], n101882:['split, divide'], n106601:['matter, material']
};
// Short glosses for articles whose extracts start with a dialect form,
// a grammatical discussion, or an example of a contrasting word.
const conciseGlosses = {
  n30817:['if, whether'], n75730:['not'], n6207:['marks possibility or contingency'],
  n21618:['for, since'], n37776:['seem', 'be like'], n51951:['and, also, even'],
  n66260:['on the one hand', 'indeed'], n23596:['but, and', 'on the other hand'],
  n75512:['who, which', 'this, that'], n68449:['unit, monad', 'solitary'],
  n48291:['god, deity'], n12210:['single, simple', 'plain, straightforward'],
  n30657:['I'], n91038:['first'], n102752:['and, both'], n66572:['with, among', 'after'],
  n6330:['necessary', 'compulsory'], n67283:['not'], n75516:['as often as'],
  n29859:['if, whenever'], n21902:['beget, give birth to'], n43206:['the other', 'different'],
  n76029:['being, essence', 'substance, property'], n4357:['but, rather'],
  n24295:['indeed, now'], n97903:['compound, combination']
};
export function sensesOf(entry,fit) {
  if (Object.hasOwn(conciseGlosses,entry.entryId)) return conciseGlosses[entry.entryId];
  const selected = entry.entryId && entry.entryId===fit?.entryId;
  const first = selected && (fit.headword==='τίς' ? 'who? what?' :
    fit.headword==='πῇ' ? 'in what way? how?' :
    fit.headword==='λέγω' && fit.entryId==='n62205' ? 'say, speak' :
    fit.headword==='χράω' && fit.entryId==='n114553' && fit.parse?.includes('middle') ? 'use' : null);
  const senses = (entry.definitions || []).filter(value=>value && !/^(?:[a-z]|sum|ibo|sno|ao|sṃ-|smṃ-|veho|kor|NT|Stadtrecht von Gortyn|of|at|on)$/i.test(value));
  if (first && senses.includes(first)) return [first,...senses.filter(value=>value!==first)];
  return [...new Set([...(shortSenses[entry.entryId] || []),...senses.filter(value=>!(/^(sum|ibo)\)/.test(value) && shortSenses[entry.entryId]))])];
}
