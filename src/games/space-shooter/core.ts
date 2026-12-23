/* core.ts — Space Shooter (§10.10), redone. Pure sim, fixed pools
   (§15: no per-frame allocations — slots are reused via alive flags).

   Design notes for the redo:
   - full 2D steering (dx/dy held), manual fire (input.hold or taps of
     input.press) — no auto-fire;
   - enemies drift in staggered from the top edge (spawned above the
     fold, y<0) so waves arrive one after another instead of popping in
     all at once;
   - three kinds: grunt (steady), tank (slow, 3 hp, wide) and weaver
     (faster, gentle sine sway);
   - NO strobing feedback: hit pulses and shield timers are slow, smooth
     counters the renderer fades — the sim itself has no white-flash or
     hitstop freeze;
   - integer sine table (no Math in cores, §4), deterministic from seed.

   World: 100×140 units. Seed → wave schedule. */

import type { RaceGame, Input } from '../core/race';

export interface Shot {
  alive: boolean;
  x: number;
  y: number;
}

export interface Enemy {
  alive: boolean;
  x: number;
  y: number;
  hp: number;
  kind: 0 | 1 | 2; // 0 = grunt, 1 = tank, 2 = weaver
  phase: number; // sway phase (weavers)
  hit: number; // frames of hit-pulse (renderer scales it down smoothly)
}

export interface ShotSim {
  ship: { x: number; y: number; hp: number; shield: number };
  shots: Shot[]; // player bullets, pool 24
  enemies: Enemy[]; // pool 12
  kills: number;
  streak: number;
  score: number;
  fireAt: number; // next tick a shot may leave the ship
  nextWave: number;
  waveIndex: number;
  dead: boolean;
  _seed: number;
}

const W = 100;
const H = 140;
const POOL_SHOTS = 24;
const POOL_ENEMIES = 12;

/* §4: no Math in cores. */
const mAbs = (a: number) => (a < 0 ? -a : a);
const mMin = (a: number, b: number) => (a < b ? a : b);
const mMax2 = (a: number, b: number) => (a > b ? a : b);

const SHIP_X_MIN = 6;
const SHIP_X_MAX = 94;
const SHIP_Y_MIN = 54;
const SHIP_Y_MAX = 130;
const SHIP_X0 = 50;
const SHIP_Y0 = 120;
const SHIP_VX = 1.25;
const SHIP_VY = 0.85;
const BULLET_V = 2.5;
const FIRE_EVERY = 8; // ticks between shots while the trigger is held

const SPEED = { grunt: 0.22, tank: 0.15, weaver: 0.3 };
const radiusOf = (k: 0 | 1 | 2) => (k === 1 ? 6.5 : k === 2 ? 4 : 4.5);

/* 64-entry integer sine table, amplitude 1000 */
const SIN_T = [
  0, 98, 195, 290, 383, 471, 556, 634, 707, 773, 831, 882, 924, 957, 981, 995,
  1000, 995, 981, 957, 924, 882, 831, 773, 707, 634, 556, 471, 383, 290, 195, 98,
  0, -98, -195, -290, -383, -471, -556, -634, -707, -773, -831, -882, -924, -957, -981, -995,
  -1000, -995, -981, -957, -924, -882, -831, -773, -707, -634, -556, -471, -383, -290, -195, -98,
];
const sin64 = (p: number) => SIN_T[(((p % 64) + 64) % 64)]! / 1000;

/* wave i from the seed: when it spawns, how many, kinds */
function waveFor(seed: number, i: number): {
  count: number;
  tank: boolean;
  weaver: boolean;
  x0: number;
} {
  // NB: ^ yields a SIGNED int32; wrap with >>> 0 before any % (caught
  // by the wave sanity test — counts went negative).
  let h = (seed * 2654435761 + i * 40503 + 97) >>> 0;
  h = (h ^ (h >>> 13)) >>> 0;
  const count = 2 + (h % 3); // 2..4
  const tank = (h >>> 8) % 6 === 0;
  const weaver = (h >>> 11) % 4 === 0;
  const x0 = 12 + ((h >>> 4) % 60);
  return { count, tank, weaver, x0 };
}

