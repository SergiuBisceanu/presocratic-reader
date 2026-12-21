import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {consensus} from './context-consensus.mjs';
import {greekPassages} from './greek-passages.mjs';
import {contextFor, contextMarkup, sensesOf} from '../site/context.js';
import {readVocabulary, readingMarkup} from '../site/study.js';
import {lookupWord, logeionUrl, formatAnalysis} from '../site/lsj.js';

const read = path => JSON.parse(readFileSync(new URL(path,import.meta.url)));
const dictionary = read('../site/data/lsj.json');
const data = read('../site/data/greek-context.json');
const notes = read('./greek-notes.json');
function anchor(id,index) {
  const {words} = data.passages[id];
  return {id,index,count:words.length,before:words[index-1] || '',after:words[index+1] || ''};
}
function at(id,index) {
  return contextFor(data,anchor(id,index),data.passages[id].words[index],false,dictionary);
}

test('Every reading is attached to the exact Greek edition and token sequence', () => {
  const source = greekPassages();
  let explained = 0;
  for (const [id,{words,picks}] of Object.entries(data.passages)) {
    assert.deepEqual(words,source[id].words,id);
    assert.equal(words.length,picks.length);
    for (const [i,pick] of picks.entries()) {
      if (!pick) continue;
      const fit = at(id,i);
      assert.ok(fit, id+' '+i);
      assert.equal(typeof fit.parse,'string');
      if (fit.reason) explained++;
      else {
        const forms = dictionary.forms[words[i]];
        assert.ok(forms?.some(({entryId})=>fit.entryId ? entryId===fit.entryId :
          dictionary.entries[entryId].headword===fit.headword),id+' '+i);
      }
    }
  }
  assert.equal(explained,notes.length);
  for (const [id,i,word,headword,parse,reason,homonym] of notes) {
    const fit = at(id,i);
    assert.equal(data.passages[id].words[i],word);
    assert.equal(fit.headword.normalize('NFC'),headword);
    if (homonym) assert.equal(fit.entryId,homonym);
    assert.equal(fit.parse,parse);
    assert.equal(fit.reason,reason);
  }
});

test('The genitive noun is explained without losing the two verbal readings', () => {
  const fit = at('22-B-1',2);
  assert.equal(fit.headword,'λόγος');
  assert.match(fit.parse,/genitive · singular/);
  const analyses = [];
  const html = readingMarkup({form:'λόγου'},lookupWord(dictionary,'λόγου'),formatAnalysis,logeionUrl,analyses,fit);
  assert.deepEqual(analyses,[fit.parse]);
  assert.match(html,/AI note/);
  assert.match(html,/τοῦδ/);
  assert.match(html,/<details[^>]*>.*λογόω.*imperative.*imperfect/s);
  assert.deepEqual(sensesOf({definitions:['y','another','other']}),['another','other']);
  assert.match(contextMarkup({...fit,reason:undefined}),/Automated suggestion/);
  assert.doesNotMatch(contextMarkup({...fit,reason:'<img>'}),/<img>/);
});

test('Separate Parmenides texts, editorial warnings and stale positions', () => {
  assert.match(at('28-B-1',21).parse,/plural/);
  assert.match(at('poem-b1',21).parse,/singular/);
  const item = anchor('22-B-1',2);
  for (const wrong of [null,{...item,id:'__proto__'},{...item,count:0},{...item,after:''},{...item,index:3}])
    assert.equal(contextFor(data,wrong,'λόγου',false,dictionary),undefined);
  assert.equal(contextFor(data,item,'λόγου',true,dictionary),undefined);
  assert.equal(contextFor(null,item,'λόγου',false,dictionary),undefined);
  assert.equal(contextFor(data,item,'λογου',false,dictionary),undefined);
  assert.match(at('44-B-4',7).parse,/plural/);
  assert.equal(at('22-B-16',1).headword,'μή');
});

test('Two models must support the same exact analysis, with a margin on ambiguous forms', () => {
  const noun = ['λόγος','NOUN',{Case:'Gen',Gender:'Masc',Number:'Sing'},5];
  const agree = (a,b) => consensus('λόγου',a,b,dictionary);
  assert.equal(agree(noun,noun).reading,'masc gen sg');
  assert.equal(agree(noun,['λογόω',...noun.slice(1)]),undefined);
  assert.equal(agree(noun,[noun[0],noun[1],{...noun[2],Case:'Acc'},5]),undefined);
  assert.equal(agree(noun,[...noun.slice(0,3),0.1]),undefined);
  assert.equal(agree(noun,null),undefined);
  assert.equal(consensus('λογου',noun,noun,dictionary),undefined);
  const doric = ['τώς','ADV',{},4];
  assert.equal(consensus('τὼς',doric,doric,dictionary,'','90-S-3'),undefined);
});

test('Vocabulary preserves distinct occurrences and can still read older cards', () => {
  const item = {form:'καὶ',printed:'καὶ',contextBefore:'',contextAfter:''};
  const cards = [item,...[9,13,9].map(index=>({...item,anchor:anchor('22-B-1',index)}))];
  const saved = [...readVocabulary(JSON.stringify(cards),logeionUrl).values()];
  assert.equal(saved.length,3);
  assert.deepEqual(saved.map(c=>c.anchor?.index),[undefined,9,13]);
});
