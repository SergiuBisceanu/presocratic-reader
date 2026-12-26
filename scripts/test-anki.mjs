import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {test} from 'node:test';
import {ankiExport, canExportAnki, downloadAnki} from '../site/anki.js';
import {contextFor} from '../site/context.js';

const card = {
  form:'ἕν', printed:'ἕν', source:{title:'Plato · Parmenides 137c'},
  anchor:{id:'one-plato-137c',index:1}, contextBefore:'Εἰ ', contextAfter:' ἐστιν, …',
  ready:true, glosses:['one'],
  fit:{index:1, words:['Εἰ','ἕν','ἐστιν'], headword:'εἷς', parse:'neuter · nominative · singular',
    reason:'The numeral opens the hypothesis.'}
};

test('Anki Basic imports two tab-separated fields, with the answer only on the back', () => {
  const {text, count} = ankiExport([card]);
  assert.equal(count,1);
  const lines = Buffer.from(text,'utf8').toString('utf8').trimEnd().split('\n');
  assert.deepEqual(lines.slice(0,4),['#separator:Tab','#html:true','#notetype:Basic','#columns:Front\tBack']);
  assert.equal(lines.length,5);
  const fields = lines[4].split('\t');
  assert.equal(fields.length,2);
  assert.match(fields[0],/Εἰ <b>ἕν<\/b> ἐστιν, …/);
  assert.match(fields[0],/Plato · Parmenides 137c · word 2/);
  assert.doesNotMatch(fields[0],/εἷς|nominative|hypothesis/);
  assert.match(fields[1],/εἷς.*nominative.*AI note.*hypothesis.*one.*LSJ.*Perseus.*CC BY-SA/);
});

test('Duplicate selections collapse while repeated Greek forms retain distinct first fields', () => {
  const second = {...card,anchor:{...card.anchor,index:2},fit:{...card.fit,index:2,words:['Εἰ','ἕν','ἕν']}};
  const {text, count} = ankiExport([card,second,card]);
  assert.equal(count,2);
  const fronts = text.trimEnd().split('\n').slice(-2).map(row=>row.split('\t')[0].replace(/<[^>]+>/g,''));
  assert.notEqual(fronts[0],fronts[1]);
  assert.deepEqual(ankiExport([card,second]),{text,count});
});

test('Only secure contextual readings export, never fallback answers or old mismatched cards', () => {
  const skip = [
    {ready:false}, {caution:true}, {uncertain:true}, {anchor:null}, {source:null},
    {form:'εἷς'}, {fit:null}, {fit:{...card.fit,caution:'Broken text'}},
    {fit:{...card.fit,reason:null,hint:{why:'Guess'}}}, {fit:{...card.fit,reason:' '}},
    ...['nominative/accusative','singular or plural','uncertain reading'].map(parse=>({fit:{...card.fit,parse}}))
  ].map(change=>({...card,...change}));
  assert.equal(skip.some(canExportAnki),false);
  assert.deepEqual(ankiExport(skip),{text:'',count:0});
  assert.equal(downloadAnki(skip),0);
  assert.equal(ankiExport([...skip,card]).count,1);
});

test('Saved HTML, media references and line breaks stay inert inside a single row', () => {
  const payload = '\t\n<img src=x>\r[sound:x] "&"';
  const {text} = ankiExport([{...card, printed:payload, contextAfter:payload, source:{title:payload},
    fit:{...card.fit,reason:payload}, glosses:[payload,'two','three','four','x'.repeat(121)]}]);
  const rows = text.trimEnd().split('\n').slice(4);
  assert.equal(rows.length,1);
  assert.equal(rows[0].split('\t').length,2);
  assert.doesNotMatch(rows[0],/<img|\[sound:|\r|four|x{121}/);
  assert.match(rows[0],/&lt;img src=x&gt;.*&quot;&amp;&quot;/);
  assert.doesNotMatch(ankiExport([{...card,glosses:[]}]).text,/LSJ/);
});

test('A real contextual note survives without a dictionary gloss', () => {
  const load = name => JSON.parse(readFileSync(new URL('../site/data/'+name+'.json',import.meta.url)));
  const data = load('greek-context'), dictionary = load('lsj');
  const id = '22-B-50', {words} = data.passages[id], index = words.indexOf('ἓν');
  const anchor = {id,index,count:words.length,before:words[index-1],after:words[index+1]};
  const form = words[index], fit = contextFor(data,anchor,form,false,dictionary);
  const {text,count} = ankiExport([{form,anchor,fit,ready:true,source:{title:'Heraclitus · B50'}}]);
  assert.equal(count,1);
  assert.ok(text.includes(fit.reason));
  assert.match(text,/εἷς/);
  assert.doesNotMatch(text,/LSJ/);
});
