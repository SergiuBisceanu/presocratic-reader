import assert from 'node:assert/strict';
import {existsSync, readFileSync, writeFileSync} from 'node:fs';
import {chapterArtwork, escapeArt as e} from '../site/frontispiece.js';

const site = new URL('../site/', import.meta.url);
const file = path => new URL(path, site);
const data = path => JSON.parse(readFileSync(file(path)));
const {artworks} = data('data/artworks.json');
const {entries} = data('data/catalogue.json');
const chapters = new Map(artworks.map(a => [a.slug, a]));
const write = process.argv.includes('--write');
let changes = 0;
function sync(path, transform) {
  const before = readFileSync(file(path), 'utf8');
  const after = transform(before);
  if (before === after) return;
  if (write) writeFileSync(file(path), after);
  changes++;
}
function replaceSection(html, name, content) {
  const start = '<!-- ' + name + ' -->', end = '<!-- /' + name + ' -->';
  assert.equal(html.split(start).length, 2, name);
  assert.equal(html.split(end).length, 2, name);
  return html.slice(0, html.indexOf(start) + start.length) + '\n' + content + '\n' + html.slice(html.indexOf(end));
}
function frontispiece(art) {
  const chapter = '/read/' + e(art.slug) + '/';
  return `<figure class="frontispiece" data-artwork="${e(art.id)}">
  <a class="frontispiece-art" href="${chapter}" aria-label="Read ${e(art.subject)}"><img src="${e(art.homeImage)}" width="640" height="460" loading="lazy" alt="${e(art.homeAlt || art.alt)}"></a>
  <figcaption><a href="${chapter}">${e(art.subject)} <span aria-hidden="true">↗</span></a><span>${e(art.featureCredit || art.artist + ' · ' + art.date)}</span></figcaption>
</figure>`;
}
function artworkCredit(art) {
  const link = (url, label) => `<a href="${e(url)}" rel="noreferrer">${e(label)}</a>`;
  const links = [link(art.sourceUrl, 'Source record ↗')];
  if (art.imageSourceUrl !== art.sourceUrl) links.push(link(art.imageSourceUrl, 'Image source ↗'));
  links.push(link(art.licenseUrl, art.license));
  const location = [art.museum, art.inventory].filter(Boolean).join(', ');
  return `<div class="art-credit" id="art-${e(art.id)}"><a class="art-credit-image" href="/read/${e(art.slug)}/" aria-label="Read ${e(art.subject)}"><img src="${e(art.thumbnail)}" width="${art.width}" height="${art.height}" alt="${e(art.alt)}" loading="lazy" decoding="async"></a><div><h3>${e(art.title)}</h3><p>${e(art.artist)}, ${e(art.date)}. ${e(art.medium)}. ${e(location)}.</p><p>${e(art.description)}</p><p class="credit-links">${art.credit ? e(art.credit) + ' ' : ''}${links.join(' · ')}</p></div></div>`;
}

assert.equal(chapters.size, artworks.length, 'Each chapter appears once in the rotation');
assert.equal(new Set(artworks.map(a => a.id)).size, artworks.length, 'Duplicate artwork identifier');
for (const art of artworks) {
  assert.ok(entries.some(a => a.dk === art.chapter && a.slug === art.slug), art.slug);
  if (art.focus) assert.match(art.focus, /^(?:100|[0-9]{1,2})% (?:100|[0-9]{1,2})%$/, art.id);
  for (const prop of ['subject', 'id', 'alt', 'title', 'artist', 'date', 'description', 'license']) assert.ok(art[prop], art.id + ' ' + prop);
  for (const prop of ['image', 'thumbnail', 'homeImage']) assert.ok(art[prop].startsWith('/art/') && existsSync(file(art[prop].slice(1))), art[prop]);
  for (const prop of ['sourceUrl', 'imageSourceUrl', 'licenseUrl']) assert.equal(new URL(art[prop]).protocol, 'https:', art.id + ' ' + prop);
}
// The static frontispiece and the template together follow the catalogue.
const fallback = artworks[0];
const gallery = frontispiece(fallback) + '\n<template id="frontispiece-options">\n' +
  artworks.filter(art => art !== fallback).map(frontispiece).join('\n') + '\n</template>';
sync('index.html', html => replaceSection(html, 'frontispiece gallery', gallery));
sync('attribution/index.html', html => replaceSection(html, 'artwork credits', artworks.map(artworkCredit).join('\n')));
for (const {slug} of entries) {
  const path = 'read/' + slug + '/index.html';
  const art = chapters.get(slug);
  if (!existsSync(file(path))) { assert.ok(!art, path); continue; }
  sync(path, html => html.replace(/<section class="reader-intro(?: with-art| )?">([\s\S]*?)<\/section>/, (section, heading) => {
    if (!art && !section.includes('class="author-art"')) return section;
    heading = heading.replace(/<figure class="author-art"[\s\S]*?<\/figure>/, '');
    return '<section class="reader-intro ' + (art ? 'with-art' : '') + '">' + heading +
      (art ? chapterArtwork(art, '/attribution/#art-' + art.id) : '') + '</section>';
  }));
}
console.log(`${artworks.length} artworks, ${changes} pages ${write ? 'updated' : 'out of date'}.`);
if (!write && changes) process.exitCode = 1;
