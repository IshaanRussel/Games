/* registry.ts — the game hub (§9.5). The home grid renders from meta
   alone; load() fires only when a game is opened. Initial bundle
   contains ZERO game code. */

import type { GameMeta } from './types';

export interface RegistryEntry {
  meta: GameMeta;
  load: () => Promise<{ default: unknown }>;
}

export const GAMES: RegistryEntry[] = [
  {
    meta: {
      id: 'tic-tac-toe',
      title: 'Tic Tac Toe',
      blurb: 'Three in a row. You know this one.',
      archetype: 'turn',
      tags: ['quick', 'turn'],
      icon: 'x',
      rules: [
        'Tap a cell to mark it.',
        'Three of your marks in a line wins.',
        'A full board with no line is a draw.',
        '45 seconds per move, or the clock picks for you.',
      ],
      supportsSolo: true,
      supportsRandom: true,
      skinId: 'tic-tac-toe',
    },
    load: () => import('../tic-tac-toe/ui'),
  },
  {
    meta: {
      id: 'four-in-a-row',
      title: 'Four in a Row',
      blurb: 'Drop discs. Line up four first.',
      archetype: 'turn',
      tags: ['quick', 'turn', 'think'],
      icon: 'plus',
      rules: [
        'Tap a column to drop a disc.',
        'Gravity pulls it to the lowest empty cell.',
        'Four of your discs in any line wins.',
        'A full board with no line is a draw.',
      ],
      supportsSolo: true,
      supportsRandom: true,
      skinId: 'four-in-a-row',
    },
    load: () => import('../four-in-a-row/ui'),
  },
  {
    meta: {
      id: 'dots-and-boxes',
      title: 'Dots & Boxes',
      blurb: 'Claim edges. Complete boxes.',
      archetype: 'turn',
      tags: ['turn', 'think'],
      icon: 'flame',
      rules: [
        'Tap between two dots to claim that edge.',
        'Completing a box scores it and grants another turn.',
        'Most boxes when the grid is full wins.',
        'Equal boxes is a draw.',
      ],
      supportsSolo: true,
      supportsRandom: true,
      skinId: 'dots-and-boxes',
    },
    load: () => import('../dots-and-boxes/ui'),
  },
  {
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
      supportsRandom: false,
      skinId: 'codebreaker',
    },
    load: () => import('../codebreaker/ui'),
  },
  /* ── Phase 3 race games (§17 order) ── */
  {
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
    load: () => import('../reaction-duel/ui'),
  },
  {
    meta: {
      id: 'snake',
      title: 'Snake',
      blurb: 'Eat. Grow. Do not bite.',
      archetype: 'race',
      tags: ['arcade'],
      icon: 'zap',
      rules: [
        'Swipe or use arrow keys to turn.',
        'Each food grows you by one.',
        'Hitting a wall or yourself ends the run.',
        'Score is food eaten.',
      ],
      supportsSolo: true,
      supportsRandom: true,
      maxScore: 120,
      skinId: 'snake',
    },
    load: () => import('../snake/ui'),
  },
  {
    meta: {
      id: 'sliding-puzzle',
      title: 'Sliding Puzzle',
      blurb: 'Order the tiles. Fast.',
      archetype: 'race',
      tags: ['think'],
      icon: 'grid',
      rules: [
        'Tap a tile next to the gap to slide it.',
        'Fewest moves and quickest time wins.',
        'The scramble is always solvable.',
        'Tiles read 1–8 in order when solved.',
      ],
      supportsSolo: true,
      supportsRandom: true,
      maxScore: 1000,
      skinId: 'sliding-puzzle',
    },
    load: () => import('../sliding-puzzle/ui'),
  },
  {
    meta: {
      id: 'flappy-duel',
      title: 'Flappy Duel',
      blurb: 'Same pipes. Stay up.',
      archetype: 'race',
      tags: ['arcade', 'quick'],
      icon: 'zap',
      rules: [
        'Tap anywhere or press space to flap.',
        'Fly through the gaps. Pipes passed = score.',
        'Ground, ceiling and pipes end the run.',
        '60 seconds, or until you crash.',
      ],
      supportsSolo: true,
      supportsRandom: true,
      maxScore: 80,
      skinId: 'flappy-duel',
    },
    load: () => import('../flappy-duel/ui'),
  },
  {
    meta: {
      id: '2048-race',
      title: '2048 Race',
      blurb: 'Slide. Merge. Out-score.',
      archetype: 'race',
      tags: ['think'],
      icon: 'grid',
      rules: [
        'Swipe or arrow keys to slide every tile.',
        'Equal tiles merge; pairs merge nearest-first.',
        'A spawn lands after every effective move.',
        '60 seconds. Higher score wins.',
      ],
      supportsSolo: true,
      supportsRandom: true,
      maxScore: 20000,
      skinId: '2048-race',
    },
    load: () => import('../2048-race/ui'),
  },
  {
    meta: {
      id: 'space-shooter',
      title: 'Space Shooter',
      blurb: 'Waves down. Ship up.',
      archetype: 'race',
      tags: ['arcade'],
      icon: 'zap',
      rules: [
        'Drag anywhere — the ship follows your finger.',
        'Arrows on desktop. It fires by itself.',
        'Kills chain into a streak bonus.',
        'Lose all health and the run ends.',
      ],
      supportsSolo: true,
      supportsRandom: true,
      maxScore: 3000,
      skinId: 'space-shooter',
    },
    load: () => import('../space-shooter/ui'),
  },
];

export function findGame(id: string): RegistryEntry | undefined {
  return GAMES.find((g) => g.meta.id === id);
}
