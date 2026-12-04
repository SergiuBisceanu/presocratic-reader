import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {test} from 'node:test';
import {meaningResults} from '../site/meaning.js';
import {readingForOption, readerSearchFields, translationReadingMarkup, translationReadingText} from '../site/reader-edition.js';
import {readingQuotation} from '../site/reading-quotations.js';

const data = name => JSON.parse(readFileSync(new URL('../site/data/' + name + '.json', import.meta.url)));
const fragments = [...data('corpus').fragments, ...data('originals').fragments];
const byId = new Map(fragments.map(fragment => [fragment.id, fragment]));
const normalize = text => text.replace(/\s+/gu, ' ').trim();
const visible = markup => normalize(markup.replace(/<br\s*\/?>|<\/p>/g, ' ')
  .replace(/<[^>]+>/g, '').replace(/&quot;/g, '"').replace(/&#(?:39|x27);/gi, "'").replace(/&amp;/g, '&'));

test('Whole-entry quotation marks disappear without changing the translated wording', () => {
  for (const id of ['13-B-2', '22-B-12', '22-B-26', 'ogl-22-26', '23-B-13', '31-B-155',
    '31-B-157', '38-B-2', '68-B-298', '72-B-1', '84-B-2']) {
    const fragment = byId.get(id);
    const edition = fragment.translations.find(option => option.id === fragment.defaultTranslationId);
    const reading = readingForOption(fragment, edition);
    const source = reading.english;
    assert.match(source, /^[“"][\s\S]+[”"]$/u, id);
    // Prodicus repeats the outer opening mark at the start of each printed
    // paragraph. His quoted exchanges inside the narration use single quotes.
    const expected = id === '84-B-2' ? source.replace(/^"/gm, '').slice(0, -1) : source.slice(1, -1);
    assert.equal(translationReadingText(reading), expected, id);
    assert.equal(visible(translationReadingMarkup(reading, reading.englishHtml)), normalize(expected), id);
    assert.equal(readerSearchFields(fragment, edition).translation.text, expected, id);
  }
});

test('The printed Epicharmus witnesses keep their text inside the removed marks', () => {
  for (const number of [9, 10, 22, 24, 25, 26]) {
    for (const id of ['23-B-' + number, 'ogl-23-' + number]) {
      const fragment = byId.get(id);
      const option = fragment.translations.find(edition => edition.reading.witnessEnglish);
      const {text:source, html} = option.reading.witnessEnglish;
      assert.match(source, /^[“"][\s\S]+[”"]$/u, id);
      assert.equal(readerSearchFields(fragment, option)['context-translation'].text, source.slice(1, -1), id);
      assert.equal(visible(readingQuotation(html, option.id, {markup:true, witness:true})), normalize(source.slice(1, -1)), id);
    }
  }
});

test('All editions and source passages have been checked for whole-entry quotation marks', () => {
  // Only interrupted speech, separate quotations, and separately quoted terms
  // may still have matching quotation marks at the two ends of a passage.
  const internal = {
    translation: new Set(['22-B-56', '68-B-20', '80-B-10', '82-B-15', '87-B-80']),
    'context-translation': new Set(['2-B-5', 'ogl-2-5', '13-B-2', '36-B-3b', '68-B-11',
      '87-B-14', '87-B-30', '87-B-34', '87-B-55', '87-B-56', '87-B-63', '87-B-65', '87-B-69',
      '87-B-71', '87-B-100', '87-B-106a', '87-B-116', '88-B-61', '88-B-62'])
  };
  const pairs = new Map([['"', '"'], ["'", "'"], ['“', '”'], ['‘', '’'], ['„', '“'], ['‚', '‘'],
    ['«', '»'], ['»', '«'], ['‹', '›'], ['›', '‹']]);
  for (const fragment of fragments) {
    for (const option of fragment.translations) {
      for (const [kind, field] of Object.entries(readerSearchFields(fragment, option))) {
        const text = field.text.trim().replace(/[.?!·:;,…]+$/u, '').trimEnd();
        const closing = pairs.get(text[0]);
        if (!closing || !text.endsWith(closing)) continue;
        const message = 'Review the quotation boundaries in ' + fragment.id + ' / ' + option.id + ' / ' + kind;
        assert.ok(internal[kind]?.has(fragment.id), message);
        const middle = text.slice(1, -1);
        assert.ok(middle.includes(closing) && middle.includes(text[0]), message);
      }
    }
  }
});

test('Reading and search preserve internal dialogue, partial quotations and elisions', () => {
  const samples = [
    ['22-B-56', 'en-51f67db9a9917d43', '"Men," he says, "'],
    ['68-B-20', 'en-ai-reader-68-b-20', '“Of delta” and “of theta.”'],
    ['80-B-10', 'en-f-a-paley-1881-80-b-10', '“Art without practice,” Protagoras used to say, “'],
    ['82-B-15', 'en-cc9978fc0bfc4c41', '“A begging-poet flatterer,” “those who commit perjury'],
    ['87-B-80', 'en-3c6eca2498d35881', '‘Simpleton,’ said the latter, ‘'],
    ['23-B-12', 'en-e3702b12b5c8f551', '’Tis the mind']
  ];
  for (const [id, edition, quotation] of samples) {
    const fragment = byId.get(id);
    const reading = readingForOption(fragment, fragment.translations.find(option => option.id === edition));
    assert.ok(translationReadingText(reading).includes(quotation), id);
    assert.ok(visible(translationReadingMarkup(reading, reading.englishHtml)).includes(quotation), id);
  }
  const anaximenes = byId.get('13-B-2');
  const edition = anaximenes.translations.find(option => option.id === 'en-5bce6183a2a316d9');
  assert.equal(readerSearchFields(anaximenes, edition)['context-translation'].text, edition.reading.witnessEnglish.text);
  const chunks = data('meaning-index').chunks;
  const excerpt = (id, start) => {
    const hit = chunks.find(chunk => chunk.id === id && chunk.text.startsWith(start));
    assert.ok(hit, id + ' ' + start);
    return visible(meaningResults({matches:[hit]}).match(/<blockquote\b[^>]*>([\s\S]*?)<\/blockquote>/u)[1]);
  };
  assert.equal(excerpt('1-B-17a', '“I am a son'), '…“I am a son of Earth and starry Heaven.”');
  assert.match(excerpt('72-B-1', '“Erudition'), /^Erudition/u);
  assert.match(excerpt('84-B-2', '"Now when'), /^…Now when/u);
  assert.match(excerpt('84-B-2', 'Toils like these'), /happiness\.'$/u);
});
