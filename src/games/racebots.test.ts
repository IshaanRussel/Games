/* §16.2 for the race bot curves: deterministic per seed, always within
   the plausible band, stable across calls. */

import { describe, expect, it } from 'vitest';
import { makeRng } from './core/rng';
import {
  snakeBot, g2048Bot, flappyBot, slideBot, shooterBot,
} from './racebots';
import { rduelBot } from './reaction-duel/bot';

const CASES = [
  { name: 'rduel', bot: rduelBot, lo: 0, hi: 3 },
  { name: 'snake', bot: snakeBot, lo: 2, hi: 35 },
  { name: '2048', bot: g2048Bot, lo: 40, hi: 1400 },
  { name: 'flappy', bot: flappyBot, lo: 0, hi: 21 },
  { name: 'slide', bot: slideBot, lo: 885, hi: 999 }, // 1000−(12..115)
  { name: 'shooter', bot: shooterBot, lo: 120, hi: 2100 },
] as const;

describe('race bots', () => {
  it.each(CASES)('$name: score in band, stable per seed', ({ bot, lo, hi }) => {
    for (let seed = 0; seed < 500; seed++) {
      const rng = makeRng(seed + 1);
      const a = bot.finalScore(seed, () => rng());
      const b = bot.finalScore(seed, () => rng());
      expect(a).toBe(b); // seed-stable (rng may vary)
      expect(a).toBeGreaterThanOrEqual(lo);
      expect(a).toBeLessThanOrEqual(hi);
      expect(Number.isInteger(a)).toBe(true);
    }
  });

  it('every bot varies across seeds (not a constant)', () => {
    for (const { name, bot } of CASES) {
      const seen = new Set<number>();
      for (let seed = 0; seed < 200; seed++) {
        seen.add(bot.finalScore(seed, () => 0.5));
      }
      // narrow-band games legitimately land in few buckets; a TRUE
      // constant (size 1) is the bug this test exists for
      expect(seen.size, `${name} looks constant`).toBeGreaterThan(3);
    }
  });
});
