import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {readFileSync} from 'node:fs';
import {test} from 'node:test';
import {fileURLToPath} from 'node:url';
import {escapeArt} from '../site/frontispiece.js';

const root = new URL('../', import.meta.url);
const read = path => readFileSync(new URL('site/' + path, root), 'utf8');
const {figures} = JSON.parse(read('data/figures.json'));

test('Reviewed historical scans, passage markup and source credits stay in sync', () => {
  execFileSync(process.execPath, ['scripts/sync-figures.mjs'], {cwd: fileURLToPath(root)});
});

test('Each figure is outside the quotation and belongs to the cited passage', () => {
  const {entries} = JSON.parse(read('data/catalogue.json'));
  const index = read('attribution/index.html');
  for (const {passage, plates} of figures) {
    const {slug} = entries.find(a => a.dk === Number(passage.split('-')[0]));
    const chapter = read('read/' + slug + '/index.html');
    const card = chapter.split(' id="' + passage + '"')[1].split('</article>')[0];
    const [before, text] = card.split('<div class="parallel-text">');
    assert.equal(before.match(/class="argument-figure"/g)?.length, 1, passage);
    assert.ok(!text.includes('/art/figures/'), passage);
    assert.ok(index.includes('/read/' + slug + '/#' + passage + '"'));
    for (const {file, url} of plates) {
      assert.ok(before.includes('src="/art/figures/' + file + '"'), passage);
      assert.ok(before.includes('href="/art/figures/' + file + '"'), passage);
      assert.ok(before.includes('href="' + escapeArt(url) + '"') && index.includes('href="' + escapeArt(url) + '"'), passage);
    }
  }
});

test('The subject index leads to every illustrated passage exactly once', () => {
  const index = read('attribution/index.html').split('<!-- figure index -->')[1].split('<!-- end figure index -->')[0];
  const rows = [...index.matchAll(/<li>(.*?)<\/li>/gs)].map(m => m[1]);
  assert.equal(rows.length, figures.length);
  for (const {passage, plates, title, topic} of figures) {
    const [row, ...more] = rows.filter(r => r.includes('/#' + passage + '"'));
    assert.ok(row && !more.length, passage);
    assert.ok(index.includes('>' + escapeArt(topic) + '</h3>'), topic);
    assert.ok(row.includes('>' + escapeArt(title) + '<small>'), passage);
    assert.ok(row.includes('src="/art/figures/' + plates[0].file + '"'), passage);
    for (const url of new Set(plates.map(p => p.url))) {
      assert.equal(row.split('href="' + escapeArt(url) + '"').length, 2, passage);
    }
  }
});

test('A later illustration follows the notice about a disputed or indirect witness', () => {
  for (const [slug, id] of [['heraclitus', '22-B-126a'], ['the-pythagorean-school', '58-B-1a']]) {
    const card = read('read/' + slug + '/index.html').split(' id="' + id + '"')[1].split('</article>')[0];
    assert.match(card, /class="witness-evidence"[\s\S]*class="argument-figure"[\s\S]*class="parallel-text"/);
  }
});

test('Both sets of letters in the Pythagorean proof have their own diagram', () => {
  const proof = figures.find(f => f.passage === '58-B-21');
  assert.deepEqual(proof.plates.map(p => p.edition), ['diels', 'heath']);
  assert.match(proof.plates[0].alt, /ΑΒΓ.*ΔΕ/);
  assert.match(proof.plates[1].alt, /ABC.*DE/);
});

test('Empedocles B76 retains its papyrus link alongside the shell illustration', () => {
  const card = read('read/empedocles/index.html').split(' id="31-B-76"')[1].split('</article>')[0];
  assert.match(card, /class="papyrus-parallels"[^]*?class="argument-figure"[^]*?class="parallel-text"/);
  assert.equal(card.match(/class="papyrus-parallels"/g).length, 1);
});
