/* bot.ts — Tic Tac Toe: unbeatable minimax. Pure.
   The maximizing perspective is fixed (p1 maximizes). When the bot is
   p1 it picks the max-value move; when it is p2 it picks the min-value
   move. search() only branches on whose turn it is inside the tree. */

import { emptyCells, winnerOf, type Board, type TttState, type Move } from './core';
import type { PlayerId } from '../core/types';
import type { TurnBotSpec } from '../core/bot';

function search(b: Board, depth: number, p1ToMove: boolean): number {
  const w = winnerOf(b);
  if (w) return w.winner === 'p1' ? 10 - depth : depth - 10;
  const cells = emptyCells(b);
  if (cells.length === 0) return 0;
  let best = p1ToMove ? -1e9 : 1e9;
  for (const c of cells) {
    b[c] = p1ToMove ? 1 : 2;
    const v = search(b, depth + 1, !p1ToMove);
    b[c] = 0;
    best = p1ToMove ? (v > best ? v : best) : (v < best ? v : best);
  }
  return best;
}

export const tttBot: TurnBotSpec<TttState, Move> = {
  decide(state: TttState, me: PlayerId, _rng: () => number): Move {
    void _rng;
    const iAmP1 = me === 'p1';
    const cells = emptyCells(state.board);
    let bestVal = iAmP1 ? -1e9 : 1e9;
    let bestCell = cells[0]!;
    for (const c of cells) {
      const b = [...state.board] as Board;
      b[c] = iAmP1 ? 1 : 2;
      const v = search(b, 1, !iAmP1);
      if (iAmP1 ? v > bestVal : v < bestVal) {
        bestVal = v;
        bestCell = c;
      }
    }
    return { cell: bestCell };
  },
};
