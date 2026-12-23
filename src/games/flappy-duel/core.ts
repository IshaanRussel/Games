/* core.ts — Flappy Duel (§10.5). Pure. Canvas-rendered by ui.tsx.
   Sim: bird y + vy; pipes from the seed, each carrying its OWN gap
   (spawned once, never re-sized — no on-screen morphing). The run
   ARMS on the first tap: until then the bird floats in place, pipes
   are frozen and nothing moves. Big open stretches between pipe
   groups. 60 s cap or death on collision. Score = pipes passed. */

import type { RaceGame, Input } from '../core/race';

export interface FlapPipe {
  x: number;
  gapY: number;
  gap: number; // this pipe's gap, fixed at spawn
  scored: boolean;
}

export interface FlapSim {
  y: number; // bird centre, 0..100 world units (screen top→bottom)
  vy: number; // units per tick
  armed: boolean; // false until the first tap: the bird floats
  pipes: FlapPipe[];
  nextPipeAt: number; // tick to spawn the next pipe
  pipeIndex: number;
  passed: number;
  dead: boolean;
  wobble: number; // sine phase for the wing flap render
  hitTick: number; // death freeze marker
  _seed: number; // carried for deterministic pipe gaps
}

const G = 0.045; // gravity per tick²
const FLAP = -1.05; // flap impulse
const CEIL = 8;
const FLOOR = 92;
const GAP_BASE = 34; // world units — generous
const GAP_MIN = 26;
const PIPE_W = 9;
const SPAWN_BASE = 130; // ticks between pipes ≈ 2.2 s — open air between
const SPEED = 0.5; // units/tick pipe speed → ~65 units between pipes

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

/* this pipe's gap: narrows only for LATER pipes (spawned, never live) */
function gapFor(i: number): number {
  return mMax(GAP_MIN, GAP_BASE - i * 0.5);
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
      'After the countdown the bird floats — the run begins on your first tap.',
      'Tap anywhere or press space to flap.',
      'Pipe groups come with open air between them. Pipes passed = score.',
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
      armed: false,
      pipes: [],
      nextPipeAt: 60,
      pipeIndex: 0,
      passed: 0,
      dead: false,
      wobble: 0,
      hitTick: -1,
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

    next.wobble = (next.wobble + 1) % 60;

    // ── start gate: until the first tap the bird floats, frozen world ──
    if (!next.armed) {
      if (input.taps > 0) {
        next.armed = true;
        next.vy = FLAP;
        next.nextPipeAt = tick + 110; // breathing room off the line
      } else {
        return next; // idle hover: no gravity, no pipes, no scoring
      }
    } else if (input.taps > 0) {
      next.vy = FLAP;
    }

    next.vy += G;
    next.y += next.vy;

    // spawn
    if (tick >= next.nextPipeAt) {
      const gap = gapFor(next.pipeIndex);
      next.pipes.push({
        x: 105,
        gapY: gapCentreFor(seed, next.pipeIndex, gap),
        gap,
        scored: false,
      });
      next.pipeIndex++;
      next.nextPipeAt = tick + SPAWN_BASE;
    }

    // move pipes
    for (const p of next.pipes) p.x -= SPEED;
    // cull off-screen
    while (next.pipes.length > 0 && next.pipes[0]!.x < -PIPE_W - 2) {
      next.pipes.shift();
    }

    // scoring: pipe fully crosses the bird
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
      if (next.y - half < p.gapY - p.gap / 2 || next.y + half > p.gapY + p.gap / 2) {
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

export { PIPE_W, CEIL, FLOOR, GAP_BASE, GAP_MIN, SPAWN_BASE, gapCentreFor };
