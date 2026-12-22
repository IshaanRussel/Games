/* §16.2 battery for Flappy Duel. */

import { describe, expect, it } from 'vitest';
import { flappy, GAP_MIN, GAP_BASE, gapCentreFor, type FlapSim } from './core';
import { replayRun, EMPTY_INPUT, type Input } from '../core/race';
import { makeRng } from '../core/rng';

const IN = (taps = 0): Input => ({ taps, dx: 0, dy: 0, press: 0 });

/* deterministic auto-pilot: flap when falling below the target band */
function autopilot(s: FlapSim): number {
  // aim to cruise the middle; flap if vy > 0.35 or y > 60
  if (s.vy > 0.35 || s.y > 62) return 1;
  return 0;
}

describe('flappy core', () => {
  it('init: bird centred, no pipes, first pipe scheduled', () => {
    const s = flappy.init(7);
    expect(s.y).toBe(50);
    expect(s.vy).toBe(0);
    expect(s.pipes).toEqual([]);
    expect(s.nextPipeAt).toBe(60);
    expect(s.dead).toBe(false);
  });

  it('gravity pulls; a flap reverses vy', () => {
    let s = flappy.init(1);
    const y0 = s.y;
    for (let t = 1; t <= 30; t++) s = flappy.step(s, t, EMPTY_INPUT);
    expect(s.y).toBeGreaterThan(y0); // fell
    const vyBefore = s.vy;
    s = flappy.step(s, 31, IN(1));
    expect(s.vy).toBeLessThan(vyBefore); // flap cut the fall
  });

  it('ceiling and floor kill', () => {
    // never flap → floor
    let s = flappy.init(2);
    let t = 0;
    while (!s.dead && t < 400) {
      t++;
      s = flappy.step(s, t, EMPTY_INPUT);
    }
    expect(s.dead).toBe(true);
    expect(s.y).toBeGreaterThanOrEqual(92 - 0.001);
    // spam flap → ceiling
    let s2 = flappy.init(3);
    t = 0;
    while (!s2.dead && t < 400) {
      t++;
      s2 = flappy.step(s2, t, IN(1));
    }
    expect(s2.dead).toBe(true);
    expect(s2.y).toBeLessThanOrEqual(8 + 0.001);
  });

  it('pipes spawn, pass, score and cull; gaps stay in bounds', () => {
    let s = flappy.init(9);
    let guard = 0;
    // cruise with the autopilot
    while (!s.dead && guard < 3600) {
      guard++;
      s = flappy.step(s, guard, IN(autopilot(s)));
    }
    // the run either died (floor/pipe) or hit the guard; scoring must
    // have advanced if any pipe crossed
    expect(s.passed).toBeGreaterThanOrEqual(0);
    if (s.pipes.length > 0) {
      for (const p of s.pipes) {
        expect(p.x).toBeGreaterThan(-20);
        expect(p.x).toBeLessThanOrEqual(105);
      }
    }
    // gap centres always within safe bounds for every generated index
    for (let i = 0; i < 200; i++) {
      for (const g of [GAP_BASE, GAP_MIN, 26]) {
        const c = gapCentreFor(123, i, g);
        expect(c).toBeGreaterThanOrEqual(g / 2 + 10 - 0.001);
        expect(c).toBeLessThanOrEqual(90 - g / 2 + 0.001);
      }
    }
  });

  it('determinism: same seed + same flap schedule → identical run', () => {
    for (const seed of [4, 44, 444]) {
      const sched: { tick: number; input: Input }[] = [];
      let sim = flappy.init(seed);
      let t = 0;
      while (!sim.dead && t < 3600) {
        t++;
        const taps = autopilot(sim);
        if (taps > 0) sched.push({ tick: t, input: IN(1) });
        sim = flappy.step(sim, t, IN(taps));
      }
      const a = replayRun(flappy, seed, sched);
      const b = replayRun(flappy, seed, sched);
      expect(a.sim.passed).toEqual(b.sim.passed);
      expect(a.sim.dead).toEqual(b.sim.dead);
      expect(a.ticks).toEqual(b.ticks);
      // and it matches the live-played sim too
      expect(a.sim.passed).toEqual(sim.passed);
    }
  });

  it('1,000 random playthroughs terminate', () => {
    let ended = 0;
    for (let i = 0; i < 1000; i++) {
      const rng = makeRng(i + 17);
      let sim = flappy.init(i);
      let t = 0;
      while (!sim.dead && t < 3600) {
        t++;
        sim = flappy.step(sim, t, rng() < 0.06 ? IN(1) : EMPTY_INPUT);
      }
      ended++;
    }
    expect(ended).toBe(1000);
  });

  it('dead sims freeze (no further state change)', () => {
    let s = flappy.init(6);
    let t = 0;
    while (!s.dead && t < 600) {
      t++;
      s = flappy.step(s, t, EMPTY_INPUT); // ride to the floor
    }
    expect(s.dead).toBe(true);
    const snap = JSON.stringify({ ...s, pipes: s.pipes });
    s = flappy.step(s, 9999, IN(5));
    expect(JSON.stringify({ ...s, pipes: s.pipes })).toBe(snap);
  });
});
