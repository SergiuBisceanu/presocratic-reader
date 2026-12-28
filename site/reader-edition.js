import {alignTranslationMarkup} from './reading-layout.js';
import {editionText, editionMarkup} from './dialogue.js';
import {readingQuotation} from './reading-quotations.js';

// The ancient text and its provenance belong to the passage. Editions supply the translation.
const translationFields = [
  'english', 'englishHtml', 'englishCredit', 'englishNotice', 'translator', 'translationEdition',
  'translationSourceUrl', 'translationLicense', 'translationLicenseUrl', 'translationNotes',
  'partialTranslation', 'fallbackTranslation', 'translationScope', 'translationSources', 'translationSourceUrls'
];

// A merged edition keeps its previous IDs for saved choices and published links.
export function findEdition(options, key) {
  if (!key) return undefined;
  return options.find(option => option.id === key)
    || options.find(option => option.aliases?.includes(key));
}

export function readingForOption(fragment, option) {
  if (!option) return fragment;
  const edition = option.reading;
  const reading = {...fragment};
  for (const key of translationFields) {
    if (Object.hasOwn(edition, key)) reading[key] = edition[key];
    else if (option.id !== fragment.defaultTranslationId) delete reading[key];
  }
  // Some edition units have passage-wide notes in addition to the notes of
  // their default translator. Only the passage-wide notes follow every edition.
  const defaultEdition = fragment.translations?.find(item => item.id === fragment.defaultTranslationId);
  const defaultNotes = defaultEdition?.reading?.notes || [];
  const commonNotes = (fragment.notes || []).filter(note => !defaultNotes.includes(note));
  reading.notes = [...new Set([...commonNotes, ...(edition.notes || [])])];
  reading.witnessEnglish = edition.witnessEnglish || null;
  // Keep the location of shorter excerpts visible outside the source panel.
  const extent = reading.translationScope || reading.fallbackTranslation?.scope;
  reading.editionScopeNote = edition.editionScopeNote ||
    (isExcerpt(option) && extent ? extent.replace(/^Partial\. /, '') : null);
  reading.translationForm = edition.translationForm || null;
  reading.editionVariant = Boolean(edition.editionVariant);
  reading.translationReview = edition.translationReview || null;
  reading.translationKind = edition.translationKind || (option.language === 'en' ? 'published' : 'historical');
  reading.selectedTranslationId = option.id;
  return reading;
}

export function intermediaryTranslation(intermediary,reading){
  const full=reading.witnessEnglish;
  if(!full?.text)return null;
  const sameLanguage=(full.language||'en')===(intermediary.language||'de');
  return sameLanguage&&full.text===intermediary.text?null:full;
}

// Start an independent reading with a capital, including inside a restoration
// or after a lacuna. A Greek headword or an initial & meaning “et” is itself
// the first word. The underlying edition retains the translator’s casing.
const openingMarks = String.raw`[\s.…«»“”‘’"'¿¡()\[\]⟨⟩—–]`;
const initialLetter = String.raw`(\p{Script=Latin})`;
const openingText = new RegExp(`^((?:${openingMarks}|[<>])*)${initialLetter}`, 'u');
const openingMarkup = new RegExp(
  `^((?:${openingMarks}|<[^>]+>|&(?:nbsp|hellip|laquo|raquo|ldquo|lsquo|quot|lt|gt);)*)${initialLetter}`, 'u'
);

function uppercaseOpening(match, prefix, letter) {
  return prefix + letter.toUpperCase();
}

export function capitalizeTranslationOpening(text) {
  return text && text.replace(openingText, uppercaseOpening);
}

export function capitalizeTranslationMarkup(markup) {
  return markup && markup.replace(openingMarkup, uppercaseOpening);
}

export function translationReadingText(reading) {
  const text = reading.english || reading.fallbackTranslation?.text || '';
  const language = reading.english ? 'en' : reading.fallbackTranslation?.language;
  const edition = reading.selectedTranslationId || reading.defaultTranslationId;
  return capitalizeTranslationOpening(editionText(reading.id, language, text, edition));
}

