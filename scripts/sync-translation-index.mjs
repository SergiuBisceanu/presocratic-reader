import assert from 'node:assert/strict';
import {readFileSync, writeFileSync} from 'node:fs';
import {sourceDirectoryMarkup, sourceGroups} from '../site/transmission.js';
import {chapterTranslationIndex, editionForLanguage, isDictionaryGloss, isEnglishAI, isExcerpt, preferredEdition} from '../site/reader-edition.js';

const site = new URL('../site/', import.meta.url);
const data = name => JSON.parse(readFileSync(new URL('data/' + name + '.json', site), 'utf8'));
const fragments = data('corpus').fragments;
const reading = fragments.filter(f => !f.aliasOf);
const additional = data('originals').fragments;
const authors = new Map(data('catalogue').entries.map(a=>[a.dk,a]));
const register = data('transmission');
for (const f of fragments) {
  assert.equal(register.entries[f.id].aliasOf, f.aliasOf, 'Source alias mismatch for '+f.id);
}
const groups = sourceGroups(register, authors);
const sourceCount = new Set(groups.flatMap(g=>g.passages.map(p=>p.id))).size;
const directory = new URL('sources/index.html', site);
const original = readFileSync(directory, 'utf8');
const markup = sourceDirectoryMarkup(groups, register, authors, false, 'https://publication.invalid/transmission.js')
  .replaceAll('https://publication.invalid/', '/');
const updated = original
  .replace(/(<p id="source-status"[^>]*>).*?(<\/p>)/, (_, a, b) =>
    a+groups.length+' sources · '+sourceCount.toLocaleString('en-GB')+' linked passages'+b)
  .replace(/(<div id="source-directory"[^>]*>).*?(<\/div>)/s, (_, a, b) => a+markup+b);
assert.ok(updated.includes(markup), 'Missing source directory');
if (process.argv.includes('--check')) assert.ok(updated === original, 'Stale source directory');
else if (updated !== original) writeFileSync(directory, updated);
const existing = /<!-- chapter-translations -->[\s\S]*?<!-- end chapter-translations -->/g;
function index(rows) {
  const body = '<details class="chapter-translation-index"><summary>Translations</summary>' + chapterTranslationIndex(rows) + '</details>';
  return '<!-- chapter-translations -->' + body + '<!-- end chapter-translations -->';
}
for (const author of authors.values()) {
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
const first = reading.map(f => preferredEdition(f));
const human = first.filter(option => !isEnglishAI(option));
const glosses = human.filter(option => isDictionaryGloss(option.reading)).length;
const ai = reading.filter((_, i) => isEnglishAI(first[i]));
const excerpts = ai.filter(f => {
  const historical = editionForLanguage(f, 'human');
  assert.ok(!historical || isExcerpt(historical), 'Complete English hidden for ' + f.id);
  return historical;
}).length;
const multilingual = reading.filter(f => new Set(f.translations.map(o => o.language)).size > 1).length;
const review = data('historical-english-review').entries;
const count = result => number(review.filter(entry => entry.result === result).length);
function updateCount(page, name, summary) {
  const pattern = new RegExp('<span data-count="' + name + '">[^<]*</span>', 'g');
  assert.equal(page.match(pattern)?.length, 1, 'Missing or repeated coverage line for ' + name);
  return page.replace(pattern, '<span data-count="' + name + '">' + summary + '</span>');
}
const defaults = updateCount(old, 'first-reading',
  `${number(human.length)} passages open with human English, including ${number(glosses)} dictionary glosses. Of the ${number(ai.length)} that open with AI, ${number(excerpts)} also have human excerpts and ${number(ai.length - excerpts)} have only AI English.`);
const languages = updateCount(defaults, 'multilingual',
  `${number(multilingual)} passages have translations in multiple languages.`);
const page = updateCount(languages, 'english-review',
  `Of ${number(review.length)} references reviewed, ${count('complete')} have complete readings, ${count('excerpt')} have excerpts only, ${count('external edition')} link only to external editions and ${count('no verified edition')} have no verified historical English edition.`);
if (process.argv.includes('--check')) assert.equal(page === old, true, 'Stale English coverage totals');
else if (old !== page) writeFileSync(coverage, page);
