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
const topics = new Map();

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

function dimensions(bytes, plate) {
  // JPEGs retain the source file with its catalogued dimensions. As with the
  // PNGs, the digest below pins the entire file, including the frame header.
  if (plate.file.endsWith('.jpg')) {
    assert.equal(bytes.readUInt16BE(0), 0xffd8, plate.file);
    assert.ok([plate.width, plate.height].every(n => Number.isInteger(n) && n > 0), plate.file);
    return [plate.width, plate.height];
  }
  assert.equal(bytes.toString('hex', 0, 8), '89504e470d0a1a0a', plate.file);
  return [bytes.readUInt32BE(16), bytes.readUInt32BE(20)];
}

for (const {topic, passage, title, caption, plates} of figures) {
  const chapter = entries.find(a => a.dk === Number(passage.split('-')[0]));
  assert.ok(chapter && topic && title && caption && plates.length && !markup.has(passage), passage);
  const links = [], scans = [], sources = new Map();
  for (const plate of plates) {
    const {label, credit, year} = editions[plate.edition];
    assert.ok(credit && year && label && plate.page && plate.alt, passage);
    assert.equal(new URL(plate.url).protocol, 'https:', passage);
    assert.match(plate.file, /^[a-z0-9-]+\.(?:png|jpg)$/);
    const src = 'art/figures/' + plate.file;
    const bytes = readFileSync(file(src));
    // Reserve the reviewed scan's exact aspect ratio before it loads.
    assert.equal(createHash('sha256').update(bytes).digest('hex'), plate.sha256, src);
    const [width, height] = dimensions(bytes, plate);
    images.add(plate.file);
    const name = label + ' (' + year + '), ' + plate.page;
    const enlarge = 'Enlarge ' + title + ' · ' + name;
    const ratio = width + ' / ' + height;
    scans.push('<a class="figure-zoom" href="/' + src + '" title="' + e(enlarge) + '" style="--plate-ratio:' + ratio + '"><span class="visually-hidden">' + e(enlarge) + '. </span><img src="/' + src + '" width="' + width + '" height="' + height + '" loading="lazy" decoding="async" alt="' + e(plate.alt) + '"></a>');
    links.push(sourceLink(plate, name));
    // Paired views may occupy a single printed page. List that edition once.
    if (!sources.has(plate.url)) sources.set(plate.url, {plate, credit, pages: []});
    sources.get(plate.url).pages.push(plate.page);
  }
  markup.set(passage, '<figure class="argument-figure"><div class="figure-scans">' + scans.join('') +
    '</div><figcaption><strong>' + e(title) + '</strong>' + e(caption) +
    '<span class="figure-sources">' + links.join('') + '</span></figcaption></figure>');
  const ref = chapter.name + ' · ' + passage.replaceAll('-', ' ');
  const editionsList = [...sources.values()].map(({plate, credit, pages}) =>
    sourceLink(plate, credit + ', ' + pages.join(' · ')));
  if (!topics.has(topic)) topics.set(topic, []);
  topics.get(topic).push('<li><a class="figure-entry" href="/read/' + e(chapter.slug) + '/#' + e(passage) + '">' +
    '<img src="/art/figures/' + plates[0].file + '" alt="" width="90" height="70" loading="lazy">' +
    '<span>' + e(title) + '<small>' + e(ref) + '</small></span></a>' +
    '<div class="figure-editions">' + editionsList.join('<br>') + '</div></li>');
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
  const nav = [], groups = [];
  for (const [topic, entries] of topics) {
    const id = 'figures-' + topic.toLowerCase().replace(/[^a-z]+/g, '-');
    nav.push('<a href="#' + id + '">' + e(topic) + '</a>');
    groups.push('<h3 class="subheading" id="' + id + '">' + e(topic) +
      '</h3>\n<ul class="figure-credits">\n' + entries.join('\n') + '\n</ul>');
  }
  const block = /<!-- figure index -->[\s\S]*?<!-- end figure index -->/;
  assert.ok(block.test(html));
  return html.replace(block, () => '<!-- figure index -->\n<nav class="figure-topics" aria-label="Figures by subject">' +
    nav.join('') + '</nav>\n' + groups.join('\n') + '\n<!-- end figure index -->');
});
console.log(images.size + ' historical figures in ' + seen.size + ' passages.');
