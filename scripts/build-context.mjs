import {readFileSync, writeFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import {formatAnalysis} from '../site/lsj.js';
import {consensus} from './context-consensus.mjs';
import {greekPassages} from './greek-passages.mjs';

const read = file=>JSON.parse(readFileSync(file,'utf8'));
const dict = read(new URL('../site/data/lsj.json',import.meta.url));
const {passages: predictions,models} = read(process.argv[2]);
const notes = read(new URL('./greek-notes.json',import.meta.url));
const tags = [], passages = {}, source = greekPassages();
let automatic = 0, distinct = 0;
for (const [id,{words,tokens}] of Object.entries(source)) {
  assert.deepEqual(predictions[id].tokens,tokens,id);
  const [a,b] = predictions[id].predictions;
  const picks = words.map((form,i)=>{
    if (words.length < 2) return null;
    const match = consensus(form,a[i],b[i],dict,words[i-1],id);
    if (!match) return null;
    const parse = formatAnalysis(match.reading);
    if (!parse) return null;
    if (!tags.includes(parse)) tags.push(parse);
    return [match.entryId || match.headword, tags.indexOf(parse)];
  });
  passages[id] = {words,picks};
}
for (const [id,index,form,headword,parse,reason,homonym] of notes) {
  const {words,picks} = passages[id];
  assert.equal(words[index],form,id + ' ' + index);
  assert.ok(!picks[index] || picks[index].length === 2,'Duplicate note');
  if (homonym) assert.equal(dict.entries[homonym].headword.normalize('NFC'),headword);
  const entries = dict.forms[form]?.filter(x=>dict.entries[x.entryId].headword.normalize('NFC') === headword) || [];
  const key = homonym || (entries.length === 1 ? entries[0].entryId : headword);
  if (!tags.includes(parse)) tags.push(parse);
  picks[index] = [key,tags.indexOf(parse),reason];
}
for (const [id,{words,picks}] of Object.entries(passages)) {
  if (!picks.some(Boolean)) { delete passages[id]; continue; }
  picks.forEach((v,i)=>{
    if (v?.length === 2) {
      automatic++;
      const entries = dict.forms[words[i]];
      if (entries.length > 1 || entries.some(r=>r.analyses.length > 1 || r.analyses[0]?.includes('/'))) distinct++;
    }
  });
}
console.log({automatic,distinct,notes:notes.length,passages:Object.keys(passages).length});
writeFileSync(new URL('../site/data/greek-context.json',import.meta.url),JSON.stringify({models,tags,passages})+'\n');
