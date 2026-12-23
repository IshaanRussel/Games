/* core.ts — Dots & Boxes. Pure. 5×5 dots → 4×4 = 16 boxes.
   Edges: horizontal (h[c][r], c 0..3, r 0..4) and vertical (v[c][r],
   c 0..4, r 0..3). Box b(col,row) is complete when its four edges exist.
   Completing a box scores and keeps the turn (§10.3 extra turns). */

import type { PlayerId, TurnGame, Config, PublicView } from '../core/types';

export type Owner = 0 | 1 | 2;
export type Edge = { kind: 'h' | 'v'; c: number; r: number };

export interface DabState {
  h: Owner[][]; // 4 × 5 — h[c][r] = horizontal edge between dot (c,r) and (c+1,r)
  v: Owner[][]; // 5 × 4 — v[c][r] = vertical edge between dot (c,r) and (c,r+1)
  boxes: Owner[][]; // 4 × 4 — owner of each box (0 unclaimed)
  score: [number, number]; // [p1, p2] completed boxes
  next: PlayerId;
  edges: number; // total claimed
}

const DC = 4; // boxes across
const DR = 4; // boxes down

function blank(): DabState {
  const h: Owner[][] = [];
  for (let c = 0; c < DC; c++) h.push(new Array(5).fill(0) as Owner[]);
  const v: Owner[][] = [];
  for (let c = 0; c < DC + 1; c++) v.push(new Array(DR).fill(0) as Owner[]);
  const boxes: Owner[][] = [];
  for (let c = 0; c < DC; c++) boxes.push(new Array(DR).fill(0) as Owner[]);
  return { h, v, boxes, score: [0, 0], next: 'p1', edges: 0 };
}

export function boxEdges(col: number, row: number): Edge[] {
  return [
    { kind: 'h', c: col, r: row }, // bottom
    { kind: 'h', c: col, r: row + 1 }, // top
    { kind: 'v', c: col, r: row }, // left
    { kind: 'v', c: col + 1, r: row }, // right
  ];
}

function edgeOwned(s: DabState, e: Edge): Owner {
  return e.kind === 'h' ? s.h[e.c]![e.r]! : s.v[e.c]![e.r]!;
}

export function boxOwner(s: DabState, col: number, row: number): Owner {
  const edges = boxEdges(col, row);
  if (edges.some((e) => edgeOwned(s, e) === 0)) return 0;
  return s.boxes[col]![row]!;
}

function totalEdges() {
  return DC * 5 + (DC + 1) * DR; // 20 + 20 = 40
}

export const dab: TurnGame<DabState, Edge> = {
  meta: {
    id: 'dots-and-boxes',
    title: 'Dots & Boxes',
    blurb: 'Claim edges. Complete boxes.',
    archetype: 'turn',
    tags: ['turn', 'think'],
    icon: 'flame',
    rules: [
      'Tap between two dots to claim that edge.',
      'Completing a box scores it and grants another turn.',
      'Most boxes when the grid is full wins.',
      'Equal boxes is a draw.',
    ],
    supportsSolo: true,
    supportsRandom: true,
    skinId: 'dots-and-boxes',
  },

  init(seed: number, _config: Config): DabState {
    void seed;
    return blank();
  },

  legal(s: DabState, by: PlayerId): Edge[] {
    if (s.next !== by) return [];
    const out: Edge[] = [];
    for (let c = 0; c < DC; c++) {
      for (let r = 0; r < 5; r++) {
        if (s.h[c]![r] === 0) out.push({ kind: 'h', c, r });
      }
    }
    for (let c = 0; c < DC + 1; c++) {
      for (let r = 0; r < DR; r++) {
        if (s.v[c]![r] === 0) out.push({ kind: 'v', c, r });
      }
    }
    return out;
  },

  apply(s: DabState, a: Edge, by: PlayerId): DabState {
    if (s.next !== by) throw new Error('not your turn');
    const who: Owner = by === 'p1' ? 1 : 2;
    const next: DabState = {
      h: s.h.map((col) => [...col] as Owner[]),
      v: s.v.map((col) => [...col] as Owner[]),
      boxes: s.boxes.map((col) => [...col] as Owner[]),
      score: [s.score[0], s.score[1]] as [number, number],
      next: s.next,
      edges: s.edges + 1,
    };
    if (a.kind === 'h') {
      if (a.c < 0 || a.c >= DC || a.r < 0 || a.r > 4) throw new Error('off grid');
      if (s.h[a.c]![a.r] !== 0) throw new Error('edge taken');
      next.h[a.c]![a.r] = who;
    } else {
      if (a.c < 0 || a.c > DC || a.r < 0 || a.r >= DR) throw new Error('off grid');
      if (s.v[a.c]![a.r] !== 0) throw new Error('edge taken');
      next.v[a.c]![a.r] = who;
    }
    // resolve boxes around this edge; each completion scores + keeps turn
    let gained = 0;
    for (let col = 0; col < DC; col++) {
      for (let row = 0; row < DR; row++) {
        if (next.boxes[col]![row] !== 0) continue;
        const edges = boxEdges(col, row);
        if (edges.every((e) => edgeOwned(next, e) !== 0)) {
          next.boxes[col]![row] = who;
          next.score[by === 'p1' ? 0 : 1] += 1;
          gained++;
        }
      }
    }
    // extra turn only if a box was completed (§10.3)
    next.next = gained > 0 ? by : (by === 'p1' ? 'p2' : 'p1');
    return next;
  },

  turnOf(s: DabState): PlayerId {
    return s.next;
  },

  status(s: DabState) {
    if (s.edges < totalEdges()) return { over: false };
    const [a, b] = s.score;
    if (a === b) return { over: true, winner: 'draw' as const, scores: s.score };
    return {
      over: true,
      winner: a > b ? ('p1' as const) : ('p2' as const),
      scores: s.score,
    };
  },

  view(s: DabState, _as: PlayerId): PublicView {
    void _as;
    return {
      h: s.h.map((col) => [...col]),
      v: s.v.map((col) => [...col]),
      boxes: s.boxes.map((col) => [...col]),
      score: [...s.score] as [number, number],
      next: s.next,
    };
  },
};

export const BOX_COLS = DC;
export const BOX_ROWS = DR;
export const TOTAL_EDGES = totalEdges();
