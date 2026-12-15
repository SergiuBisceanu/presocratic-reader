import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {existsSync, readFileSync, readdirSync, writeFileSync} from 'node:fs';
import {escapeArt as e} from '../site/frontispiece.js';

const file = path => new URL('../site/' + path, import.meta.url);
const data = name => JSON.parse(readFileSync(file('data/' + name + '.json')));
const {figures, editions} = data('figures');
const {entries} = data('catalogue');
const write = process.argv.includes('--write');
const images = new Set();
const markup = new Map();
const seen = new Set();
const credits = [];

function sync(path, transform) {
  const before = readFileSync(file(path), 'utf8');
  const after = transform(before);
  if (before === after) return;
  if (!write) throw new Error(path + ' needs node scripts/sync-figures.mjs --write');
  writeFileSync(file(path), after);
}

function sourceLink(plate, label) {
  return '<a href="' + e(plate.url) + '" target="_blank" rel="noopener noreferrer">' + e(label) + '</a>';
}

for (const {passage, title, caption, plates} of figures) {
  const chapter = entries.find(a => a.dk === Number(passage.split('-')[0]));
  assert.ok(chapter && title && caption && plates.length && !markup.has(passage), passage);
  const links = [], scans = [], sources = [];
  for (const plate of plates) {
    const {label, credit, year} = editions[plate.edition];
    assert.ok(credit && year && label && plate.page && plate.alt, passage);
    assert.equal(new URL(plate.url).protocol, 'https:', passage);
    assert.match(plate.file, /^[a-z0-9-]+\.png$/);
    const src = 'art/figures/' + plate.file;
    const bytes = readFileSync(file(src));
    // Reserve the reviewed scan's exact aspect ratio before it loads.
    assert.equal(createHash('sha256').update(bytes).digest('hex'), plate.sha256, src);
    assert.equal(bytes.toString('hex', 0, 8), '89504e470d0a1a0a', src);
    const width = bytes.readUInt32BE(16), height = bytes.readUInt32BE(20);
    images.add(plate.file);
    const name = label + ' (' + year + '), ' + plate.page;
    const enlarge = 'Enlarge ' + title + ' · ' + name;
    scans.push('<a class="figure-zoom" href="/' + src + '" title="' + e(enlarge) + '"><span class="visually-hidden">' + e(enlarge) + '. </span><img src="/' + src + '" width="' + width + '" height="' + height + '" loading="lazy" decoding="async" alt="' + e(plate.alt) + '"></a>');
    links.push(sourceLink(plate, name));
    sources.push(sourceLink(plate, credit + ', ' + plate.page));
  }
  markup.set(passage, '<figure class="argument-figure"><div class="figure-scans">' + scans.join('') +
    '</div><figcaption><strong>' + e(title) + '</strong>' + e(caption) +
    '<span class="figure-sources">' + links.join('') + '</span></figcaption></figure>');
  const ref = chapter.name + ' · ' + passage.replaceAll('-', ' ');
  credits.push('<li><a href="/read/' + e(chapter.slug) + '/#' + e(passage) + '">' + e(title + ' · ' + ref) +
    '</a><br>' + sources.join('<br>') + '</li>');
}
assert.deepEqual(images, new Set(readdirSync(file('art/figures'))), 'Uncatalogued figure');

// One static copy per passage. The reader reuses it across views and translations.
for (const {slug} of entries) {
  const path = 'read/' + slug + '/index.html';
  if (!existsSync(file(path))) continue;
  sync(path, html => html.replace(/<article\b[^>]*\sid="([^"]+)"[^>]*>[\s\S]*?<\/article>/g, (card, id) => {
    const clean = card.replace(/<figure class="argument-figure">[\s\S]*?<\/figure>/g, '');
    if (!markup.has(id)) return clean;
    const anchor = '<div class="parallel-text">';
    assert.ok(!seen.has(id) && clean.includes(anchor), id);
    seen.add(id);
    return clean.replace(anchor, () => markup.get(id) + anchor);
  }));
}
assert.deepEqual(seen, new Set(markup.keys()), 'Figure without a passage');
sync('attribution/index.html', html => {
  const block = /<ul class="figure-credits">[\s\S]*?<\/ul>/;
  assert.ok(block.test(html));
  return html.replace(block, () => '<ul class="figure-credits">\n' + credits.join('\n') + '\n</ul>');
});
console.log(images.size + ' historical figures in ' + seen.size + ' passages.');