export const shooter: RaceGame<ShotSim> = {
  meta: {
    id: 'space-shooter',
    title: 'Space Shooter',
    blurb: 'Waves down. Ship up.',
    archetype: 'race',
    tags: ['arcade'],
    icon: 'zap',
    rules: [
      'Steer with the pad, a drag or the arrows — up and down too.',
      'The middle button (or Space) fires.',
      'Kills chain into a streak bonus.',
      'Lose all shields and the run ends.',
    ],
    supportsSolo: true,
    supportsRandom: true,
    maxScore: 3000,
    skinId: 'space-shooter',
  },

  init(seed: number): ShotSim {
    return {
      ship: { x: SHIP_X0, y: SHIP_Y0, hp: 3, shield: 0 },
      shots: Array.from({ length: POOL_SHOTS }, () => ({
        alive: false, x: 0, y: 0,
      })),
      enemies: Array.from({ length: POOL_ENEMIES }, () => ({
        alive: false, x: 0, y: 0, hp: 1, kind: 0 as const, phase: 0, hit: 0,
      })),
      kills: 0,
      streak: 0,
      score: 0,
      fireAt: 30,
      nextWave: 90,
      waveIndex: 0,
      dead: false,
      _seed: seed,
    };
  },

  step(s: ShotSim, tick: number, input: Input): ShotSim {
    if (s.dead) return s;

    const next: ShotSim = {
      ...s,
      ship: { ...s.ship },
      shots: s.shots.map((b) => ({ ...b })),
      enemies: s.enemies.map((e) => ({ ...e })),
    };

    // ── full 2D steering (held dx/dy from pad, keys or drag) ──
    if (input.dx !== 0 || input.dy !== 0) {
      next.ship.x = mMin(SHIP_X_MAX, mMax2(SHIP_X_MIN, next.ship.x + input.dx * SHIP_VX));
      next.ship.y = mMin(SHIP_Y_MAX, mMax2(SHIP_Y_MIN, next.ship.y + input.dy * SHIP_VY));
    }

    // ── manual fire: hold the trigger or tap it ──
    const wantsFire = input.hold === true || input.press > 0;
    if (wantsFire && tick >= next.fireAt) {
      const slot = next.shots.find((b) => !b.alive);
      if (slot) {
        slot.alive = true;
        slot.x = next.ship.x;
        slot.y = next.ship.y - 7;
      }
      next.fireAt = tick + FIRE_EVERY;
    }

    // ── waves: staggered — each slot trails the previous by 10 units
    //    above the fold so enemies glide in one after another ──
    if (tick >= next.nextWave) {
      const w = waveFor(next._seed, next.waveIndex);
      for (let k = 0; k < w.count; k++) {
        const slot = next.enemies.find((e) => !e.alive);
        if (!slot) break;
        slot.alive = true;
        slot.x = mMin(92, mMax2(8, w.x0 + k * 13));
        slot.y = -6 - k * 10;
        slot.hp = w.tank && k === 0 ? 3 : 1;
        slot.kind = w.tank && k === 0 ? 1 : w.weaver && k === w.count - 1 ? 2 : 0;
        slot.phase = (k * 13) % 64;
        slot.hit = 0;
      }
      next.waveIndex++;
      next.nextWave = tick + 170 + (next.waveIndex * 7) % 60;
    }

    // ── bullets rise ──
    for (const b of next.shots) {
      if (!b.alive) continue;
      b.y -= BULLET_V;
      if (b.y < -8) b.alive = false; // off-screen despawn (§10.10)
    }

    // ── enemies: descend by kind; weavers sway gently ──
    const ramp = mMin(0.14, next.waveIndex * 0.005);
    for (const e of next.enemies) {
      if (!e.alive) continue;
      if (e.kind === 0) e.y += SPEED.grunt + ramp;
      else if (e.kind === 1) e.y += SPEED.tank + ramp * 0.5;
      else {
        e.y += SPEED.weaver + ramp;
        e.phase++;
        e.x = mMin(95, mMax2(5, e.x + sin64(e.phase) * 0.42));
      }
      if (e.hit > 0) e.hit--;
      if (e.y > H + 8) {
        e.alive = false; // escaped: breaks the streak
        next.streak = 0;
      }
    }

    // ── bullet vs enemy (circle distance) ──
    for (const b of next.shots) {
      if (!b.alive) continue;
      for (const e of next.enemies) {
        if (!e.alive) continue;
        if (mAbs(b.x - e.x) < radiusOf(e.kind) + 1.8 && mAbs(b.y - e.y) < radiusOf(e.kind) + 2.5) {
          b.alive = false;
          e.hp--;
          e.hit = 4; // brief scale pulse, renderer smooths it
          if (e.hp <= 0) {
            e.alive = false;
            next.kills++;
            next.streak++;
            next.score += 100 + mMin(next.streak, 10) * 10; // streak bonus
          }
          break;
        }
      }
    }

    // ── enemy vs ship: steady shield window, no blinking i-frames ──
    if (next.ship.shield > 0) {
      next.ship.shield--;
    } else {
      for (const e of next.enemies) {
        if (!e.alive) continue;
        if (mAbs(e.x - next.ship.x) < radiusOf(e.kind) + 4 && mAbs(e.y - next.ship.y) < radiusOf(e.kind) + 4) {
          e.alive = false;
          next.ship.hp--;
          next.ship.shield = 70; // ~1.2 s of grace, rendered as a ring
          next.streak = 0;
          if (next.ship.hp <= 0) next.dead = true;
          break;
        }
      }
    }

    return next;
  },

  score(s: ShotSim): number {
    return s.score;
  },

  dead(s: ShotSim): boolean {
    return s.dead;
  },
};

export { W as WORLD_W, H as WORLD_H, SHIP_X0, SHIP_Y0, POOL_SHOTS, POOL_ENEMIES, waveFor };
