import {readFileSync, writeFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import {formatAnalysis} from '../site/lsj.js';
import {reviewedReadings} from './review-greek.mjs';
import {comparisonTokens,greekPassages} from './greek-passages.mjs';

const read = file=>JSON.parse(readFileSync(file,'utf8'));
const dict = read(new URL('../site/data/lsj.json',import.meta.url));
// The reviewed edition has no automatic suggestions left. Rebuild directly
// from occurrence notes, preserving tag IDs and the original model provenance.
const reviewedOnly = process.argv[2]==='--notes-only';
const previous = reviewedOnly && read(new URL('../site/data/greek-context.json',import.meta.url));
const {passages: predictions,models} = previous || read(process.argv[2]);
if (!reviewedOnly) assert.ok(process.argv[3],'Supply the comparison run after the original analyses');
const comparison = !reviewedOnly && read(process.argv[3]);
if (!reviewedOnly) assert.deepEqual(comparison.models,models);
const notes = read(new URL('./greek-notes.json',import.meta.url));
const cautions = read(new URL('./greek-cautions.json',import.meta.url));
const tags = previous.tags || [], passages = {}, source = greekPassages();
// A headword identified in a passage note can be absent from the form
// index. Include its exact LSJ record without changing the form elsewhere.
const index = read(new URL('../site/data/lsj-index.json',import.meta.url));
// LSJ sometimes uses one article for two accents, or marks vowel length
// where the reader does not. Do not fold accents globally (e.g. ποτέ / πότε).
const articleFor = new Map([
  ['τίς','n104051'], ['ὅτι','n75695'], ['πῇ','n82863'], ['ἰχθύς','n51498'],
  ['ἀποθνῄσκω','n12641'], ['αὐτίκα','n17595'], ['δόξα','n28002'],
  ['σφαῖρα','n101560'], ['εὔνοια','n44552'], ['τόλμα','n104224'], ['μέχρι','n67281'],
  ['πειθώ','n80328'], ['μοῦσα','n68876'], ['Κούρητες','n59456'], ['Εὐβουλεύς','n43517'],
  ['βουκόλος','n20563'], ['φυσιολόγος','n112716'], ['Ἑστία','n42983']
]);

const supplements = {}, shards = new Map();
const indexed = new Map();
for (const [lemma,records] of Object.entries(index.headwords)) {
  for (const record of records) indexed.set(record.entryId,{...record,lemma});
}
for (const [headword,id] of articleFor) {
  const record=indexed.get(id);
  assert.ok(record,headword+' '+id);
  supplement(record.lemma);
  const entry=supplements[record.lemma].find(e=>e.entryId===id);
  assert.ok(entry,headword+' '+id);
  supplements[headword]=[entry];
}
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
  if (reviewedOnly) {
    passages[id] = {words,picks:Array(words.length).fill(null)};
    continue;
  }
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
  const supplementalId = homonym ? (dict.entries[homonym] ? undefined : homonym) : articleFor.get(headword);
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
// A damaged sequence may be worth explaining even when it cannot be parsed.
// Keep it out of the analysis table, including any guess from a tagger.
for (const [id,i,form,reason] of cautions) {
  const passage = passages[id];
  assert.equal(passage.words[i],form,id+' '+i);
  assert.equal(source[id].uncertain[i],false);
  assert.notEqual(typeof passage.picks[i]?.[2],'string');
  assert.ok(reason.trim() && !passage.cautions?.[i]);
  passage.picks[i] = null;
  (passage.cautions ??= {})[i] = reason;
}
for (const [id,{words,picks,cautions}] of Object.entries(passages)) {
  if (!cautions && !picks.some(Boolean)) { delete passages[id]; continue; }
  picks.forEach((v,i)=>{
    if (v && typeof v[2] !== 'string') {
      automatic++;
      if (v[2]) hints++;
      const entries = dict.forms[words[i]];
      if (entries.length > 1 || entries.some(r=>r.analyses.length > 1 || r.analyses[0]?.includes('/'))) distinct++;
    }
  });
}
if (reviewedOnly) {
  // A notes-only build must never drop an existing analysis or warning.
  for (const [id,old] of Object.entries(previous.passages)) {
    assert.deepEqual(passages[id]?.words,old.words,id);
    old.words.forEach((_,i)=>{
      if (old.picks[i] || old.cautions?.[i]) {
        assert.ok(passages[id].picks[i] || passages[id].cautions?.[i],id+' '+i);
      }
    });
  }
}
console.log({automatic,distinct,hints,notes:notes.length,passages:Object.keys(passages).length});
writeFileSync(new URL('../site/data/greek-context.json',import.meta.url),JSON.stringify({models,tags,passages,supplements})+'\n');
