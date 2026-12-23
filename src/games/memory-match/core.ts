/* core.ts — Memory Match (race archetype). Pure. Both players clear
   the SAME seeded 4×4 grid (8 symbol pairs) face-down; each flip is
   local and independent — you never help your opponent. Score is
   pairs cleared; the run ends when all 8 are matched; fewest flips
   then fastest wins (the race engine's score/ticks comparison).

   Flips come in as input.taps with the card index in input.press.
   Two concurrent face-ups: match → stay cleared; mismatch → both
   flip back after a short freeze (still pure — the freeze is tick
   counted, not wall-clock). */

import type { RaceGame, Input } from '../core/race';

export interface MemCard {
  symbol: number; // 0..7 pair id
  cleared: boolean;
  faceUp: boolean;
}

export interface MemSim {
  cards: MemCard[]; // 16
  flips: number; // total flips (efficiency tie-break)
  matched: number; // pairs cleared 0..8
  faceA: number | null; // first face-up index
  faceB: number | null; // second face-up index
  mismatchFreeze: number; // ticks remaining of the mismatch pause
  dead: boolean; // run over
  _seed: number;
}

export const N_CARDS = 16;
const N_PAIRS = 8;
export const FREEZE_TICKS = 45; // 0.75 s at 60 Hz to view a mismatch

/* deterministic Fisher-Yates from the seed (§4: no Math.random) */
export function seededLayout(seed: number): number[] {
  const layout: number[] = [];
  for (let i = 0; i < N_PAIRS; i++) {
    layout.push(i);
    layout.push(i);
  }
  let a = (seed ^ 0x9e3779b9) >>> 0;
  for (let i = layout.length - 1; i > 0; i--) {
    a = (a * 1664525 + 1013904223) >>> 0;
    const j = a % (i + 1);
    const t = layout[i]!;
    layout[i] = layout[j]!;
    layout[j] = t;
  }
  return layout;
}

export const memory: RaceGame<MemSim> = {
  meta: {
    id: 'memory-match',
    title: 'Memory Match',
    blurb: 'Flip. Remember. Clear first.',
    archetype: 'race',
    tags: ['arcade'],
    icon: 'shuffle',
    rules: [
      'Tap a card to flip it.',
      'Two of a kind clears the pair.',
      'A mismatch flips both back — remember where.',
      'Clear all 8 pairs; fewest flips wins ties.',
    ],
    supportsSolo: true,
    supportsRandom: true,
    maxScore: 8,
    skinId: 'memory-match',
  },
  init(seed: number): MemSim {
    const layout = seededLayout(seed);
    return {
      cards: layout.map((s) => ({ symbol: s, cleared: false, faceUp: false })),
      flips: 0,
      matched: 0,
      faceA: null,
      faceB: null,
      mismatchFreeze: 0,
      dead: false,
      _seed: seed,
    };
  },
  step(sim: MemSim, tick: number, input: Input): MemSim {
    void tick;
    if (sim.dead) return sim;
    /* mismatch freeze counts down; no input accepted meanwhile */
    if (sim.mismatchFreeze > 0) {
      const f = sim.mismatchFreeze - 1;
      if (f === 0) {
        /* flip both back */
        const cards = sim.cards.map((c) => ({ ...c }));
        if (sim.faceA !== null) cards[sim.faceA]!.faceUp = false;
        if (sim.faceB !== null) cards[sim.faceB]!.faceUp = false;
        return { ...sim, cards, faceA: null, faceB: null, mismatchFreeze: 0 };
      }
      return { ...sim, mismatchFreeze: f };
    }
    /* a tap with the card index in input.press */
    if (input.taps > 0 && input.press >= 0 && input.press < N_CARDS) {
      const i = input.press;
      const card = sim.cards[i]!;
      if (!card.cleared && !card.faceUp && sim.faceB === null) {
        const cards = sim.cards.map((c) => ({ ...c }));
        cards[i]!.faceUp = true;
        const next: MemSim = {
          ...sim,
          cards,
          flips: sim.flips + 1,
        };
        if (next.faceA === null) {
          next.faceA = i;
          return next;
        }
        /* second card */
        next.faceB = i;
        const a = next.cards[next.faceA]!;
        const b = next.cards[i]!;
        if (a.symbol === b.symbol) {
          /* match: clear both, keep them face-up (cleared look) */
          const clearedCards = next.cards.map((c) => ({ ...c }));
          clearedCards[next.faceA!]!.cleared = true;
          clearedCards[i]!.cleared = true;
          const matched = next.matched + 1;
          return {
            ...next,
            cards: clearedCards,
            matched,
            faceA: null,
            faceB: null,
            dead: matched >= N_PAIRS,
          };
        }
        /* mismatch: freeze to view, then flip back */
        return { ...next, mismatchFreeze: FREEZE_TICKS };
      }
    }
    return sim;
  },
  score(sim: MemSim): number {
    return sim.matched;
  },
  dead(sim: MemSim): boolean {
    return sim.dead;
  },
};
