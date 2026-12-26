import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {test} from 'node:test';
import {
  findEdition, replacementForRetiredEdition, readingForOption, readerSearchFields, capitalizeTranslationOpening, capitalizeTranslationMarkup,
  chapterSections, chapterTranslationIndex, translationGroups, editionForLanguage, preferredEdition, isDictionaryGloss, passageReference, matchesReference, supplementQuery, laterPassage
} from '../site/reader-edition.js';
import {sourceGroups, sourceDirectoryMarkup} from '../site/transmission.js';
import {chunkTranslations} from '../site/meaning-core.js';
import {createResearchIndex} from '../site/research-core.js';

test('Historical readings of the One and the Many keep their Greek, credits and previous AI links', () => {
  const rows = JSON.parse(readFileSync(new URL('../site/one-and-many/later.json', import.meta.url)));
  const preferred = new Map([
    ['one-eudorus','taylor-1806'], ['one-moderatus','taylor-1817'], ['one-theon','taylor-1816'],
    ['one-sextus','stanley-1701'], ['one-porphyry','stanley-1701']
  ]);
  for (const row of rows) {
    const f = laterPassage(row);
    const first = preferredEdition(f);
    assert.equal(first.id, f.defaultTranslationId, row.id);
    assert.equal(first, editionForLanguage(f,'en'));
    const ai = findEdition(f.translations, 'en-ai-' + row.id);
    assert.equal(ai, editionForLanguage(f,'ai'));
    assert.equal(readingForOption(f,ai).english, row.english);
    for (const h of row.humans || []) {
      const option = findEdition(f.translations,'en-' + h.key + '-' + row.id);
      const reading = readingForOption(f,option);
      assert.equal(reading.greek, row.original);
      assert.equal(reading.english, h.text);
      assert.equal(reading.translationSourceUrl, h.url);
      assert.equal(reading.translator, h.translator);
      assert.ok(!reading.translationReview);
      assert.ok(!h.note || reading.notes.includes(h.note));
      assert.ok(!h.note || !readingForOption(f,ai).notes.includes(h.note));
    }
    if (!preferred.has(row.id)) continue;
    assert.equal(first.id,'en-' + preferred.get(row.id) + '-' + row.id);
    if (row.id === 'one-porphyry') {
      const guthrie = findEdition(f.translations,'en-guthrie-1919-one-porphyry');
      assert.equal(editionForLanguage(f,'en',guthrie),guthrie);
      assert.match(guthrie.reading.english,/harmonizes/);
    }
    preferred.delete(row.id);
  }
  assert.equal(preferred.size, 0);
});

// A selector that changed the underlying fragment in place could otherwise appear
// to agree with its own mutated "expected" value.
function freezeTree(value) {
  if (!value || typeof value !== 'object' || Object.isFrozen(value)) return value;
  for (const child of Object.values(value)) freezeTree(child);
  return Object.freeze(value);
}

const editionFields = new Set([
  'english','englishHtml','englishCredit','englishNotice','translator','translationEdition',
  'translationSourceUrl','translationLicense','translationLicenseUrl','translationNotes',
  'partialTranslation','fallbackTranslation','translationScope','translationSources','translationSourceUrls',
  'editionScopeNote','editionVariant','translationForm','translationKind','translationReview','witnessEnglish','notes'
]);

for (const file of ['corpus', 'originals']) {
  test(`Each edition preserves the entire passage and displays its own translation in ${file}`, () => {
    const url = new URL(`../site/data/${file}.json`, import.meta.url);
    const {fragments} = JSON.parse(readFileSync(url, 'utf8'));
    for (const fragment of fragments) {
      freezeTree(fragment);
      const sharedFields = Object.keys(fragment).filter(key => !editionFields.has(key));
      for (const option of fragment.translations) {
        const reading = readingForOption(fragment, option);
        const id = fragment.id + ' / ' + option.id;
        for (const key of sharedFields) assert.equal(reading[key], fragment[key], id + ' changed ' + key);
        assert.equal(reading.selectedTranslationId, option.id, id);
        assert.equal(reading.editionVariant, Boolean(option.reading.editionVariant), id);
        if (option.language === 'en') {
          assert.equal(reading.english, option.reading.english, id);
          assert.equal(reading.englishHtml, option.reading.englishHtml, id);
        } else {
          assert.ok(!reading.english, id + ' retained English from another edition');
          assert.equal(reading.fallbackTranslation.language, option.language, id);
          assert.equal(reading.fallbackTranslation, option.reading.fallbackTranslation, id);
        }
      }
    }
  });
}

test('A different edition can change its notes and licence but never the historical witness', () => {
  const historical = {id:'human-de', language:'de', reading:{
    greek:'another original', greekHtml:'<p>another original</p>', originalLanguage:'de',
    sourceUrl:'https://edition.example/', originalFacsimile:null, sourceDossier:null,
    witnessContext:null, translationIntermediary:null, originalEditorialNotes:[],
    notes:['Historical edition note'], fallbackTranslation:{language:'de', text:'Eine Übersetzung'}
  }};
  const fragment = freezeTree({
    greek:'canonical original', greekHtml:'<p>canonical original</p>', originalLanguage:'syr',
    sourceUrl:'https://source.example/', originalFacsimile:{credit:'Printed Syriac'},
    sourceDossier:{greek:'Greek parallel'}, witnessContext:{greek:'full Syriac witness'},
    translationIntermediary:{language:'de'}, originalEditorialNotes:['Transcription note'],
    english:'English edition', englishHtml:'<p>English edition</p>', translationLicenseUrl:'https://default.example/rights',
    notes:['Passage note','Default translator note'], defaultTranslationId:'default',
    translations:[{id:'default', language:'en', reading:{english:'English edition', notes:['Default translator note']}},historical]
  });
  const result = readingForOption(fragment, historical);
  for (const key of ['greek','greekHtml','originalLanguage','sourceUrl','originalFacsimile','sourceDossier',
    'witnessContext','translationIntermediary','originalEditorialNotes']) assert.equal(result[key], fragment[key]);
  assert.equal(result.english, undefined);
  assert.equal(result.englishHtml, undefined);
  assert.equal(result.translationLicenseUrl, undefined);
  assert.deepEqual(result.notes, ['Passage note','Historical edition note']);
  assert.deepEqual(readingForOption(fragment, fragment.translations[0]).notes, fragment.notes);
});

