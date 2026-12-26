import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {test} from 'node:test';
import {alignTranslationMarkup} from '../site/reading-layout.js';
import {readingForOption, translationReadingMarkup} from '../site/reader-edition.js';

const passages = new Map(['corpus', 'originals'].flatMap(file =>
  JSON.parse(readFileSync(new URL(`../site/data/${file}.json`, import.meta.url))).fragments.map(f => [f.id, f])
));
function edition(passage, id) {
  const entry = passages.get(passage);
  const option = entry.translations.find(item => item.id === id);
  const reading = readingForOption(entry, option);
  return translationReadingMarkup(reading, reading.englishHtml || reading.fallbackTranslation.html);
}
const paragraphs = markup => (markup.match(/<p\b/g) || []).length;
const words = markup => markup.replace(/<\/?p\b[^>]*>|<br\s*\/?>/g, ' ').replace(/\s+/gu, ' ').trim();

test('Translation reflow preserves the words and matches the sections of the facing original', () => {
  for (const fragment of passages.values()) {
    if (!fragment.greekHtml || fragment.aliasOf) continue;
    for (const option of fragment.translations) {
      const reading = readingForOption(fragment, option);
      const raw = reading.englishHtml || reading.fallbackTranslation?.html;
      if (!raw) continue;
      const shown = alignTranslationMarkup(reading, raw);
      const label = `${fragment.id} · ${option.id}`;
      assert.equal(words(shown), words(raw), label);
      assert.doesNotMatch(shown, /<br\s*\/?>\s*<br\s*\/?>/i, label);
      const sourceSections = paragraphs(fragment.greekHtml);
      if (reading.partialTranslation || reading.fallbackTranslation?.partial) {
        assert.ok(paragraphs(shown) <= sourceSections, label);
      } else {
        // Teichmüller translates Dissoi Logoi 1 §§9–10 as one sentence.
        const joined = option.id === 'de-7f7453f87c92f2d8' ? 1 : 0;
        assert.equal(paragraphs(shown), sourceSections - joined, label);
      }
    }
  }
});

test('The same source layout works for continuous prose, several quotations and historical verse', () => {
  assert.doesNotMatch(edition('22-B-5', 'en-11550a3e65f8d6b2'), /<br>|<\/p><p>/);
  assert.match(edition('59-B-4', 'fr-004a7f16a4d6e'), /<br>Avant la distinction/);
  assert.match(edition('44-B-6', 'en-5aa18c19a4e9b9ac'), /<\/p><p>These are the definitions/);
  assert.match(edition('44-B-6', 'fr-c25cf612a59b5'), /<\/p><p>Voici quelles définitions/);
  assert.match(edition('31-B-33', 'en-leonard-1908-31-b-33'), /<br>/);
  const tablet = edition('1-B-18', 'de-hermann-diels-1-b-18');
  assert.match(tablet, /<br>Seliger/);
  assert.match(tablet, /<br>In die Milch/);
  for (const id of ['en-453cb8c30aacad93', 'de-hermann-diels-28-b-8', 'fr-7c18321fb8547']) {
    assert.equal(paragraphs(edition('28-B-8', id)), 7, id);
  }
  assert.equal(paragraphs(edition('28-B-8', 'it-679ccf13f50b3')), 1); // only lines 50–52
  assert.equal(paragraphs(edition('84-B-2', 'en-03340a8fba9797e1')), 13);
  assert.equal(paragraphs(edition('89-S-2', 'en-thomas-moore-johnson-1907-89-s-2')), 8);
});

test('Ancient section references become paragraph breaks in the reader', () => {
  for (const [id, count] of [['58-B-1a', 9], ['73-B-5', 4], ['73-B-7', 14]]) {
    const fragment = passages.get(id);
    assert.equal(paragraphs(fragment.greekHtml), count);
    assert.doesNotMatch(fragment.greek, /\(\d+(?:\.\d+)?\)|c\. \d+, \d+/);
    for (const option of fragment.translations) {
      const shown = edition(id, option.id);
      assert.doesNotMatch(shown, /\(\d+(?:\.\d+)?\)|c\. \d+, \d+/);
      if (!option.reading.partialTranslation) assert.equal(paragraphs(shown), count);
    }
  }
  const island = passages.get('73-B-5');
  assert.match(island.greek, /ῑθ̄/);
  assert.match(island.witnessContext.greek, /\(6\)/);
  assert.match(edition(island.id, 'en-ai-reader-73-b-5'), /nineteen years/);
  assert.equal(paragraphs(edition('73-B-7', 'en-george-booth-1700-73-b-7')), 1);
});
