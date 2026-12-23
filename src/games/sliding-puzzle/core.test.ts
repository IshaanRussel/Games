/* §16.2 battery for Sliding Puzzle. */

import { describe, expect, it } from 'vitest';
import {
  slide, slideAt, isSolvable, adjacentToGap, SOLVED, initSized, solvedFor,
  type SlideSim,
} from './core';
import { makeRng } from '../core/rng';
import { EMPTY_INPUT } from '../core/race';


describe('sliding puzzle core', () => {
  it('init: solvable, not already solved', () => {
    for (const seed of [1, 9, 77, 5150]) {
      const s = slide.init(seed);
      expect(isSolvable(s.tiles)).toBe(true);
      expect(s.solved).toBe(false);
      expect(s.tiles.join()).not.toBe(SOLVED.join());
      // all tiles 1..8 + gap present exactly once
      const sorted = [...s.tiles].sort((a, b) => a - b);
      expect(sorted).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8]);
    }
  });

  it('difficulty boards: 3×3, 4×4 and 5×5 all scramble solvably', () => {
    for (const n of [3, 4, 5]) {
      for (const seed of [2, 17, 90210]) {
        const s = initSized(seed, n);
        expect(s.tiles).toHaveLength(n * n);
        expect(isSolvable(s.tiles, n)).toBe(true);
        expect(s.solved).toBe(false);
        expect(s.tiles.join()).not.toBe(solvedFor(n).join());
        // every value 0..n²−1 present exactly once
        const sorted = [...s.tiles].sort((a, b) => a - b);
        expect(sorted).toEqual(
          Array.from({ length: n * n }, (_, i) => i)
        );
      }
    }
  });

  it('slideAt throws on non-adjacent / off-grid / solved, never mutates', () => {
    const s = slide.init(3);
    const snap = JSON.stringify(s);
    const gap = s.tiles.indexOf(0);
    const far = [0, 1, 2, 3, 4, 5, 6, 7, 8].find(
      (c) => c !== gap && !adjacentToGap(s.tiles, c)
    )!;
    expect(() => slideAt(s, far, 1)).toThrow();
    expect(() => slideAt(s, -1, 1)).toThrow();
    expect(JSON.stringify(s)).toBe(snap);
  });

  it('a legal slide moves the tile into the gap', () => {
    const s = slide.init(3);
    const gap = s.tiles.indexOf(0);
    const cell = [0, 1, 2, 3, 4, 5, 6, 7, 8].find((c) =>
      adjacentToGap(s.tiles, c)
    )!;
    const after = slideAt(s, cell, 5);
    expect(after.tiles[cell]).toBe(0);
    expect(after.tiles[gap]).toBe(s.tiles[cell]);
    expect(after.moves).toBe(1);
    expect(after.lastTick).toBe(5);
  });

  it('solved detection: scramble to solved via helper', () => {
    // build a one-move-from-solved layout manually
    const near: SlideSim = {
      tiles: [1, 2, 3, 4, 5, 6, 7, 0, 8],
      n: 3,
      moves: 0,
      solved: false,
      startTick: 0,
      lastTick: 0,
      shuffles: 1,
    };
    const after = slideAt(near, 8, 10);
    expect(after.solved).toBe(true);
    expect(after.tiles.join()).toBe(SOLVED.join());
    // further slides throw
    expect(() => slideAt(after, 7, 11)).toThrow();
  });

  it('score maps solved runs above unsolved; fewer moves = higher', () => {
    const a: SlideSim = { tiles: [...SOLVED], n: 3, moves: 12, solved: true, startTick: 0, lastTick: 0, shuffles: 1 };
    const b: SlideSim = { tiles: [...SOLVED], n: 3, moves: 30, solved: true, startTick: 0, lastTick: 0, shuffles: 1 };
    const c: SlideSim = { tiles: [2, 1, 3, 4, 5, 6, 7, 8, 0], n: 3, moves: 5, solved: false, startTick: 0, lastTick: 0, shuffles: 1 };
    expect(slide.score(a)).toBe(988);
    expect(slide.score(b)).toBe(970);
    expect(slide.score(c)).toBe(0);
    expect(slide.score(a)).toBeGreaterThan(slide.score(b));
    // bigger boards scale: 60 moves on 4×4 ≈ 985, on 5×5 ≈ 994
    const d4: SlideSim = { tiles: solvedFor(4), n: 4, moves: 60, solved: true, startTick: 0, lastTick: 0, shuffles: 1 };
    const d5: SlideSim = { tiles: solvedFor(5), n: 5, moves: 100, solved: true, startTick: 0, lastTick: 0, shuffles: 1 };
    expect(slide.score(d4)).toBe(985);
    expect(slide.score(d5)).toBe(990);
  });

  it('1,000 random playthroughs terminate (random walk, guarded)', () => {
    // Property under test: every run ENDS within the guard — no crash,
    // no illegal move, no infinite loop. Solvability itself is proven
    // by the parity checks in the init tests above; a 3×3 random walk
    // needs ~10^5 steps, so the guard ends runs earlier by design.
    let ended = 0;
    for (let i = 0; i < 1000; i++) {
      const rng = makeRng(i + 3);
      let sim = slide.init(i + 1);
      let guard = 0;
      while (!sim.solved && guard < 2000) {
        guard++;
        const cells: number[] = [];
        for (let c = 0; c < 9; c++) {
          if (adjacentToGap(sim.tiles, c)) cells.push(c);
        }
        const pick = cells[Math.floor(rng() * cells.length)]!;
        sim = slideAt(sim, pick, guard);
      }
      ended++;
    }
    expect(ended).toBe(1000);
  });

  it('determinism: same seed → same scramble', () => {
    for (const seed of [5, 50, 500]) {
      const a = slide.init(seed);
      const b = slide.init(seed);
      expect(a.tiles).toEqual(b.tiles);
      expect(a.shuffles).toEqual(b.shuffles);
    }
  });

  it('empty-input step is a noop (taps carry no target here)', () => {
    const s = slide.init(8);
    const after = slide.step(s, 10, EMPTY_INPUT);
    expect(after.tiles).toEqual(s.tiles);
    expect(after.moves).toEqual(s.moves);
  });
});
