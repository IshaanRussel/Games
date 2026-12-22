/* core.ts — Sliding Puzzle (§10.9). Pure. 3×3 numbered tiles + gap.
   Seed → solvable scramble (parity-checked at generation, never at
   play time). This is a *race*: score is time/moves; the sim records
   moves and elapsed; finish = solved. Score for ranking = 1000 − moves
   (fewer moves = higher), ties broken by duration at the server. */

import type { RaceGame, Input } from '../core/race';

export interface SlideSim {
  tiles: number[]; // 9 cells; 0 = gap; values 1..8 elsewhere
  moves: number;
  solved: boolean;
  startTick: number;
  lastTick: number;
  shuffles: number; // how many random shuffles produced this layout
}

export type SlideMove = { from: number }; // tap cell index adjacent to gap

const SOLVED: number[] = [1, 2, 3, 4, 5, 6, 7, 8, 0];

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

/* odd-width puzzle: solvable ⇔ inversions even */
export function isSolvable(t: number[]): boolean {
  return inversions(t) % 2 === 0;
}

function scramble(seed: number): { tiles: number[]; attempts: number } {
  // deterministic shuffle until parity is even (odd width ⇒ inv even)
  let a = seed >>> 0;
  for (let attempt = 1; ; attempt++) {
    a = (a * 1664525 + 1013904223) >>> 0;
    const tiles = [...SOLVED];
    // Fisher-Yates with the LCG
    for (let i = tiles.length - 1; i > 0; i--) {
      a = (a * 1664525 + 1013904223) >>> 0;
      const j = a % (i + 1);
      const tmp = tiles[i]!;
      tiles[i] = tiles[j]!;
      tiles[j] = tmp;
    }
    if (isSolvable(tiles) && tiles.join() !== SOLVED.join()) {
      return { tiles, attempts: attempt };
    }
    if (attempt > 10000) return { tiles: [1, 2, 3, 4, 5, 6, 7, 0, 8], attempts: attempt };
  }
}

/* is cell a adjacent to the gap? (§4: no Math in cores) */
export function adjacentToGap(tiles: number[], a: number): boolean {
  const gap = tiles.indexOf(0);
  const rowOf = (i: number) => (i - (i % 3)) / 3;
  const sameRow = rowOf(a) === rowOf(gap);
  const sameCol = a % 3 === gap % 3;
  const dist = a < gap ? gap - a : a - gap;
  return (sameRow && dist === 1) || (sameCol && dist === 3);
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
      'Tiles read 1–8 in order when solved.',
    ],
    supportsSolo: true,
    supportsRandom: true,
    maxScore: 1000,
    skinId: 'sliding-puzzle',
  },

  init(seed: number): SlideSim {
    const { tiles, attempts } = scramble(seed);
    return {
      tiles,
      moves: 0,
      solved: tiles.join() === SOLVED.join(),
      startTick: 0,
      lastTick: 0,
      shuffles: attempts,
    };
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
    // race score: lower moves is better → map to a high number
    return s.solved ? 1000 - s.moves : 0;
  },

  dead(s: SlideSim): boolean {
    return s.solved;
  },
};

/* the imperative, pure slide helper the UI calls; also what the move
   log replays. Returns a NEW sim; throws on illegal slides. */
export function slideAt(s: SlideSim, cell: number, tick: number): SlideSim {
  if (s.solved) throw new Error('already solved');
  if (cell < 0 || cell > 8) throw new Error('off grid');
  if (!adjacentToGap(s.tiles, cell)) throw new Error('not adjacent to gap');
  const tiles = [...s.tiles];
  const gap = tiles.indexOf(0);
  tiles[gap] = tiles[cell]!;
  tiles[cell] = 0;
  const solved = tiles.join() === SOLVED.join();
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
  moves: { cell: number; tick: number }[]
): SlideSim {
  let sim = slide.init(seed);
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

export { SOLVED };
