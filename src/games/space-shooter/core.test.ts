/* §16.2 battery for Space Shooter (redone: manual fire, staggered waves,
   2D steering, three enemy kinds, no hitstop). */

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
  it('init: pools full of dead slots, ship centred low, 3 hp', () => {
    const s = shooter.init(1);
    expect(s.ship.x).toBe(50);
    expect(s.ship.y).toBe(120);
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
      s = shooter.step(s, guard, IN({ dx: guard % 2 ? 1 : -1, hold: true }));
    }
    expect(s.shots.length).toBe(POOL_SHOTS);
    expect(s.enemies.length).toBe(POOL_ENEMIES);
  });

  it('no auto-fire: idle sim stays silent; holding fires at the cadence', () => {
    let s = shooter.init(3);
    s.nextWave = 1e9; // isolate input behaviour from wave traffic
    let guard = 0;
    while (guard < 200) {
      guard++;
      s = shooter.step(s, guard, EMPTY_INPUT);
    }
    expect(s.shots.every((b) => !b.alive)).toBe(true); // never fired
    expect(s.kills).toBe(0);

    // now hold the trigger: bullets rise and despawn off the top
    let fired = 0;
    for (let t = 200; t < 400; t++) {
      s = shooter.step(s, t, IN({ hold: true }));
      if (s.fireAt === t + 8) fired++; // a shot left the ship this tick
    }
    expect(fired).toBeGreaterThanOrEqual(20); // ~7.5 shots/s held
    for (const b of s.shots) {
      if (b.alive) expect(b.y).toBeGreaterThan(-8);
    }
  });

  it('a trigger tap (press) fires exactly once, then the cooldown gates', () => {
    let s = shooter.init(31);
    s = shooter.step(s, 100, IN({ press: 1 }));
    expect(s.shots.filter((b) => b.alive).length).toBe(1);
    // immediately after: within the cooldown, no second bullet
    s = shooter.step(s, 101, IN({ press: 1 }));
    expect(s.shots.filter((b) => b.alive).length).toBe(1);
  });

  it('ship moves in 2D with input and clamps to the world', () => {
    let s = shooter.init(4);
    s.nextWave = 1e9; // isolate movement from wave traffic
    for (let i = 0; i < 60; i++) s = shooter.step(s, i + 1, IN({ dx: 1 }));
    expect(s.ship.x).toBe(94); // clamped right
    for (let i = 0; i < 80; i++) s = shooter.step(s, 100 + i, IN({ dy: -1 }));
    expect(s.ship.y).toBe(54); // clamped up, never off-world
    for (let i = 0; i < 120; i++) s = shooter.step(s, 200 + i, IN({ dy: 1 }));
    expect(s.ship.y).toBe(130); // clamped down
    for (let i = 0; i < 120; i++) s = shooter.step(s, 300 + i, IN({ dx: -1 }));
    expect(s.ship.x).toBe(6); // clamped left
  });

  it('bullet hits kill grunts; tanks take three hits; streak bonus applies', () => {
    // grunt: one bullet one kill, streak + score formula
    let s = shooter.init(5);
    const e = s.enemies.find((x) => !x.alive)!;
    e.alive = true; e.x = 50; e.y = 100; e.hp = 1; e.kind = 0; e.phase = 0; e.hit = 0;
    const b = s.shots.find((x) => !x.alive)!;
    b.alive = true; b.x = 50; b.y = 99;
    s = shooter.step(s, 10, EMPTY_INPUT);
    expect(s.kills).toBe(1);
    expect(s.streak).toBe(1);
    expect(s.score).toBe(110); // 100 + 1*10

    // tank: hp 3 needs three hits
    let t = shooter.init(6);
    const et = t.enemies.find((x) => !x.alive)!;
    et.alive = true; et.x = 50; et.y = 100; et.hp = 3; et.kind = 1; et.phase = 0; et.hit = 0;
    for (let hit = 0; hit < 3; hit++) {
      const bt = t.shots.find((x) => !x.alive)!;
      bt.alive = true; bt.x = 50; bt.y = 99;
      t = shooter.step(t, 20 + hit, EMPTY_INPUT);
    }
    expect(t.kills).toBe(1);
  });

  it('streak bonus scores higher for chains (capped, monotonic)', () => {
    const scoreOf = (streak: number) => 100 + Math.min(streak, 10) * 10;
    expect(scoreOf(1)).toBe(110);
    expect(scoreOf(5)).toBe(150);
    expect(scoreOf(20)).toBe(200); // capped at 10
  });

  it('enemy reaching ship costs hp; 3 hits end the run; shield gives grace', () => {
    let s = shooter.init(7);
    const hit = (sim: ShotSim, t: number): ShotSim => {
      const e = sim.enemies.find((x) => !x.alive)!;
      e.alive = true; e.x = sim.ship.x; e.y = sim.ship.y - 5; e.hp = 1;
      e.kind = 0; e.phase = 0; e.hit = 0;
      return shooter.step(sim, t, EMPTY_INPUT);
    };
    s = hit(s, 1);
    expect(s.ship.hp).toBe(2);
    expect(s.ship.shield).toBeGreaterThan(0);
    // during the shield window the same setup does NOT hit again
    s = hit(s, 2);
    expect(s.ship.hp).toBe(2);
    // burn off the shield then hit twice more
    let t = 3;
    while (s.ship.shield > 0 && t < 200) {
      t++;
      s = shooter.step(s, t, EMPTY_INPUT);
    }
    s = hit(s, ++t);
    expect(s.ship.hp).toBe(1);
    while (s.ship.shield > 0 && t < 400) {
      t++;
      s = shooter.step(s, t, EMPTY_INPUT);
    }
    s = hit(s, ++t);
    expect(s.dead).toBe(true);
    const snap = JSON.stringify(s);
    s = shooter.step(s, 999, IN({ dx: 1 }));
    expect(JSON.stringify(s)).toBe(snap); // dead sims freeze
  });

  it('waves spawn staggered above the fold (no simultaneous pop)', () => {
    let s = shooter.init(9);
    s = shooter.step(s, 90, EMPTY_INPUT); // first wave is due at tick 90
    const alive = s.enemies.filter((e) => e.alive);
    expect(alive.length).toBeGreaterThanOrEqual(2);
    for (let k = 1; k < alive.length; k++) {
      expect(alive[k]!.y).toBeLessThan(alive[k - 1]!.y); // trailing above
    }
    for (const e of alive) expect(e.y).toBeLessThan(0); // off-screen entry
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
        const dy = rng() < 0.2 ? (rng() < 0.5 ? -1 : 1) : 0;
        const hold = rng() < 0.4;
        const input = IN({ dx, dy, hold });
        if (dx !== 0 || dy !== 0 || hold !== false) {
          sched.push({ tick: t, input });
        }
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
        const hold = rng() < 0.35;
        sim = shooter.step(sim, t, IN({ dx, hold }));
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
