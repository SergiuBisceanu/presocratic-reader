// Use the reader's own token boundaries. The index of a word is meaningful
// only within the exact sequence in its original-text column.
import {readFileSync} from 'node:fs';
import {pathToFileURL} from 'node:url';
import {readingWords, papyrusForm} from '../site/lsj.js';

const read = path => readFileSync(new URL('../site/' + path, import.meta.url), 'utf8');
const data = name => JSON.parse(read('data/' + name + '.json'));
export function greekPassages() {
  const passages = {};
  function add(id, text, papyrus = false) {
    const words = papyrus
      ? [...text.matchAll(/\S+/gu)].map(({0:token,index}) => ({word:papyrusForm(token), index, end:index+token.length})).filter(t=>t.word)
      : readingWords(text);
    if (!words.length) return;
    const tokens = [], positions = [];
    let last = 0;
    for (const {word,index,end} of words) {
      const gap = text.slice(last,index);
      if (/[.;··!?…]/u.test(gap)) tokens.push('.');
      else if (gap.includes(',')) tokens.push(',');
      positions.push(tokens.length);
      tokens.push(word.normalize('NFC'));
      last = end;
    }
    passages[id] = {tokens, positions, words:positions.map(i=>tokens[i])};
  }
  for (const {id,greek,aliasOf} of [...data('corpus').fragments,...data('originals').fragments]) {
    if (!aliasOf && greek) add(id,greek);
  }
  const poem = read('read/parmenides/poem/index.html');
  for (const [,id,original] of poem.matchAll(/class="poem-passage" aria-labelledby="([^"]+)">([\s\S]*?)<\/section>/g)) {
    const text = original.match(/class="poem-original" lang="grc">([\s\S]*?)<\/div>/)?.[1];
    if (text) add('poem-'+id,text.replace(/<[^>]+>/g,' '));
  }
  for (const [slug,witness] of Object.entries(data('empedocles-papyri'))) {
    for (const section of witness.sections) {
      for (const line of section.lines) add(slug+'-'+section.id+'-'+line.n,line.grc,true);
    }
  }
  return passages;
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href)
  process.stdout.write(JSON.stringify(greekPassages()));
