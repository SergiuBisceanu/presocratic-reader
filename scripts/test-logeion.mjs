import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import {combineLookups, dictionaryQuery, formatAnalysis, logeionTools, lookupWord, papyrusForm, readingWords} from '../site/lsj.js';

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
  assert.deepEqual(words.map(w=>text.slice(w.index,w.end)),['ἡ','δικα[ιοσ]ύνη']);
  assert.equal(words[1].word,'δικαιοσύνη');
  assert.deepEqual(readingWords('Femina virque,',true).map(w=>w.word),['Femina','virque']);
  assert.equal(papyrusForm('[ἔ]τι'),'ἔτι');
  assert.equal(papyrusForm('[θ]ῆρ[έ]ς'),'θῆρές');
  assert.equal(papyrusForm('γλῶσσα̣[ν]'),'γλῶσσαν');
  for(const trace of ['[…]','ἀ[…]πων','···ς̣','[…]·σιν','δύο λέξεις'])assert.equal(papyrusForm(trace),'');
});

test('elision and optional letters stay in one lookup with intact print offsets',()=>{
  const text='γίνοντ(αι) Ποσειδ(έ)ων, (ἐ)πὶ [ἀλλ]’ ἔστ(ι). τ[ο]υτ[...] ἔ[.] […]η πᾶς';
  const words=readingWords(text);
  assert.deepEqual(words.map(w=>w.word),['γίνονται','Ποσειδέων','ἐπὶ','ἀλλ’','ἔστι','πᾶς']);
  assert.deepEqual(words.map(w=>text.slice(w.index,w.end)),['γίνοντ(αι)','Ποσειδ(έ)ων','(ἐ)πὶ','[ἀλλ]’','ἔστ(ι)','πᾶς']);
});

test('manual headword lookup preserves grammar, exact homographs and other possible lemmas',()=>{
  const surface=lookupWord(dictionary,'ὥρα');
  const headwords={word:surface.word,match:'headword',entries:surface.entries.filter(e=>e.headword==='ὥρα').map(entry=>({...entry,analyses:[]}))};
  const result=combineLookups(surface,headwords);
  assert.deepEqual(result.entries.map(e=>e.headword),['ὥρα','ὥρα','ὁράω']);
  assert.equal(result.entries.every(e=>e.analyses.length>0),true);
  assert.equal(headwords.entries.every(e=>!e.analyses.length),true);
  assert.deepEqual(combineLookups({...surface,match:'folded'},headwords),headwords);
});

test('pasting from a passage handles editorial marks and leaves phrases and gaps intact',()=>{
  assert.equal(dictionaryQuery('  «λόγος»  '),'λόγος');
  assert.equal(dictionaryQuery('ποῦ;'),'ποῦ');
  assert.equal(dictionaryQuery('[ἀλλ]’'),'ἀλλ’');
  assert.equal(dictionaryQuery('ἔστ(ι).'),'ἔστι');
  assert.equal(dictionaryQuery('δικα[ιοσ]ύνη,'),'δικαιοσύνη');
  for(const s of ['οὐ γάρ','[…]η','λόγος ἐστίν','/λόγος/','ψ…'])assert.equal(dictionaryQuery(s),s);
});

test('common conjunctions, particles, adverbs, and prepositions retain their analysis',()=>{
  assert.equal(formatAnalysis('indeclform conj'),'conjunction');
  assert.equal(formatAnalysis('enclitic indeclform particle'),'enclitic · particle');
  assert.equal(formatAnalysis('indeclform adverb'),'adverb');
  assert.equal(formatAnalysis('proclitic indeclform prep'),'proclitic · preposition');
  assert.equal(formatAnalysis('fem gen sg indeclform hr_eros'),'feminine · genitive · singular');
  for(const table of [dictionary.forms,dictionary.fallbackForms]){
    const analyses=new Set(Object.values(table).flatMap(forms=>forms.flatMap(form=>form.analyses)));
    for(const analysis of analyses)assert.ok(formatAnalysis(analysis),'Empty grammatical label for '+analysis);
  }
});

test('reader word offsets preserve every printed letter across both collections',()=>{
  for(const file of ['corpus','originals']){
    const {fragments}=JSON.parse(readFileSync(new URL('../site/data/'+file+'.json',import.meta.url)));
    for(const {id,greek,originalLanguage} of fragments){
      let previous=0;
      for(const {word,index,end} of readingWords(greek,originalLanguage==='la')){
        assert.ok(previous<=index && index<end && end<=greek.length,id);
        assert.equal(greek.slice(index,end).replace(/[\[\]〈〉⟨⟩〈〉()]/gu,''),word,id);
        previous=end;
      }
    }
  }
});