test('Quoted words can be located in order in the full source', () => {
  const fragments = ['corpus', 'originals'].flatMap(name =>
    JSON.parse(readFileSync(new URL(`../site/data/${name}.json`, import.meta.url))).fragments);
  const normalize = text => text.replace(/\s+/gu, ' ').trim();
  for (const fragment of fragments) {
    const context = fragment.witnessContext;
    if (!context) continue;
    assert.ok(Array.isArray(context.parts) && context.parts.length, fragment.id + ' missing source intervals');
    let offset = 0;
    for (const part of context.parts) {
      const start = context.greek.indexOf(part, offset);
      assert.ok(start >= offset, fragment.id + ' quotation is outside its source');
      offset = start + part.length;
    }
    // Keep source intervals verbatim even where the excerpt marks a supplement or an omission.
    const displayed = context.parts.map((part, index) => {
      const text = context.suppliedParts?.includes(index) ? '⟨' + part + '⟩' : part;
      return context.ellipsisAfter?.includes(index) ? text + ' …' : text;
    });
    assert.equal(normalize(fragment.greek), normalize(displayed.join(' ')), fragment.id);
    assert.ok(context.note && context.sourceUrl, fragment.id);
    assert.ok(fragment.translations.some(o => o.reading.witnessEnglish?.text), fragment.id);
    for (const option of fragment.translations) {
      const reading = readingForOption(fragment, option);
      assert.equal(reading.witnessEnglish, option.reading.witnessEnglish || null, option.id);
      const {editionScopeNote, partialTranslation, translationScope, fallbackTranslation} = option.reading;
      const scope = partialTranslation || fallbackTranslation?.partial ? translationScope || fallbackTranslation?.scope : null;
      assert.equal(reading.editionScopeNote, editionScopeNote || scope?.replace(/^Partial\. /, '') || null, option.id);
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
          assert.equal(language, 'en', id);
          assert.equal(reading.translator, 'AI translation', id);
          assert.ok(review.revision?.trim(), id);
        }
        if (language !== 'en') {
          const translation = reading.fallbackTranslation;
          assert.ok(translation.translator?.trim(), id);
          assert.doesNotMatch(translation.translator, /\bAI\b/i, id);
          assert.notEqual(translation.edition, 'Presocratic Reader (2026)', id);
        }
        if (reading.fallbackTranslation?.translator === 'Hermann Diels') {
          assert.ok(reading.fallbackTranslation.text.trim() && reading.fallbackTranslation.sourceUrl, id);
        }
      }
      const record = fragment.dielsReference;
      const hasDiels = options.some(o => o.reading.fallbackTranslation?.translator === 'Hermann Diels');
      if (fragment.supplement) {
        assert.equal(file, 'corpus');
        assert.ok(['quotations','sayings'].includes(fragment.supplement), fragment.id);
        assert.match(fragment.number, /^X[1-9]\d*$/);
        assert.equal(fragment.id, fragment.chapter + '-X-' + fragment.number.slice(1));
        assert.ok(fragment.displayReference && fragment.sourceUrl && fragment.greek?.trim(), fragment.id);
        assert.doesNotMatch(passageReference(fragment), /\bDK\b/);
      } else {
        assert.ok(hasDiels || record, fragment.id + ' has no Diels edition evidence');
      }
      if (record) assert.ok(record.note && record.sourceUrl, fragment.id);
      if (record?.plate) {
        assert.match(record.plate.image, /^\/art\/diels\/[\w-]+\/\d+\.webp$/);
        assert.ok(record.plate.label, fragment.id);
      }
    }
  }
});

test('A fuller printed translation stays accessible when only the ancient excerpt is transcribed', () => {
  const fragment = {greek: 'ῥάχις', originalLanguage: 'grc'};
  const option = {language: 'de', reading: {
    fallbackTranslation: {language: 'de', text: 'Rückgrat'},
    witnessEnglish: {text: 'Das Rückgrat …', language: 'de'}
  }};
  const fields = readerSearchFields(fragment, option);
  assert.deepEqual(fields.original, {text: 'ῥάχις', language: 'grc'});
  assert.deepEqual(fields.translation, {text: 'Rückgrat', language: 'de'});
  assert.deepEqual(fields['context-translation'], {text: 'Das Rückgrat …', language: 'de'});
  assert.equal(fields.context, undefined);
});

test('Full context, edition witnesses and independent source dossiers stay searchable', () => {
  const fragment={greek:'short quotation',originalLanguage:'grc',
    witnessContext:{greek:'complete Greek source',originalLanguage:'mixed'},
    sourceDossier:{greek:'another Latin witness',originalLanguage:'la'}};
  const option={id:'fr-test',language:'fr',reading:{english:null,
    fallbackTranslation:{language:'fr',text:'une traduction'},
    witnessEnglish:{text:'translated source context',language:'en'},
    greek:'different Greek edition',originalLanguage:'grc'}};
  const fields=readerSearchFields(fragment,option);
  assert.deepEqual(fields.original,{text:fragment.greek,language:'grc'});
  assert.deepEqual(fields.translation,{text:'Une traduction',language:'fr'});
  assert.deepEqual(fields.context,{text:'complete Greek source',language:'mul'});
  assert.deepEqual(fields['context-translation'],{text:'translated source context',language:'en'});
  assert.deepEqual(fields.edition,{text:'different Greek edition',language:'grc'});
  assert.deepEqual(fields.dossier,{text:'another Latin witness',language:'la'});
  delete option.reading.greek;
  assert.deepEqual(readerSearchFields(fragment,option).dossier,fields.dossier);
  option.reading.greek=fragment.witnessContext.greek;
  assert.equal(readerSearchFields(fragment,option).edition,undefined);
});

