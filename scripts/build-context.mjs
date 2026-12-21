import {readFileSync, writeFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import {formatAnalysis} from '../site/lsj.js';
import {reviewedReadings} from './review-greek.mjs';
import {comparisonTokens,greekPassages} from './greek-passages.mjs';

const read = file=>JSON.parse(readFileSync(file,'utf8'));
const dict = read(new URL('../site/data/lsj.json',import.meta.url));
const {passages: predictions,models} = read(process.argv[2]);
assert.ok(process.argv[3],'Supply the comparison run after the original analyses');
const comparison = read(process.argv[3]);
assert.deepEqual(comparison.models,models);
const notes = read(new URL('./greek-notes.json',import.meta.url));
const tags = [], passages = {}, source = greekPassages();
// A headword identified in a passage note can be absent from the form
// index. Include its exact LSJ record without changing the form elsewhere.
const index = read(new URL('../site/data/lsj-index.json',import.meta.url));
const supplements = {}, shards = new Map();
function supplement(headword) {
  if (Object.hasOwn(supplements,headword)) return;
  const records = index.headwords[headword];
  if (!records?.length) return;
  supplements[headword] = records.map(({entryId,shard})=>{
    if (!shards.has(shard)) shards.set(shard,read(new URL('../site/data/'+index.shards[shard],import.meta.url)).entries);
    const entry = shards.get(shard)[entryId];
    assert.equal(entry.headword.normalize('NFC'),headword);
    return {...entry,entryId};
  }).filter(entry=>entry.entryKind!=='source-fragment');
}
let automatic = 0, distinct = 0, hints = 0;
assert.equal(models.length,3,'Run check-greek.py to include the third analysis');
for (const [id,{words,tokens}] of Object.entries(source)) {
  assert.deepEqual(predictions[id].tokens,tokens,id);
  assert.deepEqual(predictions[id].positions,source[id].positions,id);
  const predictionsHere = predictions[id].predictions;
  assert.equal(predictionsHere.length,3);
  assert.ok(predictionsHere.every(sequence=>sequence.length===words.length));
  const check=comparison.passages[id];
  assert.deepEqual(check.tokens,comparisonTokens(source[id]),id);
  assert.deepEqual(check.positions,source[id].positions,id);
  assert.equal(check.predictions.length,3);
  assert.ok(check.predictions.every(sequence=>sequence.length===words.length));
  const picks = reviewedReadings(id,source[id],predictionsHere,check.predictions,dict).map(match=>{
    if (!match) return null;
    const parse = match.parse || formatAnalysis(match.reading);
    if (!parse) return null;
    if (!tags.includes(parse)) tags.push(parse);
    const pick = [match.entryId || match.headword, tags.indexOf(parse)];
    if (match.hint) pick.push(match.hint);
    return pick;
  });
  passages[id] = {words,picks};
}
for (const [id,index,form,headword,parse,reason,homonym] of notes) {
  const {words,picks} = passages[id];
  assert.equal(words[index],form,id + ' ' + index);
  assert.notEqual(typeof picks[index]?.[2], 'string', 'Duplicate note');
  const supplementalId = homonym && !dict.entries[homonym] ? homonym : undefined;
  const entries = dict.forms[form]?.filter(x=>dict.entries[x.entryId].headword.normalize('NFC') === headword) || [];
  if (supplementalId || (!entries.length && !homonym)) supplement(headword);
  if (homonym) {
    const entry = dict.entries[homonym] || supplements[headword]?.find(e=>e.entryId===homonym);
    assert.equal(entry?.headword.normalize('NFC'),headword,id+' '+index+' '+homonym);
  }
  // Keep the lemma readable by clients without the supplemental homonym field.
  const key = homonym || (entries.length === 1 ? entries[0].entryId : headword);
  if (!tags.includes(parse)) tags.push(parse);
  picks[index] = supplementalId ? [headword,tags.indexOf(parse),reason,supplementalId] : [key,tags.indexOf(parse),reason];
}
for (const [id,{words,picks}] of Object.entries(passages)) {
  if (!picks.some(Boolean)) { delete passages[id]; continue; }
  picks.forEach((v,i)=>{
    if (v && typeof v[2] !== 'string') {
      automatic++;
      if (v[2]) hints++;
      const entries = dict.forms[words[i]];
      if (entries.length > 1 || entries.some(r=>r.analyses.length > 1 || r.analyses[0]?.includes('/'))) distinct++;
    }
  });
}
console.log({automatic,distinct,hints,notes:notes.length,passages:Object.keys(passages).length});
writeFileSync(new URL('../site/data/greek-context.json',import.meta.url),JSON.stringify({models,tags,passages,supplements})+'\n');
