import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {test} from 'node:test';
import {chapterSections, matchesReference, preferredEdition} from '../site/reader-edition.js';
import {transmissionMarkup} from '../site/transmission.js';

function data(name) {
  return JSON.parse(readFileSync(new URL('../site/data/' + name + '.json', import.meta.url)));
}

const digest = text => createHash('sha256').update(text, 'utf8').digest('hex');

test('Parallel verses keep their own witnesses in every translation and in the source directory', () => {
  const {entries, sources} = data('transmission');
  for (const [id, direct, parallel] of [
    ['31-B-27', ['simplicius', 'plutarch'], []],
    ['31-B-28', ['stobaeus'], []],
    ['31-B-29', ['hippolytus'], ['simplicius']],
    ['31-B-134', ['ammonius'], []],
    ['31-B-36', ['stobaeus'], ['aristotle']],
    ['28-B-1', ['sextus-empiricus', 'simplicius'], ['proclus']],
    ['58-B-15', ['aetius-doxography'], ['golden-verses']],
    ['58-X-2', ['diogenes-laertius'], ['golden-verses']],
    ['24-B-4', ['aetius-doxography'], ['pseudo-plutarch', 'stobaeus']],
    ['30-B-8', ['simplicius'], ['eusebius-of-caesarea']],
    ['31-B-156', ['diogenes-laertius'], ['greek-anthology']],
    ['72-X-3', ['diogenes-laertius'], ['plutarch', 'athenaeus']],
    ['64-B-6', ['aristotle'], ['simplicius', 'vindicianus']]
  ]) {
    const entry = entries[id];
    for (const [key, option] of Object.entries(entry.options)) {
      const byScope = scope => option.witnesses.filter(w => w.scope === scope).map(w => w.authorId);
      assert.deepEqual(new Set(byScope('selected-reading')), new Set(direct), key);
      assert.deepEqual(new Set(byScope('supporting-source-record')), new Set(parallel), key);
      const indexed = sources.filter(s => s.passages.some(p => p.id === id && p.translationId === key));
      assert.deepEqual(new Set(indexed.map(s => s.id)), new Set([...direct, ...parallel]), key);
    }
  }
});

test('Separate quotations from one author keep both locations but only one directory entry per edition', () => {
  const {entries, summary, sources} = data('transmission');
  assert.equal(summary.sourceAuthors, sources.length);
  for (const [id, author, direct, parallel] of [
    ['59-B-8', 'simplicius', ['176.28', '175.11'], []],
    ['59-B-12', 'simplicius', ['156.13 ff.', '164.24'], ['177.5']],
    ['30-B-9', 'simplicius', ['109.34–110.2', '87.6–7'], []],
    ['68-B-297', 'stobaeus', ['IV.52.40'], ['IV.34.62']],
    ['68-B-232', 'stobaeus', ['III.17.37'], ['III.6.59']],
    ['68-B-233', 'stobaeus', ['III.17.38'], ['III.6.60']]
  ]) {
    const source = sources.find(s => s.id === author);
    for (const [key, option] of Object.entries(entries[id].options)) {
      const locations = scope => option.witnesses.filter(w => w.authorId === author && w.scope === scope).map(w => w.locator);
      assert.deepEqual(locations('selected-reading'), direct, key);
      assert.deepEqual(locations('supporting-source-record'), parallel, key);
      const indexed = source.passages.filter(p => p.id === id && p.translationId === key);
      assert.equal(indexed.length, 1, key);
      assert.equal(indexed[0].scope, 'selected-reading', key);
    }
  }
  for (const id of ['68-B-232','68-B-233']) assert.match(entries[id].comparison, /Democritus.*Epictetus/);
  assert.match(entries['22-B-115'].comparison, /Socrates.*Heraclitus/);
});

test('The translation follows the displayed Greek even when a historical edition follows another reading', () => {
  const {fragments} = data('corpus');
  const reading = (id, key = 'en-ai-reader-' + id.toLowerCase()) =>
    fragments.find(f => f.id === id).translations.find(t => t.id === key).reading;
  const mind = reading('59-B-12');
  assert.match(mind.greek, /ὅσα νῦν ἐστι καὶ ὁποῖα ἔσται/u);
  assert.match(mind.english, /Mind is alike in every instance/);
  assert.match(reading('59-B-12', 'de-hermann-diels-59-b-12').editionScopeNote, /ἔστι.*ἔσται/u);
  assert.match(reading('44-B-6').english, /octave spans a fourth and a fifth[\s\S]*octave comprises five whole tones/);
  assert.match(reading('68-B-187').english, /excellence of soul remedies bodily weakness/);
  for (const t of fragments.find(f => f.id === '22-B-115').translations) {
    assert.match(t.reading.editionScopeNote, /attribution to Heraclitus is disputed/);
  }
});

test('A translation of the Hymn remains distinct from the papyrus in the source directory', () => {
  const {entries, sources} = data('transmission');
  const id = '1-B-15a';
  const hymn = sources.find(s => s.id === 'homeric-hymns');
  const key = 'en-hugh-g-evelyn-white-1914-1-b-15a';
  assert.ok(entries[id].options[key]);
  for (const [edition, option] of Object.entries(entries[id].options)) {
    const scope = edition === key ? 'selected-reading' : 'supporting-source-record';
    assert.equal(option.witnesses.find(w => w.authorId === 'berlin-papyri').scope, 'selected-reading');
    assert.equal(option.witnesses.find(w => w.authorId === hymn.id).scope, scope);
    assert.equal(hymn.passages.find(p => p.id === id && p.translationId === edition).scope, scope);
  }
});

test('Attribution warnings and supplemented words follow the surviving text', () => {
  const byId = new Map(data('corpus').fragments.map(f => [f.id, f]));
  const {entries} = data('transmission');
  for (const [id, status, comparison] of [
    ['31-B-156', 'spurious', /ἔθρεψε.*ἔθαψε/u],
    ['28-B-22', 'reassigned', /Plato.*135a/],
    ['72-B-2', 'doubtful', /Anaxagoras.*Anaxarchus/],
    ['88-B-25', 'doubtful', /Critias.*Euripides/]
  ]) {
    assert.equal(byId.get(id).authenticity, status);
    assert.ok(byId.get(id).authenticityNote);
    assert.match(entries[id].comparison, comparison);
  }
  const melissus = byId.get('30-B-9').translations.find(t => t.id === 'en-ai-reader-30-b-9').reading;
  assert.match(melissus.greek, /⟨εἰ δὲ ἔχοι πάχος,.*ἓν εἴη⟩/u);
  assert.match(melissus.english, /⟨If it had thickness,.*no longer be one⟩/u);
  assert.match(entries['68-B-297'].comparison, /IV\.52\.40.*“some”.*IV\.34\.62.*“all”/);
});

