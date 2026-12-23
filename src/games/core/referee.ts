/* referee.ts — shared move-log replay (§9.2). Both clients run this on
   match open; the log IS the state, matches store no snapshot. */

import type { PlayerId, TurnGame } from './types';

export interface LoggedEvent {
  seq: number;
  actor_id: string | null;
  kind: 'move' | 'meta' | 'resign' | 'timeout';
  data: {
    by?: PlayerId;
    action?: unknown;
    [k: string]: unknown;
  };
}

export interface ReplayResult<S> {
  state: S;
  events: LoggedEvent[];
}

/* Fold events over the log. Applies only 'move' and 'timeout' events to
   the game state; 'meta'/'resign' are carried in the list for the UI. */
export function replay<S, A>(
  game: TurnGame<S, A>,
  seed: number,
  config: Record<string, unknown>,
  events: LoggedEvent[]
): ReplayResult<S> {
  let state = game.init(seed, config);
  const sorted = [...events].sort((a, b) => a.seq - b.seq);
  for (const e of sorted) {
    if (e.kind === 'move' || e.kind === 'timeout') {
      const by = e.data.by as PlayerId;
      const action = e.data.action as A;
      state = game.apply(state, action, by);
    }
  }
  return { state, events: sorted };
}

/* Pick the action for a timed-out mover: random legal (§9.2 turn rule). */
export function timeoutAction<S, A>(
  game: TurnGame<S, A>,
  state: S,
  by: PlayerId,
  rng: () => number
): A {
  const actions = game.legal(state, by);
  if (actions.length === 0) {
    throw new Error('timeout with no legal moves');
  }
  return actions[Math.floor(rng() * actions.length)]!;
}
