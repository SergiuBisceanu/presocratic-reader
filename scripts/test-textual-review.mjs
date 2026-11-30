import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {test} from 'node:test';

function data(name) {
  return JSON.parse(readFileSync(new URL('../site/data/' + name + '.json', import.meta.url)));
}

const digest = text => createHash('sha256').update(text, 'utf8').digest('hex');

test('Published collation identifies the exact original and translation of each reviewed AI edition', () => {
  const review = data('ai-textual-review');
  const records = new Map(review.entries.map(row => [row.passage + '/' + row.edition, row]));
  const editions = new Map();
  assert.equal(records.size, review.entries.length);
  for (const fragment of [...data('corpus').fragments, ...data('originals').fragments]) {
    for (const option of fragment.translations) {
      const reading = option.reading;
      if (reading.translationKind !== 'ai') continue;
      const key = fragment.id + '/' + option.id;
      const row = records.get(key);
      assert.ok(row, key);
      assert.equal(row.language, option.language, key);
      assert.equal(row.originalSha256, digest(reading.greek || fragment.greek), key);
      assert.equal(row.canonicalSha256 || row.originalSha256, digest(fragment.greek), key);
      assert.equal(row.translationSha256, digest(reading.english || reading.fallbackTranslation.text), key);
      if (fragment.witnessContext) assert.equal(row.contextOriginalSha256, digest(fragment.witnessContext.greek), key);
      if (reading.witnessEnglish?.text) assert.equal(row.contextTranslationSha256, digest(reading.witnessEnglish.text), key);
      assert.equal(row.sourceEdition, reading.sourceUrl, key);
      assert.ok(row.finding && row.witnesses.length && row.witnesses.every(w => w.citation && w.url), key);
      if (row.diels.status === 'transcribed') {
        assert.ok(row.diels.editions.length, key);
        for (const edition of row.diels.editions) {
          const german = fragment.translations.find(o => o.id === edition.edition)?.reading.fallbackTranslation;
          assert.equal(german?.translator, 'Hermann Diels', key);
          assert.equal(german?.sourceUrl, edition.url, key);
        }
      } else {
        assert.equal(row.diels.sourceUrl, fragment.dielsReference?.sourceUrl, key);
        assert.ok(row.diels.sourceUrl && row.diels.status === fragment.dielsReference?.status, key);
      }
      editions.set(option.id, option.language);
      records.delete(key);
    }
  }
  assert.equal(records.size, 0, 'Unknown or retired edition in the collation');
  assert.equal(review.summary.editionPlacements, review.entries.length);
  assert.equal(review.summary.distinctEditions, editions.size);
});