test('Both Pausanias quotations link to section 61 in the bilingual edition', () => {
  const {entries} = data('transmission');
  for (const id of ['31-B-1', '31-B-156']) {
    for (const option of Object.values(entries[id].options)) {
      const diogenes = option.witnesses.find(w => w.authorId === 'diogenes-laertius' && w.scope === 'selected-reading');
      assert.match(diogenes.parallelUrl, /perseus-grc2:8\.2\.61\/\?right=perseus-eng2$/);
    }
  }
});

test('A single quotation filed under two names has links in both directions', () => {
  const {entries} = data('transmission');
  const byId = new Map(data('corpus').fragments.map(f => [f.id, f]));
  for (const [a, b] of [['59-B-24','72-B-2'], ['28-B-20','31-B-154d']]) {
    assert.equal(byId.get(a).greek, byId.get(b).greek);
    for (const [id, other] of [[a,b], [b,a]]) {
      assert.equal(byId.get(id).authenticity, 'doubtful');
      for (const text of [byId.get(id), ...byId.get(id).translations.map(t => t.reading)]) {
        assert.notEqual(text.originalLabel, 'Disputed attribution', 'avoid two attribution labels on ' + id);
      }
      assert.ok(byId.get(id).crossReferences.includes(other));
      assert.ok(entries[id].comparison);
    }
  }
});

test('A witness comparison stays with its passage and identifies Greek across editions', () => {
  const {entries} = data('transmission');
  assert.match(entries['22-B-51'].comparison, /παλίντονος.*παλίντροπος/u);
  assert.match(entries['28-B-1'].comparison, /εὐκυκλέος.*εὐπειθέος.*εὐφεγγέος/u);
  assert.match(entries['31-B-35'].comparison, /B36/);
  assert.match(entries['31-B-36'].comparison, /B35\.7/);
  for (const e of Object.values(entries).filter(e => e.comparison)) {
    for (const key of Object.keys(e.options)) {
      const panel = transmissionMarkup(e, key);
      const paragraphs = [...panel.matchAll(/<p class="witness-comparison" lang="en">(.*?)<\/p>/gs)];
      assert.equal(paragraphs.length, 1, key);
      const body = paragraphs[0][1];
      if (/\p{Script=Greek}/u.test(e.comparison)) assert.match(body, /<span lang="grc">/);
      assert.equal(body.replace(/<[^>]+>/g,''), e.comparison, key);
    }
  }
});

test('Empedocles keeps agency, corrections and verse boundaries distinct', () => {
  const {fragments} = data('corpus');
  const reading = (id, key = 'en-ai-reader-' + id.toLowerCase()) =>
    fragments.find(f => f.id === id).translations.find(o => o.id === key).reading;
  assert.match(reading('31-B-17').english.split('\n')[3], /union.*gives birth.*destroys/);
  assert.match(reading('31-B-17', 'en-57b0b4e3641f56e3').editionScopeNote, /ἕκαστον.*ἁπάντηι/);
  assert.match(reading('31-B-20').english, /boats that move on wings\.$/);
  assert.match(reading('31-B-29').english, /sphere.*⟨on every side⟩/);
  const lines = reading('31-B-35').english.split('\n');
  assert.equal(lines.length, 17);
  // The repeated verse runs into line 17 at its second occurrence.
  assert.equal(lines[6].replace(/\.$/, ','), lines[15]);
  assert.match(lines[8], /Strife, hovering aloft/);
  assert.match(lines[9], /cleanly and completely/);
});

test('Historical alternatives retain their wording and explain divergent readings locally', () => {
  const {fragments}=data('corpus');
  for(const [id,edition,wording,lemma] of [
    ['22-B-53','en-cae111da68d48383','he made gods','ἄδειξε'],
    ['22-B-53','de-hermann-diels-22-b-53','macht er zu Göttern','ἐποίησε'],
    ['22-B-53','fr-8c193b97d2ae1','a désigné','ἐποίησε'],
    ['31-B-60','en-8089693d29976','undivided hoofs','ἀκριτόχειρα'],
    ['68-B-79','fr-ed0e707b445c3','de risée','μηδὲ ἐθέλειν'],
    ['68-B-83','fr-0c48cb0c38b81','du bien','τοῦ κρέσσονος'],
    ['68-B-85','fr-847d7e834d6f8','tout savoir','λεσχηνευόμενος'],
    ['68-B-86','fr-3c618d812f933','présomption','πλεονεξίη'],
    ['68-B-92','fr-43759a8b90d4a','reconnoissance','κρέσσονας'],
    ['68-B-94','fr-da0a7dda13a98','l’honneur ou la vie','Lévesque'],
    ['68-B-99','fr-9445f0b70641a','un seul ami','χρηστὸς φίλος'],
    ['68-B-104','en-180fe6b177cacd6c','interesting anecdote','σπουδαιόμυθος']
  ]) {
    const f=fragments.find(f=>f.id===id);
    const r=f.translations.find(t=>t.id===edition).reading;
    assert.ok((r.english||r.fallbackTranslation.text).includes(wording),edition);
    assert.ok(r.editionScopeNote.includes(lemma),edition);
    assert.notEqual(f.editionScopeNote,r.editionScopeNote);
  }
});

test('Printed diacritics, gaps and the omitted middle term match the cited witnesses', () => {
  const {fragments}=data('corpus');
  const byId=id=>fragments.find(f=>f.id===id);
  const diels=id=>byId(id).translations.find(o=>o.language==='de'&&o.id.includes('hermann-diels')).reading.fallbackTranslation.text;
  assert.match(byId('68-B-225').greek,/πολὺ λώϊον\.$/u);
  assert.match(diels('31-B-71'),/entstanden sind, \. \. \.$/);
  assert.match(diels('31-B-75'),/Schwammigkeit erhalten haben \. \. \.$/);
  assert.match(byId('64-B-5').greek,/ἰδέαν .*οὔτε δίαιταν οὔτε νόησιν/u);
  assert.match(diels('64-B-5'),/Gestalt .*Lebensart .*Geisteskraft/);
  const notes=byId('64-B-5').translations.filter(o=>o.reading.editionScopeNote);
  assert.deepEqual(notes.map(o=>o.language).sort(),['en','fr']);
  for(const o of notes) assert.match(o.reading.editionScopeNote,/δίαιταν .*between appearance and intelligence/u);
  for(const [id,translator] of [['64-B-5','John Burnet'],['68-B-225','Thomas Stanley']]){
    const printed=byId(id).translations.find(o=>o.reading.translator===translator).reading;
    assert.ok(printed.editionScopeNote.includes('Based on '+translator+'’s translation (AI-assisted correction)'));
    assert.doesNotMatch(printed.english,/AI-assisted/);
  }
});

