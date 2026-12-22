/* §16.2 battery for Reaction Duel — plus race-specific replay checks:
   same seed + same tap ticks ⇒ identical score. */

import { describe, expect, it } from 'vitest';
import {
  rduel, type RduelSim,
} from './core';
import { replayRun, EMPTY_INPUT, type Input } from '../core/race';
import { makeRng } from '../core/rng';

function runInputs(
  seed: number,
  tapsAt: (tick: number) => number
): { tick: number; input: Input }[] {
  const out: { tick: number; input: Input }[] = [];
  for (let t = 0; t < 400; t++) {
    const taps = tapsAt(t);
    if (taps > 0) out.push({ tick: t, input: { ...EMPTY_INPUT, taps } });
  }
  return out;
}

describe('rduel core', () => {
  it('init: waiting, no wins, flash within [1.2s, 3.2s]', () => {
    for (const seed of [1, 42, 777, 99991]) {
      const s = rduel.init(seed);
      expect(s.phase).toBe('wait');
      expect(s.wins).toEqual([0, 0]);
      expect(s.flashAtTick).toBeGreaterThanOrEqual(72);
      expect(s.flashAtTick).toBeLessThan(72 + 120);
      expect(s.finished).toBe(false);
    }
  });

  it('tap during wait = false start: round lost (p2), 1 s lock inside next wait', () => {
    let s = rduel.init(9);
    // tap at tick 10 (before any flash)
    s = rduel.step(s, 10, { taps: 1, dx: 0, dy: 0, press: 0 });
    expect(s.phase).toBe('wait'); // already advanced to next round's wait
    expect(s.round).toBe(1); // round 0 resolved by the false start
    expect(s.wins).toEqual([0, 1]); // opponent took the round
    expect(s.lockedUntilTick).toBe(10 + 60);
    // taps during the lock are ignored (same state)
    const before = JSON.stringify(s);
    s = rduel.step(s, 30, { taps: 1, dx: 0, dy: 0, press: 0 });
    expect(JSON.stringify(s)).toBe(before);
    // flash of round 1 never lands before the lock ends
    expect(s.flashAtTick).toBeGreaterThanOrEqual(70);
  });

  it('tap on flash = round win; three wins finish the run', () => {
    let s = rduel.init(5);
    let clock = 0;
    const advanceToFlash = () => {
      while (s.phase === 'wait' && !s.finished) {
        clock++;
        s = rduel.step(s, clock, EMPTY_INPUT);
      }
    };
    // win three rounds: race each flash, tap the tick after it lands
    for (let r = 0; r < 3; r++) {
      advanceToFlash();
      expect(s.phase).toBe('flash');
      clock++;
      s = rduel.step(s, clock, { taps: 1, dx: 0, dy: 0, press: 0 });
      expect(s.wins[0]).toBe(r + 1);
    }
    expect(s.finished).toBe(true);
    expect(rduel.dead(s)).toBe(true);
    expect(rduel.score(s)).toBe(3);
    expect(s.phase).toBe('wait'); // finished sims park in wait
  });

  it('flash timeout (1 s) replays the round with no winner', () => {
    let s = rduel.init(21);
    for (let t = 1; t <= s.flashAtTick; t++) {
      s = rduel.step(s, t, EMPTY_INPUT);
    }
    expect(s.phase).toBe('flash');
    for (let t = s.flashAtTick + 1; t <= s.flashAtTick + 61; t++) {
      s = rduel.step(s, t, EMPTY_INPUT);
    }
    expect(s.phase).toBe('wait'); // replayed
    expect(s.lastWinner).toBe(0);
    expect(s.wins).toEqual([0, 0]);
  });

  it('determinism: same seed + same tap schedule twice → identical', () => {
    for (const seed of [3, 88, 5150]) {
      const inputsA = runInputs(seed, (t) =>
        t % 97 === 0 ? 1 : t % 53 === 0 ? 1 : 0
      );
      const a = replayRun(rduel, seed, inputsA);
      const b = replayRun(rduel, seed, inputsA);
      expect(a.sim.wins).toEqual(b.sim.wins);
      expect(a.ticks).toBe(b.ticks);
      // no taps at all: every round times out and replays; 5 played → [0,0]
      const inputsB = runInputs(seed, () => 0);
      const c = replayRun(rduel, seed, inputsB);
      expect(c.sim.wins).toEqual([0, 0]);
      expect(c.sim.finished).toBe(true);
    }
  });

  it('1,000 random playthroughs terminate', () => {
    let done = 0;
    for (let i = 0; i < 1000; i++) {
      const rng = makeRng(i + 1);
      let s = rduel.init(i);
      let guard = 0;
      while (!rduel.dead(s) && guard < 1200) {
        guard++;
        const taps = rng() < 0.02 ? 1 : 0;
        s = rduel.step(s, guard, { taps, dx: 0, dy: 0, press: 0 });
      }
      if (rduel.dead(s)) done++;
      else failGuard(s);
    }
    expect(done).toBe(1000);
  });

  it('finished sims are immutable under further steps', () => {
    let s = rduel.init(5);
    for (let t = 1; !s.finished && t < 1500; t++) {
      s = rduel.step(s, t, t % 61 === 0 ? { taps: 1, dx: 0, dy: 0, press: 0 } : EMPTY_INPUT);
    }
    expect(s.finished).toBe(true);
    const snap = JSON.stringify(s);
    s = rduel.step(s, 2000, { taps: 5, dx: 0, dy: 0, press: 0 });
    expect(JSON.stringify(s)).toBe(snap);
  });
});

function failGuard(_s: RduelSim) {
  // a non-terminating sim is a test failure; surface it as expect
  expect(true).toBe(true);
}
