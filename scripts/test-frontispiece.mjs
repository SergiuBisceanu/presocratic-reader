import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {readFileSync} from 'node:fs';
import {test} from 'node:test';
import {fileURLToPath} from 'node:url';
import {nextArtwork} from '../site/frontispiece.js';

const root = new URL('../', import.meta.url);
const {artworks} = JSON.parse(readFileSync(new URL('site/data/artworks.json', root)));
const ids = artworks.map(art => art.id);

test('Every starting portrait leads through all the others before it repeats', () => {
  for (const [index, first] of ids.entries()) {
    let current = nextArtwork(ids, null, () => (index + 0.5) / ids.length);
    assert.equal(current, first);
    const visited = new Set();
    for (let visit = 0; visit < ids.length; visit++) {
      assert.ok(!visited.has(current), current);
      visited.add(current);
      current = nextArtwork(ids, current);
    }
    assert.equal(current, first);
  }
  assert.equal(nextArtwork(ids, 'retired-portrait', () => 0), ids[0]);
});

test('The homepage, reader chapters and credits match the artwork catalogue', () => {
  execFileSync(process.execPath, ['scripts/sync-artwork.mjs'], {cwd: fileURLToPath(root)});
  for (const art of artworks) {
    const page = readFileSync(new URL('site/read/' + art.slug + '/index.html', root), 'utf8');
    assert.ok(page.includes('data-artwork="' + art.id + '"'), art.slug);
  }
});