test('The Sages have individual reading links without changing the DK inventory', () => {
  const {fragments} = data('corpus');
  const {contributors} = data('catalogue').entries.find(a => a.dk === 10);
  const sages = chapterSections(fragments.filter(f => f.chapter === 10)).flatMap(s => s.members);
  assert.deepEqual(new Set(sages.map(f => f.speaker)), new Set(Object.keys(contributors)));
  for (const [speaker, id] of Object.entries(contributors)) {
    const matches = fragments.filter(f => matchesReference(f, {chapter:10, speaker}));
    assert.equal(sages.find(f => f.speaker === speaker).id, id);
    assert.deepEqual(matches, sages.filter(f => f.speaker === speaker));
    assert.ok(matches.every(f => f.displayReference.startsWith(speaker + ' · ')));
  }
  for (const chapter of [10, 83]) {
    const inventory = data('coverage').chapters.find(c => c.chapter === chapter);
    assert.equal(inventory.expectedCount, 0);
    const extra = fragments.filter(f => f.chapter === chapter);
    assert.ok(extra.length && extra.every(f => f.supplement && f.type === 'X'));
  }
});

test('Anacharsis keeps the reported sayings apart from the speeches Plutarch composed', () => {
  const {fragments} = data('corpus');
  const sections = chapterSections(fragments.filter(f => f.chapter === 10));
  const sayings = sections.find(s => s.key === 'anacharsis').members;
  const dialogue = sections.find(s => s.key === 'banquet').members;
  const entries = [...sayings, ...dialogue];
  assert.equal(sayings.length, 42);
  assert.equal(dialogue.length, 8);
  assert.ok(entries.every(f => f.speaker === 'Anacharsis' && f.supplement && !f.dielsReference));
  assert.ok(dialogue.every(f => f.literaryDialogue && f.sourceDescription.includes('Dinner of the Seven Wise Men')));
  assert.ok(sayings.every(f => !f.literaryDialogue));
  const contexts = data('greek-context').passages;
  const witnesses = data('transmission').entries;
  for (const f of entries) {
    const human = f.translations.some(t => t.language === 'en' && !t.reading.partialTranslation && t.reading.translationKind !== 'ai');
    assert.equal(preferredEdition(f).reading.translationKind === 'ai', !human, f.id);
    assert.equal(preferredEdition(f).id, f.defaultTranslationId, f.id);
    assert.ok(contexts[f.id].picks.every(pick => typeof pick?.[2] === 'string'), f.id);
    for (const t of f.translations) {
      assert.equal(t.reading.greek, f.greek);
      assert.ok(witnesses[f.id].options[t.id].witnesses.some(w => w.sourceUrl === f.sourceUrl && w.locator));
    }
  }
  const lives = sayings.filter(f => f.sourceId === 'perseus-hicks');
  assert.equal(lives.length, 19);
  for (const f of lives) {
    assert.deepEqual(new Set(f.translations.map(t => t.language)), new Set(['en','fr','it','de','es']));
  }
  const byId = new Map(entries.map(f => [f.id, f]));
  assert.match(byId.get('10-X-36').english, /three bunches/);
  assert.match(byId.get('10-X-47').translations.find(t => t.language === 'de').reading.editionScopeNote, /πλέοντας/);
  assert.match(byId.get('10-X-53').editionScopeNote, /dismisses/);
  assert.match(byId.get('10-X-72').editionScopeNote, /Thales/);
});

test('Anacharsis opens with complete English and identifies the parallel and the shorter witness', () => {
  const entries = new Map(data('corpus').fragments.map(f => [f.id, f]));
  for (const [number, translator] of [
    [60, 'C. H. Oldfather'], [61, 'C. H. Oldfather'], [62, 'C. H. Oldfather'], [63, 'C. H. Oldfather'],
    [69, 'R. G. Bury'], [70, 'AI translation'], [71, 'Patrick S. Casserly'], [72, 'R. D. Hicks'],
    [73, 'Charles Anthon'], [74, 'Thomas Benfield Harbottle']
  ]) {
    const f = entries.get('10-X-' + number);
    const preferred = preferredEdition(f).reading;
    assert.equal(preferred.translator, translator, f.id);
    assert.ok(!preferred.partialTranslation, f.id);
    assert.ok(f.translations.some(t => t.id === 'en-ai-reader-' + f.id.toLowerCase() && t.reading.translationKind === 'ai'), f.id);
  }
  const cups = entries.get('10-X-70').translations.find(t => t.reading.translator === 'Thomas Benfield Harbottle');
  assert.ok(cups.reading.partialTranslation);
  assert.match(cups.reading.translationScope, /mixing wine at home/);
  for (const {reading} of entries.get('10-X-72').translations.filter(t => t.reading.translationKind !== 'ai')) {
    assert.match(reading.editionScopeNote, /Thales in Diogenes Laertius 1\.26/);
    assert.match(reading.sourceDescription, /Stobaeus/);
  }
});

test('Lycophron’s separate examples stay paired across editions', () => {
  const {fragments} = data('corpus');
  for (const id of ['83-X-3', '83-X-4']) {
    const f = fragments.find(item => item.id === id);
    assert.equal(f.supplement, 'quotations');
    assert.equal(f.greek.split('\n').length, 2);
    assert.ok(f.translations.some(t => t.reading.translator === 'John Henry Freese'));
    for (const {reading} of f.translations) {
      assert.equal(reading.greek, f.greek);
      assert.equal((reading.english || reading.fallbackTranslation.text).split('\n').length, 2);
    }
  }
});

test('The reporting verb in Epicharmus 46 is available only in the full context', () => {
  const f = data('corpus').fragments.find(f => f.id === '23-B-46');
  assert.match(f.witnessContext.greek, /quicunque, ait, minus/u);
  assert.equal(f.witnessContext.parts.join(' '), f.greek);
  for (const {reading} of f.translations) {
    assert.equal(reading.greek, f.greek);
    assert.doesNotMatch(reading.english || '', /he says/u);
    if (reading.translationKind === 'ai') assert.match(reading.witnessEnglish.text, /he says/u);
  }
});

