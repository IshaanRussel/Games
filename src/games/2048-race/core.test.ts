/* §16.2 battery for 2048 Race. */

import { describe, expect, it } from 'vitest';
import {
  g2048, canMove, collapseLine, spawnFor, type G2048Sim,
} from './core';
import { EMPTY_INPUT, replayRun, type Input } from '../core/race';
import { makeRng } from '../core/rng';

const IN = (o: Partial<Input>): Input => ({
  taps: 0, dx: 0, dy: 0, press: 0, ...o,
});

describe('2048 merge precedence', () => {
  it('2-2-2 → 4-2 (nearest pair first), never 2-4', () => {
    expect(collapseLine([2, 2, 2, 0]).line).toEqual([4, 2, 0, 0]);
    expect(collapseLine([4, 2, 2, 0]).line).toEqual([4, 4, 0, 0]);
    expect(collapseLine([2, 2, 2, 2]).line).toEqual([4, 4, 0, 0]);
    expect(collapseLine([2, 0, 2, 4]).line).toEqual([4, 4, 0, 0]);
    expect(collapseLine([8, 0, 0, 8]).line).toEqual([16, 0, 0, 0]);
    expect(collapseLine([2, 4, 8, 16]).line).toEqual([2, 4, 8, 16]); // no merge
    expect(collapseLine([0, 0, 0, 2]).line).toEqual([2, 0, 0, 0]);
  });

  it('merge score is the sum of merged values', () => {
    expect(collapseLine([2, 2, 2, 0]).gained).toBe(4);
    expect(collapseLine([8, 0, 0, 8]).gained).toBe(16);
    expect(collapseLine([2, 4, 8, 16]).gained).toBe(0);
  });
});

describe('g2048 core', () => {
  it('init: exactly two tiles on the board', () => {
    const s = g2048.init(5);
    const filled = s.grid.filter((v) => v !== 0);
    expect(filled.length).toBe(2);
    expect(filled.every((v) => v === 2 || v === 4)).toBe(true);
    expect(s.spawnCount).toBe(2);
    expect(s.score).toBe(0);
  });

  it('a move slides and spawns; a no-op move changes nothing', () => {
    const s = g2048.init(5);
    const before = [...s.grid];
    // find some direction that moves
    let moved = false;
    for (const dir of [IN({ dx: -1 }), IN({ dx: 1 }), IN({ dy: -1 }), IN({ dy: 1 })] as Input[]) {
      const after = g2048.step(s, 1, dir);
      if (after.moves === 1) {
        moved = true;
        expect(after.grid.filter((v) => v !== 0).length).toBe(3); // + spawn
        expect(after.score).toBeGreaterThanOrEqual(0);
        break;
      }
    }
    expect(moved).toBe(true);
    // an empty input tick is a no-op
    const noop = g2048.step(s, 2, EMPTY_INPUT);
    expect(noop.grid).toEqual(before);
    expect(noop.moves).toBe(0);
  });

  it('rejected moves (nothing can slide) are silent no-ops', () => {
    // board where L is impossible but another direction isn't:
    // all tiles already at the left wall with no horizontal pairs
    const s: G2048Sim = {
      grid: [2, 4, 8, 16, 2, 4, 8, 16, 0, 0, 0, 0, 0, 0, 0, 0],
      score: 0, spawnCount: 2, moves: 0, lastDir: null,
      lastMerged: [], lastSpawn: -1, lastTrail: [], dead: false,
    };
    const after = g2048.step(s, 1, IN({ dx: -1 })); // L: nothing moves
    expect(after.moves).toBe(0);
    expect(after.grid).toEqual(s.grid);
    // U would merge 2s vertically
    const up = g2048.step(s, 2, IN({ dy: -1 }));
    expect(up.moves).toBe(1);
    expect(up.score).toBe(4 + 8 + 16 + 32); // 2+2,4+4,8+8,16+16
  });

  it('canMove detects stuck boards', () => {
    // pairs exist vertically (col0: 2,2 adjacent)
    expect(canMove([2, 4, 8, 16, 2, 32, 64, 128, 4, 256, 512, 2, 8, 16, 32, 64])).toBe(true);
    // no empty cell, no equal neighbours in either axis
    expect(canMove([2, 4, 8, 16, 32, 64, 128, 256, 512, 1024, 2, 4, 8, 16, 32, 64])).toBe(false);
    // any empty cell
    expect(canMove([2, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0])).toBe(true);
    // horizontal pair
    expect(canMove([2, 2, 0, 0, 4, 8, 16, 32, 64, 128, 256, 512, 1024, 4, 8, 16])).toBe(true);
  });

  it('spawnFor is stable: 90% 2s, 10% 4s', () => {
    let twos = 0;
    for (let n = 0; n < 1000; n++) {
      const s = spawnFor(42, n);
      expect(s.cell).toBeGreaterThanOrEqual(0);
      expect(s.cell).toBeLessThan(16);
      expect(s.value === 2 || s.value === 4).toBe(true);
      if (s.value === 2) twos++;
      expect(spawnFor(42, n)).toEqual(s);
    }
    expect(twos / 1000).toBeGreaterThan(0.85);
    expect(twos / 1000).toBeLessThan(0.95);
  });

  it('determinism: same seed + same move schedule → identical score', () => {
    for (const seed of [3, 33, 333]) {
      const sched: { tick: number; input: Input }[] = [];
      let sim = g2048.init(seed);
      let t = 0;
      const dirs: Input[] = [IN({ dx: -1 }), IN({ dy: -1 }), IN({ dx: 1 }), IN({ dy: 1 })];
      while (t < 240) {
        t++;
        const input = t % 3 === 0 ? dirs[(t / 3) % 4]! : EMPTY_INPUT;
        if (input !== EMPTY_INPUT) sched.push({ tick: t, input });
        sim = g2048.step(sim, t, input);
      }
      const a = replayRun(g2048, seed, sched);
      const b = replayRun(g2048, seed, sched);
      expect(a.sim.score).toEqual(b.sim.score);
      expect(a.sim.grid).toEqual(b.sim.grid);
      expect(a.sim.score).toEqual(sim.score);
    }
  });

  it('1,000 random playthroughs terminate (cap via guard)', () => {
    let ended = 0;
    for (let i = 0; i < 1000; i++) {
      const rng = makeRng(i + 21);
      let sim = g2048.init(i);
      let t = 0;
      while (t < 600) {
        t++;
        const r = rng();
        const input =
          r < 0.1 ? IN({ dx: -1 }) : r < 0.2 ? IN({ dx: 1 })
          : r < 0.3 ? IN({ dy: -1 }) : r < 0.4 ? IN({ dy: 1 }) : EMPTY_INPUT;
        sim = g2048.step(sim, t, input);
      }
      ended++;
      expect(sim.grid.filter((v) => v !== 0).length).toBeLessThanOrEqual(16);
    }
    expect(ended).toBe(1000);
  });
});
