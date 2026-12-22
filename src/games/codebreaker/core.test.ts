/* §16.2 battery for Codebreaker — including the duplicate-digit nasties. */

import { describe, expect, it } from 'vitest';
import { cb, isValidCode, scoreGuess, type Code, type CbState, type Guess } from './core';
import { cbBot } from './bot';
import { replay, type LoggedEvent } from '../core/referee';
import { makeRng } from '../core/rng';
import { auditBot } from '../core/bot';

const CONF = { secretP1: [1, 2, 3, 4], secretP2: [4, 3, 2, 1] } as Record<string, unknown>;

function playRandom(seed: number): { state: CbState; log: LoggedEvent[] } {
  const rng = makeRng(seed);
  let s = cb.init(seed, CONF);
  const log: LoggedEvent[] = [];
  let seq = 0;
  let guard = 0;
  while (!cb.status(s).over && guard < 30) {
    guard++;
    const by = cb.turnOf(s);
    if (cb.legal(s, by).length === 0) break;
    // random valid code
    let code: Code;
    do {
      code = [
        rng.int(10), rng.int(10), rng.int(10), rng.int(10),
      ] as [number, number, number, number];
      // dedupe by rejection — invalid codes must throw in apply
    } while (!isValidCode(code));
    const a: Guess = { code };
    s = cb.apply(s, a, by);
    log.push({ seq: seq++, actor_id: null, kind: 'move', data: { by, action: a } });
  }
  return { state: s, log };
}

describe('cb scoring', () => {
  it('all-bulls on exact match', () => {
    expect(scoreGuess([1, 2, 3, 4], [1, 2, 3, 4])).toEqual({ bulls: 4, cows: 0 });
  });

  it('classic nasty cases', () => {
    // guess has duplicates; secret does not
    expect(scoreGuess([5, 5, 5, 5], [5, 1, 2, 3])).toEqual({ bulls: 1, cows: 0 });
    expect(scoreGuess([5, 5, 6, 6], [5, 6, 1, 2])).toEqual({ bulls: 1, cows: 1 }); // one 5 bull, one 6 cow, second 5/6 nothing
    // secret digit present twice — can't happen (no repeats) but guess dupes count once
    expect(scoreGuess([1, 1, 9, 9], [1, 2, 3, 4])).toEqual({ bulls: 1, cows: 0 });
    // full cross: every digit right, every place wrong
    expect(scoreGuess([4, 3, 2, 1], [1, 2, 3, 4])).toEqual({ bulls: 0, cows: 4 });
    // mix
    expect(scoreGuess([1, 3, 5, 7], [1, 2, 3, 4])).toEqual({ bulls: 1, cows: 1 });
    expect(scoreGuess([9, 8, 7, 6], [1, 2, 3, 4])).toEqual({ bulls: 0, cows: 0 });
  });

  it('isValidCode rejects repeats and range errors', () => {
    expect(isValidCode([1, 2, 3, 4])).toBe(true);
    expect(isValidCode([1, 2, 3, 3])).toBe(false);
    expect(isValidCode([1, 2, 3, 10] as unknown as Code)).toBe(false);
  });
});

