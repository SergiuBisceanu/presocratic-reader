// Source HTML keeps the transcriptions in citation order. On export, put the
// same edition beside the original as a fresh visit with JavaScript enabled.
import assert from 'node:assert/strict';
import {readdirSync, readFileSync, writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {preferredEdition} from '../site/reader-edition.js';
import {transmissionMarkup} from '../site/transmission.js';

const root = process.argv[2];
const moved = new Map();
const read = file => JSON.parse(readFileSync(join(root, 'data', file + '.json'), 'utf8'));
const sources = read('transmission').entries;
const base = new URL(process.argv[3] || '/', 'https://publication.invalid/');
const separator = '<details class="fragment-notes alternate-reading" data-static-option="';
const column = /<div class="translation-text" lang="[^"]+">[\s\S]*?<\/div>/;
const scope = /<p class="edition-scope-note"[^>]*>[\s\S]*?<\/p>/;
const menu = /(<p class="available-translations"[^>]*>)([\s\S]*?)<\/p>/;
const menuLink = /<a [^>]+>[^<]+<\/a>/g;
const context = /<details class="(?:witness-context|translation-intermediary)">[\s\S]*?<\/details>/g;
const translatedWitness = /<div class="witness-text" [^>]+>(?:(?!<\/div>)[\s\S])*?<span class="source-label"[^>]*>[^<]*<\/span><\/div>/;
const sourcePanel = /<details class="transmission"[^>]*>[\s\S]*?<\/div>\s*<\/details>/;

function sourceForEdition(id, edition) {
  const entry = sources[id];
  assert.ok(entry?.options[edition], 'No ancient source record for ' + id + ' / ' + edition);
  const body = transmissionMarkup(entry, edition, base).replaceAll(base.origin + '/', '/');
  return '<details class="transmission" data-transmission-id="' + id + '" data-transmission-option="' + edition +
    '"><summary>Ancient sources</summary><div class="transmission-content">' + body + '</div></details>';
}

