import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {test} from 'node:test';
import {findEdition,readingForOption,readerSearchFields} from '../site/reader-edition.js';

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
  assert.deepEqual(fields.translation,{text:'une traduction',language:'fr'});
  assert.deepEqual(fields.context,{text:'complete Greek source',language:'mul'});
  assert.deepEqual(fields['context-translation'],{text:'translated source context',language:'en'});
  assert.deepEqual(fields.edition,{text:'different Greek edition',language:'grc'});
  assert.deepEqual(fields.dossier,{text:'another Latin witness',language:'la'});
  delete option.reading.greek;
  assert.deepEqual(readerSearchFields(fragment,option).dossier,fields.dossier);
  option.reading.greek=fragment.witnessContext.greek;
  assert.equal(readerSearchFields(fragment,option).edition,undefined);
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
