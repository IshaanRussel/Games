/* core.ts — Snake (§10.6). Pure. 20×30 grid (20 wide, 30 tall is portrait:
   we use x 0..19, y 0..29 with y growing downward). 120 ms tick → the
   host runs 60 Hz; the sim advances a step every 7.2 ticks via an
   internal accumulator so step() stays the 60 Hz contract (§9.3) while
   game logic beats at ~8.3 Hz. Food positions come from the seed.
   Queue-based turning, no 180° reversal, queue max 2. */

import type { RaceGame, Input } from '../core/race';

export type Dir = 'U' | 'D' | 'L' | 'R';

export interface SnakeSim {
  snake: [number, number][]; // [x,y]; [0] is the head
  dir: Dir;
  queue: Dir[]; // pending turns, max 2
  food: [number, number] | null; // current target
  foodIndex: number; // how many foods consumed
  eaten: number;
  dead: boolean;
  sub: number; // 60 Hz sub-ticks; a move happens every 8 ticks (~7.5/s)
  lastFoodTick: number;
}

const W = 20;
const H = 30;
const MOVE_EVERY = 8; // 60/8 = 7.5 moves/s (120 ms feel)
const MAX_QUEUE = 2;

/* food spot i from the seed — deterministic scatter */
function foodSpot(seed: number, i: number): [number, number] {
  let h = (seed * 1103515245 + i * 12345 + 7919) >>> 0;
  const x = h % W;
  h = (h * 31 + 7) >>> 0;
  const y = h % H;
  return [x, y];
}

export const snake: RaceGame<SnakeSim> = {
  meta: {
    id: 'snake',
    title: 'Snake',
    blurb: 'Eat. Grow. Do not bite.',
    archetype: 'race',
    tags: ['arcade'],
    icon: 'zap',
    rules: [
      'Swipe, arrow keys or the pad to turn.',
      'Edges wrap: exit one side, re-enter the opposite.',
      'Each food grows you by one.',
      'Biting yourself ends the run.',
      'Score is food eaten.',
    ],
    supportsSolo: true,
    supportsRandom: true,
    maxScore: 120,
    skinId: 'snake',
  },

  init(seed: number): SnakeSim {
    return {
      snake: [[4, 15], [3, 15], [2, 15]],
      dir: 'R',
      queue: [],
      food: foodSpot(seed, 0),
      foodIndex: 0,
      eaten: 0,
      dead: false,
      sub: 0,
      lastFoodTick: 0,
    };
  },

  step(s: SnakeSim, _tick: number, input: Input): SnakeSim {
    if (s.dead) return s;
    const next: SnakeSim = {
      ...s,
      snake: s.snake.map((p) => [p[0], p[1]] as [number, number]),
      queue: [...s.queue],
      food: s.food ? [s.food[0], s.food[1]] : null,
    };

    // direction input: dx/dy from swipes/arrows; mapped to turns
    if (input.dx !== 0 || input.dy !== 0) {
      const want: Dir =
        input.dy < 0 ? 'U' : input.dy > 0 ? 'D' : input.dx < 0 ? 'L' : 'R';
      pushTurn(next, want);
    }

    next.sub++;
    if (next.sub < MOVE_EVERY) return next;
    next.sub = 0;

    // consume one queued turn at the move boundary
    if (next.queue.length > 0) {
      next.dir = next.queue.shift()!;
    }

    const [hx, hy] = next.snake[0]!;
    const dxv = next.dir === 'L' ? -1 : next.dir === 'R' ? 1 : 0;
    const dyv = next.dir === 'U' ? -1 : next.dir === 'D' ? 1 : 0;

    // torus: exit one edge, re-enter from the opposite (no wall death)
    const nx = (hx + dxv + W) % W;
    const ny = (hy + dyv + H) % H;

    // self: the tail cell vacates this tick unless we grow — check
    // against the body minus the tail when not eating
    const eating = next.food !== null && nx === next.food[0] && ny === next.food[1];
    const body = eating ? next.snake : next.snake.slice(0, -1);
    if (body.some(([x, y]) => x === nx && y === ny)) {
      next.dead = true;
      return next;
    }

    next.snake.unshift([nx, ny]);
    if (eating) {
      next.eaten++;
      next.foodIndex++;
      next.lastFoodTick = _tick;
      // next food, resampled if it lands on the body
      let spot = foodSpot(next.foodIndex * 2654435761 + next.eaten * 40503, next.foodIndex);
      let guard = 0;
      while (next.snake.some(([x, y]) => x === spot[0] && y === spot[1]) && guard < 40) {
        guard++;
        spot = foodSpot(spot[0] * 31 + guard, next.foodIndex + guard);
      }
      next.food = spot;
    } else {
      next.snake.pop();
    }
    return next;
  },

  score(s: SnakeSim): number {
    return s.eaten;
  },

  dead(s: SnakeSim): boolean {
    return s.dead;
  },
};

/* queue a turn; rejects reversals and duplicates; caps at 2 (§10.6) */
function pushTurn(s: SnakeSim, want: Dir) {
  const last = s.queue.length > 0 ? s.queue[s.queue.length - 1]! : s.dir;
  if (want === last) return; // no-op
  if (
    (last === 'U' && want === 'D') ||
    (last === 'D' && want === 'U') ||
    (last === 'L' && want === 'R') ||
    (last === 'R' && want === 'L')
  ) {
    return; // 180° reversal rejected
  }
  if (s.queue.length >= MAX_QUEUE) return; // overflow dropped (§10.6)
  s.queue.push(want);
}

export { W as SNAKE_W, H as SNAKE_H, MOVE_EVERY as SNAKE_MOVE_EVERY, foodSpot };
