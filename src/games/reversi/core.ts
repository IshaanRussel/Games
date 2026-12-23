/* core.ts — Reversi (Othello). Pure. 8×8 board; place a disc to flip
   every straight bracketed line of the opponent's discs. A side with
   no legal move is skipped automatically (derived in turnOf); the game
   ends when nobody can move or the board fills. Standard 4 centre
   discs to start. The turn-engine contract (§9.1). */

import type { PlayerId, TurnGame, Config, PublicView } from '../core/types';

export type Cell = 0 | 1 | 2; // 0 empty, 1 p1 (dark), 2 p2 (light)

export interface RevState {
  board: Cell[][]; // 8×8, board[y][x]
  last: [number, number] | null; // last placed cell (flip anim anchor)
  flipped: [number, number][]; // cells flipped by the last move (anim)
}

export type RevMove = [number, number]; // [x, y]

const N = 8;
const DIRS: [number, number][] = [
  [0, -1], [1, -1], [1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0], [-1, -1],
];

function blank(): Cell[][] {
  const b: Cell[][] = [];
  for (let y = 0; y < N; y++) b.push(new Array<Cell>(N).fill(0));
  return b;
}

/* discs bracketed on one ray, as cell coords */
function rayFlips(
  board: Cell[][], x: number, y: number, dx: number, dy: number, me: 1 | 2
): [number, number][] {
  const path: [number, number][] = [];
  let cx = x + dx;
  let cy = y + dy;
  while (cy >= 0 && cy < N && cx >= 0 && cx < N) {
    const c = board[cy]![cx]!;
    if (c === 0) return [];
    if (c === me) return path;
    path.push([cx, cy]);
    cx += dx;
    cy += dy;
  }
  return [];
}

/* every disc a placement at (x,y) would flip (all 8 rays) */
export function flipsFor(
  board: Cell[][], x: number, y: number, me: 1 | 2
): [number, number][] {
  if (y < 0 || y >= N || x < 0 || x >= N) return [];
  if (board[y]![x] !== 0) return [];
  const out: [number, number][] = [];
  for (const [dx, dy] of DIRS) out.push(...rayFlips(board, x, y, dx, dy, me));
  return out;
}

function legalFor(board: Cell[][], by: 1 | 2): RevMove[] {
  const out: RevMove[] = [];
  for (let y = 0; y < N; y++) {
    for (let x = 0; x < N; x++) {
      if (board[y]![x] !== 0) continue;
      if (flipsFor(board, x, y, by).length > 0) out.push([x, y]);
    }
  }
  return out;
}

/* whose disc sits on state.last (null on a fresh board) */
function whoPlaced(state: RevState): PlayerId | null {
  if (!state.last) return null;
  const c = state.board[state.last[1]]![state.last[0]]!;
  if (c === 1) return 'p1';
  if (c === 2) return 'p2';
  return null;
}

function counts(board: Cell[][]): [number, number] {
  let p1 = 0;
  let p2 = 0;
  for (const row of board) {
    for (const c of row) {
      if (c === 1) p1++;
      else if (c === 2) p2++;
    }
  }
  return [p1, p2];
}

export const reversi: TurnGame<RevState, RevMove> = {
  meta: {
    id: 'reversi',
    title: 'Reversi',
    blurb: 'Flip lines. Own the board.',
    archetype: 'turn',
    tags: ['turn', 'think'],
    icon: 'shuffle',
    rules: [
      'Place a disc to flip a bracketed line of theirs.',
      'No legal move? The turn passes.',
      'Both stuck — or board full — highest count wins.',
      '45 seconds per move, or the clock picks for you.',
    ],
    supportsSolo: true,
    supportsRandom: true,
    skinId: 'reversi',
  },
  init(_seed: number, _config: Config) {
    const board = blank();
    board[3]![3] = 2;
    board[3]![4] = 1;
    board[4]![3] = 1;
    board[4]![4] = 2;
    return { board, last: null, flipped: [] };
  },
  legal(state: RevState, by: PlayerId): RevMove[] {
    return legalFor(state.board, by === 'p1' ? 1 : 2);
  },
  apply(state: RevState, action: RevMove, by: PlayerId): RevState {
    const me = by === 'p1' ? 1 : 2;
    const [x, y] = action;
    if (x < 0 || x >= N || y < 0 || y >= N) throw new Error('off the board');
    if (state.board[y]![x] !== 0) throw new Error('cell taken');
    const flips = flipsFor(state.board, x, y, me);
    if (flips.length === 0) throw new Error('no flip');
    const board = state.board.map((r) => r.slice());
    board[y]![x] = me;
    for (const [fx, fy] of flips) board[fy]![fx] = me;
    return { board, last: [x, y], flipped: flips };
  },
  turnOf(state: RevState): PlayerId {
    const lastWas = whoPlaced(state);
    if (lastWas === null) return 'p1'; // fresh game
    const next: PlayerId = lastWas === 'p1' ? 'p2' : 'p1';
    if (legalFor(state.board, next === 'p1' ? 1 : 2).length > 0) return next;
    /* next is stuck: the mover goes again if they can */
    if (legalFor(state.board, lastWas === 'p1' ? 1 : 2).length > 0) return lastWas;
    return next; // nobody can move; status() ends it
  },
  status(state: RevState) {
    const [p1, p2] = counts(state.board);
    const full = p1 + p2 === N * N;
    const stuck =
      legalFor(state.board, 1).length === 0 &&
      legalFor(state.board, 2).length === 0 &&
      p1 + p2 > 4; // not the fresh board
    if (!full && !stuck) return { over: false };
    if (p1 === p2) return { over: true, winner: 'draw' as const, scores: [p1, p2] };
    return { over: true, winner: (p1 > p2 ? 'p1' : 'p2') as PlayerId, scores: [p1, p2] };
  },
  view(state: RevState, _as: PlayerId): PublicView {
    /* open information: both sides see everything */
    return {
      board: state.board,
      last: state.last,
      flipped: state.flipped,
    };
  },
};
