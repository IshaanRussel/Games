/* core.ts — Five (Wordle duel). Pure. Both players race the SAME
   seeded 5-letter word; 6 guesses each; feedback per letter:
   2 = exact, 1 = present-wrong-spot, 0 = absent. Winner = first
   correct guess; if neither gets it, fewest guesses then time (the
   race engine's comparison). Guesses arrive as input.press (word
   index into the guess list) with input.taps=1 — the word list is
   lazy-loaded by the ui; the core only sees indices, so it stays
   bundle-free. */

import type { RaceGame, Input } from '../core/race';

export type Mark = 0 | 1 | 2; // 0 absent, 1 present, 2 exact

export interface FiveGuess {
  word: string;
  marks: Mark[];
}

export interface FiveSim {
  answerIdx: number; // index into the answers list
  guesses: FiveGuess[]; // the submitted rows
  letters: Record<string, Mark>; // best-known keyboard state
  current: string; // the row being typed (0..5 letters)
  dead: boolean; // solved or out of guesses
  solved: boolean;
  _seed: number;
}

const MAX_GUESSES = 6;
const WORD_LEN = 5;

/* answer index from the seed — deterministic for both players */
export function answerIndexFor(seed: number, nAnswers: number): number {
  if (nAnswers <= 0) return 0;
  const h = (seed * 2654435761 + 1337) >>> 0;
  return h % nAnswers;
}

/* Wordle-style marks, duplicate-letter safe: */
export function scoreWord(guess: string, answer: string): Mark[] {
  const marks: Mark[] = new Array<Mark>(WORD_LEN).fill(0);
  const rest: string[] = [];
  for (let i = 0; i < WORD_LEN; i++) {
    if (guess[i] === answer[i]) marks[i] = 2;
    else rest.push(answer[i]!);
  }
  for (let i = 0; i < WORD_LEN; i++) {
    if (marks[i] === 2) continue;
    const j = rest.indexOf(guess[i]!);
    if (j >= 0) {
      marks[i] = 1;
      rest.splice(j, 1);
    }
  }
  return marks;
}

export const five: RaceGame<FiveSim> = {
  meta: {
    id: 'five',
    title: 'Five',
    blurb: 'Same word. Six guesses.',
    archetype: 'race',
    tags: ['words'],
    icon: 'search',
    rules: [
      'Both duel the same secret 5-letter word.',
      'Type a guess, press Enter. Stamped keys are exact, present, absent.',
      'Solve in fewer guesses than they do.',
      'Six misses and the run is over.',
    ],
    supportsSolo: true,
    supportsRandom: true,
    maxScore: 6,
    skinId: 'five',
  },
  init(seed: number): FiveSim {
    /* answerIdx is resolved by the ui (it knows the list length);
       the sim stores it once the first run starts. init gets seed
       only, so ui patches answerIdx via a synthetic first press.
       The constant tracks five-answers.txt (3688 words); the ui's
       `% answers.length` keeps both sides on the same word. */
    return {
      answerIdx: answerIndexFor(seed, 3688),
      guesses: [],
      letters: {},
      current: '',
      dead: false,
      solved: false,
      _seed: seed,
    };
  },
  step(sim: FiveSim, tick: number, input: Input): FiveSim {
    void tick;
    if (sim.dead) return sim;
    /* a submitted guess arrives as taps=1 + press=charCode of the final
       letter (we rebuild the full row in the ui's submit path via the
       `submit` helper below — the core exposes it as a direct method
       call used by the ui, not through step()). */
    if (input.taps > 0 && input.press === 0) {
      return sim; /* empty submit */
    }
    return sim;
  },
  score(sim: FiveSim): number {
    return sim.solved ? sim.guesses.length : 0;
  },
  dead(sim: FiveSim): boolean {
    return sim.dead;
  },
};

/* ── the actual gameplay API the ui drives directly (still pure) ── */

export function typeLetter(sim: FiveSim, ch: string): FiveSim {
  if (sim.dead || sim.current.length >= WORD_LEN) return sim;
  return { ...sim, current: sim.current + ch };
}

export function backspace(sim: FiveSim): FiveSim {
  if (sim.dead) return sim;
  return { ...sim, current: sim.current.slice(0, -1) };
}

/* submit against the known answer word; returns the next sim. The
   answer WORD itself is passed in by the ui (it owns the word list);
   the sim's answerIdx keeps both players in sync. */
export function submitGuess(
  sim: FiveSim,
  answer: string,
  guess?: string
): FiveSim {
  if (sim.dead) return sim;
  const word = (guess ?? sim.current).toLowerCase();
  if (word.length !== WORD_LEN) return sim;
  const marks = scoreWord(word, answer);
  const solved = word === answer;
  const letters = { ...sim.letters };
  for (let i = 0; i < WORD_LEN; i++) {
    const ch = word[i]!;
    const m = marks[i]!;
    if ((letters[ch] ?? 0) < m) letters[ch] = m;
  }
  const guesses = [...sim.guesses, { word, marks }];
  return {
    ...sim,
    guesses,
    letters,
    current: '',
    solved,
    dead: solved || guesses.length >= MAX_GUESSES,
  };
}

/* ── Hard mode (Wordle rules): every revealed hint must be reused ──
     1. a green (m2) letter must be played in the same position again;
     2. an amber (m1) letter must appear somewhere in the guess
        (a green of the same letter already satisfies it).
     Returns the first failing constraint as a human hint, or null when
     the guess is legal. Normal mode ignores this entirely. */
export function hardModeViolation(
  guess: string,
  prior: FiveGuess[]
): string | null {
  if (guess.length !== WORD_LEN) return null;
  /* greens: position-locked */
  const locked: (string | null)[] = new Array(WORD_LEN).fill(null);
  for (const g of prior) {
    for (let i = 0; i < WORD_LEN; i++) {
      if (g.marks[i] === 2) locked[i] = g.word[i]!;
    }
  }
  for (let i = 0; i < WORD_LEN; i++) {
    const need = locked[i];
    if (need !== undefined && need !== null && guess[i] !== need) {
      return `${need.toUpperCase()} must stay in spot ${i + 1}`;
    }
  }
  /* ambers: each distinct ambered letter must be included */
  const ambers = new Set<string>();
  for (const g of prior) {
    for (let i = 0; i < WORD_LEN; i++) {
      if (g.marks[i] === 1) ambers.add(g.word[i]!);
    }
  }
  const have = new Set<string>(guess.split(''));
  for (const ch of ambers) {
    if (!have.has(ch)) {
      return `${ch.toUpperCase()} must be in the word`;
    }
  }
  return null;
}
