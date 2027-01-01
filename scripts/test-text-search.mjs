import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {locate,searchText,wording,matchRange,excerpt} from '../site/text-search.js';
import {createResearchIndex,searchResearch} from '../site/research-core.js';
import {concordanceLink} from '../site/lsj.js';
import {editorialMask} from '../site/context.js';

test('Whole words outrank partial hits without losing literal offset or accent marks',()=>{
  assert.deepEqual(locate('firent fire','fire'),{at:7,whole:true});
  assert.equal(locate('firent','fire').whole,false);
  assert.equal(locate('πυροσ','πυρ').whole,false);
  assert.equal(locate('λόγος',''),null);
  for (const [source,query,printed] of [
    ['firent, then fire.','Fire','fire'],
    ['Große Straße','strasse','Straße'],
    ['τοῦ δὲ\n   λόγου','δε λογου','δὲ\n   λόγου'],
    ['ἢ δικα[ιοσ]ύνη','δικαιοσυνη','δικα[ιοσ]ύνη'],
    ['α\u0301, ἀλλ’ οὔ','α','α\u0301'],
    ['α\u0301, ἀλλ’ οὔ',"ἀλλ'","ἀλλ’"]
  ]){
    const range=matchRange(source,query);
    assert.equal(source.slice(...range),printed);
    assert.equal(searchText(printed),searchText(query));
  }
  for(const s of ['"fire"','“fire”','«fire»'])assert.deepEqual(wording(s),{q:'fire',exact:true});
  assert.equal(wording('fire').exact,false);
  const clipped=excerpt('word '.repeat(60)+'λόγος '+'last '.repeat(100),'λογος');
  assert.match(clipped,/^…word .*λόγος .*last…$/u);
});

const data=name=>JSON.parse(readFileSync(new URL('../site/data/'+name+'.json',import.meta.url)));
const dictionary=data('lsj'),contexts=data('greek-context'),authors=data('catalogue').entries;
const fragments=data('corpus').fragments.filter(f=>!f.aliasOf);
const contextual=createResearchIndex(fragments,dictionary,authors,contexts);
const find=(query,chapter,grammar={})=>searchResearch(contextual,{query,chapter,grammar,limit:100});

test('Contextual concordance keeps interrogative and indefinite uses of one LSJ article apart',()=>{
  const question=find('τίς',82),indefinite=find('τις',82);
  assert.ok(question.totalOccurrences>0&&indefinite.totalOccurrences>0);
  const positions=new Set();
  for(const [result,lemma] of [[question,'τίς'],[indefinite,'τις']])for(const hit of result.results){
    for(const word of hit.matches){
      assert.deepEqual(word.lemmas,[lemma]);
      assert.equal(word.parse.includes('interrogative'),lemma==='τίς');
      assert.ok(word.reason);
      const key=hit.id+'#'+word.position;
      assert.ok(!positions.has(key));positions.add(key);
    }
  }
  const link=new URL(concordanceLink('τίς','https://example.test/reader/lsj.js',true));
  assert.equal(link.searchParams.get('context'),'1');
  assert.equal(link.searchParams.get('q'),'τίς');
});

test('Contextual concordance resolves inflected spellings before ignoring diacritics',()=>{
  const lemmas=query=>find(query,22).queryCandidates.map(l=>l.lemma);
  for(const form of ['ἕν','ἓν','ἝΝ']){
    assert.deepEqual(lemmas(form),['εἷς']);
    assert.ok(find(form,22).results.some(hit=>hit.id==='22-B-50'));
  }
  assert.deepEqual(lemmas('ἐν'),['ἐν']);
  assert.deepEqual(new Set(lemmas('εν')),new Set(['εἷς','ἐν']));
  assert.deepEqual(lemmas('τίνος'),['τίς']);
  assert.deepEqual(lemmas('τινος'),['τις']);
});

test('Context filters distinguish a plural verb from a dative participle and link individual occurrences',()=>{
  assert.ok(find('ἔχω',44,{number:'pl',mood:'ind'}).results.some(h=>h.id==='44-B-4'));
  const empedocles=find('παμφανόωντι',31,{case:'dat',mood:'part'});
  assert.ok(empedocles.results.some(h=>h.id==='31-B-98'));
  assert.ok(!find('παμφανόωντι',31,{number:'pl'}).results.some(h=>h.id==='31-B-98'));
  const words=find('λόγος',22).results.find(h=>h.id==='22-B-1').matches;
  assert.equal(words[0].position,3);
  assert.ok(words[1].position>words[0].position);
  assert.notEqual(words[0].reason,words[1].reason);
  const surface=searchResearch(contextual,{query:'ἔχοντι',mode:'surface',chapter:44});
  assert.ok(surface.results.some(h=>h.id==='44-B-4'));
});

test('Every concordance note belongs to its printed word and excludes disputed and supplied text',()=>{
  let count=0;
  for(const {text,id,tokens} of contextual.passages){
    const mask=editorialMask(text,tokens.map(t=>({index:t.start,end:t.end})));
    const passage=contexts.passages[id];
    for(const [i,t] of tokens.entries()){
      const pick=passage?.picks[i];
      if(mask[i]||!pick||passage.cautions?.[i]||contexts.tags[pick[1]].includes('uncertain reading')){
        assert.equal(t.candidates.length,0);continue;
      }
      assert.equal(t.candidates.length,1,id+' '+i);
      assert.equal(t.form.normalize('NFC'),passage.words[i]);
      assert.equal(t.candidates[0].reason,pick[2]);
      assert.equal(t.candidates[0].parse,contexts.tags[pick[1]]);
      count++;
    }
  }
  assert.equal(count,contextual.stats.matchedTokenCount);
  assert.ok(count>40000);
  const single=fragments.filter(f=>f.id==='22-B-1');
  const stale=createResearchIndex(single,dictionary,authors,{...contexts,passages:{'22-B-1':{...contexts.passages['22-B-1'],words:['λόγος']}}});
  assert.equal(stale.stats.matchedTokenCount,0);
});
