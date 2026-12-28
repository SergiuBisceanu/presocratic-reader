import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import {parseReference, matchesReference, passageReference} from '../site/reader-edition.js';
import {sourceGroups} from '../site/transmission.js';

const data = name => JSON.parse(readFileSync(new URL('../site/data/'+name+'.json',import.meta.url)));
const authors = new Map(data('catalogue').entries.map(a=>[a.dk,a]));
const register = data('transmission');
const ids = query => [...new Set(sourceGroups(register,authors,{query}).flatMap(g=>g.passages.map(p=>p.id)))].sort();
const parse = query => parseReference(query,authors.values(),a=>a.dk===22?'Ἡράκλειτος':'');

test('Reader and source directory accept citations copied from a card or book',()=>{
  const ref = {chapter:22,section:'B',number:'50'};
  for (const q of ['Heraclitus, B50','Heraclitus fr. 50','Heracleitus: fragment 50',
    'Heraclitus · DK 22 B 50','Heraclitus 22B50','DK 022 β 050','22-B-50']) {
    assert.deepEqual(parse(q),ref,q);
    assert.deepEqual(ids(q),['22-B-50'],q);
  }
  assert.deepEqual(parse('Ηρακλειτος 50'),ref);
  assert.deepEqual(ids('Heraclitus B50–52'),['22-B-50','22-B-51','22-B-52']);
  assert.deepEqual(ids('22 B50–B52'),['22-B-50','22-B-51','22-B-52']);
  assert.deepEqual(ids('Heraclitus B50 – B52'),['22-B-50','22-B-51','22-B-52']);
  assert.equal(parse('22 B50–A52'),null);
  assert.deepEqual(ids('Heraclitus 126b'),['22-B-126b']);
  assert.deepEqual(ids('Dissoi Logoi § 2'),['90-S-2']);
  assert.deepEqual(ids('Thales X1'),['11-X-1']);
  for (const q of ['Heraclitus DK 31 B 50','50','Heraclitus','Republic 338c','DK 22 X1']) {
    assert.equal(parse(q),null,q);
  }
});

test('Each numbered passage and alias is discoverable in the source directory',()=>{
  const seen=new Set(sourceGroups(register,authors).flatMap(g=>g.passages.map(p=>p.id)));
  const expected=new Set();
  for (const f of [...data('corpus').fragments,...data('originals').fragments]) {
    expected.add(f.aliasOf||f.id);
    if (f.originalEdition) continue;
    const ref=parse(f.id);
    assert.ok(matchesReference(f,ref),f.id);
    if (f.aliasOf) assert.deepEqual(ids(f.id),[f.aliasOf]);
  }
  assert.deepEqual(seen,expected);
  assert.deepEqual(ids('Empedocles B77–78'),['31-B-77']);
});

test('Supplement labels copied with or without a chapter name resolve to the same passage',()=>{
  const supplements=data('corpus').fragments.filter(f=>f.supplement);
  for (const f of supplements) {
    const label=passageReference(f);
    for (const query of [label,authors.get(f.chapter).name+' · '+label]) {
      const ref=parse(query);
      assert.deepEqual(supplements.filter(row=>matchesReference(row,ref)).map(row=>row.id),[f.id],query);
    }
  }
  assert.deepEqual(ids('Thales · X1 · Lives 1.35 · Song'),['11-X-1']);
  assert.deepEqual(ids('X39 · Anacharsis · Lives 1.103 · Athletes and the law'),['10-X-39']);
});

test('The speaker is part of a Sage reference in both search surfaces',()=>{
  const sages=data('corpus').fragments.filter(f=>f.chapter===10);
  for (const f of sages) {
    const query=f.speaker+' '+f.number,ref=parse(query);
    assert.deepEqual(sages.filter(row=>matchesReference(row,ref)).map(row=>row.id),[f.id],query);
  }
  const anacharsis=sages.filter(f=>f.speaker==='Anacharsis').map(f=>f.id).sort();
  for (const name of ['Anacharsis',...authors.get(10).contributorAliases.Anacharsis,'Αναχαρσις']) {
    assert.deepEqual(ids(name),anacharsis,name);
    assert.deepEqual(ids(name+' X39'),['10-X-39']);
  }
  assert.deepEqual(ids('Solon X1'),['10-X-1']);
  assert.deepEqual(ids('Anacharsis 39'),['10-X-39']);
  for (const q of ['Anacharsis X1','Solon X39','Chilon X10']) assert.deepEqual(ids(q),[],q);
  for (const q of ['Anacharsis DK 10 X39','Anacharsis 11-X-1','Anacharsis B39','Anaxarchus 10-X-39']) assert.equal(parse(q),null,q);
});
