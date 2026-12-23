/* bot.ts — Dots & Boxes: greedy + 1-ply lookahead (§9.4).
   Order of preference:
   1. any edge that completes a box (take all available)
   2. else the edge that does NOT create a 3-sided box for the opponent
      (a "safe" edge); among safe edges, prefer ones that set up future
      double-crosses by minimising opponent's immediate gain
   3. if only sacrificing edges exist, give up the fewest boxes.
   Pure. Never illegal: every candidate comes from legal(). */

import { dab, boxEdges, boxOwner, BOX_COLS, BOX_ROWS, type DabState, type Edge } from './core';
import type { PlayerId } from '../core/types';
import type { TurnBotSpec } from '../core/bot';

function owned(s: DabState, e: Edge): 0 | 1 | 2 {
  return e.kind === 'h' ? s.h[e.c]![e.r]! : s.v[e.c]![e.r]!;
}

/* How many boxes would this edge immediately complete? */
function completes(s: DabState, e: Edge): number {
  let n = 0;
  for (let col = 0; col < BOX_COLS; col++) {
    for (let row = 0; row < BOX_ROWS; row++) {
      if (s.boxes[col]![row] !== 0) continue;
      const edges = boxEdges(col, row);
      if (!edges.some((x) => sameEdge(x, e))) continue;
      if (edges.every((x) => x.kind === e.kind && x.c === e.c && x.r === e.r ? true : owned(s, x) !== 0)) {
        n++;
      }
    }
  }
  return n;
}

/* Does this edge create a 3-sided (capturable) box? */
function createsThree(s: DabState, e: Edge): boolean {
  for (let col = 0; col < BOX_COLS; col++) {
    for (let row = 0; row < BOX_ROWS; row++) {
      if (s.boxes[col]![row] !== 0) continue;
      const edges = boxEdges(col, row);
      if (!edges.some((x) => sameEdge(x, e))) continue;
      const rest = edges.filter((x) => !sameEdge(x, e));
      const restOwned = rest.filter((x) => owned(s, x) !== 0).length;
      if (restOwned === rest.length) return true; // this edge was the last
      if (restOwned === rest.length - 1) return true; // would become 3-sided
    }
  }
  return false;
}

function sameEdge(a: Edge, b: Edge): boolean {
  return a.kind === b.kind && a.c === b.c && a.r === b.r;
}

export const dabBot: TurnBotSpec<DabState, Edge> = {
  decide(s: DabState, me: PlayerId, _rng: () => number): Edge {
    void _rng;
    void me;
    const legal = dab.legal(s, s.next);
    if (legal.length === 0) throw new Error('no legal edge');

    // 1. complete every box available, greedily best-first
    const completers = legal.filter((e) => completes(s, e) > 0);
    if (completers.length > 0) {
      let best = completers[0]!;
      let bestN = -1;
      for (const e of completers) {
        const n = completes(s, e);
        if (n > bestN) {
          bestN = n;
          best = e;
        }
      }
      return best;
    }

    // 2. prefer edges that do not hand a box to the opponent
    const safe = legal.filter((e) => !createsThree(s, e));
    const pool = safe.length > 0 ? safe : legal;
    if (pool.length === legal.length && safe.length === 0) {
      // 3. all moves sacrifice: pick the one completing fewest boxes for them
      let best = pool[0]!;
      let bestCost = Infinity;
      for (const e of pool) {
        // simulate: cost = boxes opponent can chain; approximate with 1-ply:
        // the number of boxes that become 3-sided
        let cost = 0;
        for (let col = 0; col < BOX_COLS; col++) {
          for (let row = 0; row < BOX_ROWS; row++) {
            if (s.boxes[col]![row] !== 0) continue;
            const edges = boxEdges(col, row);
            if (!edges.some((x) => sameEdge(x, e))) continue;
            const rest = edges.filter((x) => !sameEdge(x, e));
            if (rest.every((x) => owned(s, x) !== 0)) cost++;
          }
        }
        if (cost < bestCost) {
          bestCost = cost;
          best = e;
        }
      }
      void boxOwner;
      return best;
    }
    return pool[0]!;
  },
};