function initialCard(card, fragment) {
  const id = fragment.id;
  const previous = fragment.defaultTranslationId;
  assert.ok(card.includes('data-default-translation-id="' + previous + '"'), 'Stale source edition in ' + id);
  const first = preferredEdition(fragment);
  const preferred = first.id;
  const badge = '<span class="tag">Textual variant</span>';
  if (!first.reading.editionVariant) card = card.replace(badge, '');
  else if (!card.includes(badge)) card = card.replace(/(<a class="fragment-ref"[^>]*>[^<]*)/, '$1' + badge);
  if (previous === preferred) return card;
  const oldAnchor = 'edition-' + id + '-' + previous;
  moved.set(id, previous);
  const newAnchor = 'edition-' + id + '-' + preferred;
  const [main, ...others] = card.slice(0, -'</article>'.length).split(separator);
  const index = others.findIndex(unit => unit.startsWith(preferred + '">'));
  const unit = others[index];
  assert.ok(unit?.includes('id="' + newAnchor + '"'), 'Missing alternate in ' + id);
  const [, opening, contents] = main.match(menu);
  const links = contents.match(menuLink);
  const oldLabel = contents.replace(menuLink, '').replace(/^[\s·]+|[\s·]+$/g, '');
  const label = unit.match(/<summary>([^<]+)<\/summary>/)?.[1];
  const oldColumn = main.match(column)?.[0];
  const newColumn = unit.match(column)?.[0];
  const notesStart = main.indexOf('<details class="fragment-notes">');
  const newNotes = unit.indexOf('<details><summary>Edition notes</summary>');
  assert.ok(oldLabel && label && oldColumn && newColumn && notesStart > 0 && newNotes > 0, 'Unknown edition layout in ' + id);
  const position = links.findIndex(link => link.includes('href="#' + newAnchor + '"'));
  assert.ok(position >= 0, 'Missing edition link in ' + id);
  links[position] = '<a class="text-link" href="#' + oldAnchor + '">' + oldLabel + '</a>';
  const top = main.slice(0, notesStart);
  const oldScope = top.replace(oldColumn, '').match(scope)?.[0] || '';
  const newScope = unit.slice(0, newNotes).replace(newColumn, '').match(scope)?.[0] || '';
  // The full printed translations belong to their respective translators.
  // When the new edition only translates the extract, keep the ancient
  // context alone and return the former translation to its own disclosure.
  const oldContexts = top.match(context) || [];
  assert.ok(oldContexts.length <= 1, 'Multiple source disclosures for ' + id);
  const oldContext = oldContexts[0] || '';
  const newContext = (unit.slice(0, newNotes).match(context) || []).join('') ||
    (fragment.witnessContext ? oldContext.replace(translatedWitness, '') : '');
  if (fragment.witnessContext) {
    assert.ok(newContext, 'Missing ancient context in ' + id);
    assert.equal(translatedWitness.test(newContext), Boolean(first.reading.witnessEnglish), 'Wrong printed translation in ' + id);
  }
  assert.ok(sourcePanel.test(top), 'Missing source panel in ' + id);
  // Move the credit and notes with each text. Keep the promoted edition's
  // old anchor so citations still work without client-side routing.
  const primary = top.replace('data-default-translation-id="' + previous + '"', 'data-default-translation-id="' + preferred + '"')
    .replace(context, '')
    .replace(sourcePanel, () => newContext + sourceForEdition(id, preferred))
    .replace(menu, () => opening + [label, ...links].join(' · ') + '</p>')
    .replace(oldScope, '')
    .replace('<div class="parallel-text">', () => newScope + '<div class="parallel-text">')
    .replace(oldColumn, () => newColumn.replace('<div ', '<div id="' + newAnchor + '" '))
    + unit.trimEnd().slice(newNotes, -'</details>'.length).replace('<details>', '<details class="fragment-notes">');
  // Legacy links to a quotation in the shared witness belong on the first
  // copy of that context. Keep anchors unique to the former edition there.
  const secondaryContext = oldContext.replace(/<span id="(edition-[^"]+)"><\/span>/g,
    (span, anchor) => newContext.includes('id="' + anchor + '"') ? '' : span);
  others[index] = previous + '"><summary>' + oldLabel + '</summary><div class="alternate-translation" id="' + oldAnchor + '">'
    + oldColumn + '</div>' + oldScope + secondaryContext + main.slice(notesStart) + '</details>';
  return primary + others.map(unit => separator + unit).join('') + '</article>';
}

for (const chapter of readdirSync(join(root, 'data', 'chapters'))) {
  const slug = chapter.replace(/\.json$/, '');
  const file = join(root, 'read', slug, 'index.html');
  const html = readFileSync(file, 'utf8');
  const {fragments, originals} = read('chapters/' + slug);
  const passages = new Map([...fragments, ...originals].map(f => [f.id, f]));
  const output = html.replace(/<article\b[^>]*\sid="([^"]+)"[^>]*>[\s\S]*?<\/article>/g, (card, id) => {
    if (!passages.has(id)) return card;
    const fragment = passages.get(id);
    passages.delete(id);
    return initialCard(card, fragment);
  });
  assert.equal(passages.size, 0, 'Missing static passage in ' + slug);
  if (output !== html) writeFileSync(file, output);
}

// A link naming the previous edition must open that edition's disclosure.
// Bare passage links still lead to the parallel columns.
for (const path of readdirSync(root, {recursive:true})) {
  if (!path.endsWith('.html')) continue;
  const file = join(root, path);
  const html = readFileSync(file, 'utf8');
  const output = html.replace(/href="([^"#]*\?[^"#]+)#([\w-]+)"/g, (link, url, id) => {
    const edition = moved.get(id);
    if (!edition || !url.includes('translation=')) return link;
    const query = new URLSearchParams(url.slice(url.indexOf('?') + 1).replaceAll('&amp;', '&'));
    return query.get('translation') === edition ? 'href="' + url + '#edition-' + id + '-' + edition + '"' : link;
  });
  if (output !== html) writeFileSync(file, output);
}
