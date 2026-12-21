import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {logeionUrl, lookupWord, formatAnalysis} from '../site/lsj.js';
import {readingMarkup, readVocabulary, sourceLink} from '../site/study.js';
import {grammarHelp} from '../site/grammar.js';

test('Study hints follow only the grammatical terms in the selection', () => {
  const help = grammarHelp(['masculine/neuter · genitive · singular','genitive · singular','present · participle · middle/passive']);
  assert.equal((help.match(/>Genitive ↗/g) || []).length,1);
  assert.match(help,/Participle ↗/);
  assert.match(help,/Middle ↗/);
  assert.match(help,/Passive ↗/);
  assert.doesNotMatch(help,/Accusative/);
  assert.equal(grammarHelp([]),'');
});

test('Study links use the selected form while preserving alternatives and supplied letters', () => {
  const data = JSON.parse(readFileSync(new URL('../site/data/lsj.json',import.meta.url)));
  const card = {form:'λόγου', uncertain:true};
  const html = readingMarkup(card,lookupWord(data,card.form),formatAnalysis,logeionUrl);
  const links = [...html.matchAll(/href="([^"]+)"/g)].map(match=>decodeURIComponent(match[1]));
  assert.deepEqual(links, ['https://logeion.uchicago.edu/morpho/λόγου','https://logeion.uchicago.edu/λόγος','https://logeion.uchicago.edu/λογόω']);
  assert.match(html,/supplied or uncertain/);
  assert.match(html,/genitive · singular/);
  assert.match(html,/imperative/);
  assert.equal(logeionUrl('τοῦ λόγου',true),'');
  assert.equal(logeionUrl('τοῦδ’',true).slice(-3),'%27');
});

test('Local dictionary misses, approximate forms and network failures are distinct', () => {
  const render = result => readingMarkup({form:'τις'},result,formatAnalysis,logeionUrl);
  const html = render({entries:[{headword:'τις',definitions:['<i>someone</i>']}],match:'folded'});
  assert.match(html,/Approximate accent/);
  assert.match(html,/&lt;i&gt;someone/);
  assert.match(html,/No local parse/);
  assert.match(render({entries:[{entryKind:'source-fragment'}]}),/No local reading/);
  assert.match(render(null),/could not load/);
  assert.match(render(null),/Morpho/);
});

test('A damaged saved list never becomes a lookup URL', () => {
  const card = {form:'λόγου',printed:'λόγου',contextBefore:'τοῦ ',contextAfter:''};
  const json = JSON.stringify([null,'bad',{form:'λόγου'},card,{...card,form:'../evil'},card]);
  assert.deepEqual([...readVocabulary(json,logeionUrl).values()],[card]);
  assert.equal(readVocabulary('{',logeionUrl).size,0);
  const source = {path:'heraclitus/', hash:'#22-B-1', title:'<Heraclitus>'};
  assert.match(sourceLink(source),/heraclitus\/\?show=original#22-B-1">&lt;Heraclitus&gt;/);
  assert.equal(sourceLink({...source,path:'../evil/'}),'');
  assert.equal(sourceLink({...source,hash:'//example.com'}),'');
});