// The original stays fixed when a reader selects an edition. Format the
// translated column against that original, including in the static reader.
export function translationReadingMarkup(reading, markup) {
  const language = reading.english ? 'en' : reading.fallbackTranslation?.language;
  const id = reading.selectedTranslationId || reading.defaultTranslationId;
  return capitalizeTranslationMarkup(editionMarkup(reading.id, language, alignTranslationMarkup(reading, markup), id));
}

// Keep a search match attached to the disclosure that actually contains the words.
export function readerSearchFields(fragment, option, reading=readingForOption(fragment,option)) {
  const fields={};
  function add(kind,text,language) {
    if (text) fields[kind]={text,language:language==='mixed'?'mul':language};
  }
  add('translation',translationReadingText(reading),reading.english?'en':reading.fallbackTranslation?.language);
  add('original',fragment.greek,fragment.originalLanguage||'grc');
  const intermediary=fragment.translationIntermediary;
  const context=!intermediary&&fragment.witnessContext;
  if(intermediary) add('intermediary',intermediary.text,intermediary.language||'de');
  add('context',context?.greek,context?.originalLanguage||'grc');
  const full = intermediary ? intermediaryTranslation(intermediary, reading) : reading.witnessEnglish;
  const editionId = reading.selectedTranslationId || option?.id || fragment.defaultTranslationId;
  add(intermediary ? 'intermediary-translation' : 'context-translation',
    readingQuotation(full?.text, editionId, {witness: true}), full?.language || 'en');
  const dossier=fragment.sourceDossier;
  if(dossier&&(!intermediary||dossier.originalLanguage!==intermediary.language))add('dossier',dossier.greek,dossier.originalLanguage||'grc');
  const edition=option?.reading;
  if (edition?.greek && (!intermediary||edition.originalLanguage!==intermediary.language) && edition.greek!==fragment.greek && edition.greek!==context?.greek) {
    add('edition',edition.greek,edition.originalLanguage||'grc');
  }
  add('gloss',reading.lexicalGloss?.englishGloss,'en');
  return fields;
}

export const translationLanguages = {
  en: 'English', de: 'German', fr: 'French', it: 'Italian', es: 'Spanish', pt: 'Portuguese'
};

export const chapterEditions = {
  diels: 'Hermann Diels · German', ai: 'English · AI translation'
};

export function isDielsEdition(option) {
  return option.language === 'de' && option.reading.fallbackTranslation?.translator === 'Hermann Diels';
}

export function isDictionaryGloss(reading) {
  return reading.translationForm === 'lexical gloss' || reading.translationForm === 'lexical phrase';
}

export function isExcerpt(option) {
  return Boolean(option.reading.partialTranslation || option.reading.fallbackTranslation?.partial);
}

// Keep inventory labels out of the notes, but preserve edition-specific details.
export function isScopeDetail(text) {
  return Boolean(text) && !/^(?:primary-quotations?|full-primary-fragment|quoted passage|complete (?:core (?:fragment|quotation)|displayed ancient text|displayed extract|retained quotation|printed translation)|passage excerpted from the cited edition)\.?$/i.test(text);
}

export function isEnglishAI(option) {
  return option.language === 'en' && option.reading.translationKind === 'ai';
}

// Dates belong to translations, not the digitization or a later impression.
// Ellis's Politics was already in print in 1778 (the reader cites Dent, 1912).
function englishYear({translator, translationEdition = ''}) {
  if (translator === 'William Ellis' && /Treatise on Government/.test(translationEdition)) return 1778;
  if (/Yonge$/.test(translator) && /Lives and Opinions/.test(translationEdition)) return 1853;
  return Number(translationEdition?.match(/\b(?:1[5-9]|20)\d{2}\b/)?.[0]) || 0;
}

