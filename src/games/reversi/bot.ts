/* bot.ts — Reversi solo opponent (TurnBotSpec). Three strengths:
     easy   — random legal move
     normal — greedy: maximise flips + corner-weighted board value
     hard   — 2-ply minimax on the positional weights
   Pure; the rng argument (a [0,1) function) is the only entropy. */

import { flipsFor, type Cell, type RevMove, type RevState } from './core';
import type { PlayerId } from '../core/types';
import type { TurnBotSpec } from '../core/bot';

/* positional weights: corners dominate, X-squares (diagonal to corners)
   are classic traps, mid-edges are good */
const W: number[] = (() => {
  const w = new Array<number>(64).fill(1);
  const at = (x: number, y: number) => y * 8 + x;
  for (const [cx, cy] of [[0, 0], [7, 0], [0, 7], [7, 7]]) {
    w[at(cx!, cy!)] = 24;
  }
  for (const [cx, cy] of [[1, 1], [6, 1], [1, 6], [6, 6]]) {
    w[at(cx!, cy!)] = -8;
  }
  for (let i = 2; i < 6; i++) {
    w[at(i, 0)] = 5;
    w[at(i, 7)] = 5;
    w[at(0, i)] = 5;
    w[at(7, i)] = 5;
  }
  return w;
})();

const legalOn = (board: Cell[][], by: 1 | 2): RevMove[] => {
  const out: RevMove[] = [];
  for (let y = 0; y < 8; y++) {
    for (let x = 0; x < 8; x++) {
      if (board[y]![x] !== 0) continue;
      if (flipsFor(board, x, y, by).length > 0) out.push([x, y]);
    }
  }
  return out;
};

const applyTo = (board: Cell[][], m: RevMove, by: 1 | 2): Cell[][] => {
  const b = board.map((r) => r.slice());
  const flips = flipsFor(board, m[0], m[1], by);
  b[m[1]]![m[0]] = by;
  for (const [fx, fy] of flips) b[fy]![fx] = by;
  return b;
};

const evalBoard = (board: Cell[][], me: 1 | 2): number => {
  let s = 0;
  for (let y = 0; y < 8; y++) {
    for (let x = 0; x < 8; x++) {
      const c = board[y]![x]!;
      if (c === 0) continue;
      const v = W[y * 8 + x]!;
      s += c === me ? v : -v;
    }
  }
  return s;
};

/* the default bot (normal): greedy + corner weights, a dash of noise
   for variety. This is what auditBot and the solo screen run. */
export const reversiBot: TurnBotSpec<RevState, RevMove> = {
  decide(state: RevState, me: PlayerId, rng: () => number): RevMove {
    const by = me === 'p1' ? 1 : 2;
    const legal = legalOn(state.board, by);
    if (legal.length === 0) throw new Error('no legal move');
    let best = legal[0]!;
    let bestScore = -Infinity;
    for (const m of legal) {
      const flips = flipsFor(state.board, m[0], m[1], by);
      const s = flips.length + W[m[1] * 8 + m[0]]! * 1.5 + rng() * 0.01;
      if (s > bestScore) {
        bestScore = s;
        best = m;
      }
    }
    return best;
  },
};

/* hard: 2-ply minimax — my move, their best greedy reply, evaluate */
export function reversiBotHard(state: RevState, me: PlayerId, rng: () => number): RevMove {
  const by = me === 'p1' ? 1 : 2;
  const legal = legalOn(state.board, by);
  if (legal.length === 0) throw new Error('no legal move');
  let best = legal[0]!;
  let bestScore = -Infinity;
  for (const m of legal) {
    const mine = applyTo(state.board, m, by);
    const their = by === 1 ? 2 : 1;
    let worst = Infinity;
    for (const t of legalOn(mine, their)) {
      const v = evalBoard(applyTo(mine, t, their), by);
      if (v < worst) worst = v;
    }
    const total = (worst === Infinity ? evalBoard(mine, by) + 12 : worst) + rng() * 0.01;
    if (total > bestScore) {
      bestScore = total;
      best = m;
    }
  }
  return best;
}

/* easy: uniform random legal move */
export function reversiBotEasy(state: RevState, me: PlayerId, rng: () => number): RevMove {
  const by = me === 'p1' ? 1 : 2;
  const legal = legalOn(state.board, by);
  if (legal.length === 0) throw new Error('no legal move');
  return legal[Math.floor(rng() * legal.length)]!;
}
