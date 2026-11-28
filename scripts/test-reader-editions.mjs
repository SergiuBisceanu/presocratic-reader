import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {test} from 'node:test';
import {readingForOption} from '../site/reader-edition.js';

for (const file of ['corpus', 'originals']) {
  test(`Translation selection preserves the original in ${file}`, () => {
    const url = new URL(`../site/data/${file}.json`, import.meta.url);
    const {fragments} = JSON.parse(readFileSync(url, 'utf8'));
    for (const fragment of fragments) {
      for (const option of fragment.translations) {
        const reading = readingForOption(fragment, option);
        const id = fragment.id + ' / ' + option.id;
        for (const key of ['greek', 'greekHtml', 'originalLanguage', 'originalLabel',
          'originalNotice', 'sourceDossier', 'sourceUrl', 'sourceDescription', 'originalLicense']) {
          assert.equal(reading[key], fragment[key], id + ' changed ' + key);
        }
        assert.equal(reading.selectedTranslationId, option.id, id);
        const text = reading.english || reading.fallbackTranslation?.text;
        const expected = option.reading.english || option.reading.fallbackTranslation?.text;
        assert.equal(text, expected, id);
      }
    }
  });
}
