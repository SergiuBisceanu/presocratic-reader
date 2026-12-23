import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import {parseReference, matchesReference} from '../site/reader-edition.js';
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
