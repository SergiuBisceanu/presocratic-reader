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

test('Quoted words can be located in order in the full source', () => {
  const {fragments} = JSON.parse(readFileSync(new URL('../site/data/corpus.json', import.meta.url)));
  const normalize = text => text.replace(/\s+/gu, ' ').trim();
  for (const fragment of fragments) {
    const context = fragment.witnessContext;
    if (!context) continue;
    let offset = 0;
    for (const part of context.parts) {
      const start = context.greek.indexOf(part, offset);
      assert.ok(start >= offset, fragment.id + ' quotation is outside its source');
      offset = start + part.length;
    }
    assert.equal(normalize(fragment.greek), normalize(context.parts.join(' ')), fragment.id);
    assert.ok(context.note && context.sourceUrl, fragment.id);
    assert.ok(fragment.translations.some(o => o.reading.witnessEnglish?.text), fragment.id);
    for (const option of fragment.translations) {
      const reading = readingForOption(fragment, option);
      assert.equal(reading.witnessEnglish, option.reading.witnessEnglish || null, option.id);
      assert.equal(reading.editionScopeNote, option.reading.editionScopeNote || null, option.id);
    }
  }
});

test('Every revised AI reading and every printed Diels plate has a source', () => {
  for (const file of ['corpus', 'originals']) {
    const {fragments} = JSON.parse(readFileSync(new URL('../site/data/'+file+'.json', import.meta.url)));
    for (const fragment of fragments) {
      const options = fragment.translations;
      assert.equal(new Set(options.map(option => option.id)).size, options.length, fragment.id);
      for (const {id, language, reading} of options) {
        if (reading.translationKind === 'ai') {
          const review = reading.translationReview;
          assert.equal(review.checks.length, 3, id);
          assert.equal(new Set(review.checks).size, 3, id);
          assert.ok(review.url && review.edition, id);
          const translation = language === 'en' ? reading : reading.fallbackTranslation;
          assert.equal(translation.translator, 'AI translation', id);
          if (language === 'en') assert.ok(review.revision?.trim(), id);
          else assert.ok(reading.translationSources.some(source => source.url && source.passage), id);
        }
        if (reading.fallbackTranslation?.translator === 'Hermann Diels') {
          assert.ok(reading.fallbackTranslation.text.trim() && reading.fallbackTranslation.sourceUrl, id);
        }
      }
      const record = fragment.dielsReference;
      const hasDiels = options.some(o => o.reading.fallbackTranslation?.translator === 'Hermann Diels');
      assert.ok(hasDiels || record, fragment.id + ' has no Diels edition evidence');
      if (record) assert.ok(record.note && record.sourceUrl, fragment.id);
      if (record?.plate) {
        assert.match(record.plate.image, /^\/art\/diels\/[\w-]+\/\d+\.webp$/);
        assert.ok(record.plate.label, fragment.id);
      }
    }
  }
});
