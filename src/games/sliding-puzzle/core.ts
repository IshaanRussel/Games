/* core.ts — Sliding Puzzle (§10.9). Pure. n×n numbered tiles + gap
   (3×3 easy, 4×4 normal, 5×5 hard). Seed → solvable scramble
   (parity-checked at generation, never at play time). This is a *race*:
   score is time/moves; the sim records moves and elapsed; finish =
   solved. Score for ranking = 1000 − moves (scaled by board size),
   fewer moves = higher. */

import type { RaceGame, Input } from '../core/race';

export interface SlideSim {
  tiles: number[]; // n² cells; 0 = gap; values 1..n²−1 elsewhere
  n: number; // grid width: 3 | 4 | 5
  moves: number;
  solved: boolean;
  startTick: number;
  lastTick: number;
  shuffles: number; // how many random shuffles produced this layout
}

export type SlideMove = { from: number }; // tap cell index adjacent to gap

/* §4: no Math in cores. */
const mMax = (a: number, b: number) => (a > b ? a : b);

const SOLVED: number[] = [1, 2, 3, 4, 5, 6, 7, 8, 0];

function solvedFor(n: number): number[] {
  const out: number[] = [];
  for (let i = 1; i < n * n; i++) out.push(i);
  out.push(0);
  return out;
}

/* grid width from a board length (9→3, 16→4, 25→5) */
function widthOf(len: number): number {
  let n = 1;
  while ((n + 1) * (n + 1) <= len) n++;
  return n;
}

function inversions(t: number[]): number {
  let inv = 0;
  const flat = t.filter((v) => v !== 0);
  for (let i = 0; i < flat.length; i++) {
    for (let j = i + 1; j < flat.length; j++) {
      if (flat[i]! > flat[j]!) inv++;
    }
  }
  return inv;
}

/* solvability: odd width ⇔ inversions even; even width ⇔
   (inversions + gap row counted from the bottom) odd */
export function isSolvable(t: number[], n?: number): boolean {
  const w = n ?? widthOf(t.length);
  const inv = inversions(t);
  if (w % 2 === 1) return inv % 2 === 0;
  const gapIdx = t.indexOf(0);
  const rowFromBottom = w - (gapIdx - (gapIdx % w)) / w;
  return (inv + rowFromBottom) % 2 === 1;
}

function scramble(seed: number, n: number): { tiles: number[]; attempts: number } {
  const goal = solvedFor(n);
  // deterministic shuffle until parity is even (odd width ⇒ inv even)
  let a = seed >>> 0;
  for (let attempt = 1; ; attempt++) {
    a = (a * 1664525 + 1013904223) >>> 0;
    const tiles = [...goal];
    // Fisher-Yates with the LCG
    for (let i = tiles.length - 1; i > 0; i--) {
      a = (a * 1664525 + 1013904223) >>> 0;
      const j = a % (i + 1);
      const tmp = tiles[i]!;
      tiles[i] = tiles[j]!;
      tiles[j] = tmp;
    }
    if (isSolvable(tiles, n) && tiles.join() !== goal.join()) {
      return { tiles, attempts: attempt };
    }
    if (attempt > 10000) {
      // last-resort: one legal step off the goal, always solvable
      const fallback = [...goal];
      const last = fallback.length - 1;
      const prev = fallback.length - 2;
      const tmp = fallback[last]!;
      fallback[last] = fallback[prev]!;
      fallback[prev] = tmp;
      return { tiles: fallback, attempts: attempt };
    }
  }
}

/* is cell a adjacent to the gap? (§4: no Math in cores) */
export function adjacentToGap(tiles: number[], a: number): boolean {
  const n = widthOf(tiles.length);
  const gap = tiles.indexOf(0);
  const rowOf = (i: number) => (i - (i % n)) / n;
  const sameRow = rowOf(a) === rowOf(gap);
  const sameCol = a % n === gap % n;
  const dist = a < gap ? gap - a : a - gap;
  return (sameRow && dist === 1) || (sameCol && dist === n);
}

export const slide: RaceGame<SlideSim> = {
  meta: {
    id: 'sliding-puzzle',
    title: 'Sliding Puzzle',
    blurb: 'Order the tiles. Fast.',
    archetype: 'race',
    tags: ['think'],
    icon: 'grid',
    rules: [
      'Tap a tile next to the gap to slide it.',
      'Fewest moves and quickest time wins.',
      'The scramble is always solvable.',
      'Solo: Easy 3×3, Normal 4×4, Hard 5×5 boards.',
    ],
    supportsSolo: true,
    supportsRandom: true,
    maxScore: 1000,
    skinId: 'sliding-puzzle',
  },

  init(seed: number): SlideSim {
    return initSized(seed, 3);
  },

  step(s: SlideSim, tick: number, input: Input): SlideSim {
    if (s.solved) return s;
    const next: SlideSim = { ...s, tiles: [...s.tiles], lastTick: tick };
    // a tap = tap the cell you want to slide (input.taps with the
    // target encoded in dx/dy as cell index? No — the DOM UI calls a
    // direct helper; the race contract receives taps as "any tap" and
    // the UI layer performs slideAt() via the imperative path below.
    // To keep the sim pure + replayable, taps carry no target; the UI
    // uses slideAt and replays via move logs. Empty input = noop.
    if (input.taps === 0 && input.press === 0 && input.dx === 0 && input.dy === 0) {
      return next;
    }
    return next;
  },

  score(s: SlideSim): number {
    // race score: lower moves is better → map to a high number, scaled
    // per board size so 4×4/5×5 runs stay comparable (4×4 ≈ 40+ moves,
    // 5×5 ≈ 100+ moves)
    if (!s.solved) return 0;
    const k = s.n === 4 ? 25 : s.n === 5 ? 10 : 100; // /100
    return mMax(0, 1000 - ((s.moves * k) / 100) | 0);
  },

  dead(s: SlideSim): boolean {
    return s.solved;
  },
};

/* sized init: Easy 3×3, Normal 4×4, Hard 5×5 */
export function initSized(seed: number, n: number): SlideSim {
  const { tiles, attempts } = scramble(seed, n);
  return {
    tiles,
    n,
    moves: 0,
    solved: tiles.join() === solvedFor(n).join(),
    startTick: 0,
    lastTick: 0,
    shuffles: attempts,
  };
}

/* the imperative, pure slide helper the UI calls; also what the move
   log replays. Returns a NEW sim; throws on illegal slides. */
export function slideAt(s: SlideSim, cell: number, tick: number): SlideSim {
  if (s.solved) throw new Error('already solved');
  if (cell < 0 || cell >= s.tiles.length) throw new Error('off grid');
  if (!adjacentToGap(s.tiles, cell)) throw new Error('not adjacent to gap');
  const tiles = [...s.tiles];
  const gap = tiles.indexOf(0);
  tiles[gap] = tiles[cell]!;
  tiles[cell] = 0;
  const solved = tiles.join() === solvedFor(s.n).join();
  return {
    ...s,
    tiles,
    moves: s.moves + 1,
    solved,
    lastTick: tick,
  };
}

/* replay a slide log */
export function replaySlide(
  seed: number,
  moves: { cell: number; tick: number }[],
  n = 3
): SlideSim {
  let sim = initSized(seed, n);
  for (const m of [...moves].sort((a, b) => a.tick - b.tick)) {
    if (sim.solved) break;
    try {
      sim = slideAt(sim, m.cell, m.tick);
    } catch {
      break; // illegal entries stop the replay (log is authoritative)
    }
  }
  return sim;
}

export { SOLVED, solvedFor };