test('Attributed sayings retain a witness and a complete scope note in every edition', () => {
  const {fragments} = data('corpus');
  const {entries} = data('transmission');
  for (const chapter of [14, 19, 41, 45, 52, 54, 55]) {
    const first = fragments.find(f => f.id === chapter + '-X-1');
    assert.equal(first.supplement, 'sayings');
    assert.equal(entries[first.id].kind, 'supplement');
    for (const f of fragments.filter(f => f.chapter === chapter && f.supplement)) {
      for (const {id, reading} of f.translations) {
        assert.equal(reading.greek, f.greek, id);
        assert.match(reading.editionScopeNote, /[.!?]$/u, id);
        assert.ok(entries[f.id].options[id].witnesses.some(w => w.sourceUrl && w.locator), id);
      }
    }
  }
  const rules = fragments.find(f => f.id === '14-X-2');
  assert.match(rules.greek, /φορτίον μὴ συγκαθαιρεῖν, συνεπιτιθέναι δέ/u);
  assert.match(rules.editionScopeNote, /unload/u);
  assert.ok(rules.translations.some(t => t.reading.translator === 'R. D. Hicks'));
});

test('Diels continuations and variant endings are available with their scope intact', () => {
  const byId = new Map(data('corpus').fragments.map(f => [f.id, f]));
  const partial = data('coverage').partialEntries;
  const german = id => {
    const f = byId.get(id);
    const {reading} = f.translations.find(o => o.reading.fallbackTranslation?.translator === 'Hermann Diels');
    assert.equal(reading.greek, f.greek);
    assert.equal(reading.partialTranslation, false);
    assert.equal(reading.fallbackTranslation.partial, false);
    assert.ok(!partial.some(p => p.id === id && p.readerPath.includes('de-hermann-diels')));
    return reading;
  };
  const cone = german('68-B-155').fallbackTranslation;
  assert.match(cone.edition, /90–91/u);
  assert.match(cone.text, /Zylinders.*ungereimt ist\.$/u);
  const pleasure = german('68-B-235').fallbackTranslation;
  assert.match(pleasure.edition, /107–108/u);
  assert.match(pleasure.text, /⟨und langwierig⟩.*dasselbe Bedürfnis ein\.$/u);
  const children = german('68-B-278').fallbackTranslation;
  assert.match(children.edition, /117–118/u);
  assert.match(children.text, /Vorteil von seinem Sprößling erwartet\.$/u);
  assert.match(german('68-B-299').editionScopeNote, /eighty.*five/u);
  assert.match(german('72-B-1').editionScopeNote, /Stobaeus/u);
  const report = byId.get('24-B-2');
  assert.ok(report.witnessContext.greek.includes('φησὶν Ἀλκμαίων'));
  assert.equal(report.greek, report.witnessContext.parts.join(' '));
  assert.ok(report.witnessEnglish.text.startsWith('Alcmaeon says'));
  assert.ok(!report.english.includes('Alcmaeon'));
});

