/* bot.test.ts — audit the Reversi bots: every decision must be legal,
   games must terminate. */

import { describe, expect, it } from 'vitest';
import { reversi, type RevState, type RevMove } from './core';
import { reversiBot, reversiBotEasy, reversiBotHard } from './bot';
import type { TurnBotSpec } from '../core/bot';

const easySpec: TurnBotSpec<RevState, RevMove> = { decide: (s, me, rng) => reversiBotEasy(s, me, rng) };
const hardSpec: TurnBotSpec<RevState, RevMove> = { decide: (s, me, rng) => reversiBotHard(s, me, rng) };
import { auditBot } from '../core/bot';
import type { PlayerId } from '../core/types';

describe('reversi bots', () => {
  it('normal bot: 200 audited games, zero illegal moves', () => {
    const r = auditBot(reversi, reversiBot, { games: 200 });
    expect(r.illegal).toBe(0);
    expect(r.played).toBeGreaterThan(1000);
  });

  it('easy bot: 200 audited games, zero illegal moves', () => {
    const r = auditBot(reversi, easySpec, { games: 200 });
    expect(r.illegal).toBe(0);
    expect(r.played).toBeGreaterThan(1000);
  });

  it('hard bot: legal moves across 40 games', () => {
    const rng = (() => {
      let s = 987654321;
      return () => {
        s = (s * 1664525 + 1013904223) >>> 0;
        return s / 4294967296;
      };
    })();
    let played = 0;
    for (let g = 0; g < 40; g++) {
      let s: RevState = reversi.init(g * 7919 + 13, {});
      let guard = 0;
      while (!reversi.status(s).over && guard < 120) {
        guard++;
        const me: PlayerId = reversi.turnOf(s);
        const legal = reversi.legal(s, me);
        if (legal.length === 0) break;
        const a: RevMove = reversiBotHard(s, me, rng);
        if (!legal.some((m) => m[0] === a[0] && m[1] === a[1])) {
          throw new Error(`illegal hard-bot move ${a} in game ${g}`);
        }
        s = reversi.apply(s, a, me);
        played++;
      }
    }
    expect(played).toBeGreaterThan(300);
  });
});
