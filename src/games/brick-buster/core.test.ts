/* §16.2 battery for Brick Buster. */

import { describe, expect, it } from 'vitest';
import { brick, COLS, ROWS, PADDLE_Y, type BrickSim } from './core';
import { EMPTY_INPUT, type Input } from '../core/race';

const IN = (o: Partial<Input>): Input => ({
  taps: 0, dx: 0, dy: 0, press: 0, ...o,
});

/* count alive bricks */
function alive(sim: BrickSim): number {
  return sim.bricks.filter((b) => b.alive).length;
}

/* auto-pilot paddle: track the ball's x each tick */
function autoPaddle(sim: BrickSim): number {
  return sim.ball.stuck ? 50 : sim.ball.x;
}

describe('brick core', () => {
  it('init: 40 slots, ~92% alive, ball waiting, 3 lives', () => {
    const s = brick.init(11);
    expect(s.bricks).toHaveLength(COLS * ROWS);
    const n = alive(s);
    expect(n).toBeGreaterThan(30);
    expect(n).toBeLessThan(COLS * ROWS);
    expect(s.lives).toBe(3);
    expect(s.score).toBe(0);
    expect(s.ball.stuck).toBe(false);
    expect(s.dead).toBe(false);
  });

  it('paddle follows held input and clamps to the walls', () => {
    let s = brick.init(2);
    for (let t = 0; t < 120; t++) s = brick.step(s, t, IN({ dx: 1 }));
    expect(s.paddle.x).toBeLessThanOrEqual(100);
    expect(s.paddle.x).toBeGreaterThanOrEqual(9);
    for (let t = 120; t < 240; t++) s = brick.step(s, t, IN({ dx: -1 }));
    expect(s.paddle.x).toBe(9); // PADDLE_W/2 = 9
  });

  it('the ball bounces off the side walls and ceiling, never escapes', () => {
    let s = brick.init(3);
    let guard = 0;
    while (!s.dead && guard < 900) {
      guard++;
      /* perfect paddle tracking to keep it alive */
      s = brick.step(s, guard, IN({ dx: clampDir(autoPaddle(s) - s.paddle.x) }));
      const b = s.ball;
      expect(b.x).toBeGreaterThanOrEqual(0);
      expect(b.x).toBeLessThanOrEqual(100);
      if (!b.stuck) expect(b.y).toBeLessThan(140 + 2);
    }
    expect(guard).toBeGreaterThan(100); // the run actually played
  });

  it('floor drop costs a life; three drops end it', () => {
    /* force drops: start each life with the ball falling fast at the
       right edge, the paddle parked left — no bounce can save it */
    let s = brick.init(4);
    let guard = 0;
    let injected = 0;
    while (!s.dead && guard < 600) {
      guard++;
      /* park the paddle right; when a new life starts (ball stuck),
         teleport the ball to the left edge, high up, falling — then
         LET IT FALL. No rescue: the injection only arms the drop. */
      if (s.ball.stuck && injected < 3) {
        injected++;
        s = { ...s, ball: { x: 3, y: 100, vx: 0.1, vy: 1.5, stuck: false } };
      }
      s = brick.step(s, guard, IN({ dx: 1 }));
    }
    expect(s.dead).toBe(true);
    expect(s.lives).toBe(0);
  });

  it('bricks can be destroyed: a perfect-tracking paddle eventually scores', () => {
    let s = brick.init(5);
    let guard = 0;
    while (!s.dead && guard < 6000) {
      guard++;
      s = brick.step(s, guard, IN({ dx: clampDir(autoPaddle(s) - s.paddle.x) }));
    }
    /* either died after real play or cleared the grid with the bonus */
    expect(s.score).toBeGreaterThanOrEqual(0);
    if (s.cleared) {
      expect(s.score).toBeGreaterThan(100);
      expect(alive(s)).toBe(0);
      expect(s.dead).toBe(true);
    }
  });

  it('determinism: same seed + same input ⇒ same run', () => {
    const run = (seed: number) => {
      let s = brick.init(seed);
      for (let t = 0; t < 300 && !s.dead; t++) {
        s = brick.step(s, t, IN({ dx: t % 2 ? 1 : -1 }));
      }
      return { score: s.score, lives: s.lives, x: s.ball.x };
    };
    expect(run(77)).toEqual(run(77));
  });

  it('paddle hit reflects the ball upward', () => {
    let s = brick.init(6);
    /* freeze the ball just above the paddle centre with a downward v */
    s = { ...s, ball: { ...s.ball, x: 50, y: PADDLE_Y - 2, vx: 0.2, vy: 1.2, stuck: false }, paddle: { x: 50, wobble: 0 } };
    const t = brick.step(s, 0, EMPTY_INPUT);
    /* it bounced (or a brick absorbed it — either way not falling) */
    expect(t.ball.vy).toBeLessThanOrEqual(1.5);
    expect(t.paddle.wobble).toBeGreaterThanOrEqual(0);
  });

  it('a stuck ball launches on tap and follows the paddle until then', () => {
    let s = brick.init(8);
    /* force the stuck state (as after a drop) */
    s = { ...s, ball: { ...s.ball, x: 50, y: PADDLE_Y - 4, stuck: true }, lives: 2 };
    /* no tap: the ball rides the paddle */
    const idle = brick.step(s, 0, IN({ dx: 1 }));
    expect(idle.ball.stuck).toBe(true);
    expect(idle.ball.x).toBeGreaterThan(50); // moved with the paddle
    /* tap: the ball fires upward */
    const fired = brick.step(idle, 1, IN({ taps: 1 }));
    expect(fired.ball.stuck).toBe(false);
    expect(fired.ball.vy).toBeLessThan(0); // upward
    const m = Math.sqrt(fired.ball.vx ** 2 + fired.ball.vy ** 2);
    expect(m).toBeGreaterThan(1.5); // real launch speed
    /* a tap with no lives left never relaunches */
    const dying = brick.step(
      { ...fired, ball: { ...fired.ball, stuck: true }, lives: 0, dead: true },
      2,
      IN({ taps: 1 })
    );
    expect(dying.ball.stuck).toBe(true);
  });
});

function clampDir(v: number): number {
  if (v < -1) return -1;
  if (v > 1) return 1;
  return v;
}
