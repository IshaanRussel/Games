/* core.ts — Codebreaker. Pure. Mastermind rules (§10.4).
   Secret: 4 digits from 0-9, no repeats. Both players set one; the state
   holds both (needed to score) but view() redacts the opponent's.
   Turn structure: rounds. In each round both players submit one guess
   against the OPPONENT's secret. First to exact-match wins at that
   round; after 10 rounds both miss → fewer total guesses wins, exact
   tie → draw. Extra polish (commit/reveal) lives in the match layer:
   secrets travel as SHA-256 commits until the end-of-game meta event.

   The core models a "double-guess round": actions alternate p1,p2 within
   a round — p1 guesses, then p2 guesses (same round), then round++.
   turnOf therefore alternates per move; scores are per-player. */

import type { PlayerId, TurnGame, Config, PublicView } from '../core/types';

export type Code = [number, number, number, number];

export interface Guess {
  code: Code;
}

export interface GuessResult {
  by: PlayerId;
  round: number;
  code: Code;
  bulls: number; // exact
  cows: number; // right digit, wrong place
}

export interface CbState {
  secretP1: Code; // p1's secret that p2 must break
  secretP2: Code; // p2's secret that p1 must break
  next: PlayerId;
  round: number; // 1-based; each player gets ≤ 10 guesses
  guesses: GuessResult[];
  solvedBy: null | { by: PlayerId; round: number };
}

export function isValidCode(c: Code): boolean {
  const s = new Set(c);
  return s.size === 4 && c.every((d) => d >= 0 && d <= 9);
}

/* classic Mastermind scoring — handles duplicates on the guess side. */
export function scoreGuess(guess: Code, secret: Code): { bulls: number; cows: number } {
  let bulls = 0;
  const gRest: number[] = [];
  const sRest: number[] = [];
  for (let i = 0; i < 4; i++) {
    if (guess[i] === secret[i]) bulls++;
    else {
      gRest.push(guess[i]!);
      sRest.push(secret[i]!);
    }
  }
  let cows = 0;
  const pool = [...sRest];
  for (const d of gRest) {
    const i = pool.indexOf(d);
    if (i >= 0) {
      cows++;
      pool.splice(i, 1);
    }
  }
  return { bulls, cows };
}

const MAX_ROUNDS = 10;

/* all 5040 no-repeat codes, computed once at module load (pure data) */
const ALL_CODES: Code[] = (() => {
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
  return out;
})();

export const cb: TurnGame<CbState, Guess> = {
  meta: {
    id: 'codebreaker',
    title: 'Codebreaker',
    blurb: 'Crack the 4-digit code first.',
    archetype: 'turn',
    tags: ['turn', 'think', 'words'],
    icon: 'eye',
    rules: [
      'Both players set a secret 4-digit code, no repeats.',
      'Guess in turns. A bull is an exact digit; a cow is a right digit in the wrong place.',
      'Fewer guesses wins. Both capped at 10 is a draw.',
      'Secrets are committed up front and revealed at the end.',
    ],
    supportsSolo: true,
    supportsRandom: false, // hidden info
    skinId: 'codebreaker',
  },

  init(seed: number, config: Config): CbState {
    void seed;
    const s1 = config.secretP1 as Code | undefined;
    const s2 = config.secretP2 as Code | undefined;
    if (!s1 || !s2 || !isValidCode(s1) || !isValidCode(s2)) {
      throw new Error('two valid secrets required in config');
    }
    return {
      secretP1: [...s1] as Code,
      secretP2: [...s2] as Code,
      next: 'p1',
      round: 1,
      guesses: [],
      solvedBy: null,
    };
  },

  legal(s: CbState, by: PlayerId): Guess[] {
    if (s.next !== by) return [];
    if (s.solvedBy !== null) return [];
    if (s.round > MAX_ROUNDS) return [];
    // all 5040 valid codes are legal guesses; memoised once (pure data)
    return ALL_CODES.map((c) => ({ code: [...c] as Code }));
  },

  apply(s: CbState, a: Guess, by: PlayerId): CbState {
    if (s.next !== by) throw new Error('not your turn');
    if (s.solvedBy !== null) throw new Error('already solved');
    if (s.round > MAX_ROUNDS) throw new Error('cap reached');
    if (!isValidCode(a.code)) throw new Error('invalid guess code');
    // p1 breaks secretP2; p2 breaks secretP1
    const target = by === 'p1' ? s.secretP2 : s.secretP1;
    const { bulls, cows } = scoreGuess(a.code, target);
    const guess: GuessResult = {
      by,
      round: s.round,
      code: [...a.code] as Code,
      bulls,
      cows,
    };
    const next: CbState = {
      ...s,
      guesses: [...s.guesses, guess],
      next: by === 'p1' ? 'p2' : 'p1',
      round: s.round,
      solvedBy: bulls === 4 ? { by, round: s.round } : s.solvedBy,
    };
    // round advances after p2's guess (both moved)
    if (by === 'p2') next.round = s.round + 1;
    return next;
  },

  turnOf(s: CbState): PlayerId {
    return s.next;
  },

  status(s: CbState) {
    const count = (p: PlayerId) =>
      s.guesses.filter((g) => g.by === p).length;
    if (s.solvedBy) {
      const winner = s.solvedBy.by;
      return { over: true, winner, scores: [count('p1'), count('p2')] as [number, number] };
    }
    if (s.round > MAX_ROUNDS) {
      const [a, b] = [count('p1'), count('p2')] as [number, number];
      if (a === b) return { over: true, winner: 'draw' as const, scores: [a, b] };
      return {
        over: true,
        winner: a < b ? ('p1' as const) : ('p2' as const),
        scores: [a, b],
      };
    }
    return { over: false };
  },

  view(s: CbState, as: PlayerId): PublicView {
    // redact: you see your own secret; the opponent's is hidden
    return {
      round: s.round,
      next: s.next,
      guesses: s.guesses.map((g) => ({ ...g })),
      yourSecret: as === 'p1' ? [...s.secretP1] : [...s.secretP2],
      solvedBy: s.solvedBy ? { ...s.solvedBy } : null,
    };
  },
};

export const ROUNDS = MAX_ROUNDS;
