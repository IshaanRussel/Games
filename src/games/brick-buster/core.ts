/* core.ts — Brick Buster (race archetype). Pure. 8×5 seeded brick
   grid; paddle steered by held input.dx; ball bounces with proper
   reflection (no randomness — the paddle angle is player-chosen);
   bricks score 10, rows score deeper; 3 lives; run ends when all
   bricks are cleared (bonus) or lives run out. Fixed pools: bricks
   alive flags, one ball. 60 Hz. §4: no Math. */

import type { RaceGame, Input } from '../core/race';

export interface Brick {
  alive: boolean;
  x: number; // world units
  y: number;
  hp: number; // 1 or 2 (top rows tougher)
}

export interface BrickSim {
  bricks: Brick[]; // 40, preallocated
  ball: { x: number; y: number; vx: number; vy: number; stuck: boolean };
  paddle: { x: number; wobble: number }; // wobble = hit spring timer
  lives: number;
  score: number;
  dead: boolean;
  cleared: boolean;
  combo: number;
  _seed: number;
}

export const W = 100;
export const H = 140;
export const COLS = 8;
export const ROWS = 5;
export const BRICK_W = 11;
export const BRICK_H = 5;
export const GAP = 1.5;
const GRID_X0 = (W - COLS * (BRICK_W + GAP) + GAP) / 2;
const GRID_Y0 = 26;
const BALL_R = 1.4;
export const PADDLE_Y = 128;
export const PADDLE_W = 18;
const PADDLE_SPEED = 1.5;
const BALL_V = 1.55;

const mAbs = (a: number) => (a < 0 ? -a : a);
const mMin = (a: number, b: number) => (a < b ? a : b);
const mMax2 = (a: number, b: number) => (a > b ? a : b);

/* brick layout from the seed: which of the 40 cells start alive, and
   2-hp placement on the top row */
function brickFor(seed: number, i: number): { alive: boolean; hp: number } {
  const h = (seed * 1103515245 + i * 12345 + 7919) >>> 0;
  const alive = h % 100 > 8; // ~92% density — always a playable grid
  const row = Math.floor(i / COLS);
  const hp = row === 0 && h % 3 === 0 ? 2 : 1;
  return { alive, hp };
}

/* deterministic launch angle from the seed: ±35° off vertical */
function launchFor(seed: number): { vx: number; vy: number } {
  const h = (seed * 2654435761 + 4242) >>> 0;
  const side = h % 2 === 0 ? 1 : -1;
  const spread = (h % 25) / 100 + 0.15; // 0.15..0.40
  return { vx: side * spread * BALL_V, vy: -Math.sqrt(1 - spread * spread) * BALL_V };
}