test('Quoted clauses stop at the ancient attribution and preserve the separate context', () => {
  const texts = new Map(data('corpus').fragments.map(f => [f.id, f]));
  assert.equal(texts.get('83-X-1').greek, 'ἐγγυητὴς ἀλλήλοις τῶν δικαίων.');
  assert.equal(texts.get('83-X-2').greek, 'εὐγενείας μὲν οὖν ἀφανὲς τὸ κάλλος, ἐν λόγῳ δὲ τὸ σεμνόν.');
  const reports = data('lexical-witnesses').entries;
  for (const id of ['70-B-3', '70-B-6']) assert.equal(reports[id].attribution, 'indirect');
  const custom = texts.get('70-B-6');
  assert.ok(custom.witnessContext.greek.endsWith('ἱστορεῖ γὰρ ὅτι ' + custom.greek));
  assert.ok(custom.greek.startsWith('Σμυρναῖοι'));
  for (const {reading} of custom.translations) {
    assert.equal(reading.greek, custom.greek);
    assert.doesNotMatch(reading.english || reading.fallbackTranslation.text, /Metrodor|\n\n/iu);
  }
});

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
      if (fragment.supplement) {
        assert.equal(row.diels.status, 'outside-dk', fragment.id);
        assert.equal(fragment.dielsReference, undefined, fragment.id);
      } else if (row.diels.status === 'transcribed') {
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
    if (fragment.supplement) {
      assert.equal(row.diels.status, 'outside-dk', fragment.id);
      assert.equal(fragment.dielsReference, undefined, fragment.id);
    } else if (row.diels.status === 'transcribed') {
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

test('Long-speech reviews follow the Greek paragraph by paragraph in the published edition', () => {
  const review = data('ai-textual-review').entries.filter(row => row.language === 'en');
  const passages = new Map([...data('corpus').fragments, ...data('originals').fragments]
    .filter(fragment => !fragment.aliasOf).map(fragment => [fragment.id, fragment]));
  const ids = ['82-B-3', '82-B-6', '82-B-11', '82-B-11a'];
  for (const [chapter, count] of [[89, 7], [90, 9]]) {
    for (let section = 1; section <= count; section++) ids.push(chapter + '-S-' + section);
  }
  for (const id of ids) {
    const row = review.find(record => record.passage === id);
    const fragment = passages.get(id);
    const reading = fragment.translations.find(option => option.id === row.edition).reading;
    const greek = fragment.greek.split(/\n\s*\n/);
    const start = id === '82-B-3' ? 65 : 1;
    assert.equal(row.paragraphReview.length, greek.length, id);
    assert.equal(reading.english.split(/\n\s*\n/).length, greek.length, id);
    for (const [i, record] of row.paragraphReview.entries()) {
      assert.equal(record.section, i + start, id);
      assert.equal(record.greekIncipit, greek[i].trim().split(/\s+/u).slice(0, 7).join(' '), id);
      assert.ok(record.finding.trim() && ['retained', 'revised'].includes(record.decision), id);
    }
    if (id.startsWith('90-S-')) {
      const alternate = review.find(record => record.passage === id.replace('90-S-', 'ogl-90-'));
      assert.equal(alternate.paragraphReviewPassage, id);
      assert.equal(alternate.translationSha256, row.translationSha256, id);
      assert.equal(alternate.originalSha256, row.originalSha256, id);
    }
  }
  const clauses = review.find(row => row.passage === '82-B-6').paragraphReview[0].clauses;
  assert.equal(clauses.length, 13);
  for (const clause of clauses) {
    assert.ok(passages.get('82-B-6').greek.includes(clause.greekIncipit) && clause.finding.trim());
  }
});

test('Restorations in Palamedes and quoted verse in the Dissoi Logoi keep their boundaries', () => {
  const corpus = new Map(data('corpus').fragments.map(fragment => [fragment.id, fragment]));
  const defence = corpus.get('82-B-11a');
  for (const english of [defence.english, defence.witnessEnglish.text]) {
    assert.ok(english.includes('⟨But how much⟩ harm'));
    assert.ok(english.includes('Is it ⟨not⟩ impossible'));
  }
  for (const [id, paragraph, lines] of [['90-S-2', 19, 4], ['90-S-3', 11, 2]]) {
    const fragment = corpus.get(id);
    const reading = fragment.translations.find(option => option.language === 'en').reading;
    for (const text of [fragment.greek, reading.english]) {
      assert.equal(text.split('\n\n')[paragraph - 1].split('\n').length, lines, id);
    }
  }
  assert.ok(corpus.get('90-S-9').greek.includes('Πυριλάμπη'));
  assert.ok(!corpus.get('90-S-9').greek.includes('Πυριυλάμπη'));
});

test('Clause and verse notes locate the passage they discuss in the reviewed edition', () => {
  const fragments = new Map([...data('corpus').fragments, ...data('originals').fragments]
    .filter(fragment => !fragment.aliasOf).map(fragment => [fragment.id, fragment]));
  const ai = data('ai-textual-review').entries;
  const reviewedById = new Map(ai.filter(row => row.language === 'en').map(row => [row.passage, row]));
  function validate(id, edition, units) {
    const fragment = fragments.get(id);
    const reading = fragment.translations.find(option => option.id === edition).reading;
    const original = Array.from(reading.greek || fragment.greek);
    assert.ok(units.length && units[0].start === 0, id);
    let end = 0;
    for (const unit of units) {
      assert.ok(Number.isInteger(unit.start) && unit.start >= end, id);
      assert.ok(unit.finding.trim() && unit.incipit.trim(), id);
      end = unit.start + Array.from(unit.incipit).length;
      assert.equal(original.slice(unit.start, end).join(''), unit.incipit, id);
    }
  }
  for (const row of reviewedById.values()) {
    if (row.lineReview) validate(row.passage, row.edition, row.lineReview);
    if (row.lineReviewPassage) {
      const parent = reviewedById.get(row.lineReviewPassage);
      assert.ok(parent.lineReview?.length, row.passage);
      assert.equal(row.originalSha256, parent.originalSha256, row.passage);
      assert.equal(row.translationSha256, parent.translationSha256, row.passage);
    }
  }
  for (const row of data('historical-textual-review').entries) {
    for (const edition of row.editions) {
      if (edition.lineReview) validate(row.passage, edition.edition, edition.lineReview);
    }
  }
  assert.equal(reviewedById.get('68-B-302').lineReview.length, 25);
  assert.ok(reviewedById.get('87-B-49').lineReview.length > 1);
});

test('Antiphon’s three Arabic quotations and the uncertain words in B56 stay distinct', () => {
  const fragments = new Map(data('corpus').fragments.map(fragment => [fragment.id, fragment]));
  const fever = fragments.get('87-B-29a');
  const openingWords = paragraphs => paragraphs.split('\n\n').map(p => p.trim().split(/\s+/u)[0]);
  assert.equal(fever.originalLanguage, 'ar');
  assert.equal(fever.originalLicense, 'CC BY-SA 4.0');
  assert.deepEqual(openingWords(fever.greek), ['فهذه', 'وأمّا', 'فالعروق']);
  assert.deepEqual(openingWords(fever.english), ['These,', 'Whatever', 'When']);
  const courage = fragments.get('87-B-56');
  assert.match(courage.english, /would ⟨be⟩/u);
  assert.match(courage.witnessEnglish.text, /would ⟨be⟩/u);
  assert.ok(fragments.get('87-B-49').greek.includes('καινοῦ πότμου'));
  assert.ok(fragments.get('68-B-173').greek.includes('μὴ ’πιστῆται'));
});

test('Long passages link every English edition in scope to a review of its own original', () => {
  const fragments = [...data('corpus').fragments, ...data('originals').fragments]
    .filter(fragment => !fragment.aliasOf);
  const ai = new Map(data('ai-textual-review').entries.map(row => [row.passage + '/' + row.edition, row]));
  const historical = new Map(data('historical-textual-review').entries.flatMap(row =>
    row.editions.map(edition => [row.passage + '/' + edition.edition, edition])));
  for (const fragment of fragments) {
    const english = fragment.translations.filter(option => option.language === 'en');
    const aiEnglish = english.filter(option => option.reading.translationKind === 'ai');
    const source = fragment.greek;
    const wordCount = source.trim().split(/\s+/u).length;
    const longer = wordCount >= 45 || source.split('\n').length >= 5 || /\n\s*\n/.test(source);
    const priority = [68, 87].includes(fragment.chapter) && (wordCount >= 20 || source.includes('\n'));
    if (!longer && !(aiEnglish.length && priority)) continue;
    const selected = aiEnglish.length ? aiEnglish : english;
    for (const option of selected) {
      const key = fragment.id + '/' + option.id;
      const record = (aiEnglish.length ? ai : historical).get(key);
      assert.ok(record?.lineReview?.length || record?.paragraphReview?.length ||
        record?.lineReviewPassage || record?.paragraphReviewPassage, key);
      if (record.lineReviewPassage && !aiEnglish.length) {
        const original = historical.get(record.lineReviewPassage + '/' + option.id);
        assert.ok(original?.lineReview?.length, key);
        assert.equal(record.translationSha256, original.translationSha256, key);
      }
    }
  }
});

test('Critias preserves two pieces of verse and Guthrie retains the printed contrast in Philolaus', () => {
  const corpus = new Map(data('corpus').fragments.map(fragment => [fragment.id, fragment]));
  const sisyphus = corpus.get('88-B-25');
  assert.deepEqual(sisyphus.greek.split('\n\n').map(p => p.split('\n').length), [40, 2]);
  assert.match(corpus.get('44-B-11').english, /both in finite and infinite things/);
  assert.match(corpus.get('44-B-11').greek, /τᾶς τῶ ἀπείρω/);
  assert.doesNotMatch(corpus.get('84-B-9').greek, /\(c\)/);
  assert.doesNotMatch(corpus.get('64-B-6').greek, /\(512 a\)/);
});

test('Every published English reading has a close review of its own edition', () => {
  const ai = data('ai-textual-review').entries.map(row => [row.passage + '/' + row.edition, row]);
  const historical = data('historical-textual-review').entries.flatMap(row =>
    row.editions.map(edition => [row.passage + '/' + edition.edition, edition]));
  const reviews = new Map([...ai, ...historical]);
  for (const fragment of [...data('corpus').fragments, ...data('originals').fragments]) {
    if (fragment.aliasOf) continue;
    for (const option of fragment.translations.filter(option => option.language === 'en')) {
      const key = fragment.id + '/' + option.id;
      const row = reviews.get(key);
      assert.ok(row?.lineReview?.length || row?.paragraphReview?.length ||
        row?.lineReviewPassage || row?.paragraphReviewPassage, key);
      assert.equal(row.translationSha256, digest(option.reading.english), key);
    }
  }
});

test('Extracted words mark interruptions and retain the language of the quotation', () => {
  const fragments = new Map(data('corpus').fragments.map(f => [f.id, f]));
  for (const id of ['68-B-23', '68-B-144']) {
    const f = fragments.get(id);
    const gaps = f.witnessContext.parts.length - 1;
    assert.equal(f.witnessContext.ellipsisAfter.length, gaps);
    assert.equal(f.greek.split('…').length, gaps + 1);
    assert.equal(f.english.split('…').length, gaps + 1);
  }
  assert.equal(fragments.get('87-B-76').originalLanguage, 'grc');
  assert.equal(fragments.get('87-B-76').witnessContext.originalLanguage, 'mul');
  const en = fragments.get('44-B-22').english;
  assert.match(en, /incorporeal\.\.\.\n\nThe soul/);
  assert.match(fragments.get('22-B-128').english, /never ⟨ask for anything in return, as if⟩ they did\./);
});

test('Short verse quotations retain the line divisions of the source and translator', () => {
  const fragments = new Map(data('corpus').fragments.map(f => [f.id, f]));
  for (const [id, sourceLines, englishLines] of [
    ['6-B-1', 3, 3], ['23-B-44a', 5, 5], ['31-B-154b', 2, 2],
    ['31-B-157', 2, 1], ['36-B-4', 4, 4], ['88-B-1', 10, 14], ['88-B-15', 10, 10],
  ]) {
    const f = fragments.get(id);
    assert.equal(f.greekHtml.split('<br>').length, sourceLines, id);
    assert.equal(f.englishHtml.split('<br>').length, englishLines, id);
  }
});

test('The Orphic verses from the Berlin papyrus keep both columns and link to the quoted text', () => {
  const fragment = data('corpus').fragments.find(f => f.id === '1-B-15a');
  for (const text of [fragment.greek, fragment.english]) {
    assert.deepEqual(text.split('\n\n').map(part => part.split('\n').length), [2, 3]);
  }
  assert.match(fragment.dielsReference.sourceUrl, /\/page\/174\//);
  assert.match(fragment.dielsReference.plate.image, /\/220\.webp$/);
});

test('Corrections to the speeches agree with the expanded sources and alternate placements', () => {
  const texts = [...data('corpus').fragments, ...data('originals').fragments];
  for (const [id, phrase] of [
    ['82-B-11a', 'No one willingly becomes'],
    ['87-B-13', 'at right angles to the side'],
    ['90-S-5', 'When asked, our opponents maintain'],
    ['90-S-7', 'If the winning bean falls to such men'],
  ]) {
    const key = 'en-ai-reader-' + id.toLowerCase();
    const readings = texts.flatMap(f => f.translations.filter(o => o.id === key).map(o => o.reading));
    assert.equal(readings.length, id.startsWith('90-') ? 2 : 1, id);
    for (const reading of readings) {
      assert.ok(reading.english.includes(phrase), id);
      assert.ok(reading.witnessEnglish.text.includes(phrase), id);
    }
  }
});

test('Each excerpt is listed once and links to the edition that actually contains it', () => {
  const {fragments} = data('corpus');
  const {summary, partialEntries} = data('coverage');
  const credits = data('attribution').translations;
  const paths = new Map(credits.map(c => [c.fragmentId + '/' + c.optionId, c.readerUrl]));
  const indexed = new Set(partialEntries.map(r => [r.id, r.language, r.readerPath].join('|')));
  assert.equal(indexed.size, partialEntries.length);
  assert.deepEqual(data('untranslated-fragments').partialEntries, partialEntries);
  assert.equal(summary.translationOptions, credits.length);
  const english = new Set();
  const ai = new Set();
  for (const f of fragments) {
    for (const option of f.translations) {
      const key = f.id + '/' + option.id;
      if (option.language === 'en' && option.reading.translationKind === 'ai') ai.add(f.id);
      if (!option.reading.partialTranslation && !option.reading.fallbackTranslation?.partial) continue;
      const path = paths.get(key);
      const anchor = option.id === f.defaultTranslationId ? f.id : 'edition-' + f.id + '-' + option.id;
      assert.ok(path?.endsWith('?translation=' + option.id + '#' + anchor), key);
      assert.ok(indexed.delete([f.id, option.language, path].join('|')), key);
      if (option.language === 'en') english.add(f.id);
    }
  }
  assert.equal(indexed.size, 0);
  assert.equal(summary.partialEnglishEntries, english.size);
  assert.equal(summary.aiEnglishEntries, ai.size);
});

test('Antiphon retains the whole argument and distinguishes the shorter historical readings', () => {
  const corpus = new Map(data('corpus').fragments.map(f => [f.id, f]));
  for (const [id, opening, closing, translation] of [
    ['87-B-58', 'ὅστις δὲ ἰὼν', 'ἀντὶ τῶν ἀμεινόνων.', /hesitate.*neighbours.*anger/],
    ['87-B-60', 'πρῶτον, οἶμαι', 'ἀνομβρία ἀφαιρεῖται.', /Education.*harvest.*drought/]
  ]) {
    const f = corpus.get(id);
    assert.ok(f.greek.startsWith(opening) && f.greek.endsWith(closing), id);
    assert.match(f.english, translation);
    const primary = f.translations.find(o => o.id === f.defaultTranslationId);
    assert.equal(primary.reading.greek, f.greek);
    assert.equal(primary.reading.english, f.english);
    assert.equal(primary.reading.partialTranslation, false);
    for (const other of f.translations.filter(o => o !== primary)) {
      assert.ok(other.reading.partialTranslation && other.reading.editionScopeNote);
      assert.ok(f.greek.includes(other.reading.greek.replaceAll('…','').trim()), other.id);
    }
  }
});

test('The direct Sisyphus translation follows the two quotations and keeps Wodhull separate', () => {
  const f = data('corpus').fragments.find(f => f.id === '88-B-25');
  const historical = f.translations.find(o => o.reading.translator.includes('Wodhull'));
  assert.match(historical.reading.english, /toils/);
  assert.equal(f.translationKind, 'ai');
  assert.deepEqual(f.english.split('\n\n').map(p => p.split('\n').length), [40, 2]);
  const greek = f.greek.split('\n'), english = f.english.split('\n');
  assert.match(greek[29], /ὀνήσεις/);
  assert.match(english[29], /benefits/);
  assert.deepEqual(english.map(line => line.includes('⟨')), greek.map(line => line.includes('〈')));
});

test('Displayed passage words match the plain text used for review and search in every edition', () => {
  const entities = {'&lt;':'<', '&gt;':'>', '&amp;':'&', '&quot;':'"', '&#x27;':"'", '&nbsp;':' '};
  const normalize = s => s.replace(/\s+/gu, ' ').trim();
  function compare(text, markup, label) {
    assert.ok(text?.trim() && markup, label);
    const words = markup.replace(/<\/p>|<br\s*\/?>/gi, ' ').replace(/<[^>]+>/g, '')
      .replace(/&(?:lt|gt|amp|quot|#x27|nbsp);/g, entity => entities[entity]);
    assert.equal(normalize(words), normalize(text), label);
  }
  for (const f of [...data('corpus').fragments, ...data('originals').fragments]) {
    if (f.aliasOf) continue;
    compare(f.greek, f.greekHtml, f.id);
    for (const {id, reading} of f.translations) {
      const key = f.id + '/' + id;
      compare(reading.greek, reading.greekHtml, key + ' original');
      if (reading.english) compare(reading.english, reading.englishHtml, key);
      else compare(reading.fallbackTranslation.text, reading.fallbackTranslation.html, key);
      const witness = reading.witnessEnglish;
      if (witness) compare(witness.text, witness.html, key + ' witness');
    }
  }
});

test('Papyrus readings preserve the breaks and keep shorter printed selections available', () => {
  const corpus = new Map(data('corpus').fragments.map(f => [f.id, f]));
  const lines = text => text.split('\n\n').map(p => p.split('\n').length);
  for (const id of ['87-B-44', '88-B-15a']) {
    const f = corpus.get(id);
    const printed = f.translations.find(o => o.reading.translationKind !== 'ai').reading;
    assert.equal(f.translationKind, 'ai');
    assert.ok(printed.partialTranslation && printed.editionScopeNote);
    assert.ok(printed.greek.length < f.greek.length);
    assert.deepEqual(lines(f.english), lines(f.greek), id);
    if (id === '88-B-15a') {
      // Hunt gives the three exchanges in prose against fourteen lines of verse.
      assert.equal(printed.greek.split('\n').length, 14);
      assert.deepEqual(lines(printed.english), [1, 1, 1]);
    } else {
      assert.deepEqual(lines(printed.english), lines(printed.greek), id);
    }
    for (const text of [f.greek, f.english]) {
      assert.ok(text.includes('[...]'));
      assert.equal(text.match(/\[/g).length, text.match(/\]/g).length);
    }
  }
  const truth = corpus.get('87-B-44');
  assert.match(truth.greek, /δεσμ\[ὰ\] τῆς φύσεώς/);
  assert.match(truth.english, /fetters on nature/);
  assert.ok(truth.translations.some(o => o.reading.english.includes('restraints on nature')));
  const play = corpus.get('88-B-15a');
  assert.match(play.english, /Nephele[\s\S]+Theseus[\s\S]+every die has been cast/);
  assert.match(play.dielsReference.note, /1927/);
  assert.match(play.sourceDossier.greek, /πατὴ\[ρ ἁ\]μαρτὼν/);
});

test('Supplementary readings have distinct quotations, citations and chapter-local numbers', () => {
  const {fragments} = data('corpus');
  const extra = fragments.filter(f => f.supplement);
  const {summary, chapters} = data('coverage');
  const dk = new Set(chapters.flatMap(ch => ch.expectedIds));
  const sources = data('transmission').entries;
  const normal = s => s.normalize('NFD').toLowerCase().replace(/[^\p{L}]/gu, '');
  const originals = fragments.filter(f => !f.aliasOf).map(f => [f.id, normal(f.greek)]);
  assert.equal(extra.length, summary.supplementaryEntries);
  assert.equal(originals.length, summary.displayedPassages);
  assert.equal(originals.length - extra.length, summary.dkDisplayedPassages);
  for (const f of extra) {
    assert.ok(!dk.has(f.id));
    assert.equal(f.id, f.chapter + '-X-' + f.number.slice(1));
    assert.match(f.number, /^X[1-9]\d*$/);
    const greek = normal(f.greek);
    assert.ok(greek && !originals.some(([id, text]) => id !== f.id && text.includes(greek)), f.id);
    const source = sources[f.id];
    assert.equal(source.kind, 'supplement');
    assert.equal(source.reference, f.number + ' · ' + f.displayReference);
    for (const option of f.translations) {
      const reading = option.reading;
      assert.equal(reading.greek, f.greek, option.id);
      assert.ok(reading.editionScopeNote?.trim(), option.id);
      assert.ok(source.options[option.id].witnesses.some(w => w.locator && w.sourceUrl === f.sourceUrl), option.id);
    }
  }
});

test('Athenaeus keeps the introducing prose outside each quotation and preserves the verse divisions', () => {
  const page = readFileSync(new URL('../site/sources/athenaeus/index.html', import.meta.url), 'utf8');
  const sections = new Map(Array.from(page.matchAll(/<section\b[^>]* id="(\d+-x-\d+)"[^>]*>([\s\S]*?)<\/section>/g),
    ([, key, content]) => [key, content]));
  const quotes = data('corpus').fragments.filter(f => f.sourceId === 'perseus-kaibel');
  const unwrap = s => s.replaceAll('&lt;', '<').replaceAll('&gt;', '>').replaceAll('&amp;', '&');
  assert.ok(quotes.length >= 19);
  for (const f of quotes) {
    const url = new URL(f.sourceUrl);
    assert.equal(url.pathname, '/presocratic-reader/sources/athenaeus/');
    const key = url.hash.slice(1);
    const section = sections.get(key);
    assert.ok(section?.includes('/#' + f.id + '"'), f.id);
    assert.match(section, /<p [^>]*lang="grc">[^<]+<\/p>\s*<blockquote/);
    const block = lang => unwrap(section.match(new RegExp('<blockquote [^>]*lang="' + lang + '">([^<]+)</blockquote>'))[1]);
    assert.equal(block('grc'), f.greek, f.id);
    const {reading} = f.translations.find(o => o.language === 'en' && o.reading.translationKind === 'ai');
    const lines = reading.english.split('\n');
    assert.equal(lines.length, f.greek.split('\n').length, f.id);
    assert.ok(lines.every(line => line.trim()));
    const yonge = f.translations.find(o => o.reading.translator === 'Charles Duke Yonge');
    if (yonge) {
      assert.equal(yonge.reading.translationSourceUrl, f.sourceUrl + '-yonge');
      assert.ok(section.includes('id="' + key + '-yonge"'));
      assert.equal(block('en'), yonge.reading.english);
    }
    sections.delete(key);
  }
  assert.equal(sections.size, 0);
});

test('Checked English and the older renderings remain separately addressable', () => {
  const {fragments} = data('corpus');
  const byId = new Map(fragments.map(f => [f.id, f]));
  assert.match(byId.get('44-B-2').greek, /περαίνοντί τε καὶ οὐ περαίνοντι/);
  assert.match(byId.get('44-B-2').english, /neither .* nor /);
  assert.match(byId.get('44-B-13').english, /brain/);
  assert.match(byId.get('68-B-156').english, /“thing”.*“nothing”/);
  assert.match(byId.get('22-X-1').greek, /νουμην\[ί\]ην.*πλεῦνας\.$/);
  assert.match(byId.get('22-X-1').english, /\[the moon\]/);
  assert.equal(byId.get('11-X-1').greek.split('\n').length, 4);
  const credits = new Map(data('attribution').translations.map(c => [c.fragmentId + '/' + c.optionId, c]));
  for (const id of ['11-X-1', '23-B-30', '31-B-157', '44-B-2', '44-B-13', '68-B-156', '75-B-3', '75-B-4']) {
    const f = byId.get(id);
    const options = f.translations.filter(o => o.language === 'en');
    assert.ok(options.some(o => o.reading.translationKind === 'ai'), id);
    assert.ok(options.some(o => o.reading.translationKind !== 'ai' && o.reading.translator && o.reading.translator !== 'AI translation'), id);
    for (const o of options) {
      const anchor = o.id === f.defaultTranslationId ? id : 'edition-' + id + '-' + o.id;
      const link = credits.get(id + '/' + o.id).readerUrl;
      assert.ok(link.endsWith('?translation=' + o.id + '#' + anchor), link);
    }
  }
});

test('Every historical text has a matching original and translation checksum in one register', () => {
  const historical = data('historical-textual-review');
  const ai = data('ai-textual-review');
  const editions = new Map();
  function record(key, value) {
    assert.ok(!editions.has(key), key);
    editions.set(key, value);
  }
  for (const row of historical.entries) {
    for (const e of row.editions) {
      record(row.passage + '/' + e.edition, {
        ...e, originalSha256: e.editionOriginalSha256 || row.originalSha256
      });
    }
  }
  for (const row of ai.entries) {
    for (const e of row.parallelEditions || []) record(row.passage + '/' + e.edition, e);
  }
  assert.equal(editions.size, historical.summary.editionPlacements + ai.summary.parallelEditionPlacements);
  for (const f of [...data('corpus').fragments, ...data('originals').fragments]) {
    if (f.aliasOf) continue;
    for (const {id, reading} of f.translations) {
      if (reading.translationKind === 'ai') continue;
      const key = f.id + '/' + id;
      const e = editions.get(key);
      assert.ok(e, key);
      assert.equal(e.originalSha256, digest(reading.greek || f.greek), key);
      assert.equal(e.translationSha256, digest(reading.english || reading.fallbackTranslation.text), key);
      assert.equal(e.source, reading.fallbackTranslation?.sourceUrl || reading.translationSourceUrl, key);
      editions.delete(key);
    }
  }
  assert.equal(editions.size, 0);
});

test('Static credits open the named edition even after a change of default', () => {
  const html = readFileSync(new URL('../site/attribution/index.html', import.meta.url), 'utf8');
  const links = new Map();
  for (const [, id, link] of html.matchAll(/data-credit-option="([^"]+)" href="([^"]+)"/g)) {
    assert.ok(!links.has(id), id);
    links.set(id, link);
  }
  for (const credit of data('attribution').translations) {
    const key = credit.fragmentId + '/' + credit.optionId;
    assert.equal(links.get(key), credit.readerUrl, key);
    links.delete(key);
  }
  assert.equal(links.size, 0);
});

test('Reporting asides and the explanation of the screw stay in the source view', () => {
  const sources = data('corpus').fragments;
  for (const id of ['22-B-59', '30-B-10']) {
    const f = sources.find(item => item.id === id);
    assert.ok(f.witnessContext.greek.includes(', φησί, '));
    assert.equal(f.witnessContext.parts.join(' '), f.greek);
    assert.ok(!f.greek.includes('φησί'));
    for (const {reading} of f.translations) assert.ok(!reading.greek.includes('φησί'));
  }
  const fuller = sources.find(item => item.id === '22-B-59');
  assert.match(fuller.witnessContext.greek, /καλουμένου κοχλίου/u);
  assert.doesNotMatch(fuller.greek, /κοχλίου/u);
  const italian = fuller.translations.find(o => o.language === 'it').reading;
  assert.match(italian.witnessEnglish.text, /il rivolgersi/u);
  assert.doesNotMatch(italian.fallbackTranslation.text, /il rivolgersi/u);
  assert.ok(fuller.translations.find(o => o.reading.translator === 'Arthur Fairbanks').reading.greek.startsWith('γναφέων '));
  assert.equal(data('coverage').summary.alignedExcerptEntries, sources.filter(f => f.witnessContext).length);
});

test('Critias B15 distinguishes possession in the Greek from Wodhull’s reading', () => {
  const f = data('corpus').fragments.find(f => f.id === '88-B-15');
  const ai = f.translations.find(o => o.reading.translationKind === 'ai');
  const human = f.translations.find(o => o.reading.translator === 'Michael Wodhull');
  assert.match(f.greek, /χρημάτων\nπολλῶν κεκλῆσθαι βούλεται πάτωρ δόμοις/u);
  assert.match(ai.reading.english, /known\nas a man who has great wealth at home\./u);
  assert.match(human.reading.english, /founder of a wealthy house/u);
  assert.match(human.reading.editionScopeNote, /πάτωρ.*possessor/u);
  const chunks = data('meaning-index').chunks.filter(c => c.translationId === ai.id);
  assert.ok(chunks.some(c => c.text.includes('great wealth at home')));
  assert.ok(chunks.every(c => !c.text.includes('founder')));
});
