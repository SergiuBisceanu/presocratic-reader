import assert from 'node:assert/strict';
import {test} from 'node:test';
import {practiceRound} from '../site/practice.js';

test('Again moves only that occurrence behind the remaining cards', () => {
  const cards = Object.freeze([{form: 'λόγου'}, {form: 'λόγου'}, {form: 'θεοῦ'}]);
  const round = practiceRound(cards);
  assert.equal(round.current, cards[0]);
  round.grade(false);
  assert.equal(round.current, cards[1]);
  assert.equal(round.retry,0);
  assert.deepEqual(round.remaining,[cards[1],cards[2],cards[0]]);
  assert.equal(round.recalled, 0);
  round.grade(true);
  assert.equal(round.current, cards[2]);
  round.grade(true);
  assert.equal(round.current, cards[0]);
  assert.equal(round.retry,1);
  round.grade(false);
  assert.equal(round.retry,2);
  assert.equal(round.current, cards[0]);
  assert.equal(round.recalled, 2);
  round.grade(true);
  assert.equal(round.current, undefined);
  assert.equal(round.recalled, 3);
  assert.deepEqual(round.missed,[cards[0]]);
  assert.deepEqual(round.remaining,[]);
  assert.equal(practiceRound(cards).current, cards[0]);
});