// Some older readings are closer to the displayed text or clearer in English.
// Keep them selectable, but prefer a closer human reading when one is available.
const variantEnglish = new Set([
  'en-hicks-1925-10-x-36', // Anacharsis. Yonge keeps the three clusters (βότρυς).
  'en-anthon-1854-10-x-71', // Casserly’s alternative in n. 6 avoids “what they do who are intoxicated”.
  'en-270ab930da245c10', // Empedocles B105. Leonard retains the nourishment of the heart.
  'en-7ef03fc9cf403d7e', // B111. Fairbanks keeps both the ruined crops and the single dead man.
  'en-leonard-1908-31-b-111',
  'en-5f5555c0dee56787', // B137. Leonard has the victims implore those sacrificing them.
  'en-decdca961dd76dfd', // B139. Fairbanks preserves the speaker as the one devising the deed.
  'en-leonard-1908-31-b-139',
  'en-leonard-1908-31-b-140', // B140. Fairbanks names the laurel and retains πάμπαν.
  'en-6b2043970d1c0', // Anaxagoras B14. Fairbanks distinguishes completed and ongoing separation.
  'en-cd7ddac626309', // Anaxagoras B12. Fairbanks has the dense separate from the rare.
  'en-guthrie-1919-one-porphyry', // Stanley preserves both union with the parts and their shared breath.
  'en-hicks-1925-10-x-1', // Solon. Yonge keeps both island names.
  'en-70804bcce15a1',     // Xenophanes B15. Horses appear only in the comparison.
  'en-052a4373302a1',     // Xenophanes B37. Fairbanks preserves the address and epithet.
  'en-dc05162c6ade0164',  // Heraclitus B27. Fairbanks avoids “there awaits … such things”.
  'en-e7bf45b6f3ae0df9',  // Empedocles B2. Leonard reads ἰδίου, one's own life.
  'en-566919daf970d',
  'en-acef2db19f30da06',  // Empedocles B38. Here ἥλικα refers to equal age.
  'en-19b38b7b0e558',
  'en-a218674113a9dc92',  // Empedocles B48. Leonard and Diels both take the sun as setting.
  'en-143519e6d96bf',
  'en-91ba33a0909ba25c',  // Empedocles B61. Leonard renders σκιεροῖς as “shadowed”.
  'en-e55a124916af7',
  'en-bb1ae7ecd3fbc20d',  // Empedocles B68. Fairbanks renders πύον without adding blood.
  'en-leonard-1908-31-b-68',
  'en-e2bd9bea16cc7dc6',  // Empedocles B98. Both greater and lesser proportions occur.
  'en-94e82d6ecaf59',     // Xenophanes B1. Burnet omits the Centaurs in line 22.
  'en-6b3bf8564412f3df'  // Pythagorean table B5. Fairbanks reverses odd and even.
]);

function englishOrder(a, b) {
  // A gloss supplies a sense where an editor has only repeated the Greek.
  return Number(a.reading.translationForm === 'transcription') - Number(b.reading.translationForm === 'transcription')
    || Number(isDictionaryGloss(a.reading)) - Number(isDictionaryGloss(b.reading))
    || Number(variantEnglish.has(a.id)) - Number(variantEnglish.has(b.id))
    || englishYear(b.reading) - englishYear(a.reading);
}

export function matchesEdition(option, code) {
  if (!option) return false;
  if (code === 'diels') return isDielsEdition(option);
  if (code === 'ai') return isEnglishAI(option);
  if (code === 'human') return option.language === 'en' && !isEnglishAI(option);
  return option.language === code;
}

// Count passages once, even when several translators render the same text.
export function translationGroups(passages, code) {
  const chapters = new Map();
  for (const fragment of passages) {
    const option = editionForLanguage(fragment, code);
    if (!option) continue;
    if (!chapters.has(fragment.chapter)) chapters.set(fragment.chapter, {entries:[], excerpts:0});
    const group = chapters.get(fragment.chapter);
    group.entries.push({fragment, option});
    if (isExcerpt(option)) group.excerpts++;
  }
  return chapters;
}

