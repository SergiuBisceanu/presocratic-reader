import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {consensus} from './context-consensus.mjs';
import {contextualReadings} from './greek-syntax.mjs';
import {comparisonTokens,greekPassages} from './greek-passages.mjs';
import {reviewedReadings} from './review-greek.mjs';
import {contextFor, contextMarkup, entriesFor, sensesOf} from '../site/context.js';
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
  assert.equal(data.models.length,3);
  let explained = 0;
  for (const [id,{words,picks}] of Object.entries(data.passages)) {
    assert.deepEqual(words,source[id].words,id);
    assert.equal(words.length,picks.length);
    for (const [i,pick] of picks.entries()) {
      if (!pick) continue;
      const fit = at(id,i);
      assert.ok(fit, id+' '+i);
      assert.equal(typeof fit.parse,'string');
      if (fit.group) {
        assert.ok(fit.group.includes(i),id+' '+i);
        for (const j of fit.group) {
          assert.ok(!source[id].uncertain[j],id+' '+j);
          assert.equal(picks[j][2],fit.reason);
        }
      }
      if (fit.hint) {
        const {why,peer}=fit.hint;
        const label=id+' '+i;
        assert.ok(words[peer] && peer!==i,label);
        assert.ok(why.includes(words[peer]),label);
        assert.doesNotMatch(why,/\b(?:undefined|null|false)\b|\s\s/,label);
        assert.ok(!source[id].uncertain.slice(Math.min(i,peer),Math.max(i,peer)+1).some(Boolean),label);
        assert.equal(fit.reason,undefined);
      }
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
  assert.match(contextMarkup(fit,true),/data-fit-peer="0"/);
  assert.doesNotMatch(html,/data-fit-peer/);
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

test('A conflicting third reading rules out a specific analysis', () => {
  const noun = ['λόγος','NOUN',{Case:'Gen',Gender:'Masc',Number:'Sing'},5];
  const agree = (a,b) => consensus('λόγου',a,b,dictionary);
  assert.equal(agree(noun,noun).reading,'masc gen sg');
  assert.equal(agree(noun,['λογόω',...noun.slice(1)]),undefined);
  assert.equal(agree(noun,[noun[0],noun[1],{...noun[2],Case:'Acc'},5]),undefined);
  assert.equal(agree(noun,[...noun.slice(0,3),0.1]),undefined);
  assert.equal(agree(noun,null),undefined);
  assert.equal(consensus('λόγου',noun,noun,dictionary,'',noun).reading,'masc gen sg');
  assert.equal(consensus('λόγου',noun,noun,dictionary,'',['λογόω',...noun.slice(1)]),undefined);
  assert.equal(consensus('λόγου',noun,noun,dictionary,'',[noun[0],noun[1],{...noun[2],Case:'Acc'},5]),undefined);
  assert.equal(consensus('λογου',noun,noun,dictionary),undefined);
  const doric = ['τώς','ADV',{},4];
  assert.equal(consensus('τὼς',doric,doric,dictionary,'90-S-3'),undefined);
});

test('Comparison spelling preserves the printed form, positions, uncertainty and punctuation', () => {
  const tokens=['δ’','ἐν','τῶι','δ’',',','ἄλλῳ','δ’','οὐ','τῆι','μὲν'];
  const original=tokens.slice();
  const comparison=comparisonTokens({tokens,positions:[0,1,2,3,5,6,7,8,9],uncertain:[false,false,false,false,false,true]});
  assert.deepEqual(comparison,['δέ','ἐν','τῷ','δ’',',','ἄλλῳ','δ’','οὐ','τῇ','μέν']);
  assert.deepEqual(tokens,original);
});

test('A conflicting case on the second pass blocks an ambiguous reading', () => {
  const model=Case=>[['λόγος','NOUN',{Case,Gender:'Masc',Number:'Sing'},5,'ROOT',0],null];
  const source={words:['λόγου','δέ'],positions:[0,1],tokens:['λόγου','δέ'],uncertain:[false,false]};
  const a=Array(3).fill(model('Gen'));
  const b=Array(3).fill(model('Acc'));
  assert.equal(reviewedReadings('',source,a,a,dictionary)[0].reading,'masc gen sg');
  assert.deepEqual(reviewedReadings('',source,a,b,dictionary),[null,null]);
});

test('Local syntax distinguishes lookalike endings, dialect and names', () => {
  assert.match(at('4-B-3',1).parse,/indicative/);
  assert.match(at('21-X-4',9).parse,/participle.*dative/);
  for (const id of ['90-S-3','ogl-90-3']) {
    assert.equal(data.passages[id].words[15],'ἦμεν');
    assert.match(at(id,15).parse,/infinitive/);
  }
  assert.equal(at('82-B-11',72).headword,'Ἑλένη');
  assert.notEqual(at('82-B-11',72).entryId,'n33587');
  assert.equal(at('68-B-235',72).entryId,'n23631');
  assert.match(at('68-B-235',72).reason,/genitive/);
  assert.equal(at('21-B-2',7).headword,at('21-B-6',5).headword);
  assert.match(at('21-B-2',7).parse,/optative/);
  assert.match(at('21-B-6',5).parse,/indicative/);
  const separation=at('59-B-4',90);
  assert.equal(separation.headword,'ἀπόκρισις');
  assert.equal(separation.supplement[0].entryId,'n12950');
  assert.equal(separation.supplement[0].definitions[0],'separation');
});

test('Shared neuter endings alone do not decide case', () => {
  const words=['τὸ','χωρίον'];
  const analysis=Case=>[
    ['ὁ','DET',{Case,Gender:'Neut',Number:'Sing'},5,'det',1],
    ['χωρίον','NOUN',{Case,Gender:'Neut',Number:'Sing'},5,'ROOT',0]
  ];
  const source={words,tokens:words,positions:[0,1]};
  const models=[analysis('Acc'),analysis('Nom'),analysis('Acc')];
  const readings=contextualReadings('',source,models,dictionary);
  assert.deepEqual(readings.map(r=>r.hint.peer),[1,0]);
  for (const r of readings) assert.match(r.reading,/nom\/acc/);
  for (const uncertain of [[true,false],[false,true]]) {
    assert.deepEqual(contextualReadings('',{...source,uncertain},models,dictionary),[null,null]);
  }
});

test('Each unmasked position has a reading or a textual caution, never both', () => {
  const cautions=read('./greek-cautions.json');
  const expected=new Map(cautions.map(([id,i,w,text])=>[id+' '+i,[w,text]]));
  assert.equal(expected.size,cautions.length);
  for (const [id,{words,uncertain}] of Object.entries(greekPassages())) {
    for (const [index,form] of words.entries()) {
      if (uncertain[index]) continue;
      const fit=at(id,index);
      const position=id+' '+index;
      if (fit?.caution) {
        assert.deepEqual(expected.get(position),[form,fit.caution]);
        expected.delete(position);
        assert.equal(data.passages[id].picks[index],null);
        assert.equal(fit.parse,undefined);
      } else {
        assert.ok(fit?.reason?.trim(),position+' '+form);
        assert.ok(fit.parse && fit.headword,position);
      }
      assert.equal(fit.hint,undefined);
    }
  }
  assert.equal(expected.size,0);
});

test('A damaged sequence cannot produce a dictionary answer in Practice', () => {
  const fit=at('1-B-23',34), form='ου';
  const result=lookupWord(dictionary,form);
  assert.ok(result.entries.length,'The spelling otherwise gets a misleading match');
  assert.deepEqual(entriesFor(result.entries,fit),[]);
  const analyses=[];
  const html=readingMarkup({form},result,formatAnalysis,logeionUrl,analyses,fit);
  assert.match(html,/Uncertain text.*AI note/s);
  assert.doesNotMatch(html,/fit-reading|study-lemma|Morpho|data-fit-peer/);
  assert.deepEqual(analyses,[]);
  assert.match(at('23-B-44a',0).caution,/disputed/);
  assert.match(at('60-B-1a',22).caution,/corrupt/);
  assert.equal(contextFor(data,{...anchor('1-B-23',34),before:'other'},form,false,dictionary),undefined);
  assert.equal(contextFor(data,anchor('1-B-23',34),form,true,dictionary),undefined);
});

test('Every explicitly chosen dictionary article is available first, even for an unindexed spelling', () => {
  const results=new Map();
  for (const [id,index,form] of notes) {
    const fit=at(id,index);
    if (!fit.entryId) continue;
    if (!results.has(form)) results.set(form,lookupWord(dictionary,form).entries);
    const entries=entriesFor(results.get(form),fit);
    assert.equal(entries[0].entryId,fit.entryId,id+' '+index+' '+form);
    assert.equal(new Set(entries.map(e=>e.entryId)).size,entries.length);
  }
});

test('Contested verbs, elision and dialect retain the evidence for the reading', () => {
  const ion=at('36-B-4',24);
  assert.equal(ion.words[24],'ἤιδεε');
  assert.equal(ion.headword,'οἶδα');
  assert.match(ion.parse,/pluperfect/);
  assert.match(at('68-B-32',3).parse,/^perfect · indicative/);
  assert.match(at('58-X-5',17).parse,/subjunctive/);
  assert.match(at('31-B-98',13).parse,/participle.*dative/);
  assert.match(at('44-B-4',7).parse,/indicative.*plural/);
  assert.match(at('84-B-9',98).parse,/accusative · plural/);
  assert.match(at('cairo-i-13',0).reason,/εἰμί/);
  assert.match(at('strasbourg-a-i-8',11).parse,/future/);
  assert.equal(at('strasbourg-a-ii-24',2).entryId,'n100766');
  assert.equal(at('strasbourg-d-f-5',1).entryId,'n75695');
});

test('LSJ spelling conventions preserve interrogative accents and distinct homonyms', () => {
  const fit=at('82-B-11a',646);
  assert.equal(fit.headword,'τίς');
  const article=entriesFor([],fit)[0];
  assert.equal(article.headword,'τις');
  assert.equal(sensesOf(article,fit)[0],'who? what?');
  assert.match(sensesOf(article)[0],/any one/);
  assert.equal(at('22-B-120',10).entryId,'n76022');
  assert.equal(entriesFor([],at('1-B-23',87))[0].headword,'βουκόλος');
  assert.equal(entriesFor([],at('75-B-2',187))[0].headword,'φυσιολόγος');
  assert.equal(at('68-B-223',3).entryId,'n114619');
  assert.equal(sensesOf(entriesFor([],at('31-B-84',7))[0])[0],'lamp');
  assert.match(sensesOf(entriesFor([],at('22-B-91',15))[0])[0],/away/);
  assert.match(sensesOf(entriesFor([],at('22-B-34',8))[0])[0],/absent/);
});

test('Passage-specific dictionary senses also lead on study cards, without changing free lookup', () => {
  for (const [id,i,preferred] of [['87-B-37',0,'n40558'],['87-B-43',0,'n91'],['68-B-235',12,'n85908']]) {
    const fit=at(id,i);
    const form=fit.words[i];
    const available=lookupWord(dictionary,form)?.entries || [];
    const original=available.slice();
    assert.equal(fit.entryId,preferred);
    const ranked=entriesFor(available,fit);
    assert.equal(ranked[0].entryId,preferred);
    assert.equal(ranked.length,new Set(ranked.map(e=>e.entryId)).size);
    assert.deepEqual(available,original);
    assert.deepEqual(entriesFor(available),original);
    assert.deepEqual(entriesFor(ranked,fit),ranked);
  }
  const card=readingMarkup({form:'ἄβιος'},null,formatAnalysis,logeionUrl,[],at('87-B-43',0));
  assert.match(card,/study-lemma.*wealthy.*without a living/s);
});

test('The Greek clause disambiguates homonyms, participles and interrogatives', () => {
  assert.equal(at('68-B-215',9).headword,'συμφορά');
  assert.equal(at('68-B-234',15).entryId,'n3414');
  assert.equal(at('68-B-235',12).entryId,'n85908');
  const victors=at('68-B-249',7);
  assert.match(victors.parse,/participle.*dative.*plural/);
  assert.match(contextMarkup(victors,true),/data-fit-peer="9".*ἡσσωμένοις/);
  assert.equal(at('68-B-262',26).headword,'ἕ');
  assert.match(at('68-B-262',26).parse,/dative/);
  assert.equal(at('82-B-3',857).headword,'ἐάν');
  assert.match(at('82-B-11a',646).parse,/interrogative/);
  assert.match(at('87-B-44',64).parse,/accusative.*plural/);
  assert.match(at('87-B-27',20).parse,/accusative.*singular/);
});

test('Syntax links, AI overrides and continuous poem positions', () => {
  const result=at('82-B-11',937);
  assert.match(contextMarkup(result,true),/AI note/);
  assert.match(contextMarkup(result,true),/data-fit-peer="938"/);
  assert.match(result.reason,/accusative θάρσος/);
  assert.deepEqual(result.group,[937,938,939]);
  // An older context file can still supply an automated link.
  const automatic={...result,reason:undefined,group:undefined,hint:{peer:938,why:'Read with θάρσος.'}};
  assert.match(contextMarkup(automatic,true),/Automated suggestion/);
  assert.match(contextMarkup(automatic,true),/data-fit-peer="938"/);
  const fit=at('22-B-5',8);
  assert.match(contextMarkup(fit,true),/AI note/);
  assert.match(contextMarkup(fit,true),/data-fit-peer="9"/);
  assert.match(fit.reason,/accusative πηλὸν.*dative πηλῶι/);
  assert.match(at('23-B-41',6).reason,/subject of the infinitives/);
  assert.equal(at('28-B-8',432).entryId,'n75512');
  assert.equal(at('28-B-8',432).reason,at('poem-b8-50',33).reason);
});

test('Shared constructions link only their own positions in the dictionary', () => {
  const fit=at('22-B-5',3);
  assert.deepEqual(fit.group,[3,4]);
  assert.deepEqual(at('22-B-5',4).group,fit.group);
  const html=contextMarkup(fit,true);
  assert.match(html,/Read together.*<strong lang="grc">αἵματι<\/strong>.*data-fit-peer="4".*μιαινόμενοι/);
  assert.doesNotMatch(html,/data-fit-peer="3"/);
  assert.doesNotMatch(contextMarkup(fit),/fit-group|data-fit-peer/);
});

test('Sentence structure distinguishes identical and closely related forms', () => {
  assert.match(at('22-B-128',4).parse,/participle.*neuter.*dative.*plural/);
  assert.match(at('14-X-2',30).parse,/genitive/);
  assert.match(at('72-X-2',0).parse,/imperative/);
  assert.match(at('72-X-2',7).parse,/indicative/);
  assert.equal(at('80-B-3',4).entryId,'n24293');
  assert.equal(at('30-B-7',235).headword,'πλέως');
  for (const id of ['90-S-4','ogl-90-4']) {
    assert.match(at(id,104).parse,/nominative.*singular/);
    assert.match(at(id,260).parse,/accusative.*interrogative/);
  }
});

test('A passage-specific headword preserves the printed form and the free lookup', () => {
  const fit=at('21-B-34',32);
  const {entries}=lookupWord(dictionary,'δοκὸς');
  assert.equal(fit.headword,'δόκος');
  assert.deepEqual(entriesFor(entries,fit).map(e=>e.headword),['δόκος','δοκός']);
  assert.deepEqual(entriesFor(entries).map(e=>e.headword),['δοκός']);
  assert.equal(at('21-B-24',0).entryId,'n75858');
});

test('Read together preserves each form’s role in a contrast', () => {
  const accuser=at('82-B-11',346);
  const blame=at('82-B-11',344);
  assert.equal(accuser.headword,blame.headword);
  assert.match(accuser.parse,/participle · middle/);
  assert.match(blame.parse,/infinitive · passive/);
  assert.deepEqual(accuser.group,[345,346]);
  assert.deepEqual(blame.group,[343,344]);
  assert.match(contextMarkup(accuser,true),/data-fit-peer="344"/);
  assert.deepEqual(at('82-B-11',442).group,[439,440,441,442,443,444]);
  assert.deepEqual(at('82-B-11',448).group,[448,449,450]);
  for (const i of [143,155,168,181,196]) {
    const negation=at('87-B-44',i);
    assert.equal(negation.headword,'οὐ');
    assert.equal(negation.parse,'negative particle');
  }
});

test('Passage readings respect lexical variants and the actual order of the Greek', () => {
  const owner=at('88-B-15',21);
  assert.equal(owner.entryId,'n80113');
  assert.match(owner.reason,/possessor/);
  assert.match(entriesFor([],owner)[0].definitions[0],/possessor/);
  assert.equal(at('31-B-112',19).entryId,'n11760');
  assert.equal(at('29-B-3',44).entryId,'n11761');
  assert.match(at('68-B-11',0).reason,/comes first.*ἰδέαι/);
  assert.match(at('68-B-11',45).parse,/dative/);
  assert.deepEqual(at('68-B-11',45).group,[43,44,45]);
  for (const i of [64,69]) assert.match(at('23-B-2',i).parse,/third person · singular/);
});

test('Vocabulary preserves distinct occurrences and can still read older cards', () => {
  const item = {form:'καὶ',printed:'καὶ',contextBefore:'',contextAfter:''};
  const cards = [item,...[9,13,9].map(index=>({...item,anchor:anchor('22-B-1',index)}))];
  const saved = [...readVocabulary(JSON.stringify(cards),logeionUrl).values()];
  assert.equal(saved.length,3);
  assert.deepEqual(saved.map(c=>c.anchor?.index),[undefined,9,13]);
});

test('The later readings have a note at each word and LSJ matches outside two proper names', () => {
  for (const {id} of read('../site/one-and-many/later.json')) {
    const {words} = data.passages[id];
    assert.ok(words.length,id);
    for (const [index,word] of words.entries()) {
      const fit = at(id,index);
      const label = [id,index,word].join(' ');
      assert.ok(fit?.reason && fit.parse && fit.headword, label);
      // Do not assign an unrelated dictionary entry to a personal or cult name.
      if (['one-isidorus 2 Θιοῦιν','one-nicomachus 4 Νικόμαχος'].includes(label)) {
        assert.match(fit.parse,/proper name/);
        assert.equal(fit.entryId,null);
        continue;
      }
      const entries = entriesFor(lookupWord(dictionary,word).entries || [],fit);
      assert.ok(entries.some(entry => fit.entryId ? entry.entryId === fit.entryId :
        entry.headword.normalize('NFC') === fit.headword), label);
    }
  }
});
