/* bot.ts — pure bot contracts (§9.4). Bots decide from (state, rng) and
   never see hidden state. Same ESLint purity rules as core.ts. */

import type { PlayerId, TurnGame } from './types';

export interface TurnBotSpec<S, A> {
  decide(state: S, me: PlayerId, rng: () => number): A;
}

/* Shared harness: N random games, assert every bot decision is legal.
   Used identically by every game's bot test. */
export function auditBot<S, A>(
  game: TurnGame<S, A>,
  bot: TurnBotSpec<S, A>,
  opts: { games?: number; seed?: number; config?: Record<string, unknown> } = {}
): { illegal: number; played: number; skipped: number } {
  const { games = 2000, seed = 12345, config = {} } = opts;
  let illegal = 0;
  let played = 0;
  let skipped = 0;
  let s = seed;
  const nextSeed = () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s;
  };
  for (let g = 0; g < games; g++) {
    const matchSeed = nextSeed();
    let state: S;
    try {
      state = game.init(matchSeed, config);
    } catch {
      skipped++;
      continue;
    }
    let guard = 0;
    while (!game.status(state).over && guard < 500) {
      guard++;
      const me = game.turnOf(state);
      const legal = game.legal(state, me);
      if (legal.length === 0) break;
      try {
        const action = bot.decide(state, me, () => {
          s = (s * 1103515245 + 12345) >>> 0;
          return s / 4294967296;
        });
        if (!legal.some((a) => sameAction(a, action))) {
          illegal++;
          break;
        }
        state = game.apply(state, action, me);
        played++;
      } catch {
        illegal++;
        break;
      }
    }
  }
  return { illegal, played, skipped };
}

/* Structural equality for plain-data actions. */
function sameAction(a: unknown, b: unknown): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}
