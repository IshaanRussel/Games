/* Weekly friend streak derivation (§7.1) — Mon–Sun weeks, backwards
   walk while consecutive. Display rules are asserted too. */
import { describe, expect, it } from 'vitest';
import { weeklyStreak } from './Friends';

describe('weeklyStreak', () => {
  it('two consecutive weeks counting back', () => {
    // this week (Mon) + last week
    const now = new Date();
    const dow = (now.getUTCDay() + 6) % 7;
    const monday = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() - dow));
    const last = new Date(monday);
    last.setUTCDate(monday.getUTCDate() - 7);
    const r = weeklyStreak([
      monday.toISOString().slice(0, 10),
      last.toISOString().slice(0, 10),
    ]);
    expect(r.weeks).toBe(2);
    expect(r.note).toBe('2 weeks in a row.');
  });

  it('played last week only: keep it alive', () => {
    const now = new Date();
    const dow = (now.getUTCDay() + 6) % 7;
    const monday = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() - dow));
    const last = new Date(monday);
    last.setUTCDate(monday.getUTCDate() - 7);
    const r = weeklyStreak([last.toISOString().slice(0, 10)]);
    expect(r.weeks).toBe(1);
    expect(r.note).toContain('play this week to keep it');
  });

  it('a skipped week breaks it', () => {
    const now = new Date();
    const dow = (now.getUTCDay() + 6) % 7;
    const monday = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() - dow));
    const threeWeeksAgo = new Date(monday);
    threeWeeksAgo.setUTCDate(monday.getUTCDate() - 21);
    const r = weeklyStreak([threeWeeksAgo.toISOString().slice(0, 10)]);
    expect(r.weeks).toBe(0);
    expect(r.note).toBe('streak broken.');
  });

  it('nothing played yields zero', () => {
    expect(weeklyStreak([]).weeks).toBe(0);
  });
});
