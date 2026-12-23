/* §16.2 battery for Memory Match. */

import { describe, expect, it } from 'vitest';
import { memory, N_CARDS, FREEZE_TICKS, seededLayout, type MemSim } from './core';
import { EMPTY_INPUT, type Input } from '../core/race';

const tap = (card: number): Input => ({ taps: 1, dx: 0, dy: 0, press: card });

function stateOf(overrides: Partial<MemSim>): MemSim {
  return {
    cards: seededLayout(42).map((s) => ({ symbol: s, cleared: false, faceUp: false })),
    flips: 0,
    matched: 0,
    faceA: null,
    faceB: null,
    mismatchFreeze: 0,
    dead: false,
    _seed: 42,
    ...overrides,
  };
}

describe('memory core', () => {
  it('init: 16 cards, 8 pairs, all face down', () => {
    const s = memory.init(7);
    expect(s.cards).toHaveLength(N_CARDS);
    const syms = s.cards.map((c) => c.symbol).sort();
    expect(new Set(syms).size).toBe(8);
    expect(syms.filter((v, i) => i % 2 === 0 && v === syms[i + 1]).length).toBe(8);
    expect(s.cards.every((c) => !c.cleared && !c.faceUp)).toBe(true);
    expect(s.dead).toBe(false);
  });

  it('seeded layouts differ between seeds', () => {
    const a = seededLayout(1);
    const b = seededLayout(2);
    expect(a).not.toEqual(b);
  });

  it('a flip turns the card face up and counts', () => {
    const s = memory.init(3);
    const t = memory.step(s, 0, tap(5));
    expect(t.cards[5]!.faceUp).toBe(true);
    expect(t.flips).toBe(1);
    expect(t.faceA).toBe(5);
  });

  it('a match clears both cards and bumps the count', () => {
    /* hand layout: cards 0 and 1 are a pair */
    const cards = seededLayout(1).map((sym, i) => ({
      symbol: i < 2 ? 3 : sym,
      cleared: false,
      faceUp: false,
    }));
    cards[1]!.symbol = 3;
    const s = stateOf({ cards });
    const t1 = memory.step(s, 0, tap(0));
    const t2 = memory.step(t1, 1, tap(1));
    expect(t2.cards[0]!.cleared).toBe(true);
    expect(t2.cards[1]!.cleared).toBe(true);
    expect(t2.matched).toBe(1);
    expect(t2.faceA).toBeNull();
    expect(t2.dead).toBe(false);
  });

  it('a mismatch freezes both face-up, then flips back after FREEZE_TICKS', () => {
    const cards = seededLayout(1).map((sym, i) => ({
      symbol: sym,
      cleared: false,
      faceUp: false,
    }));
    cards[1]!.symbol = (cards[0]!.symbol + 1) % 8; // different symbols
    const s = stateOf({ cards });
    const t1 = memory.step(s, 0, tap(0));
    const t2 = memory.step(t1, 1, tap(1));
    expect(t2.mismatchFreeze).toBe(FREEZE_TICKS);
    expect(t2.cards[0]!.faceUp).toBe(true);
    expect(t2.cards[1]!.faceUp).toBe(true);
    /* inputs ignored during the freeze */
    const t3 = memory.step(t2, 2, tap(9));
    expect(t3.cards[9]!.faceUp).toBe(false);
    /* run the freeze out */
    let t = t2;
    for (let i = 0; i < FREEZE_TICKS; i++) t = memory.step(t, 3 + i, EMPTY_INPUT);
    expect(t.mismatchFreeze).toBe(0);
    expect(t.cards[0]!.faceUp).toBe(false);
    expect(t.cards[1]!.faceUp).toBe(false);
  });

  it('clearing all 8 pairs ends the run; score = pairs', () => {
    const s = memory.init(9);
    let t = s;
    let guard = 0;
    while (!t.dead && guard < 200) {
      guard++;
      const faceUpIdx = t.cards.findIndex((c) => c.faceUp && !c.cleared);
      if (t.mismatchFreeze > 0) {
        t = memory.step(t, guard, EMPTY_INPUT);
        continue;
      }
      if (faceUpIdx >= 0) {
        const partner = t.cards.findIndex(
          (c, i) => i !== faceUpIdx && c.symbol === t.cards[faceUpIdx]!.symbol && !c.cleared && !c.faceUp
        );
        t = memory.step(t, guard, tap(partner));
      } else {
        const down = t.cards.findIndex((c) => !c.cleared && !c.faceUp);
        if (down < 0) break;
        t = memory.step(t, guard, tap(down));
      }
    }
    expect(t.dead).toBe(true);
    expect(memory.score(t)).toBe(8);
    expect(t.matched).toBe(8);
  });

  it('determinism: same seed + same taps ⇒ identical runs', () => {
    const run = (seed: number) => {
      let t = memory.init(seed);
      for (let i = 0; i < 40 && !t.dead; i++) {
        t = memory.step(t, i, tap(i % N_CARDS));
      }
      return t;
    };
    expect(JSON.stringify(run(11))).toBe(JSON.stringify(run(11)));
    expect(run(12).flips).toBe(run(12).flips);
  });
});
