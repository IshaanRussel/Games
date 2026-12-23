/* bot.ts — Four in a Row: alpha-beta, depth 4, centre-first ordering.
   Pure. Blocks open threes by search; never plays an illegal column. */

import {
  fir, landingRow, findLine, WIDTH, HEIGHT,
  type Grid, type Disc, type FirState, type Drop,
} from './core';
import type { PlayerId } from '../core/types';
import type { TurnBotSpec } from '../core/bot';

const ORDER = [3, 2, 4, 1, 5, 0, 6]; // centre first

/* bot.ts runs under the no-restricted-globals rule (§4): no Math.
   These tiny helpers replace Math.max/min/abs for finite numbers. */
const max2 = (a: number, b: number) => (a > b ? a : b);
const min2 = (a: number, b: number) => (a < b ? a : b);
const abs = (a: number) => (a < 0 ? -a : a);

const NEG_INF = -1e9;
const POS_INF = 1e9;

function winnerScore(g: Grid): number | null {
  const l = findLine(g);
  if (l) return l.winner === 'p1' ? 1 : -1;
  return null;
}

/* heuristic: count open lines. Positive = good for p1. */
function heuristic(g: Grid): number {
  const w = winnerScore(g);
  if (w !== null) return w * 1000;
  let s = 0;
  // prefer centre control
  for (let c = 0; c < WIDTH; c++) {
    for (let r = 0; r < HEIGHT; r++) {
      const v = g[c]![r]!;
      if (v === 0) continue;
      const centreBonus = 3 - abs(3 - c);
      s += (v === 1 ? 1 : -1) * centreBonus;
    }
  }
  // count 3-in-a-row with an open landing cell
  for (let c = 0; c < WIDTH; c++) {
    for (let r = 0; r < HEIGHT; r++) {
      const v = g[c]![r]!;
      if (v === 0) continue;
      for (const [dc, dr] of [[1, 0], [0, 1], [1, 1], [1, -1]] as [number, number][]) {
        let run = 1;
        let open = false;
        for (let k = 1; k < 4; k++) {
          const nc = c + dc * k;
          const nr = r + dr * k;
          if (nc < 0 || nc >= WIDTH || nr < 0 || nr >= HEIGHT) break;
          const nv = g[nc]![nr]!;
          if (nv === v) run++;
          else if (nv === 0) { open = true; break; }
          else break;
        }
        if (run >= 3 && open) s += (v === 1 ? 1 : -1) * 50;
      }
    }
  }
  return s;
}

function drop(g: Grid, col: number, who: 1 | 2): number | null {
  const r = landingRow(g, col);
  if (r === null) return null;
  g[col]![r] = who;
  return r;
}

function undrop(g: Grid, col: number, row: number) {
  g[col]![row] = 0;
}

function alphabeta(
  g: Grid,
  depth: number,
  alpha: number,
  beta: number,
  p1ToMove: boolean
): number {
  const w = winnerScore(g);
  if (w !== null) return w * 10000 + (p1ToMove ? -depth : depth);
  if (depth === 0) return heuristic(g);
  let best = p1ToMove ? NEG_INF : POS_INF;
  let a = alpha;
  let b = beta;
  for (const c of ORDER) {
    const r = drop(g, c, p1ToMove ? 1 : 2);
    if (r === null) continue;
    const v = alphabeta(g, depth - 1, a, b, !p1ToMove);
    undrop(g, c, r);
    if (p1ToMove) {
      best = max2(best, v);
      a = max2(a, v);
    } else {
      best = min2(best, v);
      b = min2(b, v);
    }
    if (b <= a) break;
  }
  if (best === NEG_INF || best === POS_INF) return heuristic(g); // no move
  return best;
}

export const firBot: TurnBotSpec<FirState, Drop> = {
  decide(state: FirState, me: PlayerId, _rng: () => number): Drop {
    void _rng;
    const iAmP1 = me === 'p1';
    // immediate win
    for (const c of ORDER) {
      const g = state.grid.map((col) => [...col] as Disc[]);
      const r = drop(g, c, iAmP1 ? 1 : 2);
      if (r === null) continue;
      if (winnerScore(g) === (iAmP1 ? 1 : -1)) return { col: c };
    }
    // immediate block
    for (const c of ORDER) {
      const g = state.grid.map((col) => [...col] as Disc[]);
      const r = drop(g, c, iAmP1 ? 2 : 1);
      if (r === null) continue;
      if (winnerScore(g) === (iAmP1 ? -1 : 1)) return { col: c };
    }
    // search depth 4
    let bestVal = iAmP1 ? -Infinity : Infinity;
    let bestCol = ORDER.find((c) => landingRow(state.grid, c) !== null) ?? 3;
    for (const c of ORDER) {
      const g = state.grid.map((col) => [...col] as Disc[]);
      const r = drop(g, c, iAmP1 ? 1 : 2);
      if (r === null) continue;
      const v = alphabeta(g, 3, -Infinity, Infinity, !iAmP1);
      undrop(g, c, r);
      if (iAmP1 ? v > bestVal : v < bestVal) {
        bestVal = v;
        bestCol = c;
      }
    }
    void fir;
    return { col: bestCol };
  },
};

/* ── difficulty variants (solo) ──────────────────────────────────────
   Easy: mostly random legal columns (takes a win only half the time).
   Normal: takes wins and blocks immediate threats, but never searches.
   Hard (firBot above): win + block + depth-4 alpha-beta. */

function legalCols(grid: Grid): number[] {
  return ORDER.filter((c) => landingRow(grid, c) !== null);
}

export const firBotEasy: TurnBotSpec<FirState, Drop> = {
  decide(state: FirState, me: PlayerId, rng: () => number): Drop {
    const iAmP1 = me === 'p1';
    const cols = legalCols(state.grid);
    if (cols.length === 0) return { col: 3 };
    /* grab an immediate win about half the time, otherwise drift */
    if (rng() < 0.5) {
      for (const c of cols) {
        const g = state.grid.map((col) => [...col] as Disc[]);
        const r = drop(g, c, iAmP1 ? 1 : 2);
        if (r === null) continue;
        if (winnerScore(g) === (iAmP1 ? 1 : -1)) return { col: c };
      }
    }
    return { col: cols[Math.floor(rng() * cols.length) % cols.length]! };
  },
};

export const firBotNormal: TurnBotSpec<FirState, Drop> = {
  decide(state: FirState, me: PlayerId, rng: () => number): Drop {
    const iAmP1 = me === 'p1';
    const cols = legalCols(state.grid);
    if (cols.length === 0) return { col: 3 };
    // immediate win
    for (const c of cols) {
      const g = state.grid.map((col) => [...col] as Disc[]);
      const r = drop(g, c, iAmP1 ? 1 : 2);
      if (r === null) continue;
      if (winnerScore(g) === (iAmP1 ? 1 : -1)) return { col: c };
    }
    // immediate block
    for (const c of cols) {
      const g = state.grid.map((col) => [...col] as Disc[]);
      const r = drop(g, c, iAmP1 ? 2 : 1);
      if (r === null) continue;
      if (winnerScore(g) === (iAmP1 ? -1 : 1)) return { col: c };
    }
    // no search: a random legal column
    return { col: cols[Math.floor(rng() * cols.length) % cols.length]! };
  },
};