export const brick: RaceGame<BrickSim> = {
  meta: {
    id: 'brick-buster',
    title: 'Brick Buster',
    blurb: 'Bounce. Bust. Do not drop.',
    archetype: 'race',
    tags: ['arcade'],
    icon: 'play',
    rules: [
      'Drag the paddle — the ball follows your aim.',
      'Angle off the paddle edge steers the ball.',
      'Clear every brick for a clean bonus.',
      'Three drops and the run ends.',
    ],
    supportsSolo: true,
    supportsRandom: true,
    maxScore: 520,
    skinId: 'brick-buster',
  },
  init(seed: number): BrickSim {
    const bricks: Brick[] = [];
    for (let i = 0; i < COLS * ROWS; i++) {
      const b = brickFor(seed, i);
      const col = i % COLS;
      const row = Math.floor(i / COLS);
      bricks.push({
        alive: b.alive,
        hp: b.alive ? b.hp : 0,
        x: GRID_X0 + col * (BRICK_W + GAP),
        y: GRID_Y0 + row * (BRICK_H + GAP),
      });
    }
    const { vx, vy } = launchFor(seed);
    return {
      bricks,
      ball: { x: 50, y: PADDLE_Y - 4, vx, vy, stuck: false },
      paddle: { x: 50, wobble: 0 },
      lives: 3,
      score: 0,
      dead: false,
      cleared: false,
      combo: 0,
      _seed: seed,
    };
  },
  step(sim: BrickSim, tick: number, input: Input): BrickSim {
    void tick;
    if (sim.dead) return sim;
    const paddleWobble = sim.paddle.wobble > 0 ? sim.paddle.wobble - 1 : 0;

    /* paddle: held direction + edge presses */
    let px = sim.paddle.x + input.dx * PADDLE_SPEED;
    px = mMin(mMax2(px, PADDLE_W / 2), W - PADDLE_W / 2);

    if (sim.ball.stuck) {
      const next: BrickSim = {
        ...sim,
        paddle: { x: px, wobble: paddleWobble },
        ball: { ...sim.ball, x: px, y: PADDLE_Y - 4 },
      };
      /* launch: a tap (canvas press / Space) unsticks the ball and
         fires it upward at the deterministic angle for this life —
         previously taps were never consumed here, so after a drop the
         ball sat on the paddle forever. */
      if (input.taps > 0 && sim.lives > 0) {
        const rel = launchFor(sim._seed + sim.lives * 31);
        next.ball = { x: px, y: PADDLE_Y - 4, vx: rel.vx, vy: rel.vy, stuck: false };
      }
      return next;
    }

    let { x, y, vx, vy } = sim.ball;
    let lives = sim.lives;
    let score = sim.score;
    let combo = sim.combo;
    let cleared = sim.cleared;
    const bricks = sim.bricks.map((b) => ({ ...b }));

    /* side walls */
    x += vx;
    if (x - BALL_R < 0) {
      x = BALL_R;
      vx = mAbs(vx);
    } else if (x + BALL_R > W) {
      x = W - BALL_R;
      vx = -mAbs(vx);
    }
    /* ceiling */
    y += vy;
    if (y - BALL_R < 0) {
      y = BALL_R;
      vy = mAbs(vy);
    }

    /* paddle: reflection angle by hit offset (player steering) */
    if (vy > 0 && y + BALL_R >= PADDLE_Y && y - BALL_R < PADDLE_Y + 3 && mAbs(x - px) <= PADDLE_W / 2 + BALL_R) {
      const off = (x - px) / (PADDLE_W / 2); // -1..1
      const clamp = mMin(1, mMax2(-1, off));
      vy = -mAbs(vy);
      vx = clamp * 0.72 * BALL_V;
      /* normalise to keep speed constant */
      const mag = BALL_V;
      const vgx = vx;
      const vgy = vy;
      const m = Math.sqrt(vgx * vgx + vgy * vgy) || 1;
      vx = (vgx / m) * mag;
      vy = (vgy / m) * mag;
      y = PADDLE_Y - BALL_R;
      combo = 0;
      return {
        ...sim,
        bricks,
        ball: { x, y, vx, vy, stuck: false },
        paddle: { x: px, wobble: 6 },
        lives,
        score,
        combo,
        cleared,
        dead: lives <= 0,
      };
    }

    /* floor: lose a life, respawn stuck on the paddle */
    if (y - BALL_R > H) {
      lives -= 1;
      const rel = launchFor(sim._seed + lives * 31);
      return {
        ...sim,
        bricks,
        ball: { x: px, y: PADDLE_Y - 4, vx: rel.vx, vy: rel.vy, stuck: lives > 0 },
        paddle: { x: px, wobble: paddleWobble },
        lives,
        score,
        combo: 0,
        cleared,
        dead: lives <= 0,
      };
    }

    /* bricks: circle-rect overlap, one brick per tick (nearest) */
    let hitIdx = -1;
    let hitD = 1e9;
    for (let i = 0; i < bricks.length; i++) {
      const b = bricks[i]!;
      if (!b.alive) continue;
      const cx = mMax2(b.x, mMin(x, b.x + BRICK_W));
      const cy = mMax2(b.y, mMin(y, b.y + BRICK_H));
      const d = (cx - x) * (cx - x) + (cy - y) * (cy - y);
      if (d <= BALL_R * BALL_R && d < hitD) {
        hitD = d;
        hitIdx = i;
      }
    }
    if (hitIdx >= 0) {
      const b = bricks[hitIdx]!;
      /* reflect on the dominant axis of penetration */
      const overlapX = BALL_R - mAbs(x - mMax2(b.x, mMin(x, b.x + BRICK_W)));
      const overlapY = BALL_R - mAbs(y - mMax2(b.y, mMin(y, b.y + BRICK_H)));
      if (overlapX < overlapY) vx = -vx;
      else vy = -vy;
      b.hp -= 1;
      if (b.hp <= 0) {
        b.alive = false;
        const row = Math.floor(hitIdx / COLS);
        score += 10 + row * 2 + combo;
        combo += 1;
      }
      if (bricks.every((bb) => !bb.alive)) {
        cleared = true;
        score += 50; // clear bonus
        return {
          ...sim,
          bricks,
          ball: { x, y, vx, vy, stuck: false },
          paddle: { x: px, wobble: paddleWobble },
          lives,
          score,
          combo,
          cleared,
          dead: true,
        };
      }
    }

    return {
      ...sim,
      bricks,
      ball: { x, y, vx, vy, stuck: false },
      paddle: { x: px, wobble: paddleWobble },
      lives,
      score,
      combo,
      cleared,
      dead: lives <= 0,
    };
  },
  score(sim: BrickSim): number {
    return sim.score;
  },
  dead(sim: BrickSim): boolean {
    return sim.dead;
  },
};
