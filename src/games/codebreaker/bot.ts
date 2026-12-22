/* bot.ts — Codebreaker: entropy-reducing guesser. Pure.
   Maintains the candidate set consistent with all past results for the
   opponent's secret, guesses to minimise expected remaining candidates
   (Knuth-style: prefer a guess from the candidate set). Falls back to
   the first candidate. The bot only ever sees its own view (guesses +
   results), never the secret — enforced by decide() using state.guesses
   of its own only. */

import {
  cb, isValidCode, scoreGuess, type Code, type CbState, type Guess,
} from './core';
import type { PlayerId } from '../core/types';
import type { TurnBotSpec } from '../core/bot';

const ALL: Code[] = (() => {
  const out: Code[] = [];
  for (let a = 0; a <= 9; a++)
    for (let b = 0; b <= 9; b++) {
      if (b === a) continue;
      for (let c = 0; c <= 9; c++) {
        if (c === a || c === b) continue;
        for (let d = 0; d <= 9; d++) {
          if (d === a || d === b || d === c) continue;
          out.push([a, b, c, d]);
        }
      }
    }
  return out; // 5040
})();

export const cbBot: TurnBotSpec<CbState, Guess> = {
  decide(s: CbState, me: PlayerId, _rng: () => number): Guess {
    void _rng;
    const mine = s.guesses.filter((g) => g.by === me);
    // candidates consistent with every result so far
    let candidates = ALL;
    for (const g of mine) {
      candidates = candidates.filter((c) => {
        const r = scoreGuess(g.code, c);
        return r.bulls === g.bulls && r.cows === g.cows;
      });
    }
    if (candidates.length === 0) {
      // inconsistent history (shouldn't happen); fall back
      return { code: [0, 1, 2, 3] };
    }
    if (candidates.length === 1) return { code: [...candidates[0]!] as Code };
    // pick the candidate minimising worst-case remaining set (1-ply entropy)
    let best: Code = candidates[0]!;
    let bestWorst = Infinity;
    // cap the work: sample at most 200 candidates × 200 candidates
    const sample = candidates.slice(0, 200);
    for (const cand of sample) {
      // worst-case bucket size over responses
      const buckets = new Map<string, number>();
      let worst = 0;
      for (const other of sample) {
        const r = scoreGuess(cand, other);
        const key = `${r.bulls}-${r.cows}`;
        const n = (buckets.get(key) ?? 0) + 1;
        buckets.set(key, n);
        if (n > worst) worst = n;
      }
      if (worst < bestWorst) {
        bestWorst = worst;
        best = cand;
      }
    }
    void cb;
    void isValidCode;
    return { code: [...best] as Code };
  },
};