export function editionForLanguage(fragment, language, remembered) {
  const options = fragment.translations.filter(option => matchesEdition(option, language));
  if (remembered && options.includes(remembered)) return remembered;
  // A gloss can cover a single quoted word or a whole idiom. Excerpts always yield to complete readings.
  const complete = options.filter(option => !isExcerpt(option));
  const candidates = complete.length ? complete : options;
  const published = candidates.filter(option => option.reading.translationKind !== 'ai');
  if (language === 'en' || language === 'human') {
    // Stable ties retain the editor's ordering (e.g. Burnet and Leonard, 1908).
    published.sort(englishOrder);
  }
  return published[0] || candidates[0];
}

// defaultTranslationId identifies the source record and existing citation anchors.
// The first edition shown to a reader can change as new translations arrive.
export function preferredEdition(fragment, options = fragment.translations || []) {
  return editionForLanguage({translations:options}, 'en')
    || findEdition(options, fragment.defaultTranslationId) || options[0];
}

// Old links and local choices use two generations of Spanish and Portuguese IDs.
// A replacement is a different translation. Keep exact citation lookup separate.
export function replacementForRetiredEdition(fragment, key) {
  if (typeof key !== 'string' || !/^(?:es|pt)-/.test(key)) return;
  const suffix = key.slice(3);
  if (!/^[a-f0-9]{13}$/.test(suffix) && suffix !== 'ai-reader-' + fragment.id.toLowerCase()) return;
  if (findEdition(fragment.translations, key) || Object.hasOwn(fragment.contextEditions || {}, key)) return;
  return editionForLanguage(fragment, key.slice(0, 2)) || preferredEdition(fragment);
}

// X numbers belong to this reader. The ancient citation travels with them
// even outside the chapter (saved passages, searches and copied text).
export function passageReference(fragment) {
  const citation = fragment.displayReference || fragment.dk;
  const extra = fragment.id?.match(/^\d+-X-(\d+)$/);
  if (fragment.supplement || extra) {
    if (/^X\d+\b/.test(citation)) return citation;
    const number = fragment.number || (extra && 'X' + extra[1]);
    return [number, citation].filter(Boolean).join(' · ');
  }
  return fragment.displayReference || 'DK ' + (fragment.dk || fragment.id.replaceAll('-', ' '));
}

// Keep the cards, jump selector and previous/next navigation in one order.
export function chapterSections(passages, evidence = new Map()) {
  const sections = [
    {key:'main', label:'', members:[]},
    {key:'words', label:'Words and expressions', members:[]},
    {key:'testimony', label:'Indirect and disputed evidence', members:[]},
    {key:'quotations', label:'Additional quotations', members:[]},
    {key:'sayings', label:'Attributed sayings', members:[]},
    {key:'anacharsis', label:'Anacharsis the Scythian', members:[],
      intro:'Ἀνάχαρσις · Sixth century BCE. Some lists include him among the Seven Sages. His writings are lost. These sayings and anecdotes come from later authors.'},
    {key:'banquet', label:'Anacharsis in Plutarch’s dialogue', members:[],
      intro:'In the Dinner of the Seven Wise Men, Plutarch imagines Anacharsis in conversation with the sages, Aesop and their hosts.'}
  ];
  for (const passage of passages) {
    const key = passage.speaker === 'Anacharsis'
      ? (passage.literaryDialogue ? 'banquet' : 'anacharsis')
      : passage.supplement || evidence.get(passage.id)?.group;
    const section = sections.find(item => item.key === key) || sections[0];
    section.members.push(passage);
  }
  return sections.filter(section => section.members.length);
}

const foldReference = text => text.normalize('NFD').replace(/\p{M}/gu,'').toLowerCase()
  .replace(/ς/g,'σ').replace(/[‐‑‒–—−]/g,'-').replace(/\s+/g,' ').trim();

