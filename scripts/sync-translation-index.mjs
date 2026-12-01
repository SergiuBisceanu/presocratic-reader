import assert from 'node:assert/strict';
import {readFileSync, writeFileSync} from 'node:fs';
import {chapterTranslationIndex} from '../site/reader-edition.js';

const site = new URL('../site/', import.meta.url);
const data = name => JSON.parse(readFileSync(new URL('data/' + name + '.json', site), 'utf8'));
const reading = data('corpus').fragments.filter(f => !f.aliasOf);
const additional = data('originals').fragments;
const existing = /<!-- chapter-translations -->[\s\S]*?<!-- end chapter-translations -->/g;
function index(rows) {
  const body = '<details class="chapter-translation-index"><summary>Translations</summary>' + chapterTranslationIndex(rows) + '</details>';
  return '<!-- chapter-translations -->' + body + '<!-- end chapter-translations -->';
}
for (const author of data('catalogue').entries) {
  const main = reading.filter(f => f.chapter === author.dk);
  const sources = additional.filter(f => f.chapter === author.dk);
  if (!main.length && !sources.length) continue;
  const file = new URL('read/' + author.slug + '/index.html', site);
  const old = readFileSync(file, 'utf8');
  let page = old.replace(existing, '');
  const tip = '<p class="dictionary-tip">';
  assert.ok(page.includes(tip), author.slug);
  if (main.length) page = page.replace(tip, () => index(main) + tip);
  if (sources.length) {
    const lead = /(<details class="original-edition-sources"><summary>[^<]+<\/summary><p>[^<]+<\/p>)/;
    assert.ok(lead.test(page), author.slug);
    page = page.replace(lead, match => match + index(sources));
  }
  if (process.argv.includes('--check')) assert.equal(page === old, true, 'Stale translation index for ' + author.slug);
  else if (old !== page) writeFileSync(file, page);
}
