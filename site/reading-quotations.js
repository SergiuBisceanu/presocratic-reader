// These editions quote the entire reading. Others with quotes at both ends
// contain separate speeches, an attribution between clauses, or quoted terms.
const prodicus = 'en-03340a8fba9797e1';
const quotedReadings = new Set([
  'en-5bce6183a2a316d9', // Anaximenes B2
  'en-bb6c1edde907271e', 'en-550b8660aa824336', // Heraclitus B12, B26
  'en-d2e00ba728e46559', // Epicharmus B13
  'en-8aeb293437a87dc3', 'en-2645a8350573fe0c', // Empedocles B155, B157
  'en-e25578b9f130928b', // Hippo B2
  'en-ai-reader-68-b-298', // Democritus B298
  'en-0d0309f5b3c0e242', // Anaxarchus B1
  prodicus
]);

// The fuller printed translation can have different quotation boundaries
// from the excerpt in the reading column. These six are from Epicharmus.
const quotedWitnesses = new Set([
  'en-46d7a6686602a600', 'en-45bf1b18d046ddfa', 'en-c44fa0c602b04e39',
  'en-5a16dfb88d833753', 'en-c8a2228f6c540086', 'en-b934b7a214aa91c7'
]);

export function readingQuotation(value, edition, {witness = false, markup = false, atOpening = true, atEnd = true} = {}) {
  if (!value || !(witness ? quotedWitnesses : quotedReadings).has(edition)) return value;
  if (edition === prodicus) {
    // The narration reopens at each printed paragraph and closes only once.
    // An indexed excerpt may itself begin at any of those paragraph openings.
    value = markup ? value.replace(/(<p>)(?:"|&quot;)/g, '$1') : value.replace(/(^|\n)"/g, '$1');
  } else if (atOpening) {
    value = markup ? value.replace(/^(<p>)(?:[“"]|&quot;)/, '$1') : value.replace(/^[“"]/, '');
  }
  if (!atEnd) return value;
  return markup ? value.replace(/(?:[”"]|&quot;)(<\/p>)$/, '$1') : value.replace(/[”"]$/, '');
}
