/* bot.ts — Reaction Duel race bot: a seeded score curve (§9.4).
   Human reaction band ~180–420 ms; the bot lands 0–3 round wins with
   plausible skew. Never used in recorded online matches. */

import type { RaceBotSpec } from '../core/race';

export const rduelBot: RaceBotSpec = {
  finalScore(seed: number, _rng: () => number): number {
    void _rng;
    const h = (seed * 2654435761 + 12345) >>> 0;
    const band = h % 100; // 0..99
    if (band < 34) return 0; // too eager: false starts
    if (band < 60) return 1;
    if (band < 82) return 2;
    return 3; // sharp
  },
};
