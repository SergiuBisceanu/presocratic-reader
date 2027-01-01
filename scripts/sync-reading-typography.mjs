import assert from 'node:assert/strict';
import {readFileSync, writeFileSync} from 'node:fs';
import {intermediaryTranslation, isScopeDetail, readingForOption, translationReadingMarkup} from '../site/reader-edition.js';
import {readingQuotation} from '../site/reading-quotations.js';
import {transmissionMarkup} from '../site/transmission.js';

// Keep the checked-in, JavaScript-free edition in step with the interactive reader.
// Refresh translated passages and full printed translations inside their own credit boundaries.
const site = new URL('../site/', import.meta.url);
const data = name => JSON.parse(readFileSync(new URL('data/' + name + '.json', site), 'utf8'));
const passages = new Map([...data('corpus').fragments, ...data('originals').fragments]
  .filter(f => !f.aliasOf).map(f => [f.id, f]));
const chapters = new Set([...passages.values()].map(f => f.chapter));
const sources = data('transmission').entries;
const base = new URL('https://publication.invalid/');
const write = process.argv.includes('--write');
const seen = new Set();
let changed = 0;
let total = 0;
let witnesses = 0;

function transcriptMarkup(markup, text, label) {
  const escaped = text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
  const html = markup || '<p>' + escaped + '</p>';
  // Edition transcripts currently contain only attribute-free inline type,
  // paragraphs and verse breaks. Fail closed if a new edition introduces markup.
  if (html.replace(/<\/?(?:p|br|i|em|b|strong|sup|sub)\s*\/?>/gi, '').includes('<')) {
    throw new Error('Review translation markup for ' + label);
  }
  return textEncoding(html.replace(/<br\s*\/?>/gi, '<br>'));
}

function sourceMarkup(reading) {
  const fallback = reading.fallbackTranslation;
  const html = transcriptMarkup(reading.english ? reading.englishHtml : fallback?.html,
    reading.english || fallback?.text || '', reading.id + ' / ' + reading.selectedTranslationId);
  if (reading.english && reading.sourceId === 'forage') {
    return html.replace(/(<p>)\s*\/\s*/g, '$1').replace(/\s+\/\s*/g, '<br>');
  }
  return html;
}

function textEncoding(html) {
  // Compare equivalent serializations of quotes and nonbreaking spaces.
  return html.replace(/&#(?:39|x27);|&apos;/gi, "'").replaceAll('&quot;', '"').replaceAll('\u00a0', '&nbsp;');
}

function syncBlock(unit, pattern, expected, label) {
  assert.ok(pattern.test(unit), 'Missing static text for ' + label);
  return unit.replace(pattern, (match, opening, displayed) => {
    if (textEncoding(displayed) === expected) return match;
    changed++;
    return opening + expected;
  });
}

// Keep qualifications visible next to the selected translation even when
// the same wording also occurs inside a collapsed source panel.
function syncScopeNote(unit, note, label) {
  // An older export could include both an introductory and a trailing copy.
  let retained = false;
  unit = unit.replace(/<p class="edition-scope-note"[^>]*>[\s\S]*?<\/p>/g, paragraph => {
    if (note && !retained) {
      retained = true;
      return paragraph;
    }
    changed++;
    return '';
  });
  unit = unit.replace(/<p><strong>Translation scope:<\/strong> ([^<]+)<\/p>/g, (paragraph, text) => {
    if (isScopeDetail(text) && textEncoding(text) !== note) return paragraph;
    changed++;
    return '';
  });
  if (!note) return unit;
  const expected = textEncoding(note.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;'));
  const existing = /(<p class="edition-scope-note"[^>]*>)([\s\S]*?)(?=<\/p>)/;
  if (existing.test(unit)) return syncBlock(unit, existing, expected, label + ' scope note');
  const credit = /<span class="source-label"[^>]*>[^<]*<\/span>/;
  assert.ok(credit.test(unit), 'Missing translation credit for ' + label);
  changed++;
  return unit.replace(credit, match => match + '<p class="edition-scope-note" lang="en">' + expected + '</p>');
}

function syncCard(card, id) {
  const fragment = passages.get(id);
  if (!fragment) return card;
  assert.ok(!seen.has(id), 'Duplicate card ' + id);
  seen.add(id);
  // Keep the witness comparison and its citations available without JavaScript.
  const entry = sources[id];
  if (entry?.comparison || card.includes('class="witness-comparison"')) {
    const panel = /(<details class="transmission" data-transmission-id="([^"]+)" data-transmission-option="([^"]+)"><summary>Ancient sources<\/summary><div class="transmission-content">)([\s\S]*?)(?=<\/div>\s*<\/details>)/;
    assert.ok(panel.test(card), 'Missing ancient sources in ' + id);
    card = card.replace(panel, (match, opening, passage, edition, displayed) => {
      assert.equal(passage, id);
      assert.ok(entry.options[edition], 'Unknown witness edition in ' + id);
      const body = transmissionMarkup(entry, edition, base).replaceAll(base.origin + '/', '/');
      if (body !== displayed) changed++;
      return opening + body;
    });
  }
  const editions = new Map(fragment.translations.map(option => [option.id, option]));
  // The static credit list is separate from the alternate reading panels.
  const credits = Array.from(card.matchAll(/<li data-translation-option-id="([^"]+)" data-translation-language="([^"]+)"/g));
  assert.equal(credits.length, editions.size, 'Wrong number of static credits in ' + id);
  assert.equal(new Set(credits.map(match => match[1])).size, credits.length, 'Duplicate credit in ' + id);
  for (const [, key, language] of credits) {
    assert.equal(editions.get(key)?.language, language, 'Incorrect static credit for ' + id + ' / ' + key);
  }
  const units = card.split(/(?=<details class="fragment-notes alternate-reading" data-static-option=")/);
  const result = units.map((unit, index) => {
    const selected = index ? unit.match(/^<details [^>]+data-static-option="([^"]+)"/)[1] : fragment.defaultTranslationId;
    const label = id + ' / ' + selected;
    const option = editions.get(selected);
    assert.ok(option, 'Unknown or duplicate edition ' + label);
    editions.delete(selected);
    const reading = readingForOption(fragment, option);
    const html = translationReadingMarkup(reading, sourceMarkup(reading));
    total++;
    const translation = /(<div class="translation-text" lang="[^"]+">)([\s\S]*?)(?=<span class="source-label")/;
    unit = syncBlock(unit, translation, textEncoding(html), label);
    unit = syncScopeNote(unit, reading.editionScopeNote, label);
    const intermediary = fragment.translationIntermediary;
    const witness = intermediary ? intermediaryTranslation(intermediary, reading) : reading.witnessEnglish;
    if (!witness) return unit;
    witnesses++;
    const printed = transcriptMarkup(witness.html, witness.text, label);
    const full = readingQuotation(printed, selected, {witness:true, markup:true});
    // The full translation has a credit. The adjacent ancient witness does not.
    const witnessBlock = intermediary
      ? /(<div class="witness-text intermediary-translation" lang="[^"]+"><span class="source-label" lang="en">[^<]*<\/span>)([\s\S]*?)(?=<\/div>)/
      : /(<div class="witness-text" lang="[^"]+">)((?:(?!<\/div>)[\s\S])*?)(?=<span class="source-label")/;
    return syncBlock(unit, witnessBlock, full, label + ' full printed translation');
  }).join('');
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
console.log(`${total} editions and ${witnesses} printed translations checked, ${changed} ${write ? 'updated' : 'out of date'}.`);
if (!write && changed) throw new Error('Run node scripts/sync-reading-typography.mjs --write');
