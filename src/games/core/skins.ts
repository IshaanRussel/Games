/* skins.ts — GameSkin contract (§6.1) + the four Phase 2 skins.
   Each skin overrides the CSS variable layer via [data-skin=…] blocks in
   src/styles/skins/<id>.css. The values here are the source of truth the
   css is generated from by hand; keep them in sync. */

export interface GameSkin {
  id: string;
  bg: string;
  bgAlt: string;
  ink: string;
  inkSoft: string;
  accent: string;
  accent2: string;
  danger: string;
  radius: number; // px
  border: number; // px
  shadow: 'none' | 'hard' | 'soft' | 'glow';
  fontDisplay: string;
  fontUI: string;
  fontMono: string;
  texture: 'scanlines' | 'grid' | 'paper' | 'stars' | 'crt' | null;
  glow: string | null;
  motion: 'snappy' | 'bouncy' | 'ease';
}

/* §6.3 table, Phase 2 rows. Contrast targets verified in
   contrast.test.ts against each bg/ink pair used. */
export const TIC_TAC_TOE: GameSkin = {
  id: 'tic-tac-toe',
  bg: '#050810',
  bgAlt: '#0d1424',
  ink: '#e8f7ee',
  inkSoft: '#9db9a8',
  accent: '#7cffb2',
  accent2: '#7cc8ff',
  danger: '#ff7c9c',
  radius: 0,
  border: 1,
  shadow: 'hard',
  fontDisplay: "'JetBrains Mono', ui-monospace, monospace",
  fontUI: "'JetBrains Mono', ui-monospace, monospace",
  fontMono: "'JetBrains Mono', ui-monospace, monospace",
  texture: 'grid',
  glow: '#7cffb2',
  motion: 'snappy',
};

export const FOUR_IN_A_ROW: GameSkin = {
  id: 'four-in-a-row',
  bg: '#ffe8f2',
  bgAlt: '#fff5fa',
  ink: '#7a2148',
  inkSoft: '#8f5273',
  accent: '#ff7fb0',
  accent2: '#1f6e60',
  danger: '#e5493f',
  radius: 22,
  border: 3,
  shadow: 'soft',
  fontDisplay: 'Nunito, system-ui, sans-serif',
  fontUI: 'Nunito, system-ui, sans-serif',
  fontMono: 'ui-monospace, monospace',
  texture: null,
  glow: null,
  motion: 'bouncy',
};

export const DOTS_AND_BOXES: GameSkin = {
  id: 'dots-and-boxes',
  bg: '#f6efe0',
  bgAlt: '#efe6d2',
  ink: '#2b4e8c',
  inkSoft: '#5c6a89',
  accent: '#2b4e8c',
  accent2: '#a8541c',
  danger: '#b33a3a',
  radius: 4,
  border: 1,
  shadow: 'none',
  fontDisplay: 'Georgia, ui-serif, serif',
  fontUI: 'Georgia, ui-serif, serif',
  fontMono: 'ui-monospace, monospace',
  texture: 'paper',
  glow: null,
  motion: 'ease',
};

export const CODEBREAKER: GameSkin = {
  id: 'codebreaker',
  bg: '#020a04',
  bgAlt: '#06160c',
  ink: '#39ff6a',
  inkSoft: '#2bb352',
  accent: '#39ff6a',
  accent2: '#ffb000',
  danger: '#ff5c5c',
  radius: 0,
  border: 0,
  shadow: 'none',
  fontDisplay: "'JetBrains Mono', ui-monospace, monospace",
  fontUI: "'JetBrains Mono', ui-monospace, monospace",
  fontMono: "'JetBrains Mono', ui-monospace, monospace",
  texture: 'crt',
  glow: '#39ff6a',
  motion: 'snappy',
};

export const SKINS: Record<string, GameSkin> = {
  [TIC_TAC_TOE.id]: TIC_TAC_TOE,
  [FOUR_IN_A_ROW.id]: FOUR_IN_A_ROW,
  [DOTS_AND_BOXES.id]: DOTS_AND_BOXES,
  [CODEBREAKER.id]: CODEBREAKER,
};

/* applySkin(§6.2): set data-skin on <html>. Route enters/leaves call
   this; components read variables, so one paint restyles the screen. */
export function applySkin(id: string | null) {
  if (typeof document === 'undefined') return;
  if (id) document.documentElement.dataset.skin = id;
  else delete document.documentElement.dataset.skin;
}
