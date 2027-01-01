import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {lookupWord} from '../site/lsj.js';
import {filterSavedWords, passageWords, matchesWord, quickStudy} from '../site/word-list.js';

const read = path => JSON.parse(readFileSync(new URL('../site/data/' + path,import.meta.url)));
const contexts = read('greek-context.json');
const dictionary = read('lsj.json');
test('Saved word filtering follows the exact occurrence and its contextual analysis', () => {
  const first = {form:'λόγου',fit:{headword:'λόγος',parse:'masculine · genitive · singular'},
    glosses:['word','speech'],source:{title:'Heraclitus · DK 22 B 1'},analyses:['imperative']};
  const second = {...first,source:{title:'Gorgias · DK 82 B 11'}};
  const other = {form:'τοῦ',contextAfter:' λόγου',fit:{headword:'ὁ',parse:'article · genitive'}};
  const cards = [first,other,second];
  assert.equal(filterSavedWords(cards,'  '),cards);
  assert.deepEqual(filterSavedWords(cards,'ΛΟΓΟΣ'),[first,second]);
  assert.deepEqual(filterSavedWords(cards,'λόγου'.normalize('NFD')),[first,second]);
  assert.deepEqual(filterSavedWords(cards,'  Heraclitus   B1 λογου '),[first]);
  assert.deepEqual(filterSavedWords(cards,'gorgias speech'),[second]);
  assert.deepEqual(filterSavedWords(cards,'genitive singular'),[first,second]);
  assert.deepEqual(filterSavedWords(cards,'article'),[other]);
  assert.deepEqual(filterSavedWords(cards,'imperative'),[]);
});

function words(forms) {
  return forms.map(greekWord => ({
    dataset:{greekWord}, querySelector:() => null, hasAttribute:() => false
  }));
}
function list(id) {
  const buttons = words(contexts.passages[id].words);
  return {buttons, groups:passageWords(id,buttons,dictionary,contexts,lookupWord)};
}

test('A repeated headword keeps the exact forms and occurrences, including supplemental spellings', () => {
  const {groups,buttons} = list('one-numenius');
  const be = groups.filter(group => group.headword === 'εἰμί');
  assert.equal(be.length,1);
  assert.deepEqual([...be[0].forms],['ἐστὶν','οὔσῃ']);
  assert.deepEqual(be[0].uses.map(use => use.index),[7,14]);
  assert.equal(be[0].uses[1].button,buttons[14]);
  assert.equal(groups.reduce((sum,g) => sum + g.uses.length,0),buttons.length);
  assert.ok(matchesWord(be[0],'ΟΥΣΗ'));
  assert.deepEqual(quickStudy(be,'ΟΥΣΗ'),[buttons[14]]);
  assert.ok(matchesWord(be[0],'ειμι'));
  assert.ok(matchesWord(be[0],'exist'));
  assert.equal(matchesWord(be[0],'θεός'),false);
});

test('Filtering prefers the printed form even when the query matches a lemma or just the accent differs', () => {
  for (const [id,lemma,first,target,query] of [
    ['21-B-2','πόλις','πόλεως','πόλις','ΠΟΛΙΣ'],
    ['1-B-17','εἰμί','ἔασιν','εἰμι','εἰμι'],
    ['2-B-5','ὡς','ὡς','ὣς','ὣς'.normalize('NFD')]
  ]) {
    const group = list(id).groups.find(row => row.headword === lemma);
    assert.equal(quickStudy([group])[0].dataset.greekWord,first);
    assert.equal(quickStudy([group],query)[0].dataset.greekWord,target);
  }
});

test('Homonyms stay separate and an uncertain, stale or unmatched reading never donates a sense', () => {
  const forms = ['ἄπειρος','ἄπειρος','ἄπειρος','ἄπειρος'];
  const local = {tags:['adjective'],passages:{example:{
    words:forms,picks:[['n11760',0,'a'],['n11761',0,'b'],null,['n11761',0,'d']],
    cautions:{2:'damaged'}
  }}};
  const buttons = words(forms);
  buttons[3].hasAttribute = () => true;
  const groups = passageWords('example',buttons,dictionary,local,lookupWord);
  assert.deepEqual(groups.map(g => g.senses),[['without trial'],['boundless, infinite']]);
  assert.deepEqual(groups.map(g => g.uses.length),[1,1]);
  assert.deepEqual(passageWords('example',buttons.slice(0,3),dictionary,local,lookupWord),[]);
  assert.deepEqual(passageWords('example',buttons,null,local,lookupWord),[]);
  local.passages.example.picks[0] = ['ἄπειρος',0,'ambiguous'];
  const guesses = () => ({match:'folded',entries:[{headword:'ἄπειρος',definitions:['wrong']}]});
  const first = passageWords('example',buttons,dictionary,local,guesses)[0];
  assert.deepEqual(first.senses,[]);
});

test('Quick study returns exact buttons in passage order, one per lemma and at most ten', () => {
  for (const id of ['22-B-60','22-B-50','82-B-11a']) {
    const {buttons,groups} = list(id);
    const chosen = quickStudy(groups);
    assert.equal(chosen.length, Math.min(10,groups.length));
    const indices = chosen.map(button => buttons.indexOf(button));
    assert.ok(indices.every((index,i) => index >= 0 && (!i || index > indices[i-1])));
    assert.ok(groups.every(group => group.uses.filter(use => chosen.includes(use.button)).length <= 1));
    assert.ok(groups.every(group => group.senses.length <= 2 && group.senses.every(sense => sense.length <= 48)));
    if (id === '82-B-11a') assert.equal(chosen[0].dataset.greekWord,'κατηγορία');
  }
  assert.deepEqual(quickStudy([]),[]);
});

test('Short philosophical glosses do not pick up a contrast or an unrelated first sense', () => {
  const meaning = (id,lemma) => list(id).groups.find(row => row.headword === lemma)?.senses;
  assert.equal(meaning('one-theon','μονάς')[0], 'unit, monad');
  assert.equal(meaning('one-theon','ὁσάκις')[0], 'as often as');
  assert.equal(meaning('one-numenius','ὕλη')[0], 'matter, material');
  assert.equal(meaning('one-numenius','θεός')[0], 'god, deity');
  assert.equal(meaning('one-plutarch','ἁπλόος')[0], 'single, simple');
});