export function supplementQuery(value) {
  const parts = value.match(/^(?:(\d+)[\s.·-]*)?x[\s.·-]*(\d+)(?:\s*·\s*(.+))?$/i);
  if (!parts) return null;
  const ref = {chapter:parts[1] ? Number(parts[1]) : null, section:'X', number:String(Number(parts[2]))};
  // X numbers repeat across chapters. Keep the rest of a pasted card label.
  if (parts[3]) ref.label = foldReference(parts[3]);
  return ref;
}

// Both search surfaces accept a printed DK citation or a thinker's name.
// Bare numbers are also common in book and line references. Treat those
// as wording searches unless the reader supplies a name or the DK prefix.
export function parseReference(query, authors=[], greekName=()=>null) {
  let value = foldReference(query);
  let explicit = /^dk\s*/.test(value);
  if (explicit) value = value.replace(/^dk\s*/,'');
  if (/^\p{L}/u.test(value)) {
    let author, speaker, prefix='';
    for (const a of authors) {
      const names = [a.name,...(a.aliases||[]),greekName(a)].filter(Boolean).map(name=>[name]);
      for (const person of Object.keys(a.contributors || {})) {
        for (const name of [person,...(a.contributorAliases?.[person] || [])]) names.push([name,person]);
      }
      for (const [name,person] of names) {
        const key=foldReference(name);
        if (person && a.contributorAliases?.[person] && value===key && !explicit) return {chapter:a.dk,speaker:person};
        if (key.length>prefix.length && value.startsWith(key) && /^[\s,:·]/.test(value.slice(key.length))) {
          author=a;
          speaker=person;
          prefix=key;
        }
      }
    }
    if (author) {
      let tail=value.slice(prefix.length).replace(/^[\s,:·]+/,'');
      if (/^dk\s*/.test(tail)) { explicit=true; tail=tail.replace(/^dk\s*/,''); }
      tail=tail.replace(/^(?:frag(?:ment)?s?|fr)\.?\s*/,'');
      const chapter=tail.match(/^(\d+)[\s.·-]*(?=(?:[abcβsx§]|section)[\s.-]*\d)/);
      if (chapter && Number(chapter[1])!==author.dk) return null;
      if (chapter) tail=tail.slice(chapter[0].length);
      if (!tail) return null;
      if (speaker) {
        // The Sages share a chapter. A number identifies a saying only
        // when its speaker agrees, and X is never a DK section.
        const extra=!explicit && supplementQuery(/^\d+$/.test(tail) ? 'x'+tail : tail);
        return extra && !extra.chapter ? {...extra,chapter:author.dk,speaker} : null;
      }
      if (/^\d/.test(tail)) tail=(author.dk>=89?'s ':'b ')+tail;
      value=author.dk+' '+tail;
    }
  }
  if (!explicit) {
    const extra=supplementQuery(value);
    if (extra) return extra;
  }
  // The repeated section letter in “22 B1–B3” must agree with the first.
  value=value.replace(/([abcβ])([\s.-]*\d+[a-z]?)\s*-\s*\1\s*(?=\d)/,'$1$2-');
  const match=value.match(/^(\d+)[\s.·-]*([abcβ])[\s.·-]*(\d+[a-z]?(?:\s*-\s*\d+[a-z]?)?)?$/);
  if (match && +match[1]>=1 && +match[1]<=90) {
    return {chapter:+match[1],section:match[2]==='β'?'B':match[2].toUpperCase(),
      number:match[3]?.replace(/\s/g,'').replace(/\b0+(?=\d)/g,'')||null};
  }
  const section=value.match(/^(89|90)[\s·.,-]*(?:§|section|s)[\s-]*(\d+)$/);
  if (section) return {chapter:+section[1],section:'S',number:String(+section[2])};
  if (explicit && /^\d+$/.test(value) && +value>=1 && +value<=90) {
    return {chapter:+value,section:+value>=89?'S':'B',number:null};
  }
  return null;
}

