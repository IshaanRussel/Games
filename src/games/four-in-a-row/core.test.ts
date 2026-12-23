/* §16.2 battery for Four in a Row. */

import { describe, expect, it } from 'vitest';
import { fir, landingRow, findLine, type FirState } from './core';
import { firBot } from './bot';
import { replay, type LoggedEvent } from '../core/referee';
import { makeRng } from '../core/rng';
import { auditBot } from '../core/bot';

function playRandom(seed: number): { state: FirState; log: LoggedEvent[] } {
  const rng = makeRng(seed);
  let s = fir.init(seed, {});
  const log: LoggedEvent[] = [];
  let seq = 0;
  let guard = 0;
  while (!fir.status(s).over && guard < 100) {
    guard++;
    const by = fir.turnOf(s);
    const legal = fir.legal(s, by);
    if (legal.length === 0) break;
    const a = legal[rng.int(legal.length)]!;
    s = fir.apply(s, a, by);
    log.push({ seq: seq++, actor_id: null, kind: 'move', data: { by, action: a } });
  }
  return { state: s, log };
}

describe('fir core', () => {
  it('init is empty; p1 has 7 legal drops, p2 none', () => {
    const s = fir.init(1, {});
    expect(fir.legal(s, 'p1')).toHaveLength(7);
    expect(fir.legal(s, 'p2')).toHaveLength(0);
  });

  it('gravity: first disc in a column lands at row 0', () => {
    const s = fir.init(1, {});
    const after = fir.apply(s, { col: 3 }, 'p1');
    expect(after.grid[3]![0]).toBe(1);
    expect(after.grid[3]![1]).toBe(0);
  });

  it('landingRow reports full columns as null', () => {
    let s = fir.init(1, {});
    s = fir.apply(s, { col: 0 }, 'p1');
    s = fir.apply(s, { col: 0 }, 'p2');
    expect(s.grid[0]![0]).toBe(1); // first disc at the bottom
    expect(s.grid[0]![1]).toBe(2); // second stacked above it
    expect(landingRow(s.grid, 0)).toBe(2); // next would land on row 2
    expect(fir.legal(s, 'p1').map((d) => d.col)).toContain(0);
    // fill the column completely
    for (let i = 0; i < 4; i++) {
      s = fir.apply(s, { col: 0 }, i % 2 === 0 ? 'p1' : 'p2');
    }
    expect(landingRow(s.grid, 0)).toBeNull();
    expect(fir.legal(s, 'p1').map((d) => d.col)).not.toContain(0);
  });

  it('apply throws on full column / off board / out of turn, no mutation', () => {
    let s = fir.init(1, {});
    for (let i = 0; i < 6; i++) {
      s = fir.apply(s, { col: 2 }, i % 2 === 0 ? 'p1' : 'p2');
    }
    const snap = JSON.stringify(s);
    expect(() => fir.apply(s, { col: 2 }, 'p1')).toThrow();
    expect(() => fir.apply(s, { col: 9 }, 'p1')).toThrow();
    expect(() => fir.apply(s, { col: 1 }, 'p2')).toThrow(); // not p2's turn
    expect(JSON.stringify(s)).toBe(snap);
  });

  it('horizontal, vertical, and both diagonal wins are detected', () => {
    // horizontal for p1: row 0 across cols 0-3
    let s = fir.init(1, {});
    for (const [col, by] of [
      [0, 'p1'], [6, 'p2'], [1, 'p1'], [6, 'p2'],
      [2, 'p1'], [6, 'p2'], [3, 'p1'],
    ] as [number, 'p1' | 'p2'][]) {
      s = fir.apply(s, { col }, by);
    }
    expect(fir.status(s).winner).toBe('p1');

    // vertical for p2 (p1 wastes column 6)
    let v = fir.init(1, {});
    for (const [col, by] of [
      [6, 'p1'], [0, 'p2'], [6, 'p1'], [0, 'p2'],
      [6, 'p1'], [0, 'p2'], [6, 'p1'], [0, 'p2'],
    ] as [number, 'p1' | 'p2'][]) {
      v = fir.apply(v, { col }, by);
    }
    expect(fir.status(v).winner).toBe('p2');

    // diagonal (dr=1): p1 at (0,0),(1,0),(2,0) then (3,0)? build via findLine on raw grid
    const g: number[][] = [[], [], [], [], [], [], []];
    g[0] = [1, 2, 0, 0, 0, 0];
    g[1] = [2, 1, 0, 0, 0, 0];
    g[2] = [2, 2, 1, 0, 0, 0];
    g[3] = [2, 2, 2, 1, 0, 0];
    g[4] = [0, 0, 0, 0, 0, 0];
    g[5] = [0, 0, 0, 0, 0, 0];
    g[6] = [0, 0, 0, 0, 0, 0];
    // ascending diagonal: (0,0)=1,(1,1)=1,(2,2)=1,(3,3)=1 — set above
    g[1]![1] = 1; g[2]![2] = 1; g[3]![3] = 1;
    expect(findLine(g as never)?.winner).toBe('p1');
  });

  it('determinism: same seed + random legal actions twice → identical', () => {
    for (const seed of [5, 88, 1337]) {
      const a = playRandom(seed);
      const b = playRandom(seed);
      expect(JSON.stringify(a.state)).toBe(JSON.stringify(b.state));
    }
  });

  it('1,000 random playthroughs reach terminal state', () => {
    let terminals = 0;
    for (let i = 0; i < 1000; i++) {
      const { state } = playRandom(i);
      if (fir.status(state).over) terminals++;
    }
    expect(terminals).toBe(1000);
  });

  it('replay reproduces the same final state', () => {
    for (const seed of [9, 31, 402]) {
      const { state, log } = playRandom(seed);
      const r = replay(fir, seed, {}, log);
      expect(JSON.stringify(r.state)).toBe(JSON.stringify(state));
    }
  });
});

describe('fir bot', () => {
  it('never makes an illegal move', () => {
    const r = auditBot(fir, firBot, { games: 120, seed: 5 });
    expect(r.illegal).toBe(0);
    expect(r.played).toBeGreaterThan(0);
  });

  it('takes an immediate win as p1', () => {
    let s = fir.init(1, {});
    for (const [col, by] of [
      [0, 'p1'], [6, 'p2'], [1, 'p1'], [6, 'p2'], [2, 'p1'], [6, 'p2'],
    ] as [number, 'p1' | 'p2'][]) {
      s = fir.apply(s, { col }, by);
    }
    const a = firBot.decide(s, 'p1', () => 0);
    expect(a.col).toBe(3); // completes 0-1-2-3 on row 0
    expect(fir.status(fir.apply(s, a, 'p1')).winner).toBe('p1');
  });

  it('blocks an immediate loss as p2', () => {
    let s = fir.init(1, {});
    for (const [col, by] of [
      [0, 'p1'], [6, 'p2'], [1, 'p1'], [6, 'p2'], [2, 'p1'],
    ] as [number, 'p1' | 'p2'][]) {
      s = fir.apply(s, { col }, by);
    }
    // p1 threatens 0-1-2-3; it is p2's turn
    const a = firBot.decide(s, 'p2', () => 0);
    expect(a.col).toBe(3);
    const after = fir.apply(s, a, 'p2');
    expect(fir.status(after).over).toBe(false);
  });
});
