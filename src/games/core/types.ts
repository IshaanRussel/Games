/* games/core/types.ts — the shared engine contract (§9.1).
   Cores are PURE: no DOM, no Math.random, no Date. ESLint enforces it. */

export type PlayerId = 'p1' | 'p2';
export type Archetype = 'turn' | 'race';

export interface GameMeta {
  id: string; // 'tic-tac-toe'
  title: string; // 'Tic Tac Toe'
  blurb: string; // ≤ 44 chars
  archetype: Archetype;
  tags: ('quick' | 'turn' | 'arcade' | 'words' | 'think')[];
  icon: string; // key in ui/icons
  rules: string[]; // 3–5 bullets, plain language
  supportsSolo: boolean;
  supportsRandom: boolean; // false for hidden-info games
  maxScore?: number; // plausibility cap
  skinId: string; // matches a skin css file
}

export interface Config {
  [k: string]: unknown;
}

export interface PublicView {
  [k: string]: unknown;
}

/* Turn games: full state machine in pure functions. */
export interface TurnGame<S, A> {
  meta: GameMeta;
  init(seed: number, config: Config): S;
  legal(state: S, by: PlayerId): A[];
  apply(state: S, action: A, by: PlayerId): S; // throws on illegal
  turnOf(state: S): PlayerId; // extra turns for Dots & Boxes
  status(state: S): {
    over: boolean;
    winner?: PlayerId | 'draw';
    scores?: [number, number];
  };
  view(state: S, as: PlayerId): PublicView; // redact hidden info
}
