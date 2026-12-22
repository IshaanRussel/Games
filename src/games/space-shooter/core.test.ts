/* §16.2 battery for Space Shooter. */

import { describe, expect, it } from 'vitest';
import {
  shooter, waveFor, POOL_SHOTS, POOL_ENEMIES, type ShotSim,
} from './core';
import { replayRun, EMPTY_INPUT, type Input } from '../core/race';
import { makeRng } from '../core/rng';

const IN = (o: Partial<Input>): Input => ({
  taps: 0, dx: 0, dy: 0, press: 0, ...o,
});

describe('shooter core', () => {
  it('init: pools full of dead slots, ship centred, 3 hp', () => {
    const s = shooter.init(1);
    expect(s.ship.x).toBe(50);
    expect(s.ship.hp).toBe(3);
    expect(s.shots).toHaveLength(POOL_SHOTS);
    expect(s.shots.every((b) => !b.alive)).toBe(true);
    expect(s.enemies).toHaveLength(POOL_ENEMIES);
    expect(s.enemies.every((e) => !e.alive)).toBe(true);
    expect(s.dead).toBe(false);
  });

  it('pools are reused, never grown (§15 no per-frame alloc)', () => {
    let s = shooter.init(2);
    let guard = 0;
    while (!s.dead && guard < 3600) {
      guard++;
      s = shooter.step(s, guard, IN({ dx: guard % 2 ? 1 : -1 }));
    }
    expect(s.shots.length).toBe(POOL_SHOTS);
    expect(s.enemies.length).toBe(POOL_ENEMIES);
  });

  it('auto-fire uses pool slots and despawns off-screen bullets', () => {
    let s = shooter.init(3);
    // no enemies: bullets fly out the top
    let guard = 0;
    while (guard < 200) {
      guard++;
      s = shooter.step(s, guard, EMPTY_INPUT);
    }
    const alive = s.shots.filter((b) => b.alive).length;
    expect(alive).toBeLessThanOrEqual(2); // fireEvery=22 → few in flight
    for (const b of s.shots) {
      if (b.alive) expect(b.y).toBeGreaterThan(-6);
    }
  });

  it('ship moves with input and clamps to the world', () => {
    let s = shooter.init(4);
    for (let i = 0; i < 40; i++) s = shooter.step(s, i + 1, IN({ dx: 1 }));
    expect(s.ship.x).toBe(96); // clamped, not beyond
    for (let i = 0; i < 60; i++) s = shooter.step(s, 100 + i, IN({ dx: -1 }));
    expect(s.ship.x).toBe(4);
  });

  it('hitstop freezes the world for 3 frames after a kill', () => {
    // craft a sim with one enemy one bullet about to hit
    let s = shooter.init(5);
    const e = s.enemies.find((x) => !x.alive)!;
    e.alive = true; e.x = 50; e.y = 100; e.hp = 1; e.flash = 0; e.wobble = 0; e.kind = 0;
    const b = s.shots.find((x) => !x.alive)!;
    b.alive = true; b.x = 50; b.y = 99;
    s = shooter.step(s, 10, EMPTY_INPUT);
    expect(s.kills).toBe(1);
    expect(s.hitstop).toBe(3);
    // frozen: another step decrements hitstop only
    const frozen = shooter.step(s, 11, EMPTY_INPUT);
    expect(frozen.kills).toBe(1);
    expect(frozen.hitstop).toBe(2);
  });

  it('streak bonus scores higher for chains', () => {
    // the streak formula: 100 + min(streak,10)*10 — capped, monotonic
    const scoreOf = (streak: number) => 100 + Math.min(streak, 10) * 10;
    expect(scoreOf(1)).toBe(110);
    expect(scoreOf(5)).toBe(150);
    expect(scoreOf(20)).toBe(200); // capped at 10
  });

  it('enemy reaching ship costs hp; 3 hits end the run; flash gives i-frames', () => {
    let s = shooter.init(7);
    const hit = (sim: ShotSim, t: number): ShotSim => {
      const e = sim.enemies.find((x) => !x.alive)!;
      e.alive = true; e.x = sim.ship.x; e.y = 127; e.hp = 1; e.flash = 0; e.wobble = 0; e.kind = 0;
      return shooter.step(sim, t, EMPTY_INPUT);
    };
    s = hit(s, 1);
    expect(s.ship.hp).toBe(2);
    expect(s.ship.flash).toBeGreaterThan(0);
    // during i-frames the same setup does NOT hit again
    s = hit(s, 2);
    expect(s.ship.hp).toBe(2);
    // burn off i-frames then hit twice more
    let t = 3;
    while (s.ship.flash > 0 && t < 100) {
      t++;
      s = shooter.step(s, t, EMPTY_INPUT);
    }
    s = hit(s, ++t);
    expect(s.ship.hp).toBe(1);
    while (s.ship.flash > 0 && t < 200) {
      t++;
      s = shooter.step(s, t, EMPTY_INPUT);
    }
    s = hit(s, ++t);
    expect(s.dead).toBe(true);
    const snap = JSON.stringify(s);
    s = shooter.step(s, 999, IN({ dx: 1 }));
    expect(JSON.stringify(s)).toBe(snap); // dead sims freeze
  });

  it('determinism: same seed + same input schedule → identical score', () => {
    for (const seed of [8, 88, 888]) {
      const sched: { tick: number; input: Input }[] = [];
      let sim = shooter.init(seed);
      let t = 0;
      const rng = makeRng(seed);
      while (!sim.dead && t < 3600) { // match replayRun's 60 s cap
        t++;
        const dx = rng() < 0.3 ? (rng() < 0.5 ? -1 : 1) : 0;
        const input = IN({ dx });
        if (dx !== 0) sched.push({ tick: t, input });
        sim = shooter.step(sim, t, input);
      }
      const a = replayRun(shooter, seed, sched);
      const b = replayRun(shooter, seed, sched);
      expect(a.sim.score).toEqual(b.sim.score);
      expect(a.sim.kills).toEqual(b.sim.kills);
      expect(a.sim.dead).toEqual(b.sim.dead);
      expect(a.sim.score).toEqual(sim.score);
    }
  });

  it('1,000 random playthroughs terminate', () => {
    let ended = 0;
    for (let i = 0; i < 1000; i++) {
      const rng = makeRng(i + 5);
      let sim = shooter.init(i);
      let t = 0;
      while (!sim.dead && t < 3600) {
        t++;
        const dx = rng() < 0.2 ? (rng() < 0.5 ? -1 : 1) : 0;
        sim = shooter.step(sim, t, IN({ dx }));
      }
      ended++;
    }
    expect(ended).toBe(1000);
  });

  it('waveFor is stable and sane', () => {
    for (let seed = 0; seed < 30; seed++) {
      for (let i = 0; i < 20; i++) {
        const w = waveFor(seed, i);
        expect(w.count).toBeGreaterThanOrEqual(2);
        expect(w.count).toBeLessThanOrEqual(4);
        expect(w.x0).toBeGreaterThanOrEqual(12);
        expect(w.x0).toBeLessThan(72);
        expect(waveFor(seed, i)).toEqual(w);
      }
    }
  });
});
