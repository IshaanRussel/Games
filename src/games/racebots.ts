/* bots for the race games: seeded score curves (§9.4). Deterministic
   in the seed; rng only breaks exact ties inside a band. Each curve
   mimics a plausible human band for that game. */

import type { RaceBotSpec } from './core/race';

/* Snake: humans eat 8–25 before a self-clip; sharp runs hit 30+. */
export const snakeBot: RaceBotSpec = {
  finalScore(seed, _rng) {
    void _rng;
    const h = (seed * 2654435761 + 97) >>> 0;
    const band = h % 100;
    if (band < 12) return 2 + (h % 5);
    if (band < 45) return 8 + (h % 8);
    if (band < 80) return 16 + (h % 10);
    return 26 + (h % 9);
  },
};

/* 2048: 60-second sprint scores land 200–1400; tile-lucky runs higher. */
export const g2048Bot: RaceBotSpec = {
  finalScore(seed, _rng) {
    void _rng;
    const h = (seed * 1103515245 + 12345) >>> 0;
    const band = h % 100;
    if (band < 10) return 40 + (h % 80);
    if (band < 50) return 180 + (h % 260);
    if (band < 85) return 440 + (h % 400);
    return 840 + (h % 560);
  },
};

/* Flappy: 3–18 pipes is the human band. */
export const flappyBot: RaceBotSpec = {
  finalScore(seed, _rng) {
    void _rng;
    const h = (seed * 40503 + 7919) >>> 0;
    const band = h % 100;
    if (band < 15) return 0 + (h % 3);
    if (band < 50) return 3 + (h % 5);
    if (band < 85) return 8 + (h % 7);
    return 15 + (h % 6);
  },
};

/* Sliding Puzzle: score = 1000 − moves; 20–90 moves typical. */
export const slideBot: RaceBotSpec = {
  finalScore(seed, _rng) {
    void _rng;
    const h = (seed * 2654435761 + 40503) >>> 0;
    const band = h % 100;
    const moves =
      band < 10 ? 85 + (h % 30)
      : band < 50 ? 40 + (h % 30)
      : band < 85 ? 22 + (h % 20)
      : 12 + (h % 10);
    return 1000 - moves;
  },
};

/* Space Shooter: 400–2200 with streaks. */
export const shooterBot: RaceBotSpec = {
  finalScore(seed, _rng) {
    void _rng;
    const h = (seed * 1103515245 + 99991) >>> 0;
    const band = h % 100;
    if (band < 12) return 120 + (h % 200);
    if (band < 50) return 320 + (h % 380);
    if (band < 85) return 700 + (h % 500);
    return 1200 + (h % 900);
  },
};

/* Memory Match: most players clear 8 pairs in 14–24 flips. */
export const memoryBot: RaceBotSpec = {
  finalScore(seed, _rng) {
    void _rng;
    const h = (seed * 2654435761 + 12345) >>> 0;
    const band = h % 100;
    if (band < 15) return 8; // a lucky run
    if (band < 60) return 7 + (h % 2);
    return 6 + (h % 2);
  },
};

/* Five (word duel): 2–4 guesses typical; 6 = didn't get it. */
export const fiveBot: RaceBotSpec = {
  finalScore(seed, _rng) {
    void _rng;
    const h = (seed * 1103515245 + 54321) >>> 0;
    const band = h % 100;
    if (band < 10) return 6; // missed it
    if (band < 45) return 4;
    if (band < 80) return 3;
    return 2;
  },
};

/* Brick Buster: 300–1600 points, lives left add a bonus. */
export const brickBot: RaceBotSpec = {
  finalScore(seed, _rng) {
    void _rng;
    const h = (seed * 1664525 + 777) >>> 0;
    const band = h % 100;
    if (band < 15) return 150 + (h % 150);
    if (band < 55) return 400 + (h % 350);
    if (band < 85) return 750 + (h % 400);
    return 1150 + (h % 450);
  },
};
