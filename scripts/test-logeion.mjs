import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import {logeionTools, lookupWord, papyrusForm, readingWords} from '../site/lsj.js';

const dictionary=JSON.parse(readFileSync(new URL('../site/data/lsj.json',import.meta.url)));
function paths(markup){
  return [...markup.matchAll(/<a href="([^"]+)"([^>]+)>/g)].map(([,href,attrs])=>{
    const url=new URL(href);
    assert.equal(url.origin,'https://logeion.uchicago.edu');
    assert.equal(url.search+url.hash,'');
    assert.match(attrs,/target="_blank" rel="noopener noreferrer"/);
    return decodeURIComponent(url.pathname);
  });
}
function lookup(form){
  const {entries}=lookupWord(dictionary,form);
  return paths(logeionTools(form,entries.map(e=>e.headword)));
}

test('Logeion gets each distinct lemma and Morpho gets the selected form',()=>{
  assert.deepEqual(lookup('λόγου'.normalize('NFD')),['/λόγος','/λογόω','/morpho/λόγου']);
  assert.deepEqual(lookup('ἐόντος'),['/εἰμί','/morpho/ἐόντος']);
  assert.deepEqual(lookup('πᾶν'),['/πᾶς','/morpho/πᾶν']);
  assert.deepEqual(lookup('ἀλλ’'),['/ἀλλά',"/morpho/ἀλλ'"]);
  assert.deepEqual(lookup('δόξᾰ'),['/δόξα','/morpho/δόξα']);
  assert.deepEqual(paths(logeionTools('τῇ',['τῇ','τῇ'.normalize('NFD')])),['/τῇ','/morpho/τῇ']);
});

test('a single form works without LSJ, including in Latin witnesses',()=>{
  assert.deepEqual(paths(logeionTools('ἔτι')),['/ἔτι','/morpho/ἔτι']);
  assert.deepEqual(paths(logeionTools('felices',[],true)),['/felices','/morpho/felices']);
  assert.deepEqual(paths(logeionTools('λόγου',['../','<a>'])),['/λόγου','/morpho/λόγου']);
  for(const input of ['','λόγος ἐστίν','…','../λόγος','ἄν#','ἄν?','<b>','λόγος" onclick="','λόγος/']){
    assert.equal(logeionTools(input),'');
    assert.equal(logeionTools(input,[],true),'');
  }
});

test('every local passage dictionary headword produces a single safe path',()=>{
  for(const {headword} of Object.values(dictionary.entries)){
    const expected=headword.normalize('NFD').replace(/[\u0304\u0306]/g,'').normalize('NFC').replace(/[’᾽᾿ʼ]/g,"'");
    assert.deepEqual(paths(logeionTools('λόγου',[headword])),['/'+expected,'/morpho/λόγου']);
  }
});

test('printed offsets include restored letters and do not bridge a gap',()=>{
  const text='ἡ δικα[ιοσ]ύνη, ἀ[…]πων';
  const words=readingWords(text);
  assert.deepEqual(words.map(w=>text.slice(w.index,w.end)),['ἡ','δικα[ιοσ]ύνη','ἀ','πων']);
  assert.equal(words[1].word,'δικαιοσύνη');
  assert.deepEqual(readingWords('Femina virque,',true).map(w=>w.word),['Femina','virque']);
  assert.equal(papyrusForm('[ἔ]τι'),'ἔτι');
  assert.equal(papyrusForm('[θ]ῆρ[έ]ς'),'θῆρές');
  assert.equal(papyrusForm('γλῶσσα̣[ν]'),'γλῶσσαν');
  for(const trace of ['[…]','ἀ[…]πων','···ς̣','[…]·σιν','δύο λέξεις'])assert.equal(papyrusForm(trace),'');
});
