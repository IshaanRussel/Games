/* Pure functions used by the profile calendar. Tested here so the
   streak math is verified, not eyeballed. */
import { describe, expect, it } from 'vitest';
import { computeStreaks } from './Profile';

describe('computeStreaks', () => {
  it('counts consecutive days ending today', () => {
    const today = '2026-12-22';
    const days = [
      { day: '2026-12-20', count: 1 },
      { day: '2026-12-21', count: 2 },
      { day: '2026-12-22', count: 3 },
    ];
    expect(computeStreaks(days, today).current).toBe(3);
  });

  it('counts a streak ending yesterday', () => {
    const today = '2026-12-22';
    const days = [
      { day: '2026-12-20', count: 1 },
      { day: '2026-12-21', count: 2 },
    ];
    expect(computeStreaks(days, today).current).toBe(2);
  });

  it('breaks when today and yesterday are both unplayed', () => {
    const today = '2026-12-22';
    const days = [{ day: '2026-12-19', count: 1 }];
    expect(computeStreaks(days, today).current).toBe(0);
  });

  it('best is the longest run in the set', () => {
    const today = '2026-12-22';
    const days = [
      { day: '2026-12-01', count: 1 },
      { day: '2026-12-02', count: 1 },
      { day: '2026-12-03', count: 1 },
      { day: '2026-12-10', count: 1 },
      { day: '2026-12-11', count: 1 },
    ];
    const r = computeStreaks(days, today);
    expect(r.best).toBe(3);
    expect(r.current).toBe(0);
  });

  it('empty calendar gives zeros', () => {
    expect(computeStreaks([], '2026-12-22')).toEqual({ current: 0, best: 0 });
  });
});
