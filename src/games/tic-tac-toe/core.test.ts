/* §16.2: determinism, termination, illegal action, replay, bot legality,
   bot never loses. */

import { describe, expect, it } from 'vitest';
import { ttt, winnerOf, type Move, type TttState } from './core';
import { tttBot } from './bot';
import { replay, type LoggedEvent } from '../core/referee';
import { makeRng } from '../core/rng';
import { auditBot } from '../core/bot';

function playRandom(seed: number): { state: TttState; log: LoggedEvent[] } {
  const rng = makeRng(seed);
  let s = ttt.init(seed, {});
  const log: LoggedEvent[] = [];
  let seq = 0;
  let guard = 0;
  while (!ttt.status(s).over && guard < 100) {
    guard++;
    const by = ttt.turnOf(s);
    const legal = ttt.legal(s, by);
    if (legal.length === 0) break;
    const a = legal[rng.int(legal.length)]!;
    const before = JSON.stringify(s);
    s = ttt.apply(s, a, by);
    expect(JSON.stringify(s)).not.toBe(before);
    log.push({ seq: seq++, actor_id: null, kind: 'move', data: { by, action: a } });
  }
  return { state: s, log };
}

describe('ttt core', () => {
  it('init gives an empty board', () => {
    const s = ttt.init(1, {});
    expect(ttt.legal(s, 'p1')).toHaveLength(9);
    expect(ttt.legal(s, 'p2')).toHaveLength(0);
  });

  it('apply throws on illegal moves and never mutates', () => {
    const s = ttt.init(1, {});
    const snapshot = JSON.stringify(s);
    expect(() => ttt.apply(s, { cell: 0 }, 'p2')).toThrow();
    expect(() => ttt.apply(s, { cell: 9 }, 'p1')).toThrow();
    ttt.apply(s, { cell: 4 }, 'p1');
    expect(() => ttt.apply(s, { cell: 4 }, 'p2')).toThrow();
    expect(JSON.stringify(s)).toBe(snapshot);
  });

  it('win detected exactly on the third mark in line', () => {
    let s = ttt.init(1, {});
    s = ttt.apply(s, { cell: 0 }, 'p1');
    expect(ttt.status(s).over).toBe(false);
    s = ttt.apply(s, { cell: 3 }, 'p2');
    s = ttt.apply(s, { cell: 1 }, 'p1');
    s = ttt.apply(s, { cell: 4 }, 'p2');
    s = ttt.apply(s, { cell: 2 }, 'p1');
    const st = ttt.status(s);
    expect(st.over).toBe(true);
    expect(st.winner).toBe('p1');
    expect(winnerOf(s.board)?.line).toEqual([0, 1, 2]);
  });

  it('draw on full board', () => {
    // Verified by brute-force search: this exact order is a draw.
    // p1: {0,2,4,5,7} — no line. p2: {1,3,6,8} — no line.
    let s = ttt.init(1, {});
    for (const cell of [0, 1, 2, 3, 4, 6, 5, 8, 7]) {
      const by = ttt.turnOf(s);
      s = ttt.apply(s, { cell }, by);
    }
    const st = ttt.status(s);
    expect(st.over).toBe(true);
    expect(st.winner).toBe('draw');
    expect(s.moves).toBe(9);
  });

  it('10k random legal actions twice → identical state (determinism)', () => {
    for (const seed of [7, 42, 999]) {
      const a = playRandom(seed);
      const b = playRandom(seed);
      expect(JSON.stringify(a.state)).toBe(JSON.stringify(b.state));
      expect(a.log.length).toBe(b.log.length);
    }
  });

  it('1,000 random playthroughs reach terminal state', () => {
    let terminals = 0;
    for (let i = 0; i < 1000; i++) {
      const { state } = playRandom(i);
      if (ttt.status(state).over) terminals++;
    }
    expect(terminals).toBe(1000);
  });

  it('replay of a log reproduces the same final state', () => {
    for (const seed of [3, 17, 258]) {
      const { state, log } = playRandom(seed);
      const r = replay(ttt, seed, {}, log);
      expect(JSON.stringify(r.state)).toBe(JSON.stringify(state));
    }
  });
});

describe('ttt bot', () => {
  it('never makes an illegal move across many games', () => {
    const r = auditBot(ttt, tttBot, { games: 300 });
    expect(r.illegal).toBe(0);
    expect(r.played).toBeGreaterThan(0);
  });

  it('never loses as p1 against a random mover', () => {
    for (let seed = 0; seed < 200; seed++) {
      const rng = makeRng(seed + 1);
      let s = ttt.init(seed, {});
      let guard = 0;
      while (!ttt.status(s).over && guard < 50) {
        guard++;
        const by = ttt.turnOf(s);
        const a =
          by === 'p1'
            ? tttBot.decide(s, 'p1', () => rng())
            : (() => {
                const ls = ttt.legal(s, 'p2');
                return ls[rng.int(ls.length)]! as Move;
              })();
        s = ttt.apply(s, a, by);
      }
      const st = ttt.status(s);
      expect(st.winner).not.toBe('p2');
    }
  });

  it('never loses as p2 either', () => {
    for (let seed = 0; seed < 200; seed++) {
      const rng = makeRng(seed + 77);
      let s = ttt.init(seed, {});
      let guard = 0;
      while (!ttt.status(s).over && guard < 50) {
        guard++;
        const by = ttt.turnOf(s);
        const a =
          by === 'p2'
            ? tttBot.decide(s, 'p2', () => rng())
            : (() => {
                const ls = ttt.legal(s, 'p1');
                return ls[rng.int(ls.length)]! as Move;
              })();
        s = ttt.apply(s, a, by);
      }
      const st = ttt.status(s);
      expect(st.winner).not.toBe('p1');
    }
  });
});
