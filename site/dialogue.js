import {readingQuotation} from './reading-quotations.js';

// These dialogues have two unnamed speakers. Yonge and Diels mark their
// turns with letters, Ortiz with numerals. Keep the credited transcripts intact.
const markedExchanges = new Set([
  'en-cbcd8616f204b8c2', 'de-hermann-diels-23-b-1', 'es-2c5d48686827e',
  'en-f892364522e83c3f', 'de-hermann-diels-23-b-2', 'es-1f913b7400fa6',
  'en-237415f7d8e77dba', 'de-hermann-diels-23-b-3', 'es-414e3f337a144',
  'de-hermann-diels-ogl-23-3'
]);
const speakers = {
  en: ['First speaker', 'Second speaker'],
  de: ['Erste Stimme', 'Zweite Stimme'],
  es: ['Primera voz', 'Segunda voz']
};

function showDialogue(id, language, value, markup, atOpening) {
  const marker = language === 'es' ? /(^|\s)([12])\.(?=\s|$)([ \t]?)/g : /(^|\s)([AB])\.(?=\s|$)([ \t]?)/g;
  // Only process visible text. The supplied HTML has already been sanitized.
  const parts = markup ? value.split(/(<[^>]+>)/) : [value];
  const turn = speaker => {
    const label = speakers[language][speaker];
    return markup ? `<span role="img" aria-label="${label}" title="${label}">—</span>` : '—';
  };
  let firstSpeaker;
  for (let i = 0; i < parts.length; i += 2) {
    parts[i] = parts[i].replace(marker, (_, space, label, gap) => {
      const speaker = label === 'A' || label === '1' ? 0 : 1;
      firstSpeaker ??= speaker;
      // The speaker dash belongs to the reply that follows at narrow widths.
      return space + turn(speaker) + (markup && gap ? '\u00a0' : gap);
    });
  }
  // Yonge and Ortiz continue B2 from B1 without repeating the first label.
  if (id === '23-B-2' && atOpening && firstSpeaker === 1) {
    const opening = parts.findIndex((part, i) => i % 2 === 0 && /\S/.test(part));
    parts[opening] = parts[opening].replace(/^(\s*)/, (_, space) => space + turn(0) + (markup ? '\u00a0' : ' '));
  }
  return parts.join('');
}

const democritus = ['D.', 'Demokrit'];
const heraclitus = ['E.', 'Eraclito'];
const authorInitials = new Map([
  ['it-3a3a3ef9948a5', heraclitus], ['it-8c7b635656097', heraclitus],
  ['it-21cc967bba8b7', heraclitus], ['it-0fec2787db84f', heraclitus],
  ['de-hermann-diels-59-b-22', ['A.', 'Anaxagoras']],
  ['de-hermann-diels-68-b-5', democritus], ['de-7c8b55637e8a5872', democritus],
  ['de-cfec23df9f834c98', democritus], ['de-c0d5c57c866f0348', democritus]
]);
// The Melissus editions number paragraphs. Teichmüller numbers arguments
// in the Dissoi Logoi, sometimes directly before “ein Dritter” or “zweitens”.
const sectionNumbers = new Map([
  ['de-hermann-diels-30-b-7', /(^|\s)\((?:[1-9]|10)\)\s+/g],
  ['de-hermann-diels-30-b-8', /(^|\s)\([1-6]\)\s+/g],
  ['it-f512fb42acbcc', /(^|\s)\[(?:[1-9]|10)\]\s+/g],
  ['de-55a4a8cd0cc5469a', /(^|\s)[1-4]\.\s+/g],
  ['de-9d686c68910d8248', /(^|\s)[1-5]\.\s+/g],
  ['de-18c3d6bd6e6cf035', /(^|\s)[12]\.\s+/g],
  ['de-1d50d7aff2528753', /(^|\s)[123]\.\s+/g]
]);

// These numbers locate verses in the printed translations. Keep the exact
// markers per edition: “154” in Xenophanes B20 is part of the quoted text.
const fourFifths = '(5) (10) (15) (20)';
const fairbanks = '{5} {10} {15} {20}';
const verseNumbers = new Map([
  ['de-hermann-diels-21-b-1', fourFifths], ['de-hermann-diels-21-b-2', fourFifths],
  ['en-6b5b985dd5d49923', fairbanks], ['en-ea6b00b9b69884b1', fairbanks],
  ['de-hermann-diels-21-b-3', '(5)'], ['de-hermann-diels-21-b-15', '(5)'],
  ['de-hermann-diels-21-b-22', '(5)'], ['de-hermann-diels-21-b-30', '(5)'],
  ['de-hermann-diels-23-b-1', '(6)'], ['de-hermann-diels-23-b-2', '(5) (10)'],
  ['de-hermann-diels-28-b-1', '(5) (10) (15) (20) (25) (30)'],
  ['de-hermann-diels-28-b-2', '(5)'], ['de-hermann-diels-28-b-6', '(5)'],
  ['de-hermann-diels-28-b-7', '(35)'],
  ['de-hermann-diels-28-b-8', '(5) (10) (15) (20) (25) (30) (35) (40) (45) (50) (55) (60)'],
  ['de-hermann-diels-28-b-10', '(5)'], ['de-hermann-diels-28-b-12', '(5)'],
  ['de-hermann-diels-28-b-18', '(5)']
].map(([edition, markers]) => [edition, new Set(markers.split(' '))]));

function showEdition(id, language, value, edition, markup, atOpening) {
  if (!value) return value;
  const verse = verseNumbers.get(edition);
  if (verse) {
    const parts = markup ? value.split(/(<[^>]+>)/) : [value];
    for (let i = 0; i < parts.length; i += 2) {
      parts[i] = parts[i].replace(/(^|\s)(\(\d+\)|\{\d+\})(?=\s|$)[ \t]*/g,
        (matched, space, counter, offset, part) => {
          if (!verse.has(counter)) return matched;
          return offset + matched.length === part.length ? '' : space;
        });
    }
    value = parts.join('');
  }
  if (markedExchanges.has(edition)) return showDialogue(id, language, value, markup, atOpening);
  const name = authorInitials.get(edition);
  const numbering = sectionNumbers.get(edition);
  if (!name && !numbering && edition !== 'it-a50f39f72df1f') return value;
  const parts = markup ? value.split(/(<[^>]+>)/) : [value];
  for (let i = 0; i < parts.length; i += 2) {
    if (numbering) {
      parts[i] = parts[i].replace(numbering, '$1');
    } else if (name) {
      const [initial, full] = name;
      const note = language === 'it' ? 'Nell’edizione' : 'Im Druck';
      const expanded = markup ? `<span title="${note} «${initial}»">${full}</span>` : full;
      parts[i] = parts[i].replace(initial, expanded);
    } else {
      // Bodrero's complete clause can stand alone after the witness's “he said”.
      const article = markup ? '<span title="Nell’edizione «E. disse (che) la»">la</span>' : 'la';
      parts[i] = parts[i].replace(/^E\. disse \(che\) la(?= presunzione)/, article);
    }
  }
  return parts.join('');
}

export function editionMarkup(id, language, html, edition) {
  return showEdition(id, language, readingQuotation(html, edition, {markup: true}), edition, true, true);
}

export function editionText(id, language, text, edition, atOpening = true, atEnd = true) {
  return showEdition(id, language, readingQuotation(text, edition, {atOpening, atEnd}), edition, false, atOpening);
}
