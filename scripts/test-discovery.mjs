import assert from 'node:assert/strict';
import {test} from 'node:test';
import {readFileSync} from 'node:fs';
import {ancientSourceLink, sourceGroups, sourcePassageLink} from '../site/transmission.js';
import {rankMeaning, usableMeaningQuery} from '../site/meaning-core.js';
import {meaningResults} from '../site/meaning.js';

const site = new URL('../site/', import.meta.url);
const data = name => JSON.parse(readFileSync(new URL('data/' + name + '.json', site)));
const authors = new Map(data('catalogue').entries.map(author => [author.dk, author]));
const register = data('transmission');
const publishedModule = 'https://reader.example/presocratic-reader/transmission.js';

test('Paraphrase search capitalizes a fragment opening and preserves a mid-passage excerpt', () => {
  const hit = {id:'31-B-5',slug:'empedocles',text:'to keep within thy dumb heart.',start:0,end:29,sourceTextLength:29};
  const render = overrides => meaningResults({matches:[{...hit,...overrides}]});
  assert.match(render({}), /lang="en">To keep within thy dumb heart\.<\/blockquote>/);
  assert.match(render({start:3,end:32,sourceTextLength:32}), /lang="en">…to keep within thy dumb heart\.<\/blockquote>/);
});

test('Source links support the static directory and every edition-specific reading', () => {
  const chapters = new Map();
  for (const group of sourceGroups(register, authors)) {
    const source = new URL(ancientSourceLink(group.id, publishedModule));
    assert.equal(source.pathname, '/presocratic-reader/sources/');
    assert.equal(source.hash, '#source-' + group.id);
    assert.equal(source.searchParams.get('source'), group.id);
    for (const passage of group.passages) {
      const record = register.entries[passage.id];
      const url = new URL(sourcePassageLink(passage, record, authors, publishedModule));
      assert.equal(url.searchParams.get('translation'), passage.translationId);
      assert.equal(url.searchParams.get('witness'), '1');
      if (passage.translationId === record.defaultTranslationId) {
        assert.equal(url.hash, '#' + passage.id);
        continue;
      }
      const target = 'edition-' + passage.id + '-' + passage.translationId;
      assert.equal(url.hash, '#' + target);
      const slug = authors.get(passage.chapter).slug;
      if (!chapters.has(slug)) chapters.set(slug, readFileSync(new URL('read/' + slug + '/index.html',site), 'utf8'));
      assert.ok(chapters.get(slug).includes('id="' + target + '"'), 'Missing static edition ' + target);
    }
  }
});

test('The source directory recognises catalogue spellings with and without a number', () => {
  for(const tail of ['', ' B50', ' Hippolytus']){
    // Exclude the separate Homeric commentator also named Heraclitus.
    const groups = sourceGroups(register, authors, {query:'Heraclitus'+tail,chapter:22});
    assert.ok(groups.length);
    assert.deepEqual(sourceGroups(register, authors, {query:'Heracleitus'+tail}),groups);
  }
});

test('A padded DK citation selects the same sources as its unpadded form', () => {
  const unpadded = sourceGroups(register, authors, {query:'6B1'});
  assert.ok(unpadded.length);
  assert.deepEqual(sourceGroups(register, authors, {query:'DK 06 B 01'}), unpadded);
});

test('Paraphrases with no indexable terms stop before loading the model or vectors', () => {
  for (const query of ['', ' to be ', 'IS IT?', '…']) {
    assert.equal(usableMeaningQuery(query), false);
    assert.equal(rankMeaning(null, null, query).reason, 'insufficient-query');
  }
  assert.ok(usableMeaningQuery('the road up and down'));
});
