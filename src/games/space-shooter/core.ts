/* core.ts — Space Shooter (§10.10). Pure. Fixed pools preallocated
   (§15: no per-frame allocations): bullets and enemies live in
   preallocated arrays with alive flags; spawns reuse dead slots.
   World: 100×140 units, ship near the bottom. Seed → wave schedule. */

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
  wobble: number; // spawn wobble phase
  flash: number; // hit flash frames
  kind: 0 | 1; // 0 = grunt, 1 = tank
}

export interface ShotSim {
  ship: { x: number; hp: number; flash: number };
  shots: Shot[]; // player bullets, pool 24
  enemies: Enemy[]; // pool 12
  kills: number;
  streak: number;
  score: number;
  fireEvery: number; // ticks between auto shots
  fireAt: number;
  nextWave: number;
  waveIndex: number;
  dead: boolean;
  hitstop: number; // frames of freeze on kill
  _seed: number;
}

const W = 100;
const H = 140;
const POOL_SHOTS = 24;
const POOL_ENEMIES = 12;
const SHIP_Y = 128;

/* §4: no Math in cores. */
const mAbs = (a: number) => (a < 0 ? -a : a);
const mMin = (a: number, b: number) => (a < b ? a : b);
const mMax2 = (a: number, b: number) => (a > b ? a : b);
const BULLET_V = 2.2;
const ENEMY_V = 0.28;

/* wave i from the seed: when it spawns, how many, kinds */
function waveFor(seed: number, i: number): {
  count: number;
  tank: boolean;
  x0: number;
} {
  // NB: ^ yields a SIGNED int32; wrap with >>> 0 before any % (caught
  // by the wave sanity test — counts went negative).
  let h = (seed * 2654435761 + i * 40503 + 97) >>> 0;
  h = (h ^ (h >>> 13)) >>> 0;
  const count = 2 + (h % 3); // 2..4
  const tank = (h >>> 8) % 7 === 0;
  const x0 = 12 + ((h >>> 4) % 60);
  return { count, tank, x0 };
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

  init(seed: number): ShotSim {
    return {
      ship: { x: 50, hp: 3, flash: 0 },
      shots: Array.from({ length: POOL_SHOTS }, () => ({
        alive: false, x: 0, y: 0,
      })),
      enemies: Array.from({ length: POOL_ENEMIES }, () => ({
        alive: false, x: 0, y: 0, hp: 1, wobble: 0, flash: 0, kind: 0 as const,
      })),
      kills: 0,
      streak: 0,
      score: 0,
      fireEvery: 22,
      fireAt: 30,
      nextWave: 60,
      waveIndex: 0,
      dead: false,
      hitstop: 0,
      _seed: seed,
    };
  },

  step(s: ShotSim, tick: number, input: Input): ShotSim {
    if (s.dead) return s;

    // hitstop freezes the world a few frames on kill (§10.10)
    if (s.hitstop > 0) {
      const next = { ...s, hitstop: s.hitstop - 1 };
      next.ship = { ...s.ship, flash: s.ship.flash > 0 ? s.ship.flash - 1 : 0 };
      return next;
    }

    const next: ShotSim = {
      ...s,
      ship: { ...s.ship },
      shots: s.shots.map((b) => ({ ...b })),
      enemies: s.enemies.map((e) => ({ ...e })),
    };

    // ship movement: relative drag/keyboard — dx/dy is a nudge
    if (input.dx !== 0 || input.dy !== 0) {
      next.ship.x = mMin(96, mMax2(4, next.ship.x + input.dx * 2.4));
    }

    // auto-fire
    if (tick >= next.fireAt) {
      const slot = next.shots.find((b) => !b.alive);
      if (slot) {
        slot.alive = true;
        slot.x = next.ship.x;
        slot.y = SHIP_Y - 6;
      }
      next.fireAt = tick + next.fireEvery;
    }

    // waves
    if (tick >= next.nextWave) {
      const w = waveFor(next._seed, next.waveIndex);
      for (let k = 0; k < w.count; k++) {
        const slot = next.enemies.find((e) => !e.alive);
        if (!slot) break;
        slot.alive = true;
        slot.x = mMin(96, w.x0 + k * 14);
        slot.y = -4;
        slot.hp = w.tank ? 3 : 1;
        slot.kind = w.tank ? 1 : 0;
        slot.wobble = 0;
        slot.flash = 0;
      }
      next.waveIndex++;
      next.nextWave = tick + 150 + (next.waveIndex * 7) % 60;
    }

    // bullets
    for (const b of next.shots) {
      if (!b.alive) continue;
      b.y -= BULLET_V;
      if (b.y < -6) b.alive = false; // off-screen despawn (§10.10)
    }
    // enemies
    for (const e of next.enemies) {
      if (!e.alive) continue;
      e.y += ENEMY_V;
      e.wobble = (e.wobble + 1) % 60;
      if (e.flash > 0) e.flash--;
      if (e.y > H + 6) {
        e.alive = false; // escaped: breaks the streak
        next.streak = 0;
      }
    }

    // collisions: bullet vs enemy
    for (const b of next.shots) {
      if (!b.alive) continue;
      for (const e of next.enemies) {
        if (!e.alive) continue;
        const dx = mAbs(b.x - e.x);
        const dy = mAbs(b.y - e.y);
        if (dx < 4.5 && dy < 4.5) {
          b.alive = false;
          e.hp--;
          e.flash = 3;
          if (e.hp <= 0) {
            e.alive = false;
            next.kills++;
            next.streak++;
            next.score += 100 + mMin(next.streak, 10) * 10; // streak bonus
            next.hitstop = 3; // ~40 ms at 60 Hz
          }
          break;
        }
      }
    }

    // enemy vs ship
    if (next.ship.flash === 0) {
      for (const e of next.enemies) {
        if (!e.alive) continue;
        const dx = mAbs(e.x - next.ship.x);
        const dy = mAbs(e.y - SHIP_Y);
        if (dx < 6 && dy < 6) {
          e.alive = false;
          next.ship.hp--;
          next.ship.flash = 45; // i-frames
          next.streak = 0;
          if (next.ship.hp <= 0) next.dead = true;
          break;
        }
      }
    } else {
      next.ship.flash--;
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

export { W as WORLD_W, H as WORLD_H, SHIP_Y, POOL_SHOTS, POOL_ENEMIES, waveFor };
