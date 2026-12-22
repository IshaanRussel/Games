/* core.ts — Reaction Duel (§10.8), the reference race game.
   Pure. 5 rounds; seeded delay 1.2–3.2 s; first tap after the flash wins
   the round; a tap before the flash = false start, round lost.
   Frame ties (both tap the same tick) replay the round. dead() = a
   player reaches 3 round wins (best of 5, early finish) or 5 rounds
   played. Score = round wins for the runner. */

import type { RaceGame, Input } from '../core/race';

export type DuelPhase =
  | 'wait' // pre-flash delay
  | 'flash' // prompt on
  | 'lock'; // false-start cooldown (1 s)

export interface RduelSim {
  round: number; // 0-based, 0..4
  phase: DuelPhase;
  phaseStartTick: number; // when the current phase began
  flashAtTick: number; // absolute tick of the flash for this round
  lockedUntilTick: number; // false start lock
  wins: [number, number]; // [p1, p2] round wins — solo runner is p1
  lastWinner: 0 | 1 | 2 | null; // 0 = replayed tie
  playedRounds: number;
  finished: boolean;
  flashCount: number; // total prompts (for the render flash)
}

const DELAY_MIN_TICKS = 72; // 1.2 s at 60 Hz
const DELAY_SPAN_TICKS = 120; // 2.0 s span → 1.2–3.2 s
const LOCK_TICKS = 60; // 1 s false-start lock
const MS = 1000 / 60;

export const rduel: RaceGame<RduelSim> = {
  meta: {
    id: 'reaction-duel',
    title: 'Reaction Duel',
    blurb: 'Five flashes. Fastest thumb.',
    archetype: 'race',
    tags: ['quick', 'arcade'],
    icon: 'zap',
    rules: [
      'Wait for the yellow flash, then tap instantly.',
      'Tap too early and you lose the round for 1 second.',
      'First to three round wins takes the match.',
      'A dead-heat round replays.',
    ],
    supportsSolo: true,
    supportsRandom: true,
    maxScore: 3,
    skinId: 'reaction-duel',
  },

  init(seed: number): RduelSim {
    // round 0 flash tick from the seed
    const f = flashTickFor(seed, 0);
    return {
      round: 0,
      phase: 'wait',
      phaseStartTick: 0,
      flashAtTick: f,
      lockedUntilTick: -1,
      wins: [0, 0],
      lastWinner: null,
      playedRounds: 5,
      finished: false,
      flashCount: 0,
    };
  },

  step(s: RduelSim, tick: number, input: Input): RduelSim {
    if (s.finished) return s;
    const next: RduelSim = { ...s };

    if (s.phase === 'wait') {
      // any tap during the wait = false start (if not still locked)
      if (input.taps > 0 && tick >= s.lockedUntilTick) {
        // false start resolves the round: opponent (p2) takes it.
        // 1 s lock runs out INSIDE the next round's wait, not as a phase.
        next.wins = [s.wins[0], s.wins[1] + 1];
        next.lastWinner = 2;
        next.lockedUntilTick = tick + LOCK_TICKS;
        return advanceRound(next, tick);
      }
      if (tick >= s.flashAtTick) {
        next.phase = 'flash';
        next.phaseStartTick = tick;
        next.flashCount++;
      }
      return next;
    }

    if (s.phase === 'flash') {
      if (input.taps > 0) {
        // win this round; reaction quality = tick - flashAt
        next.wins = [s.wins[0] + 1, s.wins[1]];
        next.lastWinner = 1;
        return advanceRound(next, tick);
      }
      // flash times out after 1 s → replay the round (no winner)
      if (tick - s.phaseStartTick > 60) {
        next.lastWinner = 0;
        return advanceRound(next, tick);
      }
      return next;
    }

    // phase 'lock' never persists now: locks live inside 'wait' via
    // lockedUntilTick. Reached only by legacy sims; resolve to wait.
    return { ...next, phase: 'wait' };
  },

  score(s: RduelSim): number {
    return s.wins[0];
  },

  dead(s: RduelSim): boolean {
    return s.finished;
  },
};

/* ── helpers (module-local, pure) ─────────────────────────────── */

function delayTicks(round: number, salt: number): number {
  // deterministic in (round, salt): spread over [1.2s, 3.2s)
  const h = (round * 2654435761 + salt * 40503 + 97) >>> 0;
  return DELAY_MIN_TICKS + (h % DELAY_SPAN_TICKS);
}

function flashTickFor(seed: number, round: number): number {
  const h = (seed * 2654435761 + round * 40503 + 61) >>> 0;
  return DELAY_MIN_TICKS + (h % DELAY_SPAN_TICKS);
}

function advanceRound(s: RduelSim, tick: number): RduelSim {
  const played = s.round + 1;
  const finished =
    s.wins[0] >= 3 || s.wins[1] >= 3 || played >= 5;
  const next: RduelSim = {
    ...s,
    round: played,
    phase: 'wait',
    phaseStartTick: tick,
    flashAtTick: tick + delayTicks(played, s.flashCount),
    finished,
    playedRounds: played,
  };
  return next;
}

export { MS as TICK_MS, delayTicks, flashTickFor };
