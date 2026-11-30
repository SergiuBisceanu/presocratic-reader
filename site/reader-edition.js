// The ancient text and its provenance belong to the passage. Editions supply the translation.
const translationFields = [
  'english', 'englishHtml', 'englishCredit', 'englishNotice', 'translator', 'translationEdition',
  'translationSourceUrl', 'translationLicense', 'translationLicenseUrl', 'translationNotes',
  'partialTranslation', 'fallbackTranslation', 'translationScope', 'translationSources', 'translationSourceUrls'
];

export function readingForOption(fragment, option) {
  if (!option) return fragment;
  const edition = option.reading;
  const reading = {...fragment};
  for (const key of translationFields) {
    if (Object.hasOwn(edition, key)) reading[key] = edition[key];
  }
  reading.witnessEnglish = edition.witnessEnglish || null;
  reading.editionScopeNote = edition.editionScopeNote || null;
  reading.translationForm = edition.translationForm || null;
  reading.translationReview = edition.translationReview || null;
  reading.translationKind = edition.translationKind || (option.language === 'en' ? 'published' : 'historical');
  reading.selectedTranslationId = option.id;
  return reading;
}
