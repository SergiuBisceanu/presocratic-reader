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
  reading.editionScopeNote = edition.editionScopeNote || null;
  reading.translationForm = edition.translationForm || null;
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

export function isDielsEdition(option) {
  return option.language === 'de' && option.reading.fallbackTranslation?.translator === 'Hermann Diels';
}

export function editionForLanguage(fragment, language, remembered) {
  const options = fragment.translations.filter(option =>
    language === 'diels' ? isDielsEdition(option) : option.language === language
  );
  if (remembered && options.includes(remembered)) return remembered;
  const complete = options.filter(option => !option.reading.partialTranslation && !option.reading.fallbackTranslation?.partial);
  const candidates = complete.length ? complete : options;
  return candidates.find(option => option.reading.translationKind !== 'ai') || candidates[0];
}

// Relative edition URLs also work in the static reader under a project subpath.
export function chapterTranslationIndex(fragments) {
  const groups = {...translationLanguages, diels: 'Hermann Diels · German'};
  const escape = value => String(value).replace(/[&<>"']/g, ch =>
    ({'&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;'})[ch]);
  return Object.entries(groups).map(([code, name]) => {
    const links = [];
    for (const fragment of fragments) {
      const edition = editionForLanguage(fragment, code);
      if (!edition) continue;
      const anchor = edition.id === fragment.defaultTranslationId ? fragment.id : 'edition-' + fragment.id + '-' + edition.id;
      const href = '?translation=' + encodeURIComponent(edition.id) + '#' + encodeURIComponent(anchor);
      const reference = fragment.displayReference || 'DK ' + fragment.dk;
      links.push('<a data-close-dialog href="' + escape(href) + '" aria-label="' + escape(reference + ' · ' + name) + '">' + escape(fragment.number) + '</a>');
    }
    if (!links.length) return '';
    return '<details class="chapter-language-group"><summary><span>' + name + '</span><small>' + links.length + '</small></summary><div class="chapter-language-links">' + links.join(' ') + '</div></details>';
  }).join('');
}