test('Capitalize just the opening translated word, retaining lacunae and quoted Greek', () => {
  for (const [source, expected] of [
    ['… à garder dans ton cœur.', '… À garder dans ton cœur.'],
    ['[il sole] dardeggia', '[Il sole] dardeggia'],
    ['<and> in time', '<And> in time'],
    ['“nature and instruction”', '“Nature and instruction”'],
    ['τὸ δέν is no more than τὸ μηδέν.', 'τὸ δέν is no more than τὸ μηδέν.'],
    ['& celui qui', '& celui qui'],
    ['123 verse readings', '123 verse readings'],
    ['…', '…']
  ]) {
    assert.equal(capitalizeTranslationOpening(source), expected);
    const escape = s => s.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
    assert.equal(capitalizeTranslationMarkup('<p>' + escape(source) + '</p>'),
      '<p>' + escape(expected) + '</p>');
  }
  assert.equal(capitalizeTranslationMarkup('<p>[…]<br><i>éternelle</i> et sans vieillesse</p><p>encore</p>'),
    '<p>[…]<br><i>Éternelle</i> et sans vieillesse</p><p>encore</p>');
});


test('Retired translation IDs resolve to the surviving edition', () => {
  const options=[{id:'fr-first'},{id:'fr-new',aliases:['fr-old','fr-older']}];
  for(const key of ['fr-new','fr-old','fr-older'])assert.equal(findEdition(options,key),options[1]);
  assert.equal(findEdition(options,'unrelated'),undefined);
  for(const file of ['corpus','originals']){
    const {fragments}=JSON.parse(readFileSync(new URL('../site/data/'+file+'.json',import.meta.url)));
    for(const fragment of fragments){
      const keys=fragment.translations.flatMap(option=>[option.id,...(option.aliases||[])]);
      assert.equal(new Set(keys).size,keys.length,fragment.id+' ambiguous edition identifier');
      for(const option of fragment.translations){
        for(const alias of option.aliases||[])assert.equal(findEdition(fragment.translations,alias),option,alias);
      }
    }
  }
});


test('Syriac facsimiles retain their German intermediary as a separately searchable translation', () => {
  const originalFacsimile={credit:'Agnes Smith Lewis · 1894',parts:[{image:'/art/syriac/example.webp'}]};
  const intermediary={text:'Deutscher Beispieltext',language:'de'};
  const fragment={greek:'',originalLanguage:'syr',originalFacsimile,translationIntermediary:intermediary,
    sourceDossier:{greek:intermediary.text,originalLanguage:'de'}};
  const option={id:'en-test',language:'en',reading:{english:'English saying.',greek:intermediary.text,
    originalLanguage:'de',witnessEnglish:{text:'The fuller English account.',language:'en'}}};
  const reading=readingForOption(fragment,option),fields=readerSearchFields(fragment,option,reading);
  assert.equal(reading.originalFacsimile,originalFacsimile);
  assert.equal(reading.originalLanguage,'syr');
  assert.equal(fields.original,undefined);
  assert.equal(fields.dossier,undefined);
  assert.equal(fields.edition,undefined);
  assert.deepEqual(fields.intermediary,{text:intermediary.text,language:'de'});
  assert.deepEqual(fields['intermediary-translation'],{text:'The fuller English account.',language:'en'});
  const repeat={...reading,witnessEnglish:{language:'de',text:intermediary.text}};
  assert.equal(readerSearchFields(fragment,option,repeat)['intermediary-translation'],undefined);
});

test('An English edition reused for the same witness has the same selected text', () => {
  const load = name => JSON.parse(readFileSync(new URL('../site/data/' + name + '.json', import.meta.url))).fragments;
  const witnessKey = option => JSON.stringify([option.id, option.reading.sourceUrl, option.reading.greek]);
  const byEdition = new Map();
  for (const fragment of load('corpus').filter(f => !f.aliasOf)) {
    for (const option of fragment.translations) {
      if (option.language === 'en') byEdition.set(witnessKey(option), option.reading.english);
    }
  }
  for (const fragment of load('originals')) {
    for (const option of fragment.translations) {
      const key = witnessKey(option);
      if (byEdition.has(key)) {
        assert.equal(option.reading.english, byEdition.get(key), fragment.id + ' / ' + option.id);
      }
    }
  }
});