describe('cb core', () => {
  it('init requires two valid secrets', () => {
    expect(() => cb.init(1, {})).toThrow();
    expect(() =>
      cb.init(1, { secretP1: [1, 1, 2, 3], secretP2: [4, 3, 2, 1] })
    ).toThrow();
    const s = cb.init(1, CONF);
    expect(s.round).toBe(1);
    expect(cb.legal(s, 'p1').length).toBeGreaterThan(0);
    expect(cb.legal(s, 'p2').length).toBe(0);
  });

  it('p1 guesses against secretP2 and vice versa', () => {
    const s = cb.init(1, CONF);
    // p1's guess 4,3,2,1 equals secretP2 → solved
    const after = cb.apply(s, { code: [4, 3, 2, 1] }, 'p1');
    expect(after.guesses[0]!.bulls).toBe(4);
    expect(after.solvedBy).toEqual({ by: 'p1', round: 1 });
    expect(cb.status(after).over).toBe(true);
    expect(cb.status(after).winner).toBe('p1');
    expect(cb.status(after).scores).toEqual([1, 0]);
  });

  it('view redacts the opponent secret', () => {
    const s = cb.init(1, CONF);
    const v1 = cb.view(s, 'p1') as Record<string, unknown>;
    const v2 = cb.view(s, 'p2') as Record<string, unknown>;
    expect(v1['yourSecret']).toEqual([1, 2, 3, 4]);
    expect(v2['yourSecret']).toEqual([4, 3, 2, 1]);
    expect(JSON.stringify(v1)).not.toContain('secretP2');
    expect(JSON.stringify(v2)).not.toContain('secretP1');
  });

  it('apply throws on invalid guess / out of turn', () => {
    const s = cb.init(1, CONF);
    const snap = JSON.stringify(s);
    expect(() => cb.apply(s, { code: [1, 2, 3, 3] }, 'p1')).toThrow(); // repeat digit
    expect(() => cb.apply(s, { code: [0, 1, 2, 3] }, 'p2')).toThrow(); // not p2 turn
    expect(JSON.stringify(s)).toBe(snap);
  });

  it('both capped at 10 → fewer guesses wins; equal → draw', () => {
    // neither ever solves: play 10 rounds of [9,8,7,6]-style guesses
    let s = cb.init(1, { secretP1: [1, 2, 3, 4], secretP2: [5, 6, 7, 8] });
    let guard = 0;
    while (!cb.status(s).over && guard < 30) {
      guard++;
      const by = cb.turnOf(s);
      if (cb.legal(s, by).length === 0) break;
      s = cb.apply(s, { code: [9, 8, 7, 0] }, by);
    }
    const st = cb.status(s);
    expect(st.over).toBe(true);
    // both used 10 guesses, no solve → draw
    expect(st.winner).toBe('draw');
    expect(st.scores).toEqual([10, 10]);
  });

  it('determinism: same seed + same random guesses → identical', () => {
    for (const seed of [2, 61, 909]) {
      const a = playRandom(seed);
      const b = playRandom(seed);
      expect(JSON.stringify(a.state)).toBe(JSON.stringify(b.state));
    }
  });

  it('1,000 random playthroughs reach terminal state', () => {
    let n = 0;
    for (let i = 0; i < 1000; i++) {
      const { state } = playRandom(i);
      if (cb.status(state).over) n++;
    }
    expect(n).toBe(1000);
  });

  it('replay reproduces the same final state', () => {
    for (const seed of [2, 30, 444]) {
      const { state, log } = playRandom(seed);
      const r = replay(cb, seed, CONF, log);
      expect(JSON.stringify(r.state)).toBe(JSON.stringify(state));
    }
  });
});

describe('cb bot', () => {
  it('never makes an illegal move', () => {
    // cbBot is symmetric (it plays its own side); audit as p1 with secrets
    const conf = { secretP1: [1, 2, 3, 4], secretP2: [7, 3, 9, 0] };
    const r = auditBot(cb, cbBot, { games: 30, seed: 3, config: conf });
    expect(r.illegal).toBe(0);
    expect(r.played).toBeGreaterThan(0);
  });

  it('solves a fixed secret within 10 guesses (entropy works)', () => {
    let s = cb.init(1, { secretP1: [1, 2, 3, 4], secretP2: [7, 3, 9, 0] });
    let guard = 0;
    while (!cb.status(s).over && guard < 30) {
      guard++;
      const by = cb.turnOf(s);
      if (cb.legal(s, by).length === 0) break;
      // p1 plays the bot; p2 wastes guesses
      const a: Guess =
        by === 'p1' ? cbBot.decide(s, 'p1', () => 0) : { code: [9, 8, 7, 6] };
      s = cb.apply(s, a, by);
    }
    const st = cb.status(s);
    expect(st.winner).toBe('p1');
    // bot solved before the cap
    expect(st.scores![0]).toBeLessThanOrEqual(10);
  });
});
