import assert from 'node:assert/strict';
import {test} from 'node:test';
import {checkGap,practiceRound} from '../site/practice.js';

test('A missing word is checked against its printed inflection', () => {
  assert.equal(checkGap('  ΛΌΓΟΣ  ', 'λόγος'), 'exact');
  assert.equal(checkGap('λόγοσ', 'λόγος'), 'exact');
  assert.equal(checkGap('τοῦ'.normalize('NFD'), 'τοῦ'), 'exact');
  assert.equal(checkGap('λογου', 'λόγου'), 'marks');
  assert.equal(checkGap('λόγος', 'λόγου'), 'different');
  assert.equal(checkGap('ἒν', 'ἕν'), 'marks');
  assert.equal(checkGap("δ'", 'δ’'), 'exact');
  assert.equal(checkGap('δ', 'δ’'), 'marks');
  assert.equal(checkGap('  ', 'δ’'), 'empty');
});

test('Latin input covers ordinary Greek letters without merging short and long vowels', () => {
  assert.equal(checkGap('LOGOS', 'λόγος'), 'latin');
  assert.equal(checkGap('hen', 'ἕν'), 'latin');
  assert.equal(checkGap('en', 'ἕν'), 'latin');
  assert.equal(checkGap('hen', 'ἐν'), 'different');
  assert.equal(checkGap('phusis', 'φύσις'), 'latin');
  assert.equal(checkGap('psychē', 'ψυχή'), 'latin');
  assert.equal(checkGap('psukhH', 'ψυχή'), 'latin');
  assert.equal(checkGap('anthrwpos', 'ἄνθρωπος'), 'latin');
  assert.equal(checkGap('anthropos', 'ἄνθρωπος'), 'different');
  assert.equal(checkGap('λogos', 'λόγος'), 'different');
  assert.equal(checkGap('λόγος.', 'λόγος'), 'different');
});

test('Transliteration distinguishes kappa + eta from chi and accepts rough rho', () => {
  assert.equal(checkGap('dikh','δίκη'),'latin');
  assert.equal(checkGap('dikē','δίκη'),'latin');
  assert.equal(checkGap('dich','δίκη'),'different');
  assert.equal(checkGap('khalkhn','χαλκῆν'),'latin');
  assert.equal(checkGap('chalkēn','χαλκῆν'),'latin');
  assert.equal(checkGap('rhei','ῥεῖ'),'latin');
  assert.equal(checkGap('rei','ῥεῖ'),'latin');
  assert.equal(checkGap('hrei','ῥεῖ'),'different');
});

test('Printed iota subscripts accept an adscript in Greek or Latin and flag omissions', () => {
  assert.equal(checkGap('τῷ','τῷ'),'exact');
  assert.equal(checkGap('ΤΩΙ','τῷ'),'marks');
  assert.equal(checkGap('τῶ','τῷ'),'iota');
  assert.equal(checkGap('τῷ','τῶ'),'iota');
  assert.equal(checkGap('tōi','τῷ'),'latin');
  assert.equal(checkGap('twi','τῷ'),'latin');
  assert.equal(checkGap('tō','τῷ'),'iota');
  assert.equal(checkGap('toi','τῷ'),'different');
  assert.equal(checkGap('tēi','τῇ'),'latin');
  assert.equal(checkGap('hēi','ᾗ'),'latin');
  assert.equal(checkGap('agorai','ἀγορᾷ'),'latin');
  assert.equal(checkGap('apothnēiskei','ἀποθνῄσκει'),'latin');
  assert.equal(checkGap('apothnēskei','ἀποθνῄσκει'),'iota');
  assert.equal(checkGap('tōi','τῶ'),'different');
});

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
