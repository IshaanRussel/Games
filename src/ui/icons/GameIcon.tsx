/* GameIcon — one hand-drawn emblem per game, on a 24×24 grid, 1.5px
   stroke, currentColor: same drawing language as the UI icon set, no
   emoji, no font glyphs. Every game in the registry gets one, so the
   Play grid never falls back to a bullet dot. */
import type { ReactNode } from 'react';
import './GameIcon.css';

export type GameIconId =
  | 'tic-tac-toe'
  | 'four-in-a-row'
  | 'dots-and-boxes'
  | 'codebreaker'
  | 'reaction-duel'
  | 'snake'
  | 'sliding-puzzle'
  | 'flappy-duel'
  | '2048-race'
  | 'space-shooter';

const PATHS: Record<GameIconId, ReactNode> = {
  /* 3×3 grid, X top-left, O bottom-right */
  'tic-tac-toe': (
    <>
      <path d="M9.5 4v16M14.5 4v16M4 9.5h16M4 14.5h16" />
      <path d="m5.2 5.2 2.6 2.6M7.8 5.2 5.2 7.8" />
      <circle cx="17.4" cy="17.4" r="1.5" />
    </>
  ),
  /* four discs in a row, the last one landed (filled), drop arrow above */
  'four-in-a-row': (
    <>
      <circle cx="4.5" cy="15" r="2" />
      <circle cx="9.2" cy="15" r="2" />
      <circle cx="13.9" cy="15" r="2" />
      <circle cx="19.5" cy="15" r="2" data-fill />
      <path d="M19.5 4.5v4M17.6 7l1.9 2 1.9-2" />
    </>
  ),
  /* dot lattice, two claimed edges, one scored box */
  'dots-and-boxes': (
    <>
      <circle cx="6" cy="6" r="1.1" data-fill />
      <circle cx="12" cy="6" r="1.1" data-fill />
      <circle cx="18" cy="6" r="1.1" data-fill />
      <circle cx="6" cy="12" r="1.1" data-fill />
      <circle cx="12" cy="12" r="1.1" data-fill />
      <circle cx="18" cy="12" r="1.1" data-fill />
      <circle cx="6" cy="18" r="1.1" data-fill />
      <circle cx="12" cy="18" r="1.1" data-fill />
      <circle cx="18" cy="18" r="1.1" data-fill />
      <path d="M6 6h12" />
      <path d="M6 6v12" />
      <rect x="7.5" y="7.5" width="4" height="4" rx="0.6" data-fill />
    </>
  ),
  /* four code slots, two cracked, verified check */
  codebreaker: (
    <>
      <rect x="3.5" y="8.5" width="3.6" height="5" rx="1.1" />
      <rect x="8.2" y="8.5" width="3.6" height="5" rx="1.1" data-fill />
      <rect x="12.9" y="8.5" width="3.6" height="5" rx="1.1" />
      <rect x="17.6" y="8.5" width="3.6" height="5" rx="1.1" data-fill />
      <path d="m6 17.5 2.2 2.2 4.8-5" />
      <path d="M16.5 19.5h4" />
    </>
  ),
  /* bolt inside a duel ring */
  'reaction-duel': (
    <>
      <circle cx="12" cy="12" r="9.2" />
      <path d="M13.2 3.8 8.2 12.6h3.4L10 20.2l6.9-9.8h-3.6l1.6-6.6z" />
    </>
  ),
  /* an S-body, a head, one food dot */
  snake: (
    <>
      <path d="M4.5 15.5c2.8 0 2.8-5.5 5.8-5.5s3 5.5 5.8 5.5c1.6 0 2.4-1.2 2.4-2.6" />
      <circle cx="18.5" cy="10.8" r="1.7" data-fill />
      <circle cx="18.8" cy="5.6" r="1.1" />
    </>
  ),
  /* 2×2 sliding tiles, one gap, arrow into it */
  'sliding-puzzle': (
    <>
      <rect x="4.5" y="4.5" width="6.4" height="6.4" rx="1.2" />
      <rect x="13.1" y="4.5" width="6.4" height="6.4" rx="1.2" data-fill />
      <rect x="4.5" y="13.1" width="6.4" height="6.4" rx="1.2" />
      <path d="M13.4 15.2h5.6M16.2 12.9l2.8 2.3-2.8 2.3" />
    </>
  ),
  /* bird between two pipe gaps */
  'flappy-duel': (
    <>
      <rect x="3.2" y="3.5" width="4.2" height="7.5" rx="0.8" />
      <rect x="16.6" y="13" width="4.2" height="7.5" rx="0.8" />
      <circle cx="11.8" cy="12" r="2.6" />
      <path d="M11.8 9.4V6.6M9.8 7.6l2-1.8 2 1.8" data-drop />
      <path d="M13.6 11.4h2" />
      <circle cx="10.9" cy="11.5" r="0.5" data-fill />
    </>
  ),
  /* two tiles, 2 and 4, merging */
  '2048-race': (
    <>
      <rect x="3.8" y="8.8" width="6.6" height="6.6" rx="1.2" />
      <rect x="13.6" y="8.8" width="6.6" height="6.6" rx="1.2" data-fill />
      <text x="7.1" y="13.7">2</text>
      <text x="16.9" y="13.7">4</text>
    </>
  ),
  /* ship, cockpit, twin exhaust, two stars */
  'space-shooter': (
    <>
      <path d="M12 3.2 15.6 12.4H8.4L12 3.2z" />
      <path d="M8.4 12.4 6.6 15.6M15.6 12.4l1.8 3.2" />
      <circle cx="12" cy="8.6" r="1.1" />
      <path d="M10.6 16.4v3M13.4 16.4v3" />
      <path d="M5.2 5.2v3M3.7 6.7h3M18.9 8.9v2.4M17.7 10.1h2.4" />
    </>
  ),
};

export function GameIcon({ id, size = 34 }: { id: string; size?: number }) {
  const node = (PATHS as Record<string, ReactNode | undefined>)[id];
  if (!node) return null;
  return (
    <span
      className="game-ic"
      style={{ width: size, height: size }}
      aria-hidden="true"
    >
      <svg viewBox="0 0 24 24" focusable="false">
        {node}
      </svg>
    </span>
  );
}
