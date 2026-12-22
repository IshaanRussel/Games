/* contrast.test.ts — WCAG AA (4.5:1) for every ink-on-bg pair in both
   base themes. Skins are added in Phase 2 (§6.3). */
import { describe, expect, it } from 'vitest';

function lum(hex: string): number {
  const h = hex.replace('#', '');
  const r = parseInt(h.slice(0, 2), 16) / 255;
  const g = parseInt(h.slice(2, 4), 16) / 255;
  const b = parseInt(h.slice(4, 6), 16) / 255;
  const f = (c: number) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
  return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
}

function ratio(a: string, b: string): number {
  const la = lum(a);
  const lb = lum(b);
  const hi = Math.max(la, lb);
  const lo = Math.min(la, lb);
  return (hi + 0.05) / (lo + 0.05);
}

const DARK = {
  bg: '#0b0c0f',
  ink: '#f3f1ec',
  ink2: '#b5bac3',
  muted: '#6f7580',
  accent: '#ff6b6b',
  accent2: '#35d0a5',
};

const LIGHT = {
  bg: '#faf8f4',
  ink: '#0e0f12',
  ink2: '#444850',
  muted: '#858b94',
  accent: '#c73a30',
  accent2: '#147a5e',
};

const pairs: [string, string, string][] = [
  ['dark ink', DARK.ink, DARK.bg],
  ['dark ink2', DARK.ink2, DARK.bg],
  ['dark accent', DARK.accent, DARK.bg],
  ['dark accent2', DARK.accent2, DARK.bg],
  ['light ink', LIGHT.ink, LIGHT.bg],
  ['light ink2', LIGHT.ink2, LIGHT.bg],
  ['light accent', LIGHT.accent, LIGHT.bg],
  ['light accent2', LIGHT.accent2, LIGHT.bg],
  /* §6.3: every skin passes 4.5:1 for the pairs it uses as text.
     Phase 2's four turn-game skins (§16.1). */
  ['ttt ink', '#e8f7ee', '#050810'],
  ['ttt inkSoft', '#9db9a8', '#050810'],
  ['ttt accent', '#7cffb2', '#050810'],
  ['fir ink', '#7a2148', '#ffe8f2'],
  ['fir inkSoft', '#8f5273', '#ffe8f2'],
  ['fir accent2', '#1f6e60', '#ffe8f2'],
  ['dab ink', '#2b4e8c', '#f6efe0'],
  ['dab inkSoft', '#5c6a89', '#f6efe0'],
  ['dab accent2', '#a8541c', '#f6efe0'],
  ['cb ink', '#39ff6a', '#020a04'],
  ['cb inkSoft', '#2bb352', '#020a04'],
  ['cb accent2', '#ffb000', '#020a04'],
  /* Phase 3 race skins (§6.3). */
  ['rduel ink', '#ffffff', '#111111'],
  ['rduel inkSoft', '#d8d8d8', '#111111'],
  ['rduel accent on bg', '#ffd400', '#111111'],
  ['snake ink', '#00ff7f', '#0a0a0a'],
  ['snake inkSoft', '#00cc66', '#0a0a0a'],
  ['snake accent2', '#b7ff00', '#0a0a0a'],
  ['g2048 ink', '#111111', '#f2f0eb'],
  ['g2048 inkSoft', '#4a4a4a', '#f2f0eb'],
  ['g2048 accent2', '#7c610c', '#f2f0eb'],
  ['flappy ink', '#173a5e', '#87dbff'],
  ['flappy inkSoft', '#1f4568', '#87dbff'],
  ['flappy accent (text on ink bg)', '#ffd93d', '#173a5e'],
  ['flappy accent2', '#175c28', '#87dbff'],
  ['spuzzle ink', '#3e2b1a', '#e8d4b0'],
  ['spuzzle inkSoft', '#6b4f36', '#e8d4b0'],
  ['spuzzle accent2', '#6e431e', '#e8d4b0'],
  ['shooter ink', '#00e5ff', '#0a0014'],
  ['shooter inkSoft', '#9adfff', '#0a0014'],
  ['shooter accent', '#ff3eb5', '#0a0014'],
];

describe('contrast', () => {
  it.each(pairs)('%s meets 4.5:1', (name, ink, bg) => {
    void name;
    expect(ratio(ink, bg)).toBeGreaterThanOrEqual(4.5);
  });
});
