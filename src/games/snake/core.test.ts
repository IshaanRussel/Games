/* §16.2 battery for Snake. */

import { describe, expect, it } from 'vitest';
import { snake, foodSpot, SNAKE_W, SNAKE_H, type SnakeSim } from './core';
import { replayRun, EMPTY_INPUT, type Input } from '../core/race';
import { makeRng } from '../core/rng';

const IN = (dx: number, dy: number): Input => ({ taps: 0, dx, dy, press: 0 });

function play(
  seed: number,
  steer: (sim: SnakeSim, tick: number) => Input | null
): SnakeSim {
  let sim = snake.init(seed);
  for (let t = 0; t < 3600 && !snake.dead(sim); t++) {
    const i = steer(sim, t) ?? EMPTY_INPUT;
    sim = snake.step(sim, t, i);
  }
  return sim;
}

describe('snake core', () => {
  it('init: 3 segments heading R, one food on the grid', () => {
    const s = snake.init(1);
    expect(s.snake).toEqual([[4, 15], [3, 15], [2, 15]]);
    expect(s.dir).toBe('R');
    expect(s.food).not.toBeNull();
    const [fx, fy] = s.food!;
    expect(fx).toBeGreaterThanOrEqual(0);
    expect(fx).toBeLessThan(SNAKE_W);
    expect(fy).toBeGreaterThanOrEqual(0);
    expect(fy).toBeLessThan(SNAKE_H);
    expect(s.dead).toBe(false);
  });

  it('moves right ~7.5/s: 8 sub-ticks per move', () => {
    let s = snake.init(2);
    for (let t = 0; t < 8; t++) s = snake.step(s, t, EMPTY_INPUT);
    expect(s.snake[0]).toEqual([5, 15]); // one move made
    for (let t = 8; t < 16; t++) s = snake.step(s, t, EMPTY_INPUT);
    expect(s.snake[0]).toEqual([6, 15]);
    expect(s.snake.length).toBe(3); // not eating → no growth
  });

  it('eats food, grows by one, spawns the next food off-body', () => {
    let s = snake.init(3);
    // steer toward the first food deterministically: walk right until x
    // matches, then vertical. Use foodSpot knowledge:
    const [fx, fy] = s.food!;
    let guard = 0;
    while (!snake.dead(s) && guard < 4000) {
      guard++;
      const [hx, hy] = s.snake[0]!;
      const dx = hx < fx ? 1 : hx > fx ? -1 : 0;
      const dy = hy < fy ? 1 : hy > fy ? -1 : 0;

      const input = dx !== 0 ? IN(dx, 0) : dy !== 0 ? IN(0, dy) : EMPTY_INPUT;
      s = snake.step(s, guard, input);
      if (s.eaten > 0) break;
    }
    expect(s.eaten).toBe(1);
    expect(s.snake.length).toBe(4); // grew by one
    expect(s.food).not.toBeNull();
    const [nx, ny] = s.food!;
    expect(s.snake.some(([x, y]) => x === nx && y === ny)).toBe(false);
  });

  it('edges wrap: exiting left re-enters from the right; exiting top re-enters at the bottom', () => {
    // horizontal: head at x=0 heading L
    const s: SnakeSim = {
      snake: [[0, 15], [1, 15], [2, 15]],
      dir: 'L',
      queue: [],
      food: [9, 9],
      foodIndex: 1,
      eaten: 1,
      dead: false,
      sub: 7,
      lastFoodTick: 0,
    };
    const t = snake.step(s, 0, EMPTY_INPUT);
    expect(t.dead).toBe(false);
    expect(t.snake).toEqual([[SNAKE_W - 1, 15], [0, 15], [1, 15]]);

    // vertical: head at y=0 heading U
    const v: SnakeSim = {
      snake: [[5, 0], [5, 1], [5, 2]],
      dir: 'U',
      queue: [],
      food: [9, 9],
      foodIndex: 1,
      eaten: 1,
      dead: false,
      sub: 7,
      lastFoodTick: 0,
    };
    const t2 = snake.step(v, 0, EMPTY_INPUT);
    expect(t2.dead).toBe(false);
    expect(t2.snake[0]).toEqual([5, SNAKE_H - 1]);
  });

  it('self-bite ends the run and the sim freezes', () => {
    // a closed loop of 9 segments; head moves down into its own body
    const s: SnakeSim = {
      snake: [
        [3, 4], [4, 4], [5, 4], [5, 5], [5, 6], [4, 6], [3, 6], [3, 5], [2, 5],
      ],
      dir: 'D',
      queue: [],
      food: [0, 0],
      foodIndex: 5,
      eaten: 5,
      dead: false,
      sub: 7,
      lastFoodTick: 0,
    };
    const t = snake.step(s, 0, EMPTY_INPUT);
    expect(t.dead).toBe(true);
    const snap = JSON.stringify(t);
    expect(JSON.stringify(snake.step(t, 9999, EMPTY_INPUT))).toBe(snap);
  });

  it('no 180° reversal; queue caps at 2', () => {
    let s = snake.init(4);
    // moving R: request L (reversal) — ignored
    s = snake.step(s, 0, IN(-1, 0));
    expect(s.queue).toEqual([]);
    // valid turns fill the queue to 2, a third is dropped
    s = snake.step(s, 1, IN(0, -1)); // U
    s = snake.step(s, 2, IN(-1, 0)); // L (valid after U)
    s = snake.step(s, 3, IN(0, 1)); // D — queue full, dropped
    expect(s.queue).toEqual(['U', 'L']);
  });

  it('determinism: same seed + same steer schedule twice → identical', () => {
    for (const seed of [11, 222, 3333]) {
      const steer = (_sim: SnakeSim, t: number) =>
        t % 37 === 0 ? IN(0, -1) : t % 53 === 0 ? IN(1, 0) : null;
      // build the full schedule once
      const sched: { tick: number; input: Input }[] = [];
      for (let t = 0; t < 3600; t++) {
        const i = steer(null as never, t);
        if (i) sched.push({ tick: t, input: i });
      }
      const a = replayRun(snake, seed, sched);
      const b = replayRun(snake, seed, sched);
      expect(a.sim.eaten).toEqual(b.sim.eaten);
      expect(a.sim.dead).toEqual(b.sim.dead);
      expect(a.sim.snake).toEqual(b.sim.snake);
    }
  });

  it('1,000 random playthroughs terminate', () => {
    let done = 0;
    for (let i = 0; i < 1000; i++) {
      const rng = makeRng(i + 9);
      const sim = play(i, () => {
        const r = rng();
        return r < 0.05 ? IN(-1, 0) : r < 0.1 ? IN(1, 0) : r < 0.15 ? IN(0, -1) : r < 0.2 ? IN(0, 1) : null;
      });
      if (snake.dead(sim) || snake.score(sim) >= 0) done++;
    }
    expect(done).toBe(1000);
  });

  it('foodSpot is stable and in-bounds', () => {
    for (let seed = 0; seed < 50; seed++) {
      for (let i = 0; i < 10; i++) {
        const [x, y] = foodSpot(seed, i);
        expect(x).toBeGreaterThanOrEqual(0);
        expect(x).toBeLessThan(SNAKE_W);
        expect(y).toBeGreaterThanOrEqual(0);
        expect(y).toBeLessThan(SNAKE_H);
        expect(foodSpot(seed, i)).toEqual([x, y]);
      }
    }
  });
});
