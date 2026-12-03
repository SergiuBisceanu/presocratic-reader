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
      assert.deepEqual(row.checks, reading.translationReview.checks, key);
      assert.equal(new Set(row.checks).size, 3, key);
      assert.ok(row.checks.every(check => typeof check === 'string' && check.trim()), key);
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

test('The two reviews cover every displayed passage and identify its historical texts', () => {
  const historical = data('historical-textual-review');
  const passages = new Map([...data('corpus').fragments, ...data('originals').fragments]
    .filter(fragment => !fragment.aliasOf).map(fragment => [fragment.id, fragment]));
  const covered = new Set(data('ai-textual-review').entries.map(row => row.passage));
  const historicalIds = new Set();
  let placements = 0;
  for (const row of historical.entries) {
    const fragment = passages.get(row.passage);
    assert.ok(fragment && !historicalIds.has(row.passage), row.passage);
    historicalIds.add(row.passage);
    covered.add(row.passage);
    assert.equal(row.originalSha256, digest(fragment.greek), row.passage);
    assert.equal(row.sourceEdition, fragment.sourceUrl, row.passage);
    if (fragment.witnessContext) assert.equal(row.contextOriginalSha256, digest(fragment.witnessContext.greek), row.passage);
    assert.ok(row.finding && row.witnesses.length && row.witnesses.every(w => w.url && w.citation), row.passage);
    const editions = new Map(row.editions.map(v => [v.edition, v]));
    assert.equal(editions.size, row.editions.length, row.passage);
    for (const option of fragment.translations) {
      const reading = option.reading;
      if (reading.translationKind === 'ai') continue;
      const edition = editions.get(option.id);
      assert.ok(edition, row.passage + '/' + option.id);
      assert.equal(edition.translationSha256, digest(reading.english || reading.fallbackTranslation.text), option.id);
      assert.equal(edition.editionOriginalSha256 || row.originalSha256, digest(reading.greek || fragment.greek), option.id);
      assert.equal(edition.source, reading.fallbackTranslation?.sourceUrl || reading.translationSourceUrl, option.id);
      assert.equal(edition.extent === 'excerpt', Boolean(reading.partialTranslation), option.id);
      editions.delete(option.id);
      placements++;
    }
    assert.equal(editions.size, 0, row.passage);
    if (row.diels.status === 'transcribed') {
      for (const record of row.diels.editions) {
        const german = fragment.translations.find(o => o.id === record.edition)?.reading.fallbackTranslation;
        assert.equal(german?.translator, 'Hermann Diels', row.passage);
        assert.equal(german?.sourceUrl, record.url, row.passage);
      }
    } else {
      assert.equal(row.diels.status, fragment.dielsReference?.status, row.passage);
      assert.equal(row.diels.sourceUrl, fragment.dielsReference?.sourceUrl, row.passage);
    }
  }
  assert.equal(placements, historical.summary.editionPlacements);
  assert.equal(historicalIds.size, historical.summary.passages);
  assert.deepEqual(covered, new Set(passages.keys()));
});


test('Coverage and both review registers distinguish Diels from other German translators', () => {
  const canon = data('corpus').fragments;
  const passages = new Map([...canon, ...data('originals').fragments].map(f => [f.id, f]));
  function editions(fragment) {
    return fragment.translations.filter(o =>
      o.language === 'de' && o.reading.fallbackTranslation?.translator === 'Hermann Diels'
    ).map(o => o.id).sort();
  }
  assert.equal(data('coverage').summary.dielsGermanEntries, canon.filter(f => editions(f).length).length);
  for (const register of ['ai-textual-review', 'historical-textual-review']) {
    for (const row of data(register).entries) {
      const expected = editions(passages.get(row.passage));
      assert.deepEqual((row.diels.editions || []).map(o => o.edition).sort(), expected, row.passage);
    }
  }
});

test('Catalogue titles leave the reading and search collections while attested words remain', () => {
  const chapters = data('coverage').chapters;
  const register = new Map(data('non-fragments').entries.map(row => [row.id, row]));
  const passages = new Map([...data('corpus').fragments, ...data('originals').fragments].map(f => [f.id, f]));
  const search = new Set(data('meaning-index').chunks.map(chunk => chunk.id));
  const sources = data('transmission').entries;
  for (const chapter of chapters) {
    for (const id of [...chapter.excludedIds, ...chapter.excludedSourceIds]) {
      assert.equal(register.get(id)?.chapter, chapter.chapter, id);
      assert.ok(!passages.has(id) && !search.has(id) && !Object.hasOwn(sources, id), id);
    }
  }
  for (const id of ['11-B-1', '68-B-0b', '80-B-8a']) assert.ok(register.has(id), id);
  for (const id of ['31-B-97', '68-B-13']) assert.ok(passages.has(id) && search.has(id), id);
});

test('Gorgias B1 keeps the two reports by Isocrates separate', () => {
  const fragment = data('corpus').fragments.find(f => f.id === '82-B-1');
  const helen = 'οὐδὲν τῶν ὄντων ἔστιν';
  const antidosis = 'παντελῶς οὐδέν';
  assert.equal(fragment.greek, helen);
  assert.deepEqual(fragment.witnessContext.parts, [helen]);
  assert.ok(fragment.witnessContext.greek.includes(helen));
  assert.ok(!fragment.witnessContext.greek.includes(antidosis));
  assert.ok(fragment.sourceDossier.greek.includes(antidosis));
  assert.notEqual(fragment.witnessContext.sourceUrl, fragment.sourceDossier.sourceUrl);

  const readings = fragment.translations.map(option => option.reading);
  const ai = readings.find(reading => reading.translationKind === 'ai');
  assert.equal(ai.english, 'Nothing exists.');
  assert.equal(fragment.english, ai.english);
  assert.ok(readings.some(reading => reading.translator === 'Joshua Dinsdale'));
  assert.ok(fragment.originalEditorialNotes.some(note => note.includes('Norlin') && note.includes('Antidosis')));
  for (const reading of readings) assert.equal(reading.greek, helen);
});

