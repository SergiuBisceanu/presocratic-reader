import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {readFileSync} from 'node:fs';
import {test} from 'node:test';
import {fileURLToPath} from 'node:url';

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
      assert.ok(before.includes('href="' + url + '"') && index.includes('href="' + url + '"'), passage);
    }
  }
});

test('Both sets of letters in the Pythagorean proof have their own diagram', () => {
  const proof = figures.find(f => f.passage === '58-B-21');
  assert.deepEqual(proof.plates.map(p => p.edition), ['diels', 'heath']);
  assert.match(proof.plates[0].alt, /ΑΒΓ.*ΔΕ/);
  assert.match(proof.plates[1].alt, /ABC.*DE/);
});
