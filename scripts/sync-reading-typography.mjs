import assert from 'node:assert/strict';
import {readFileSync, writeFileSync} from 'node:fs';
import {readingForOption, translationReadingMarkup} from '../site/reader-edition.js';

// Keep the checked-in, JavaScript-free edition in step with the interactive reader.
// The only part replaced is the passage text before its credit and scope notes.
const site = new URL('../site/', import.meta.url);
const data = name => JSON.parse(readFileSync(new URL('data/' + name + '.json', site), 'utf8'));
const passages = new Map([...data('corpus').fragments, ...data('originals').fragments]
  .filter(f => !f.aliasOf).map(f => [f.id, f]));
const chapters = new Set([...passages.values()].map(f => f.chapter));
const write = process.argv.includes('--write');
const seen = new Set();
let changed = 0;
let total = 0;

function sourceMarkup(reading) {
  const fallback = reading.fallbackTranslation;
  const text = reading.english || fallback?.text || '';
  const escaped = text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
  let html = (reading.english ? reading.englishHtml : fallback?.html) || '<p>' + escaped + '</p>';
  // Edition transcripts currently contain only attribute-free inline type,
  // paragraphs and verse breaks. Fail closed if a new edition introduces markup.
  if (html.replace(/<\/?(?:p|br|i|em|b|strong|sup|sub)\s*\/?>/gi, '').includes('<')) {
    throw new Error('Review translation markup for ' + reading.id + ' / ' + reading.selectedTranslationId);
  }
  if (reading.english && reading.sourceId === 'forage') {
    html = html.replace(/(<p>)\s*\/\s*/g, '$1').replace(/\s+\/\s*/g, '<br>');
  }
  return textEncoding(html.replace(/<br\s*\/?>/gi, '<br>'));
}

function textEncoding(html) {
  // Browsers serialize these characters literally in text nodes.
  return html.replace(/&#(?:39|x27);|&apos;/gi, "'").replaceAll('&quot;', '"');
}

function syncCard(card, id) {
  const fragment = passages.get(id);
  if (!fragment) return card;
  assert.ok(!seen.has(id), 'Duplicate card ' + id);
  seen.add(id);
  const editions = new Map(fragment.translations.map(option => [option.id, option]));
  let selected = fragment.defaultTranslationId;
  const next = /<details class="fragment-notes alternate-reading" data-static-option="([^"]+)"|(<div class="translation-text" lang="[^"]+">)([\s\S]*?)(?=<span class="source-label")/g;
  const result = card.replace(next, (match, alternate, opening, displayed) => {
    if (alternate) {
      selected = alternate;
      return match;
    }
    const option = editions.get(selected);
    assert.ok(option, 'Unknown or duplicate edition ' + id + ' / ' + selected);
    editions.delete(selected);
    const reading = readingForOption(fragment, option);
    const html = translationReadingMarkup(reading, sourceMarkup(reading));
    total++;
    if (textEncoding(displayed) === textEncoding(html)) return match;
    changed++;
    return opening + html;
  });
  assert.equal(editions.size, 0, 'Missing static editions in ' + id);
  return result;
}

for (const author of data('catalogue').entries) {
  const page = new URL('read/' + author.slug + '/index.html', site);
  if (!chapters.has(author.dk)) continue;
  const before = readFileSync(page, 'utf8');
  const after = before.replace(/<article\b[^>]*\sid="([^"]+)"[^>]*>[\s\S]*?<\/article>/g, syncCard);
  if (write && before !== after) writeFileSync(page, after);
}
assert.equal(seen.size, passages.size, 'Missing static reading cards');
console.log(`${total} edition layouts checked, ${changed} ${write ? 'updated' : 'out of date'}.`);
if (!write && changed) throw new Error('Run node scripts/sync-reading-typography.mjs --write');
