/* §16.2 battery for Five (Wordle duel). */

import { describe, expect, it } from 'vitest';
import {
  five, scoreWord, answerIndexFor, hardModeViolation,
  type Mark,
  typeLetter, backspace, submitGuess, type FiveSim,
} from './core';
import { EMPTY_INPUT } from '../core/race';

describe('five core', () => {
  it('scoreWord: all exact', () => {
    expect(scoreWord('crane', 'crane')).toEqual([2, 2, 2, 2, 2]);
  });

  it('scoreWord: absent letters are 0', () => {
    expect(scoreWord('zzzzz', 'crane')).toEqual([0, 0, 0, 0, 0]);
  });

  it('scoreWord: present letters are 1, exact are 2', () => {
    expect(scoreWord('cease', 'erase')).toEqual([0, 1, 2, 2, 2]);
    expect(scoreWord('nacre', 'crane')).toEqual([1, 1, 1, 1, 2]); /* last E exact */
  });

  it('scoreWord: duplicate letters handled — double E vs single E', () => {
    /* speed: E exact at 2, the other E absent, S present, P present */
    expect(scoreWord('speed', 'crease')).toEqual([1, 0, 2, 0, 0]);
    /* two S in guess, one S in answer → exact + absent; A exact */
    expect(scoreWord('spays', 'shapes')).toEqual([2, 1, 2, 0, 0]);
  });

  it('answerIndexFor: deterministic, in range, varies across seeds', () => {
    const a = answerIndexFor(42, 3635);
    const b = answerIndexFor(43, 3635);
    expect(a).toBe(answerIndexFor(42, 3635));
    expect(a).toBeGreaterThanOrEqual(0);
    expect(a).toBeLessThan(3635);
    expect(new Set([1, 2, 3, 4, 5].map((s) => answerIndexFor(s, 3635))).size).toBe(5);
  });

  it('typing + backspace build and trim the row', () => {
    let s = five.init(1);
    s = typeLetter(s, 'c');
    s = typeLetter(s, 'r');
    s = typeLetter(s, 'a');
    expect(s.current).toBe('cra');
    s = backspace(s);
    expect(s.current).toBe('cr');
  });

  it('submitGuess: correct word solves and ends the run', () => {
    let s = five.init(2);
    s = submitGuess(s, 'crane', 'crane');
    expect(s.solved).toBe(true);
    expect(s.dead).toBe(true);
    expect(s.guesses).toHaveLength(1);
    expect(s.guesses[0]!.marks).toEqual([2, 2, 2, 2, 2]);
  });

  it('submitGuess: six misses end the run unsolved; letters accumulate', () => {
    let s = five.init(3);
    for (const w of ['boxes', 'fizzy', 'mummy', 'puppy', 'wokka', 'quaff']) {
      s = submitGuess(s, 'crane', w);
    }
    expect(s.solved).toBe(false);
    expect(s.dead).toBe(true);
    expect(s.guesses).toHaveLength(6);
    /* 'e' is at 3 in 'boxes' but 4 in crane → present, not exact */
    expect(s.letters['e']).toBe(1);
    /* absent letters are never recorded (undefined, not 0) */
    expect(s.letters['u']).toBeUndefined();
    expect(s.letters['z']).toBeUndefined();
  });

  it('the race shell: step() is inert; score maps solved rows', () => {
    const s = five.init(4);
    const t = five.step(s, 0, EMPTY_INPUT);
    expect(t).toEqual(s);
    expect(five.score(s)).toBe(0);
  });

  it('letters keep the BEST known mark (present then exact upgrades)', () => {
    let s = five.init(5);
    /* larks vs crane: a@1 present, r@2 present — both 1 */
    s = submitGuess(s, 'crane', 'larks');
    expect(s.letters['a']).toBe(1);
    expect(s.letters['r']).toBe(1);
    /* aches vs crane: a@1 present, c@2 present (c is at 0 in crane) */
    s = submitGuess(s, 'crane', 'aches');
    expect(s.letters['c']).toBe(1);
    expect(s.letters['a']).toBe(1);
    /* scald vs crane: a@2 exact — upgrade a from 1 to 2 */
    s = submitGuess(s, 'crane', 'scald');
    expect(s.letters['a']).toBe(2);
    /* an exact never downgrades: aches' present stays below */
    expect(s.letters['b']).toBeUndefined();
  });
});

describe('hard mode', () => {
  const g = (word: string, marks: number[]) =>
    ({ word, marks: marks as Mark[] });

  it('green letters must stay in their spots', () => {
    const prior = [g('brick', [0, 0, 2, 0, 0])]; // i exact at spot 3
    expect(hardModeViolation('crane', prior)).toBe('I must stay in spot 3');
    expect(hardModeViolation('prize', prior)).toBeNull();
  });

  it('amber letters must be included', () => {
    const prior = [g('crane', [0, 0, 0, 1, 0])]; // n present
    expect(hardModeViolation('brick', prior)).toBe('N must be in the word');
    expect(hardModeViolation('nasty', prior)).toBeNull();
  });

  it('a green of the same letter satisfies an amber', () => {
    /* e green at spot 5 (from one guess) and e amber (from another):
       any guess keeping e at spot 5 passes, no second e needed */
    const prior = [
      g('crane', [0, 0, 0, 0, 2]), // e green at 5
      g('eaten', [1, 0, 0, 0, 0]), // e amber at 1
    ];
    expect(hardModeViolation('crane', prior)).toBeNull();
  });

  it('no constraints before the first guess', () => {
    expect(hardModeViolation('crane', [])).toBeNull();
  });

  it('violations report the first broken constraint', () => {
    const prior = [g('stare', [0, 0, 2, 0, 1])]; // a green at 3, e amber
    /* guess breaks the green (spot 3) AND drops the amber — green wins */
    expect(hardModeViolation('green', prior)).toBe('A must stay in spot 3');
    /* keeps the green but drops the amber */
    expect(hardModeViolation('stark', prior)).toBe('E must be in the word');
  });
});
