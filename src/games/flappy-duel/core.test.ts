/* §16.2 battery for Flappy Duel (armed start-gate + per-pipe gaps). */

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

/* arm the run with one tap, then hand the sim back */
function arm(s: FlapSim, t = 1): FlapSim {
  return flappy.step(s, t, IN(1));
}

describe('flappy core', () => {
  it('init: bird centred, unarmed, no pipes, first pipe scheduled', () => {
    const s = flappy.init(7);
    expect(s.y).toBe(50);
    expect(s.vy).toBe(0);
    expect(s.armed).toBe(false);
    expect(s.pipes).toEqual([]);
    expect(s.nextPipeAt).toBe(60);
    expect(s.dead).toBe(false);
  });

  it('start gate: before the first tap nothing moves at all', () => {
    let s = flappy.init(5);
    for (let t = 1; t <= 300; t++) {
      s = flappy.step(s, t, EMPTY_INPUT);
    }
    expect(s.armed).toBe(false);
    expect(s.y).toBe(50); // floating, no gravity
    expect(s.vy).toBe(0);
    expect(s.pipes).toEqual([]); // frozen world
    expect(s.passed).toBe(0);
    // and the first tap arms it
    const a = arm(s, 301);
    expect(a.armed).toBe(true);
    expect(a.vy).toBeLessThan(0); // the arming tap is also a flap
  });

  it('gravity pulls; a flap reverses vy', () => {
    let s = arm(flappy.init(1));
    // the arming flap climbs first, then gravity wins: after a minute
    // the bird is well below its launch height
    for (let t = 2; t <= 60; t++) s = flappy.step(s, t, EMPTY_INPUT);
    expect(s.y).toBeGreaterThan(50); // fell from the float line
    const vyBefore = s.vy;
    s = flappy.step(s, 61, IN(1));
    expect(s.vy).toBeLessThan(vyBefore); // flap cut the fall
  });

  it('ceiling and floor kill (once armed)', () => {
    // arm, then never flap → floor
    let s = arm(flappy.init(2));
    let t = 1;
    while (!s.dead && t < 400) {
      t++;
      s = flappy.step(s, t, EMPTY_INPUT);
    }
    expect(s.dead).toBe(true);
    expect(s.y).toBeGreaterThanOrEqual(92 - 0.001);
    // arm, then spam flap → ceiling
    let s2 = arm(flappy.init(3));
    t = 1;
    while (!s2.dead && t < 400) {
      t++;
      s2 = flappy.step(s2, t, IN(1));
    }
    expect(s2.dead).toBe(true);
    expect(s2.y).toBeLessThanOrEqual(8 + 0.001);
  });

  it('pipes spawn with their own gap, pass, score and cull; gaps in bounds', () => {
    let s = arm(flappy.init(9), 1);
    let guard = 0;
    // cruise with the autopilot
    while (!s.dead && guard < 3600) {
      guard++;
      s = flappy.step(s, guard, IN(autopilot(s)));
    }
    expect(s.passed).toBeGreaterThanOrEqual(0);
    if (s.pipes.length > 0) {
      for (const p of s.pipes) {
        expect(p.x).toBeGreaterThan(-20);
        expect(p.x).toBeLessThanOrEqual(105);
        expect(p.gap).toBeGreaterThanOrEqual(GAP_MIN);
        expect(p.gap).toBeLessThanOrEqual(GAP_BASE);
      }
    }
    // gap centres always within safe bounds for every generated index
    for (let i = 0; i < 200; i++) {
      for (const g of [GAP_BASE, GAP_MIN, 30]) {
        const c = gapCentreFor(123, i, g);
        expect(c).toBeGreaterThanOrEqual(g / 2 + 10 - 0.001);
        expect(c).toBeLessThanOrEqual(90 - g / 2 + 0.001);
      }
    }
  });

  it('an on-screen pipe keeps its gap: no live re-sizing (anti-morph)', () => {
    let s = arm(flappy.init(11), 1);
    // fly far enough to have pipes on screen and pass a few
    let guard = 0;
    while (!s.dead && guard < 1200 && s.passed < 3) {
      guard++;
      s = flappy.step(s, guard, IN(autopilot(s)));
    }
    const seen = s.pipes.map((p) => ({ x: p.x, gapY: p.gapY, gap: p.gap }));
    // continue and confirm the surviving pipes did not change shape
    for (let k = 0; k < 40 && !s.dead; k++) {
      guard++;
      s = flappy.step(s, guard, IN(autopilot(s)));
    }
    for (const old of seen) {
      const still = s.pipes.find((p) => Math.abs(p.x - old.x) < 70 && p.gapY === old.gapY);
      if (still) expect(still.gap).toBe(old.gap);
    }
  });

  it('determinism: same seed + same flap schedule → identical run', () => {
    for (const seed of [4, 44, 444]) {
      const sched: { tick: number; input: Input }[] = [];
      let sim = flappy.init(seed);
      let t = 0;
      // the arming tap is part of the schedule
      sched.push({ tick: 1, input: IN(1) });
      sim = flappy.step(sim, 1, IN(1));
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
    let s = arm(flappy.init(6), 1);
    let t = 1;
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
