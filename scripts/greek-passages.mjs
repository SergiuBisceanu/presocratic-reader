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
    const tokens = [], positions = [], uncertain = [];
    let supplied = 0;
    const scan = text => {
      for (const ch of text) {
        if ('[⟨〈〈'.includes(ch)) supplied++;
        if (']⟩〉〉'.includes(ch)) supplied = Math.max(0,supplied-1);
      }
    };
    let last = 0;
    for (const {word,index,end} of words) {
      const gap = text.slice(last,index);
      scan(gap);
      const printed = text.slice(index,end);
      uncertain.push(supplied>0 || /[\[\]〈〉⟨⟩〈〉⸌⸍()\u0323]/u.test(printed));
      scan(printed);
      if (/[.;··!?…]/u.test(gap)) tokens.push('.');
      else if (gap.includes(',')) tokens.push(',');
      positions.push(tokens.length);
      tokens.push(word.normalize('NFC'));
      last = end;
    }
    passages[id] = {tokens, positions, uncertain, words:positions.map(i=>tokens[i])};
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
// A second, offline pass tests how sensitive the parsers are to spelling.
// Keep exactly one token per word. Never replace the text shown or looked up.
export function comparisonTokens({tokens,positions,uncertain}) {
  const expanded = {
    'δ’':'δέ','γ’':'γε','ἀλλ’':'ἀλλά','οὐδ’':'οὐδέ','μηδ’':'μηδέ',
    'ἀπ’':'ἀπό','ἀφ’':'ἀπό','κατ’':'κατά','καθ’':'κατά',
    'ἐπ’':'ἐπί','ὑπ’':'ὑπό','ὑφ’':'ὑπό','μετ’':'μετά','παρ’':'παρά'
  };
  const copy=tokens.slice();
  for (const [i,pos] of positions.entries()) {
    if (uncertain[i]) continue;
    const form=tokens[pos].replace(/[᾽᾿ʼ']/gu,'’');
    const beforeVowel=/^[αεηιουω]/u.test((tokens[pos+1]||'').normalize('NFD').toLowerCase());
    const canonical=beforeVowel && expanded[form] || form;
    // Exclude ambiguous bare -αι and -οι.
    const subscript=({'τῶι':'τῷ','τῆι':'τῇ'})[canonical] || canonical;
    copy[pos]=subscript.normalize('NFD').replace(/\u0300/gu,'\u0301').normalize('NFC');
  }
  return copy;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const passages=greekPassages();
  if (process.argv.includes('--compare')) {
    for (const passage of Object.values(passages)) passage.tokens=comparisonTokens(passage);
  }
  process.stdout.write(JSON.stringify(passages));
}
