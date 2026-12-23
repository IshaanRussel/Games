/* §16.2 battery for Dots & Boxes. */

import { describe, expect, it } from 'vitest';
import { dab, boxEdges, TOTAL_EDGES, type DabState, type Edge } from './core';
import { dabBot } from './bot';
import { replay, type LoggedEvent } from '../core/referee';
import { makeRng } from '../core/rng';
import { auditBot } from '../core/bot';

function playRandom(seed: number): { state: DabState; log: LoggedEvent[] } {
  const rng = makeRng(seed);
  let s = dab.init(seed, {});
  const log: LoggedEvent[] = [];
  let seq = 0;
  let guard = 0;
  while (!dab.status(s).over && guard < 200) {
    guard++;
    const by = dab.turnOf(s);
    const legal = dab.legal(s, by);
    if (legal.length === 0) break;
    const a = legal[rng.int(legal.length)]!;
    s = dab.apply(s, a, by);
    log.push({ seq: seq++, actor_id: null, kind: 'move', data: { by, action: a } });
  }
  return { state: s, log };
}

describe('dab core', () => {
  it('init: 35 legal edges for p1, none for p2', () => {
    const s = dab.init(1, {});
    expect(dab.legal(s, 'p1')).toHaveLength(TOTAL_EDGES);
    expect(dab.legal(s, 'p2')).toHaveLength(0);
  });

  it('apply throws on taken/off-grid/out-of-turn and never mutates', () => {
    const s = dab.init(1, {});
    const snap = JSON.stringify(s);
    expect(() => dab.apply(s, { kind: 'h', c: 0, r: 0 }, 'p2')).toThrow(); // not p2's turn
    expect(() => dab.apply(s, { kind: 'h', c: 9, r: 0 }, 'p1')).toThrow(); // off grid
    const after = dab.apply(s, { kind: 'h', c: 0, r: 0 }, 'p1');
    expect(() => dab.apply(after, { kind: 'h', c: 0, r: 0 }, 'p2')).toThrow(); // taken
    expect(JSON.stringify(s)).toBe(snap);
  });

  it('completing a box scores and grants an extra turn', () => {
    let s = dab.init(1, {});
    // surround box (0,0) with p1 edges: h(0,0), h(0,1), v(0,0), v(1,0)
    s = dab.apply(s, { kind: 'h', c: 0, r: 0 }, 'p1');
    s = dab.apply(s, { kind: 'h', c: 3, r: 0 }, 'p2'); // elsewhere
    s = dab.apply(s, { kind: 'h', c: 0, r: 1 }, 'p1');
    s = dab.apply(s, { kind: 'h', c: 3, r: 1 }, 'p2'); // elsewhere
    s = dab.apply(s, { kind: 'v', c: 0, r: 0 }, 'p1');
    s = dab.apply(s, { kind: 'h', c: 3, r: 2 }, 'p2'); // elsewhere
    // p1 completes the box with the 4th edge — turn stays with p1
    expect(dab.turnOf(s)).toBe('p1');
    s = dab.apply(s, { kind: 'v', c: 1, r: 0 }, 'p1');
    expect(s.score).toEqual([1, 0]);
    expect(s.boxes[0]![0]).toBe(1);
    expect(dab.turnOf(s)).toBe('p1'); // extra turn
    expect(dab.status(s).over).toBe(false);
  });

  it('final scores: more boxes wins; equal is draw', () => {
    let s = dab.init(1, {});
    // play everything out via random legal moves
    let guard = 0;
    while (!dab.status(s).over && guard < 100) {
      guard++;
      const by = dab.turnOf(s);
      const ls = dab.legal(s, by);
      if (ls.length === 0) break;
      s = dab.apply(s, ls[0]!, by);
    }
    const st = dab.status(s);
    expect(st.over).toBe(true);
    expect(s.edges).toBe(TOTAL_EDGES);
    expect(st.scores![0] + st.scores![1]).toBe(12); // 4×3 boxes
    expect(st.winner === 'draw').toBe(st.scores![0] === st.scores![1]);
  });

  it('determinism: same seed twice → identical state', () => {
    for (const seed of [4, 51, 700]) {
      const a = playRandom(seed);
      const b = playRandom(seed);
      expect(JSON.stringify(a.state)).toBe(JSON.stringify(b.state));
    }
  });

  it('1,000 random playthroughs reach terminal state', () => {
    let n = 0;
    for (let i = 0; i < 1000; i++) {
      const { state } = playRandom(i);
      if (dab.status(state).over) n++;
    }
    expect(n).toBe(1000);
  });

  it('replay reproduces the same final state', () => {
    for (const seed of [4, 12, 333]) {
      const { state, log } = playRandom(seed);
      const r = replay(dab, seed, {}, log);
      expect(JSON.stringify(r.state)).toBe(JSON.stringify(state));
    }
  });

  it('boxEdges lists the four edges of a box', () => {
    const e = boxEdges(0, 0);
    expect(e).toHaveLength(4);
    expect(e.filter((x) => x.kind === 'h')).toHaveLength(2);
    expect(e.filter((x) => x.kind === 'v')).toHaveLength(2);
  });
});

describe('dab bot', () => {
  it('never makes an illegal move', () => {
    const r = auditBot(dab, dabBot, { games: 150, seed: 9 });
    expect(r.illegal).toBe(0);
    expect(r.played).toBeGreaterThan(0);
  });

  it('prefers completing a box over anything else', () => {
    let s = dab.init(1, {});
    // build box (1,1) with 3 p1 edges
    s = dab.apply(s, { kind: 'h', c: 1, r: 1 }, 'p1');
    s = dab.apply(s, { kind: 'h', c: 3, r: 0 }, 'p2');
    s = dab.apply(s, { kind: 'h', c: 1, r: 2 }, 'p1');
    s = dab.apply(s, { kind: 'h', c: 3, r: 1 }, 'p2');
    s = dab.apply(s, { kind: 'v', c: 1, r: 1 }, 'p1');
    s = dab.apply(s, { kind: 'h', c: 3, r: 2 }, 'p2');
    const a = dabBot.decide(s, 'p1', () => 0);
    // must be the 4th edge of box (1,1): v(2,1)
    expect(a).toEqual({ kind: 'v', c: 2, r: 1 } satisfies Edge);
  });

  it('beats a random mover most of the time (sanity)', () => {
    let botWins = 0;
    const N = 60;
    for (let seed = 0; seed < N; seed++) {
      const rng = makeRng(seed + 500);
      let s = dab.init(seed, {});
      let guard = 0;
      while (!dab.status(s).over && guard < 200) {
        guard++;
        const by = dab.turnOf(s);
        const ls = dab.legal(s, by);
        if (ls.length === 0) break;
        const a: Edge =
          by === 'p1'
            ? dabBot.decide(s, 'p1', () => rng())
            : ls[rng.int(ls.length)]!;
        s = dab.apply(s, a, by);
      }
      const st = dab.status(s);
      if (st.winner === 'p1') botWins++;
    }
    expect(botWins / N).toBeGreaterThan(0.6);
  });
});
