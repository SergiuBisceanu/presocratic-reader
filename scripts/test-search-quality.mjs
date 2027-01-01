import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import {createResearchIndex, grammarOptions, repeatedPhrases, searchResearch, suggestLemmas, tokenizeGreek} from '../site/research-core.js';
import {catalogueUrl, greekPassageCounts, occurrenceLinks, researchExcerpt} from '../site/research.js';
import {meaningCredit, usableMeaningQuery} from '../site/meaning-core.js';
import {greekSearchLink, meaningLink, meaningResults} from '../site/meaning.js';

const site = new URL('../site/', import.meta.url);
const read = file => readFileSync(new URL(file,site),'utf8');
const data = name => JSON.parse(read('data/'+name+'.json'));
const passages = data('corpus').fragments.filter(f=>!f.aliasOf && !f.originalEdition);
const authors = data('catalogue').entries;
const index = createResearchIndex(passages,data('lsj'),authors);
const base='https://reader.example/presocratic-reader/';

test('Greek input in English search offers a local concordance link and avoids the model',()=>{
  assert.equal(usableMeaningQuery('λόγος'),false);
  assert.equal(usableMeaningQuery('12345'),false);
  assert.ok(usableMeaningQuery('the nature of λόγος'));
  assert.equal(greekSearchLink('the nature of λόγος',base),'');
  const word=new URL(greekSearchLink('δικα[ιοσ]ύνη.',base+'meaning.js'));
  assert.equal(word.pathname,'/presocratic-reader/concordance/');
  assert.equal(word.searchParams.get('q'),'δικαιοσύνη');
  assert.equal(word.searchParams.has('mode'),false);
  const phrase=new URL(greekSearchLink('καὶ τὸ δίκαιον',base));
  assert.equal(phrase.searchParams.get('mode'),'phrase');
  assert.equal(phrase.searchParams.get('q'),'καὶ τὸ δίκαιον');
  assert.equal(greekSearchLink('καὶ […] δίκαιον',base),base+'concordance/');
});

test('Antiphon B44 is found by restored spelling, accented or unaccented, with intact printed offsets',()=>{
  for(const query of ['δικαιοσύνη','δικα[ιοσ]ύνη','δικα[ιοσ]ύνη,','δικαιοσυνη'.toUpperCase()]){
    for(const mode of ['surface','lemma','phrase']){
      const found=searchResearch(index,{query,mode,chapter:87});
      assert.equal(found.error,'');
      const hit=found.results.find(p=>p.id==='87-B-44');
      assert.ok(hit,mode+' '+query);
      assert.match(researchExcerpt(hit.text,hit.matches),/<mark>δικα\[ιοσ\]ύνη<\/mark>/u);
    }
  }
});

test('word and phrase searches preserve restorations and stop at omissions or changes of language',()=>{
  const rows=['καὶ τὸ δίκαιον','καὶ [τὸ] δί[και]ον','καὶ τὸ […] δίκαιον','καὶ τὸ. δίκαιον','καὶ τὸ Latin δίκαιον'];
  const example=createResearchIndex(rows.map((greek,i)=>({greek,id:'x'+i,chapter:i+1})),{forms:{},entries:{}});
  const result=searchResearch(example,{mode:'phrase',query:'και το δικαιον'});
  assert.deepEqual(result.results.map(r=>r.id),['x0','x1']);
  const groups=repeatedPhrases(example,{query:'τὸ δί[και]ον'}).results;
  assert.equal(groups.length,1);
  assert.deepEqual(groups[0].examples,['x0','x1']);
  assert.equal(tokenizeGreek('ἀ[…]πων').length,0);
  assert.ok(searchResearch(example,{mode:'phrase',query:'τὸ abc δίκαιον'}).error);
  for(const query of ['καὶ […] τὸ','τὸ. δίκαιον']){
    assert.ok(searchResearch(example,{mode:'phrase',query}).error);
    assert.ok(repeatedPhrases(example,{query}).error);
  }
});

test('Exact inflections take precedence over unrelated accent-insensitive headwords',()=>{
  const search=query=>searchResearch(index,{query,chapter:22});
  const lemmas=query=>search(query).queryCandidates.map(l=>l.lemma);
  for(const query of ['ἕν','ἓν','ἝΝ','ἕν'.normalize('NFD')]){
    assert.ok(lemmas(query).includes('εἷς'));
    assert.ok(!lemmas(query).includes('ἐν'));
    assert.ok(search(query).results.some(hit=>hit.id==='22-B-50'&&hit.matches.some(m=>m.form==='ἓν')));
  }
  assert.deepEqual(lemmas('ἐν'),['ἐν']);
  assert.deepEqual(lemmas('τὰ'),['ὁ']);
  assert.deepEqual(lemmas('εἰσι'),['εἰμί']);
  assert.ok(lemmas('εν').includes('εἷς')&&lemmas('εν').includes('ἐν'));
});