export function matchesReference(base, ref) {
  if (!ref || base.originalEdition) return false;
  if (ref.speaker || ref.label) {
    // The source register keeps the printed label instead of a speaker field.
    const label=(base.reference || passageReference(base)).replace(/^X\d+ · /,'');
    if (ref.speaker && (base.speaker || label.split(' · ')[0]) !== ref.speaker) return false;
    if (ref.label && !foldReference(label).startsWith(ref.label)) return false;
  }
  return [base.id, ...(base.aliases || [])].some(id => {
    const m = id.match(/^(\d+)-([BSX])-(\d+[a-z]?)$/i);
    if (!m || (ref.chapter != null && Number(m[1]) !== ref.chapter)) return false;
    if (ref.section && m[2].toUpperCase() !== ref.section) return false;
    if (!ref.number) return true;
    const [first, last] = ref.number.split('-');
    return last ? m[3].localeCompare(first, undefined, {numeric:true}) >= 0
      && m[3].localeCompare(last, undefined, {numeric:true}) <= 0 : m[3].toLowerCase() === first;
  });
}

// Relative edition URLs also work in the static reader under a project subpath.
export function chapterTranslationIndex(fragments) {
  const groups = {...translationLanguages, ...chapterEditions};
  const escape = value => String(value).replace(/[&<>"']/g, ch =>
    ({'&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;'})[ch]);
  return Object.entries(groups).map(([code, name]) => {
    const links = [];
    let excerpts = 0;
    for (const fragment of fragments) {
      const edition = editionForLanguage(fragment, code);
      if (!edition) continue;
      const anchor = edition.id === fragment.defaultTranslationId ? fragment.id : 'edition-' + fragment.id + '-' + edition.id;
      const href = '?translation=' + encodeURIComponent(edition.id) + '#' + encodeURIComponent(anchor);
      const reference = passageReference(fragment);
      const excerpt = isExcerpt(edition);
      if (excerpt) excerpts++;
      const label = reference + ' · ' + name + (excerpt ? ' · excerpt' : '');
      links.push('<a data-close-dialog href="' + escape(href) + '" aria-label="' + escape(label) + '">' +
        escape(fragment.number) + (excerpt ? ' <small>excerpt</small>' : '') + '</a>');
    }
    if (!links.length) return '';
    const count = excerpts ? (links.length - excerpts) + ' complete · ' + excerpts + (excerpts === 1 ? ' excerpt' : ' excerpts') : links.length;
    return '<details class="chapter-language-group"><summary><span>' + name + '</span><small>' + count + '</small></summary><div class="chapter-language-links">' + links.join(' ') + '</div></details>';
  }).join('');
}

// Short texts after the Presocratics share edition, comparison and
// deep-link behaviour with chapter fragments. They have no DK number.
export function laterPassage(row) {
  const verse = text => '<p>' + text.replaceAll('&','&amp;').replaceAll('<','&lt;')
    .replaceAll('>','&gt;').replaceAll(' …','&nbsp;…').replaceAll('… ','…&nbsp;').replaceAll('\n','<br>') + '</p>';
  const translations = (row.humans || []).map(h => ({
    id:'en-'+h.key+'-'+row.id, language:'en',
    reading:{english:h.text,englishHtml:verse(h.text),translationKind:'published',
      translator:h.translator,translationEdition:h.edition,translationSourceUrl:h.url,
      translationLicense:'Public domain',notes:h.note?[h.note]:[]}
  }));
  translations.push({id:'en-ai-'+row.id,language:'en',reading:{
    english:row.english,englishHtml:verse(row.english),translationKind:'ai',translator:'AI translation',
    translationReview:{basis:'source edition',edition:row.ref,url:row.url,checks:row.checks}
  }});
  return {...translations[0].reading,id:row.id,threadVoice:row.name,greek:row.original,
    externalEnglishEditions:row.externalEnglishEditions,
    greekHtml:verse(row.original),originalLanguage:'grc',sourceUrl:row.url,
    displayReference:row.short,sourceCitation:row.ref,sourceDescription:row.ref,
    notes:[row.note,...(translations[0].reading.notes || [])],defaultTranslationId:translations[0].id,translations};
}