test('Chapter indexes link to the available language and the exact edition', () => {
  const make = (id, language, reading={}) => ({id,language,reading});
  const ai = make('ai','en',{translationKind:'ai'});
  const whole = make('whole','en');
  const excerpt = make('excerpt','en',{partialTranslation:true});
  const other = make('other','de',{fallbackTranslation:{translator:'Another translator'}});
  const diels = make('diels-de','de',{fallbackTranslation:{translator:'Hermann Diels', partial:true}});
  const f = {id:'sample',dk:'1 B 2',number:'2',defaultTranslationId:whole.id,translations:[excerpt,ai,whole,other,diels]};
  assert.equal(editionForLanguage(f,'en'),whole);
  assert.equal(editionForLanguage(f,'en',ai),ai);
  assert.equal(editionForLanguage(f,'ai',whole),ai);
  assert.equal(editionForLanguage(f,'diels'),diels);
  assert.equal(editionForLanguage(f,'pt'),undefined);
  const links=chapterTranslationIndex([f]);
  assert.match(links,/\?translation=whole#sample"/);
  assert.match(links,/\?translation=diels-de#edition-sample-diels-de"/);
  assert.match(links,/English · AI translation/);
  assert.match(links,/\?translation=ai#edition-sample-ai"/);
  assert.doesNotMatch(links,/Portuguese|translation=excerpt/);
  const noEnglishAI = {...f, translations:[whole, make('ia','es',{translationKind:'ai'})]};
  assert.equal(editionForLanguage(noEnglishAI,'ai',whole),undefined);
  assert.doesNotMatch(chapterTranslationIndex([noEnglishAI]), /English · AI translation/);
});

test('Browsing by translator separates human English excerpts from complete AI readings', () => {
  const part = {id:'part', language:'en', reading:{partialTranslation:true}};
  const ai = {id:'ai', language:'en', reading:{translationKind:'ai'}};
  const both = {chapter:1, translations:[part, ai]};
  const aiOnly = {chapter:2, translations:[ai]};
  assert.equal(editionForLanguage(both,'en'), ai);
  assert.equal(editionForLanguage(both,'human',ai), part);
  assert.equal(editionForLanguage(aiOnly,'human'), undefined);
  const groups = translationGroups([both,aiOnly],'human');
  assert.deepEqual([...groups.keys()], [1]);
  assert.deepEqual(groups.get(1), {excerpts:1, entries:[{fragment:both,option:part}]});
});

test('The translation browser counts each passage and source witness once per scope', () => {
  const passages = ['corpus','originals'].flatMap(name => {
    const url = new URL('../site/data/' + name + '.json', import.meta.url);
    return JSON.parse(readFileSync(url, 'utf8')).fragments.filter(f => !f.aliasOf);
  });
  const criteria = {
    human: o => o.language === 'en' && o.reading.translationKind !== 'ai',
    ai: o => o.language === 'en' && o.reading.translationKind === 'ai',
    diels: o => o.language === 'de' && o.reading.fallbackTranslation?.translator === 'Hermann Diels'
  };
  for (const language of ['en','de','fr','it','pt','es']) criteria[language] = o => o.language === language;
  for (const [scope, accepts] of Object.entries(criteria)) {
    const groups = translationGroups(passages, scope);
    const expected = new Set(passages.filter(f => f.translations.some(accepts)));
    for (const [chapter, {entries, excerpts}] of groups) {
      let partial = 0;
      for (const {fragment,option} of entries) {
        assert.ok(expected.delete(fragment), fragment.id + ' duplicated in ' + scope);
        assert.equal(fragment.chapter, chapter);
        assert.ok(fragment.translations.includes(option) && accepts(option));
        if (scope === 'en') assert.equal(option, preferredEdition(fragment));
        if (option.reading.partialTranslation || option.reading.fallbackTranslation?.partial) {
          partial++;
          assert.ok(fragment.translations.filter(accepts).every(o =>
            o.reading.partialTranslation || o.reading.fallbackTranslation?.partial), fragment.id);
        }
      }
      assert.equal(excerpts, partial);
    }
    assert.equal(expected.size, 0, 'Missing passages in ' + scope);
  }
});

test('Chapter navigation follows the cards with quotations and sayings after both evidence groups', () => {
  const readings = freezeTree([
    {id:'11-X-2',supplement:'sayings'}, {id:'11-B-4'}, {id:'11-B-1'},
    {id:'11-X-1',supplement:'quotations'}, {id:'11-B-3'}, {id:'11-B-2'}
  ]);
  const evidence = new Map([
    ['11-B-4',{group:'testimony'}], ['11-B-3',{group:'words'}], ['11-X-2',{group:'testimony'}]
  ]);
  const sections = chapterSections(readings, evidence);
  assert.deepEqual(sections.map(s=>s.key), ['main','words','testimony','quotations','sayings']);
  assert.deepEqual(sections.flatMap(s=>s.members.map(f=>f.id)),
    ['11-B-1','11-B-2','11-B-3','11-B-4','11-X-1','11-X-2']);
  assert.deepEqual(chapterSections([readings[0]]).map(s=>s.label), ['Attributed sayings']);
});

test('X citations stay distinct from DK references in the reader, source directory and search indexes', () => {
  const author = {name:'Thales', slug:'thales', dk:11};
  const authors = new Map([[11, author]]);
  const extra = freezeTree({
    id:'11-X-1', chapter:11, number:'X1', supplement:'quotations', displayReference:'Lives 1.35 · Song',
    defaultTranslationId:'ai', greek:'λόγος', translations:[{id:'ai', language:'en',
      reading:{translationKind:'ai',english:'A word.'}}]
  });
  const label = 'X1 · Lives 1.35 · Song';
  assert.equal(passageReference(extra),label);
  assert.equal(passageReference({dk:'11 B 1'}),'DK 11 B 1');
  assert.match(chapterTranslationIndex([extra]),/\?translation=ai#11-X-1" aria-label="X1 · Lives 1.35 · Song · English · AI translation">X1<\/a>/);
  assert.equal(chunkTranslations([extra],[author])[0].reference,label);
  assert.equal(createResearchIndex([extra],{forms:{},entries:{}},[author]).passages[0].reference,label);

  const data = {sources:[{id:'dl',name:'Diogenes Laertius',passages:[]}],entries:{}};
  for (const id of ['11-B-1', '11-X-1', '11-X-10']) {
    data.sources[0].passages.push({id,chapter:11,translationId:'ai'});
    data.entries[id] = {defaultTranslationId:'ai',options:{ai:{}},reference:extra.displayReference};
  }
  for (const query of ['11 X 1','11-X-1','011x01','X1']) {
    const ref = supplementQuery(query);
    assert.ok(matchesReference(extra,ref));
    assert.ok(!matchesReference({id:'11-B-1'},ref));
    const groups = sourceGroups(data,authors,{query});
    assert.deepEqual(groups[0].passages.map(p=>p.id),[extra.id]);
    const markup = sourceDirectoryMarkup(groups,data,authors);
    assert.ok(markup.includes('Thales · ' + label));
    assert.match(markup,/witness=1#11-X-1/);
    assert.doesNotMatch(markup,/\bDK\b/);
  }
  assert.equal(supplementQuery('DK 11 X1'),null);
  assert.equal(matchesReference(extra,{chapter:11,section:'B'}),false);
  assert.equal(matchesReference(extra,{chapter:11}),true);
});

test('Every chapter has a current translation index without JavaScript', () => {
  const script = fileURLToPath(new URL('sync-translation-index.mjs', import.meta.url));
  execFileSync(process.execPath, [script, '--check']);
});

test('First reading prefers coverage, human authorship and then recency without changing the saved edition', () => {
  const make = (id, fields) => ({id, language:'en', reading:fields});
  const older = make('older', {translationEdition:'First translation (1898)'});
  const later = make('later', {translationEdition:'Revised edition (1920), p. 12'});
  const excerpt = make('excerpt', {translationEdition:'Selections (1930)', partialTranslation:true});
  const ai = make('ai', {translationKind:'ai', translationEdition:'Reader (2026)'});
  const passage = freezeTree({defaultTranslationId:ai.id, translations:[ai, older, excerpt, later]});
  assert.equal(preferredEdition(passage), later);
  assert.equal(editionForLanguage(passage, 'en'), later);
  assert.equal(editionForLanguage(passage, 'ai'), ai);
  assert.equal(editionForLanguage(passage, 'en', older), older);
  assert.equal(preferredEdition(passage, [excerpt, ai]), ai);
  assert.equal(preferredEdition(passage, [older, ai]), older);
  assert.equal(preferredEdition(passage, []), undefined);
  assert.equal(preferredEdition({translations:[later, {...later, id:'tie'}]}), later);
  assert.match(chapterTranslationIndex([{...passage,id:'1-B-1',dk:'1 B 1',number:'1'}]), /translation=later#edition-1-B-1-later/);
});

test('Every complete human English edition takes priority over AI on first visit', () => {
  const examples = new Map([
    ['1-B-17', 'Gilbert Murray'], // a later edition only translates part of the text
    ['7-B-12', 'R. D. Hicks'], // Yonge repeats the Greek, Hicks adds the gloss
    ['10-X-1', 'C. D. Yonge'],
    ['21-B-15', 'Arthur Fairbanks'],
    ['21-B-37', 'Arthur Fairbanks'],
    ['22-B-27', 'Arthur Fairbanks'],
    ['31-B-2', 'William Ellery Leonard'],
    ['31-B-38', 'William Ellery Leonard'],
    ['31-B-48', 'William Ellery Leonard'],
    ['31-B-61', 'William Ellery Leonard'],
    ['31-B-68', 'Arthur Fairbanks'],
    ['31-B-98', 'William Ellery Leonard'],
    ['67-B-2', 'Maynard Shipley'],
    ['21-B-1', 'Arthur Fairbanks'], // Burnet omits part of the list
    ['21-B-2', 'John Burnet'],
    ['58-B-5', 'Thomas Taylor'], // preserves the order of the opposing terms
    ['21-X-2', 'Frank Cole Babbitt'],
    ['31-B-36', 'William Ellery Leonard'],
    ['47-X-4', 'William Armistead Falconer'],
    ['68-B-1', 'Thomas Taylor'],
    ['68-B-165', 'Laurie Magnus'], // Stanley also translates the complete definition
    ['73-B-7', 'C. H. Oldfather'], // fourteen selections, with gaps
    ['82-B-29', 'Charis Messis and Ingela Nilsson'],
    ['83-X-1', 'Benjamin Jowett'], // Ellis is an older translation in a newer printing
    ['88-B-25', 'Michael Wodhull']
  ]);
  for (const file of ['corpus','originals']) {
    const {fragments} = JSON.parse(readFileSync(new URL('../site/data/' + file + '.json', import.meta.url)));
    for (const f of fragments.filter(f => !f.aliasOf)) {
      const first = preferredEdition(f);
      assert.equal(first, editionForLanguage(f,'en'), f.id);
      const full = f.translations.filter(o => o.language === 'en' &&
        o.reading.translationKind !== 'ai' && !o.reading.partialTranslation);
      if (full.length) assert.ok(full.includes(first), f.id);
      if (!examples.has(f.id)) continue;
      assert.equal(first.reading.translator, examples.get(f.id), f.id);
      examples.delete(f.id);
    }
  }
  assert.equal(examples.size, 0);
});

test('Complete lexical translations belong to single words, excerpts stay secondary', () => {
  const {fragments} = JSON.parse(readFileSync(new URL('../site/data/corpus.json', import.meta.url)));
  const byId = new Map(fragments.map(f => [f.id, f]));
  for (const f of fragments) {
    const {reading} = preferredEdition(f);
    if (reading.translationForm === 'lexical gloss' && reading.translationKind !== 'ai') {
      assert.equal(f.greek.trim().split(/\s+/).length, 1, f.id);
      assert.equal(Boolean(reading.partialTranslation), false, f.id);
    }
  }
  for (const [id, text] of [['28-B-15a','rooted in water'], ['87-B-22','eternal being'], ['88-B-59','to go on drinking']]) {
    const f = byId.get(id);
    assert.equal(preferredEdition(f).reading.english, text, id);
    assert.ok(editionForLanguage(f,'ai').reading.english, id);
  }
  for (const id of ['68-B-223','87-B-13','87-B-32','87-B-44','88-B-42']) {
    const f = byId.get(id);
    assert.ok(f.translations.some(o => o.language === 'en' && o.reading.partialTranslation), id);
    assert.equal(preferredEdition(f).reading.translationKind, 'ai', id);
  }
});

test('Glosses distinguish a translation of the quoted form from an excerpt of its dictionary entry', () => {
  const {fragments} = JSON.parse(readFileSync(new URL('../site/data/corpus.json', import.meta.url)));
  const byId = new Map(fragments.map(f => [f.id, f]));
  for (const [id, text] of [['87-B-11', 'needs'], ['87-B-20', 'interweaving or dovetailing']]) {
    const f = byId.get(id);
    const {reading} = preferredEdition(f);
    assert.ok(isDictionaryGloss(reading), id);
    assert.equal(reading.english, text, id);
    assert.match(reading.editionScopeNote, /plural/);
    assert.ok(f.translations.some(o => o.language === 'en' && o.reading.partialTranslation), id);
  }
  const parallel = preferredEdition(byId.get('87-B-111')).reading;
  assert.ok(isDictionaryGloss(parallel));
  assert.match(parallel.editionScopeNote, /Apollodorus/);
});

test('Gulick’s dramatic quotations preserve the Greek line count and speaker changes', () => {
  const {fragments} = JSON.parse(readFileSync(new URL('../site/data/corpus.json', import.meta.url)));
  const byId = new Map(fragments.map(f => [f.id, f]));
  for (const id of ['23-X-1','23-X-3','23-X-4','36-X-1','36-X-11','36-X-12','36-X-14']) {
    const f = byId.get(id);
    const {reading} = preferredEdition(f);
    assert.equal(reading.translator, 'Charles Burton Gulick', id);
    assert.equal(reading.english.split('\n').length, f.greek.split('\n').length, id);
    assert.doesNotMatch(reading.english, /^[AB]\. /m);
  }
  assert.equal(preferredEdition(byId.get('23-X-1')).reading.english.match(/^— /gm).length, 3);
  const speech = preferredEdition(byId.get('23-X-4')).reading.english;
  assert.match(speech, /^Dining with him/);
  assert.match(speech, /no more of me than a flogging/);
  assert.match(speech, /done to death/);
});

test('Full historical readings lead while shorter versions and AI stay available', () => {
  const {fragments} = JSON.parse(readFileSync(new URL('../site/data/corpus.json', import.meta.url)));
  const byId = new Map(fragments.map(f => [f.id, f]));
  for (const [id, translator, count, excerpt] of [
    ['23-B-53', 'W. Y. Sellar', 5, 'Roland G. Kent'],
    ['44-B-2', 'Robert Scoon', 1, 'Kenneth Sylvan Guthrie'],
    ['68-B-11', 'Robert B. English', 2, 'Charles M. Bakewell'],
    ['88-B-2', 'Charles Burton Gulick', 15, 'C. D. Yonge']
  ]) {
    const f = byId.get(id);
    const first = preferredEdition(f);
    assert.equal(first.reading.translator, translator);
    assert.equal(first.reading.english.split(/\n+/).length, count);
    assert.equal(f.greek.split(/\n+/).length, count);
    assert.equal(f.translations.find(o => o.reading.translator === excerpt).reading.partialTranslation, true);
    assert.equal(editionForLanguage(f, 'ai').reading.translationKind, 'ai');
    assert.equal(readingForOption(f, first).greek, f.greek);
  }
  const philolaus = preferredEdition(byId.get('44-B-2')).reading;
  assert.match(philolaus.editionScopeNote, /limiting solely/);
  assert.match(philolaus.english, /limiting things altogether, or of unlimited things altogether/);
  const critias = preferredEdition(byId.get('88-B-2')).reading;
  assert.equal(critias.english.split('\n')[3], '…');
  assert.match(critias.english, /Chios, Oenopion/);
  const p = byId.get('28-B-22');
  assert.equal(preferredEdition(p).reading.translator, 'Harold North Fowler');
  assert.ok(p.translations.some(o => o.reading.translator === 'Benjamin Jowett'));
  assert.ok(editionForLanguage(p, 'ai'));
  const cleostratus = byId.get('6-B-1');
  const short = editionForLanguage(cleostratus, 'human');
  assert.equal(short.reading.translator, 'J. K. Fotheringham');
  assert.ok(short.reading.partialTranslation);
  assert.match(short.reading.translationScope, /two surviving lines/);
  assert.equal(preferredEdition(cleostratus).reading.translationKind, 'ai');
});

test('A complete dictionary phrase is labelled and keeps its ancient spelling', () => {
  const {fragments} = JSON.parse(readFileSync(new URL('../site/data/corpus.json', import.meta.url)));
  const f = fragments.find(item => item.id === '87-B-91');
  const first = preferredEdition(f);
  assert.equal(first.reading.translationForm, 'lexical phrase');
  assert.ok(isDictionaryGloss(first.reading));
  assert.equal(first.reading.english, 'in few words');
  assert.equal(readingForOption(f, first).greek, 'ἐμ βραχεῖ');
  assert.match(first.reading.editionScopeNote, /ἐν βραχεῖ/);
  const prose = {...first, id:'older', reading:{...first.reading, translationEdition:'1880', translationForm:null}};
  assert.equal(preferredEdition(f, [first, prose]), prose);
});

test('The Acusilaus and Alcmaeon quotations start and end inside their source narratives', () => {
  const {fragments} = JSON.parse(readFileSync(new URL('../site/data/corpus.json', import.meta.url)));
  for (const [id, translator, passage] of [
    ['9-B-21', 'George W. Botsford', /^Oceanus married Tethys, his own sister; .*three thousand rivers, and Acheloüs is the eldest and most highly honored\.$/],
    ['24-B-1a', 'George M. Stratton', /^Man differs .*he alone has the power to understand\. Other creatures perceive by sense but do not understand\.$/]
  ]) {
    const f = fragments.find(item => item.id === id);
    const first = preferredEdition(f);
    assert.equal(first.reading.translator, translator);
    assert.match(first.reading.english, passage);
    assert.ok(!first.reading.partialTranslation && !isDictionaryGloss(first.reading));
    assert.ok(!f.externalEnglishEditions?.some(link => link.translator === translator));
    assert.equal(readingForOption(f, editionForLanguage(f,'ai')).greek, first.reading.greek);
  }
});

test('Complete lists of glosses preserve Greek order and leave shorter selections accessible', () => {
  const {fragments} = JSON.parse(readFileSync(new URL('../site/data/corpus.json', import.meta.url)));
  for (const [id, words] of [
    ['3-B-26', ['Eternity', 'Nature']],
    ['87-B-6', ['to look into', 'visible']],
    ['87-B-8', ['smells', 'fragrance']],
    ['87-B-106', ['proportions', 'hard to measure']],
    ['88-B-61', ['false witnesses', 'a false witness', 'to bear false witness']]
  ]) {
    const f = fragments.find(item => item.id === id);
    const {reading} = preferredEdition(f);
    assert.ok(isDictionaryGloss(reading) && !reading.partialTranslation, id);
    assert.equal(f.greek.split(/\n+/).length, words.length, id);
    assert.deepEqual(reading.english.split(/\n+/), words, id);
    if (f.chapter === 87) {
      assert.ok(f.translations.some(t => t.language === 'en' && t.reading.partialTranslation), id);
    }
  }
});

test('Johnson’s closing argument on tyranny stays an excerpt of section seven', () => {
  const {fragments} = JSON.parse(readFileSync(new URL('../site/data/corpus.json', import.meta.url)));
  const f = fragments.find(item => item.id === '89-S-7');
  const o = f.translations.find(t => t.reading.translator === 'Thomas Moore Johnson');
  assert.equal(o.reading.greek, f.greek.split('\n\n').slice(-5).join('\n\n'));
  assert.equal(o.reading.english.split('\n\n').length, 5);
  assert.match(o.reading.english, /^But tyranny,/);
  assert.match(o.reading.translationScope, /12–16/);
  assert.ok(o.reading.partialTranslation);
  assert.equal(preferredEdition(f).reading.translationKind, 'ai');
  assert.equal(readingForOption(f, o).greek, f.greek);
});

test('Chapter links distinguish a single translated line from a full edition', () => {
  const {fragments} = JSON.parse(readFileSync(new URL('../site/data/corpus.json', import.meta.url)));
  const selected = fragments.filter(f => ['90-S-5', '90-S-2'].includes(f.id));
  const links = chapterTranslationIndex(selected);
  assert.match(links, /Hermann Diels · German<\/span><small>[^<]*1 excerpt<\/small>/);
  assert.match(links, /aria-label="[^"]*Hermann Diels · German · excerpt">[^<]*<small>excerpt<\/small>/);
  const passage = selected.find(f => f.id === '90-S-5');
  const short = readingForOption(passage, editionForLanguage(passage, 'diels'));
  assert.match(short.editionScopeNote, /§15/);
  const english = readingForOption(passage, preferredEdition(passage));
  assert.doesNotMatch(english.editionScopeNote || '', /§15/);
  assert.equal(english.greek, short.greek);
  assert.doesNotMatch(short.greek, /ἐντί\.’/);
});

test('Philolaus B9 keeps the argument about squares in the source disclosure', () => {
  const {fragments} = JSON.parse(readFileSync(new URL('../site/data/corpus.json', import.meta.url)));
  const f = fragments.find(item => item.id === '44-B-9');
  assert.equal(f.greek, 'φύσει· καὶ οὐ νόμωι');
  assert.match(f.witnessContext.greek, /τετραγωνισθέντος/);
  for (const [language, phrase, context] of [
    ['en', 'Naturally, and not by any law.', /square/],
    ['fr', 'Naturellement et non par la loi.', /carré/],
    ['de', 'Von Natur, nicht durch Satzung.']
  ]) {
    const reading = readingForOption(f, editionForLanguage(f, language));
    assert.equal(reading.english || reading.fallbackTranslation.text, phrase);
    if (context) assert.match(reading.witnessEnglish.text, context);
    else assert.equal(reading.witnessEnglish, null);
  }
});

test('Retired translation links keep their passage and prefer a human edition in the same language', () => {
  const reading = JSON.parse(readFileSync(new URL('../site/data/corpus.json', import.meta.url))).fragments;
  const sample = id => reading.find(f => f.id === id);
  for (const [id, key, language] of [
    ['31-B-109', 'es-08f5ce5cf1940', 'es'],
    ['10-X-14', 'pt-ai-reader-10-x-14', 'pt'],
    ['6-B-1', 'es-ai-reader-6-b-1', 'en']
  ]) {
    const f = sample(id);
    assert.equal(findEdition(f.translations, key), undefined);
    const replacement = replacementForRetiredEdition(f, key);
    assert.equal(replacement, editionForLanguage(f, language));
    assert.equal(replacement.language, language);
    assert.equal(replacementForRetiredEdition(f, replacement.id), undefined);
  }
  for (const key of [null, 1, 'es-other', 'pt-ai-reader-10-x-14', 'en-ai-reader-6-b-1']) {
    assert.equal(replacementForRetiredEdition(sample('6-B-1'), key), undefined);
  }
});

test('The AI register and translation credits cover English only', () => {
  const data = name => JSON.parse(readFileSync(new URL('../site/data/' + name + '.json', import.meta.url)));
  const review = data('ai-textual-review');
  assert.deepEqual(review.summary.placementsByLanguage, {en:review.entries.length});
  assert.deepEqual(review.summary.distinctEditionsByLanguage, {en:new Set(review.entries.map(row => row.edition)).size});
  for (const row of review.entries) assert.equal(row.language, 'en', row.edition);
  for (const row of data('attribution').translations) {
    if (row.translator === 'AI translation' || row.sourceUrl?.endsWith('#ai-translations')) {
      assert.equal(row.language, 'en', row.optionId);
    }
  }
});

test('The One and the Many keeps historical readings separate from corrections', () => {
  const {fragments} = JSON.parse(readFileSync(new URL('../site/data/corpus.json', import.meta.url)));
  const byId = new Map(fragments.map(f => [f.id, f]));
  const edition = (id, option) => byId.get(id).translations.find(o => o.id === option).reading;

  for (const id of ['29-B-1', '29-B-2', '29-B-3']) {
    const passage = byId.get(id);
    assert.equal(preferredEdition(passage).reading.translator, 'John Burnet');
    assert.ok(passage.translations.some(o => o.reading.translator === 'Arthur Fairbanks'));
  }
  assert.match(preferredEdition(byId.get('29-B-1')).reading.english, /nor will one thing not be compared/);
  assert.equal(preferredEdition(byId.get('59-B-12')).reading.translator, 'Arthur Fairbanks');

  for (const [id, key, printed, correction] of [
    ['59-B-12', 'en-cd7ddac626309', /rare is separated off from the dense/, /dense is separated off from the rare/],
    ['44-B-11', 'en-0bb6137a2ce5215c', /are numberless/, /admit no falsehood/],
    ['30-B-9', 'en-22644f2cd101e33c', /if it had body/, /if it had thickness/]
  ]) {
    const reading = edition(id, key);
    assert.match(reading.english, printed);
    assert.ok(reading.editionScopeNote.includes('Based on ' + reading.translator + '’s translation'));
    assert.match(reading.editionScopeNote, /AI-assisted correction/);
    assert.match(reading.editionScopeNote, correction);
  }
  assert.match(edition('68-B-124', 'en-ai-reader-68-b-124').editionScopeNote, /conjecture/);
  assert.doesNotMatch(edition('44-B-6', 'fr-c25cf612a59b5').fallbackTranslation.text, /Cependant Philolaüs|n’ont pis/);
  assert.match(edition('31-B-20', 'fr-a4f20d91bf74e').fallbackTranslation.text, /oiseaux de mer/);
  assert.match(edition('28-B-8', 'fr-7c18321fb8547').fallbackTranslation.text, /ont été bannies/);
  for (const [id, key] of [['31-B-17', 'fr-2d9a665b3cc03'], ['44-B-10', 'de-hermann-diels-44-b-10']]) {
    const reading = edition(id, key);
    assert.equal(reading.partialTranslation, true);
    assert.ok(reading.editionScopeNote);
  }
});

test('The recommended readings retain the distinctions in the facing text', () => {
  const {fragments} = JSON.parse(readFileSync(new URL('../site/data/corpus.json', import.meta.url)));
  const byId = new Map(fragments.map(f => [f.id, f]));
  for (const [id, phrase] of [
    ['31-B-105', /heart is nourished/],
    ['31-B-111', /blow down the crops[\s\S]+of a man that is dead/],
    ['31-B-137', /Imploring their destroyers/],
    ['31-B-139', /I devised/],
    ['31-B-140', /entirely from laurel leaves/],
    ['59-B-14', /were separated.*are being separated/]
  ]) {
    const f = byId.get(id);
    const option = preferredEdition(f);
    assert.equal(option, editionForLanguage(f, 'en'), id);
    assert.match(option.reading.english, phrase, id);
    for (const other of f.translations) assert.equal(readingForOption(f,other).greek, f.greek, id);
  }

  const philolaus = preferredEdition(byId.get('44-B-21')).reading;
  assert.match(philolaus.english, /since the mover has been acting/);
  assert.match(philolaus.witnessEnglish.text, /since the mover has been acting/);
  assert.match(philolaus.english, /to the moon[\s\S]+to the moon/);
  assert.match(philolaus.editionScopeNote, /Based on Kenneth Sylvan Guthrie’s translation \(AI-assisted correction\).*from the moon to the earth/);
  const french = editionForLanguage(byId.get('47-B-1'), 'fr').reading;
  assert.equal(french.partialTranslation, true);
  assert.match(french.fallbackTranslation.text, /l’extrémité inférieure et qu’on souffle dedans/);
  assert.doesNotMatch(french.fallbackTranslation.text, /il résume sa discussion/);
  assert.match(french.editionScopeNote, /spherics/);
});

test('The Greek study text and the reviewed English use the same readings', () => {
  const {fragments} = JSON.parse(readFileSync(new URL('../site/data/corpus.json', import.meta.url)));
  const byId = new Map(fragments.map(f => [f.id, f]));
  const ai = id => editionForLanguage(byId.get(id), 'ai').reading.english;
  const notes = JSON.parse(readFileSync(new URL('greek-notes.json', import.meta.url)));
  const note = (id, index) => notes.find(([p,i]) => p === id && i === index);
  assert.match(byId.get('22-B-30').greek, /ἦν ἀεὶ καὶ ἔστιν καὶ ἔσται/);
  assert.deepEqual(note('22-B-30', 12).slice(2,4), ['ἦν','εἰμί']);
  assert.deepEqual(note('23-X-4', 39).slice(2,5),
    ['ἠχθόμαν','ἀπεχθάνομαι','aorist · indicative · middle · first person · singular']);
  assert.match(ai('23-X-4'), /earn his hatred/);
  assert.match(ai('88-B-2'), /our arrows the last drops of wine/);
  assert.match(ai('70-B-1'), /whether we know or do not know/);
  assert.doesNotMatch(ai('58-X-8'), /lip of the cup/);
});
