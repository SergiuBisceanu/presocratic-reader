import assert from 'node:assert/strict';
import {readFileSync, writeFileSync} from 'node:fs';
import {chapterTranslationIndex, isEnglishAI, preferredEdition} from '../site/reader-edition.js';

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

// Count the same distinct passages and first choices a visitor actually sees.
// A publication can cover just a line. Counting every credit would overstate coverage.
const coverage = new URL('coverage/index.html', site);
const old = readFileSync(coverage, 'utf8');
const number = n => n.toLocaleString('en-US');
const ai = reading.filter(f => isEnglishAI(preferredEdition(f))).length;
const review = data('historical-english-review').entries;
const count = result => number(review.filter(entry => entry.result === result).length);
function updateCount(page, name, summary) {
  const pattern = new RegExp('<span data-count="' + name + '">[^<]*</span>', 'g');
  assert.equal(page.match(pattern)?.length, 1, 'Missing or repeated coverage line for ' + name);
  return page.replace(pattern, '<span data-count="' + name + '">' + summary + '</span>');
}
const defaults = updateCount(old, 'first-reading',
  `${number(reading.length - ai)} passages open with a human English translation and ${number(ai)} with AI.`);
const page = updateCount(defaults, 'english-review',
  `Of ${number(review.length)} references reviewed, ${count('complete')} have complete readings, ${count('excerpt')} have excerpts only, ${count('external edition')} link only to external editions and ${count('no verified edition')} have no verified historical English edition.`);
if (process.argv.includes('--check')) assert.equal(page === old, true, 'Stale English coverage totals');
else if (old !== page) writeFileSync(coverage, page);
