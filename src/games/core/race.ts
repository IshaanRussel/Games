/* race.ts — the race game contract (§9.3) + shared runtime helpers.
   A race game is a PURE sim: same seed + same input ticks ⇒ same run.
   No Math.random, no Date, no DOM inside step(). Rendering is separate. */

import type { GameMeta } from './types';

export type Input = {
  /** taps: edge-triggered in the sim (consumed on the tick they land) */
  taps: number;
  /** held direction for drag/keyboard games: -1..1 x, -1..1 y */
  dx: number;
  dy: number;
  /** discrete presses this tick (buttons, keys) */
  press: number;
  /** held trigger (e.g. a fire button): persists while the button is down */
  hold?: boolean;
};

export const EMPTY_INPUT: Input = { taps: 0, dx: 0, dy: 0, press: 0 };

/* The sim is an opaque value to the engine; concrete shapes belong to
   each game. Sim is the loose placeholder for untyped hosts. */
export type Sim = object;

export interface RaceGame<S extends Sim = Sim> {
  meta: GameMeta;
  init(seed: number): S;
  step(sim: S, tick: number, input: Input): S; // PURE. 60 Hz fixed tick.
  score(sim: S): number;
  dead(sim: S): boolean;
}

/* Canvas games add render(); DOM games (2048, Sliding Puzzle) skip it.
   render is called from the ui layer only — never inside step(). */
export interface RenderableRaceGame<S extends Sim = Sim> extends RaceGame<S> {
  render(ctx: CanvasRenderingContext2D, sim: S, t: number): void;
}

/* Race bots (§9.4): a seeded score curve, never played in recorded
   matches. finalScore(seed, rng) → plausible band per game. */
export interface RaceBotSpec {
  finalScore(seed: number, rng: () => number): number;
}

export const RACE_CAP_MS = 60_000; // §10: 60 s cap on runs

/* Deterministic input replay: fold an input log over step(). */
export function replayRun<S extends Sim>(
  game: RaceGame<S>,
  seed: number,
  inputs: { tick: number; input: Input }[]
): { sim: S; ticks: number } {
  let sim = game.init(seed);
  let cursor = 0;
  let tick = 0;
  const sorted = [...inputs].sort((a, b) => a.tick - b.tick);
  while (!game.dead(sim) && tick * (1000 / 60) < RACE_CAP_MS) {
    const at = sorted[cursor];
    const input: Input =
      at && at.tick === tick ? at.input : EMPTY_INPUT;
    if (at && at.tick === tick) cursor++;
    sim = game.step(sim, tick, input);
    tick++;
  }
  return { sim, ticks: tick };
}