test('A lexical gloss and parallel omen reports stay within their quoted words', () => {
  const fragments = new Map(data('corpus').fragments.map(f => [f.id, f]));
  const verb = fragments.get('68-B-144a');
  const english = verb.translations.find(o => o.language === 'en' && o.reading.translationKind === 'ai').reading;
  assert.equal(verb.greek, 'ἀναβήσομαι');
  assert.equal(english.english, 'I shall go back.');
  assert.ok(english.translationNotes.some(note => note.includes('Photius') && note.includes('beginning')));

  const omens = fragments.get('87-B-81a');
  const translation = omens.translations.find(o => o.language === 'en' && o.reading.translationKind === 'ai').reading;
  assert.equal(omens.greek.split(/\n\s*\n/).length, 2);
  assert.equal(translation.english.split(/\n\s*\n/).length, 2);
  assert.ok(omens.witnessContext.greek.length > omens.greek.length);
  assert.ok(!fragments.has('87-B-93'));
  assert.ok(data('non-fragments').entries.some(entry => entry.id === '87-B-93' && entry.originalSourceUrl));
});

test('Philodemus’s objections to Nausiphanes remain available with the full source', () => {
  const fragment = data('corpus').fragments.find(f => f.id === '75-B-2');
  const source = fragment.witnessContext;
  const passages = text => text.split(/\n\s*\n/);
  const original = passages(fragment.greek);
  assert.deepEqual(original, source.parts);
  assert.equal(passages(fragment.english).length, original.length);
  assert.equal(passages(fragment.witnessEnglish.text).length, passages(source.greek).length);
  const opening = 'ἔτι τίν’ ἂν εἴδησιν ἔχων';
  assert.ok(source.greek.includes(opening));
  assert.ok(!fragment.greek.includes(opening));
  assert.equal(fragment.originalLabel, 'Indirect report');
});

test('Chapter appendices distinguish cited words, dictionary headings and rival attributions', () => {
  const {entries} = data('lexical-witnesses');
  const democritus = readFileSync(new URL('../site/read/democritus/index.html', import.meta.url), 'utf8');
  assert.equal(entries['28-B-15a'].attribution, 'named');
  assert.equal(entries['68-B-122a'].kind, 'report');
  assert.equal(entries['31-B-97'].attribution, 'indirect');
  assert.equal(entries['87-B-114'].attribution, 'uncertain');
  assert.equal(entries['22-B-129'].attribution, 'named');
  assert.equal(entries['31-B-154b'].attribution, 'reassigned');
  assert.ok(democritus.includes('class="witness-evidence" data-group="testimony"'));
  assert.ok(!democritus.includes('Only the noun is transmitted.'));
});

test('Proclus’s report and the Critias title stay outside the quoted words', () => {
  const passages = new Map(data('corpus').fragments.map(f => [f.id, f]));
  const names = passages.get('68-B-26');
  assert.deepEqual(names.greek.split(/\n\s*\n/), ['πολύσημον', 'ἰσόρροπον', '⟨μετώνυμον⟩', 'νώνυμον']);
  assert.equal(names.english.split(/\n\s*\n/).length, 4);
  assert.ok(names.witnessContext.greek.includes('Θεόφραστον'));
  assert.equal(data('lexical-witnesses').entries[names.id].kind, 'terms');
  assert.ok(!passages.has('88-B-30'));
  assert.ok(data('non-fragments').entries.some(r => r.id === '88-B-30'));
  assert.equal(passages.get('88-B-53').greek, 'διοπτεύειν');
});

test('Heraclitus B77 keeps the printed alternative and Taylor’s contrary reading distinct', () => {
  const fragment = data('corpus').fragments.find(f => f.id === '22-B-77');
  const selected = fragment.translations.find(o => o.id === fragment.defaultTranslationId).reading;
  const taylor = fragment.translations.find(o => o.reading.translator === 'Thomas Taylor').reading;
  assert.ok(fragment.greek.includes('ἢ θάνατον'));
  assert.equal(selected.translationKind, 'ai');
  assert.match(selected.english, /delight or death/);
  assert.match(taylor.english, /not deadly/);
  assert.match(taylor.editionScopeNote, /or death/);
});

test('Printed directions at the cutoff stay in the edition dossier', () => {
  const fragments = new Map(data('corpus').fragments.map(f => [f.id, f]));
  for (const id of ['2-B-21', '22-B-69', '73-B-7']) {
    const f = fragments.get(id);
    assert.ok(f.greek.endsWith('[…]'), id);
    assert.doesNotMatch(f.greek, /κτλ\.|folgt der Spruch/);
    assert.match(f.sourceDossier.greek, /κτλ\./);
  }
  assert.ok(fragments.get('2-B-21').greek.endsWith('Μουσαίωι […]'));
  assert.equal(fragments.get('2-B-21').originalLabel, 'Testimony');
  assert.match(fragments.get('22-B-69').greek, /φησιν Ἡράκλειτος,/);
});
