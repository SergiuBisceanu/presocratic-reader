import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {logeionUrl, lookupWord, formatAnalysis} from '../site/lsj.js';
import {readingMarkup, readVocabulary, sourceLink, vocabulary, studyDay, nextReview, dueCards} from '../site/study.js';
import {grammarHelp} from '../site/grammar.js';

test('A saved Democritus B225 word and its neighbour follow the printed diaeresis', () => {
  const form='λώ\u0308ιον', id='68-B-225';
  const item={form,printed:form,contextBefore:'πολὺ ',contextAfter:'.',anchor:{id,index:4},review:{level:2,due:123}};
  const neighbour={form:'πολὺ',printed:'πολὺ',contextBefore:'ὃ ',contextAfter:' '+form+'.',anchor:{id,index:3,after:form}};
  const cards=[...readVocabulary(JSON.stringify([item,neighbour]),logeionUrl).values()];
  assert.equal(cards[0].form,'λώϊον');
  assert.equal(cards[0].printed,'λώϊον');
  assert.deepEqual(cards[0].review,item.review);
  assert.equal(cards[1].anchor.after,'λώϊον');
  assert.equal(cards[1].contextAfter,' λώϊον.');
});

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
  const saved={...card,anchor:{id:'22-B-1',index:2}};
  assert.match(sourceLink(source,saved),/word=3&amp;match=.+#22-B-1/);
  assert.doesNotMatch(sourceLink({...source,hash:'#22-B-2'},saved),/word=/);
});

test('Saved poem and papyrus words link to their occurrence in the printed passage', () => {
  for (const [path, hash, id, index, form] of [
    ['parmenides/poem/', '#b8', 'poem-b8', 392, 'γὰρ'],
    ['parmenides/poem/', '#b8-50', 'poem-b8-50', 86, 'τίς'],
    ['empedocles/papyri/', '#strasbourg-a-ii-23', 'strasbourg-a-ii-23', 1, 'καὶ'],
    ['empedocles/papyri/', '#cairo-i-1', 'cairo-i-1', 1, 'καὶ']
  ]) {
    const source = {path, hash, title:'Greek text'};
    const link = (passage, index) => {
      const markup = sourceLink(source,{form,anchor:{id:passage,index}});
      return new URL(markup.match(/href="([^"]+)"/)[1].replaceAll('&amp;','&'));
    };
    const saved = link(id, index);
    assert.ok(saved.pathname.endsWith('/read/' + path));
    assert.equal(saved.hash,hash);
    assert.deepEqual(Object.fromEntries(saved.searchParams), {show:'original', word:String(index+1), match:form});
    assert.equal(link(id, 0).searchParams.get('word'),'1');
    for (const stale of [link(id+'-other',index),link(id,-1),link(id,1.5),link(id,10000)]) {
      assert.deepEqual(Object.fromEntries(stale.searchParams), {show:'original'});
    }
  }
});

test('Saving and removing an occurrence from stale tabs is idempotent and preserves other words', async () => {
  let json = '[]';
  const storage = () => ({ getItem: () => json, setItem: (_,value) => { json = value; } });
  let locked = false;
  const locks = () => ({request: async (name, persist) => {
    assert.equal(name,'presocratic.vocabulary');
    locked = true;
    return persist();
  }});
  const first = vocabulary(logeionUrl,storage,locks);
  const second = vocabulary(logeionUrl,storage,() => undefined);
  const word = {form:'καὶ', printed:'καὶ', contextBefore:'', contextAfter:'', anchor:{id:'22-B-1',index:9}};
  const other = {...word,anchor:{...word.anchor,index:14}};
  first.refresh();
  second.refresh();
  await first.set(word,true);
  assert.ok(locked);
  await second.set(other,true);
  await second.set(word,true);
  assert.deepEqual(second.items.map(item => item.anchor),[word.anchor,other.anchor]);
  await first.set(word,false);
  await second.set(word,false);
  first.refresh();
  assert.deepEqual(first.items,[other]);
  assert.deepEqual(second.items,[other]);
});

test('Word study stays usable when locks or persistent storage are denied', async () => {
  const denied = () => { throw new Error('unavailable'); };
  const saved = vocabulary(logeionUrl, () => ({getItem: () => null, setItem:denied}),denied);
  const word = {form:'λόγου', printed:'λόγου',contextBefore:'', contextAfter:''};
  await saved.set(word,true);
  saved.refresh();
  assert.ok(saved.temporary);
  assert.ok(saved.has(word));
  await saved.set(word,false);
  assert.equal(saved.items.length,0);
});

test('Leaving before a pending save finishes persists the last choice and respects other tabs', async () => {
  let json = '[]';
  const storage = () => ({ getItem: () => json, setItem: (_,value) => { json = value; } });
  const queue = [];
  const saved = vocabulary(logeionUrl,storage,() => ({request: (_,fn) => new Promise(resolve => {
    queue.push(() => resolve(fn()));
  })}));
  const word = {form:'λόγου', printed:'λόγου',contextBefore:'', contextAfter:''};
  const second = {...word,form:'τις',printed:'τις'};
  const third = {...word,form:'τινός',printed:'τινός'};
  const writes = [saved.set(word,true),saved.set(second,true),saved.set(word,false)];
  assert.ok(saved.has(second));
  assert.equal(saved.has(word),false);
  json = JSON.stringify([third]);
  saved.flush();
  assert.deepEqual(JSON.parse(json),[third,second]);
  json = '[]';
  for (const grant of queue) grant();
  await Promise.all(writes);
  assert.equal(json,'[]');
});


test('Review starts tomorrow, repeated practice cannot skip days, and mistakes restart the interval',()=>{
  const day=studyDay(new Date(2026,1,28,23,59));
  assert.equal(studyDay(new Date(2026,2,1,0,1)),day+1);
  const first=nextReview(undefined,true,day);
  assert.deepEqual(first,{level:0,due:day+1});
  assert.deepEqual(nextReview(first,true,day),first);
  const second=nextReview(first,true,day+1);
  assert.deepEqual(second,{level:1,due:day+4});
  const missed=nextReview(second,false,day+2);
  assert.deepEqual(missed,{level:-1,due:day+2});
  assert.equal(nextReview(missed,true,day+2).due,day+3);
  const items=[undefined,second,first,missed].map(review=>({ready:true,review}));
  assert.deepEqual(dueCards([...items,{ready:false}],day+2),[items[2],items[3],items[0]]);
});

test('Review follows just the saved occurrence and cannot restore a word removed in another tab',async()=>{
  let json='[]';
  const open=()=>vocabulary(logeionUrl,()=>({getItem:()=>json,setItem:(_,s)=>{json=s}}),()=>undefined);
  const a=open(),b=open();
  const word={form:'θεός',printed:'θεός',contextBefore:'',contextAfter:'',anchor:{id:'one-numenius',index:1}};
  const other={...word,anchor:{...word.anchor,index:8}};
  await a.set(word,true);
  await a.set(other,true);
  await a.grade(word,true);
  b.refresh();
  assert.equal(b.items[0].review.level,0);
  assert.equal(b.items[1].review,undefined);
  await b.set(word,false);
  await a.grade(word,false);
  assert.deepEqual(a.items,[other]);
  assert.match(sourceLink({title:'Numenius',path:'one-and-many',hash:'#one-numenius'}),/one-and-many\/\?show=original#one-numenius/);
});
