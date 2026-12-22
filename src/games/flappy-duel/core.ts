/* core.ts — Flappy Duel (§10.5). Pure. Canvas-rendered by ui.tsx.
   Sim: bird y + vy; pipes from the seed; gap narrows slightly over
   time. 60 s cap or death on collision. Score = pipes passed. */

import type { RaceGame, Input } from '../core/race';

export interface FlapSim {
  y: number; // bird centre, 0..100 world units (screen top→bottom)
  vy: number; // units per tick
  pipes: { x: number; gapY: number; scored: boolean }[];
  nextPipeAt: number; // tick to spawn the next pipe
  pipeIndex: number;
  passed: number;
  dead: boolean;
  wobble: number; // sine phase for the wing flap render
  hitTick: number; // death freeze marker
  spawnGap: number; // ticks between pipes
  _seed: number; // carried for deterministic pipe gaps
}

const G = 0.045; // gravity per tick²
const FLAP = -1.05; // flap impulse
const CEIL = 8;
const FLOOR = 92;
const GAP_BASE = 30; // world units
const GAP_MIN = 22;
const PIPE_W = 9;
const SPAWN_BASE = 100; // ticks between pipes ≈ 1.7 s
const SPEED = 0.42; // units/tick pipe speed

/* §4: no Math in cores. */
const mMax = (a: number, b: number) => (a > b ? a : b);

/* pipe i's gap centre from the seed, kept in [GAP/2+8, 92-GAP/2] */
function gapCentreFor(seed: number, i: number, gap: number): number {
  const h = (seed * 2654435761 + i * 40503 + 97) >>> 0;
  const lo = gap / 2 + 10;
  const hi = 90 - gap / 2;
  const span = hi - lo;
  return lo + (h % 1000) / 1000 * span;
}

export const flappy: RaceGame<FlapSim> = {
  meta: {
    id: 'flappy-duel',
    title: 'Flappy Duel',
    blurb: 'Same pipes. Stay up.',
    archetype: 'race',
    tags: ['arcade', 'quick'],
    icon: 'bird',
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

  init(seed: number): FlapSim {
    return {
      y: 50,
      vy: 0,
      pipes: [],
      nextPipeAt: 60,
      pipeIndex: 0,
      passed: 0,
      dead: false,
      wobble: 0,
      hitTick: -1,
      spawnGap: SPAWN_BASE,
      _seed: seed,
    };
  },

  step(s: FlapSim, tick: number, input: Input): FlapSim {
    if (s.dead) return s;
    const seed = s._seed;
    const next: FlapSim = {
      ...s,
      pipes: s.pipes.map((p) => ({ ...p })),
    };

    if (input.taps > 0) next.vy = FLAP;
    next.vy += G;
    next.y += next.vy;
    next.wobble = (next.wobble + 1) % 60;

    // spawn
    if (tick >= next.nextPipeAt) {
      const gap = mMax(GAP_MIN, GAP_BASE - next.passed); // narrows
      next.pipes.push({
        x: 105,
        gapY: gapCentreFor(seed, next.pipeIndex, gap),
        scored: false,
      });
      next.pipeIndex++;
      next.spawnGap = mMax(70, SPAWN_BASE - next.passed * 2);
      next.nextPipeAt = tick + next.spawnGap;
    }

    // move pipes
    for (const p of next.pipes) p.x -= SPEED;
    // cull off-screen
    while (next.pipes.length > 0 && next.pipes[0]!.x < -PIPE_W - 2) {
      next.pipes.shift();
    }

    // scoring: pipe centre crosses the bird
    for (const p of next.pipes) {
      if (!p.scored && p.x + PIPE_W < 50) {
        p.scored = true;
        next.passed++;
      }
    }
    
    // collisions
    const bx = 50; // bird x is fixed in world units
    if (next.y < CEIL || next.y > FLOOR) {
      next.dead = true;
      next.hitTick = tick;
      return next;
    }
    const half = 2.6; // bird half-size
    for (const p of next.pipes) {
      const inX = p.x < bx + half && p.x + PIPE_W > bx - half;
      if (!inX) continue;
      const gapNow = mMax(GAP_MIN, GAP_BASE - (next.passed - 1));
      if (next.y - half < p.gapY - gapNow / 2 || next.y + half > p.gapY + gapNow / 2) {
        next.dead = true;
        next.hitTick = tick;
        return next;
      }
    }
    return next;
  },

  score(s: FlapSim): number {
    return s.passed;
  },

  dead(s: FlapSim): boolean {
    return s.dead;
  },
};

export { PIPE_W, CEIL, FLOOR, GAP_BASE, GAP_MIN, gapCentreFor };
