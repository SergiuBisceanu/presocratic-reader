import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {test} from 'node:test';

const edition = JSON.parse(readFileSync(new URL('../site/data/empedocles-papyri.json', import.meta.url)));
const numbers = section => section.lines.map(line => Number(line.n));
const range = (start, end) => Array.from({length: end - start + 1}, (_, offset) => start + offset);

test('Cairo preserves its two column edges and the entirely missing interval', () => {
  const [left, right] = edition.cairo.sections;
  assert.deepEqual(numbers(left), range(1, 13));
  assert.deepEqual(numbers(right), range(31, 47));
  assert.match(right.gapBefore, /14–30/);
  const ending = left.lines.find(line => line.n === '11');
  assert.match(ending.grc, /ηρ/);
  assert.equal(ending.en, '[…]');
});

test('The Strasbourg sequence includes the small pieces and counts aligned d–f lines once', () => {
  const parts = new Map(edition.strasbourg.sections.map(s => [s.id, s]));
  for (const id of ['a-i', 'a-ii', 'b', 'c', 'd-f', 'e', 'f-i', 'g', 'h', 'i', 'j', 'k'])
    assert.ok(parts.has(id), id);
  assert.deepEqual(numbers(parts.get('a-ii')), range(1, 30));
  assert.deepEqual(numbers(parts.get('d-f')), range(1, 22));
  assert.ok(parts.get('a-i').related.some(link => link.url.endsWith('#31-B-17')));
  assert.ok(parts.get('d-f').related.some(link => link.url.endsWith('#31-B-139')));
  assert.match(edition.strasbourg.orderNote, /propos|uncertain|disputed/i);
});

test('The Strasbourg English distinguishes broken words from missing words', () => {
  const sections = new Map(edition.strasbourg.sections.map(section => [section.id, section.lines]));
  const intactPhrase = sections.get('a-ii').find(line => line.n === '7');
  assert.match(intactPhrase.grc, /τ̣ούτων μετ̣αβῆνα̣/);
  assert.equal(intactPhrase.en.match(/\[…\]/g).length, 2);
  const traces = sections.get('c')[0];
  assert.match(traces.grc, /ά̣κτορα/);
  assert.equal(traces.en, '[…]');
});
