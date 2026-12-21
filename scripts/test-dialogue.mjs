import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {test} from 'node:test';
import {editionMarkup, editionText} from '../site/dialogue.js';

function collection(name) {
  return JSON.parse(readFileSync(new URL('../site/data/' + name + '.json', import.meta.url))).fragments;
}

test('Epicharmus keeps the two voices, including the unmarked opening of B2', () => {
  const expected = {
    '23-B-1': {en: 5, de: 5, es: 3},
    '23-B-2': {en: 5, de: 5, es: 3},
    '23-B-3': {en: 7, de: 7, es: 7},
    'ogl-23-3': {en: 7, de: 7}
  };
  const labels = {
    en: ['First speaker', 'Second speaker'],
    de: ['Erste Stimme', 'Zweite Stimme'],
    es: ['Primera voz', 'Segunda voz']
  };
  const records = [...collection('corpus'), ...collection('originals')].filter(f => expected[f.id]);
  assert.equal(records.length, 4);
  for (const fragment of records) {
    assert.equal(fragment.notes.filter(note => note.startsWith('Dialogue dashes mark')).length, 1);
    for (const {id, language, reading} of fragment.translations) {
      const source = reading.englishHtml || reading.fallbackTranslation.html;
      const html = editionMarkup(fragment.id, language, source, id);
      if (!expected[fragment.id][language]) {
        assert.equal(html, source);
        continue;
      }
      const turns = [...html.matchAll(/role="img" aria-label="([^"]+)"/g)].map(match => match[1]);
      assert.equal(turns.length, expected[fragment.id][language]);
      assert.equal((html.match(/>—<\/span>\u00a0/gu) || []).length, turns.length, 'Keep the speaker dash with its words');
      assert.deepEqual(turns, turns.map((_, i) => labels[language][i % 2]));
      assert.equal(editionMarkup(fragment.id, language, html, id), html);
      const plain = reading.english || reading.fallbackTranslation.text;
      assert.doesNotMatch(editionText(fragment.id, language, plain, id), /(?:^|\s)[AB12]\.(?=\s)/);
    }
  }
});

test('Edition verse divisions and unrelated sigla survive dialogue presentation', () => {
  const fragments = collection('corpus');
  for (const [id, greek, english] of [['23-B-1', 6, 11], ['23-B-2', 12, 21]]) {
    const fragment = fragments.find(item => item.id === id);
    assert.equal(fragment.greekHtml.split('<br>').length, greek);
    assert.equal(editionMarkup(id, 'en', fragment.englishHtml, fragment.defaultTranslationId).split('<br>').length, english);
  }
  const example = '<p>Z. B. ist das ein Ganzton.</p>';
  assert.equal(editionMarkup('90-S-3', 'de', example, 'de-f0481f8e8aebbe2b'), example);
  assert.equal(editionText('7-B-2', 'it', 'Col. 1. — Ad esso …', 'it-9d53079472fc240f'), 'Col. 1. — Ad esso …');
});

test('Author initials and editorial section numbers are resolved only in their historical edition', () => {
  const expected = new Map([
    ['it-3a3a3ef9948a5', 'Eraclito'], ['it-8c7b635656097', 'Eraclito'],
    ['it-21cc967bba8b7', 'Eraclito'], ['it-0fec2787db84f', 'Eraclito'],
    ['it-a50f39f72df1f', 'la presunzione è un regresso del progresso.'],
    ['de-hermann-diels-59-b-22', 'Anaxagoras'], ['de-hermann-diels-68-b-5', 'Demokrit'],
    ['de-7c8b55637e8a5872', 'Demokrit'], ['de-cfec23df9f834c98', 'Demokrit'],
    ['de-c0d5c57c866f0348', 'Demokrit']
  ]);
  const numbered = new Set(['de-hermann-diels-30-b-7', 'de-hermann-diels-30-b-8', 'it-f512fb42acbcc']);
  const checked = new Set();
  for (const fragment of collection('corpus')) {
    for (const {id, language, reading} of fragment.translations) {
      if (!numbered.has(id) && !expected.has(id)) continue;
      const {html, text} = reading.fallbackTranslation;
      const shown = editionText(fragment.id, language, text, id);
      assert.equal(editionText(fragment.id, language, text, 'other-edition'), text);
      if (numbered.has(id)) {
        assert.match(text, /^[\[(]1[\])]/);
        assert.doesNotMatch(shown, /[\[(]\d+[\])]/);
      } else {
        assert.ok(shown.includes(expected.get(id)), id);
        assert.doesNotMatch(shown, /\b[DAE]\.(?=\s|,|$)/);
        assert.match(editionMarkup(fragment.id, language, html, id), /<span title="/);
      }
      checked.add(id);
    }
  }
  assert.equal(checked.size, 13);
  assert.equal(editionText('23-B-2', 'en', 'B. Certainly not.', 'en-f892364522e83c3f', false), '— Certainly not.');
});

test('Printed Dissoi Logoi counters leave the wording and argumentative order intact', () => {
  const counts = new Map([['de-55a4a8cd0cc5469a', 4], ['de-9d686c68910d8248', 9],
    ['de-18c3d6bd6e6cf035', 2], ['de-1d50d7aff2528753', 3]]);
  let placements = 0;
  for (const fragment of [...collection('corpus'), ...collection('originals')]) {
    for (const {id, language, reading} of fragment.translations) {
      if (!counts.has(id)) continue;
      const {text, html} = reading.fallbackTranslation;
      const counters = /(?<!\S)\d+\.\s+/g;
      assert.equal([...text.matchAll(counters)].length, counts.get(id));
      assert.equal(editionText(fragment.id, language, text, id), text.replace(counters, ''));
      assert.doesNotMatch(editionMarkup(fragment.id, language, html, id), /(?:^|[>\s])[1-5]\.\s/);
      placements++;
    }
  }
  assert.equal(placements, 8);
});

test('Verse references disappear from the reading but substantive figures survive', () => {
  const rows = collection('corpus');
  let editions = 0, counters = 0;
  for (const fragment of rows.filter(f => [21, 23, 28].includes(f.chapter))) {
    for (const {id, language, reading} of fragment.translations) {
      const text = reading.english || reading.fallbackTranslation.text;
      const printed = text.match(/\(\d+\)|\{\d+\}/g);
      if (!printed) continue;
      const html = reading.englishHtml || reading.fallbackTranslation.html;
      assert.doesNotMatch(editionText(fragment.id, language, text, id), /\(\d+\)|\{\d+\}/);
      assert.doesNotMatch(editionMarkup(fragment.id, language, html, id), /\(\d+\)|\{\d+\}/);
      counters += printed.length;
      editions++;
    }
  }
  assert.equal(editions, 18);
  assert.equal(counters, 47);
  assert.equal(editionMarkup('28-B-2', 'de', '<p>Wahrheit (5)</p>', 'de-hermann-diels-28-b-2'), '<p>Wahrheit</p>');
  assert.equal(editionText('21-B-20', 'en', '154', 'en-c49a36702488334e'), '154');
  assert.equal(editionText('73-B-5', 'en', '(5) They also say', 'en-ai-reader-73-b-5'), '(5) They also say');
  assert.equal(editionText('28-B-2', 'de', 'bei (35) Dingen', 'de-hermann-diels-28-b-2'), 'bei (35) Dingen');
});