test('Each repeated word and phrase opens its own position in the original text',()=>{
  for (const [mode,query] of [['lemma','λόγος'],['surface','καί'],['phrase','καὶ τὸ']]) {
    const hits=searchResearch(index,{mode,query,chapter:82}).results.filter(hit=>hit.occurrences>1);
    assert.ok(hits.length,mode);
    for (const hit of hits) {
      const links=[...occurrenceLinks(hit,base+'research.js').matchAll(/href="([^"]+)"[^>]*>.*?<mark>(.*?)<\/mark>/gsu)];
      assert.equal(links.length,hit.matches.length);
      for (const [i,[,url,text]] of links.entries()) {
        const href=new URL(url.replaceAll('&amp;','&')), match=hit.matches[i];
        assert.equal(href.pathname, '/presocratic-reader/read/gorgias/');
        assert.equal(href.hash,'#'+hit.id);
        assert.equal(href.searchParams.get('show'),'original');
        assert.equal(href.searchParams.get('word'),[match.position,match.last].filter(Boolean).join('-'));
        assert.equal(href.searchParams.get('match'),match.first||match.form);
        assert.equal(href.searchParams.has('translation'),false);
        assert.equal(text,hit.text.slice(match.start,match.end));
      }
    }
  }
});

test('homographs offer a single spelling and preserve all LSJ article IDs',()=>{
  const hit=searchResearch(index,{query:'πᾶν'});
  assert.deepEqual(hit.queryCandidates.map(c=>c.lemma),['πᾶς']);
  assert.equal(hit.queryCandidates[0].occurrences,hit.totalOccurrences);
  assert.equal(hit.queryCandidates[0].passages,hit.totalPassages);
  const match=hit.results.flatMap(r=>r.matches).find(m=>m.entryIds.length>1);
  assert.deepEqual(match.lemmas,['πᾶς']);
  for(const lemmaId of match.entryIds){
    assert.equal(searchResearch(index,{query:'πᾶς',lemmaId}).totalOccurrences,hit.totalOccurrences);
  }
  const suggested=suggestLemmas(index,'λεγω');
  assert.equal(suggested.filter(c=>c.lemma==='λέγω').length,1);
  assert.deepEqual(searchResearch(index,{query:'λόγου'}).queryCandidates.map(c=>c.lemma).sort(),['λόγος','λογόω'].sort());
  const spellings=new Map();
  for(const {lemma,occurrences,passageIds} of index.lemmas.values()){
    const counts={occurrences,passageIds};
    if(spellings.has(lemma))assert.deepEqual(counts,spellings.get(lemma),lemma);
    spellings.set(lemma,counts);
  }
});

test('concordance counts agree with the available passages and every grammatical filter is selectable',()=>{
  const counts=greekPassageCounts(passages);
  assert.equal(counts.get(''),index.stats.greekPassages);
  for(const [chapter,count] of counts){
    if(chapter)assert.equal(count,index.passages.filter(p=>p.chapter===Number(chapter)&&p.tokens.length).length);
  }
  const page=read('concordance/index.html');
  for(const [key,allowed] of Object.entries(grammarOptions)){
    const select=page.split('id="research-'+key+'">')[1].split('</select>')[0];
    assert.deepEqual([...select.matchAll(/<option value="([^"]+)"/g)].map(m=>m[1]),allowed);
  }
  const futurePerfect=searchResearch(index,{grammar:{tense:'futperf'}});
  assert.ok(futurePerfect.totalOccurrences>0);
  for(const hit of futurePerfect.results)for(const m of hit.matches)assert.ok(m.analyses.every(a=>a.includes('futperf')));
  assert.equal(catalogueUrl(base+'research.js'),base+'catalogue/');
});

test('every indexed paraphrase and its longer context reproduce one English edition, its scope and its link',()=>{
  const options=new Map(passages.flatMap(p=>p.translations.filter(o=>o.language==='en').map(o=>[p.id+'/'+o.id,o])));
  const seen=new Set(), slugs=new Map(authors.map(a=>[Number(a.dk),a.slug]));
  for(const chunk of data('meaning-index').chunks){
    const key=chunk.id+'/'+chunk.translationId,edition=options.get(key);
    assert.ok(edition,key);
    const {reading}=edition;
    for(const part of [chunk,chunk.context].filter(Boolean)){
      assert.equal(reading.english.slice(part.start,part.end),part.text,key);
    }
    if(chunk.context)assert.ok(chunk.context.start<=chunk.start&&chunk.end<=chunk.context.end,key);
    assert.equal(chunk.sourceTextLength,reading.english.length,key);
    assert.equal(chunk.credit,meaningCredit(edition),key);
    if(seen.has(key))continue;
    seen.add(key);
    const link=new URL(meaningLink(chunk,base+'meaning.js'));
    assert.equal(link.href.split('?')[0],base+'read/'+slugs.get(chunk.chapter)+'/',key);
    assert.equal(link.searchParams.get('translation'),edition.id,key);
    assert.equal(link.hash,'#'+chunk.id,key);
    const markup=meaningResults({matches:[chunk]});
    if(reading.partialTranslation)assert.match(markup,/ · (Excerpt|Word only) · /u,key);
    if(reading.translationKind==='ai')assert.match(markup,/AI translation/u,key);
    if(reading.translationForm?.startsWith('lexical'))assert.match(markup,/ · (Lexical gloss|Word only) · /u,key);
  }
  assert.equal(seen.size,options.size);
});
