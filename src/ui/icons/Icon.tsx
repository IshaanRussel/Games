/* Hand-drawn on a 24×24 grid. 1.5 stroke. Flat paths only. */
import type { ReactNode } from 'react';
import './icons.css';

export type IconKey =
  | 'play'
  | 'friends'
  | 'user'
  | 'chat'
  | 'send'
  | 'search'
  | 'plus'
  | 'check'
  | 'x'
  | 'back'
  | 'chevron'
  | 'flame'
  | 'clock'
  | 'trophy'
  | 'settings'
  | 'moon'
  | 'sun'
  | 'eye'
  | 'shuffle'
  | 'more';

/* Each entry is the inner SVG nodes. viewBox is always "0 0 24 24". */
const PATHS: Record<IconKey, ReactNode> = {
  play: <path d="M8 5.5v13l10-6.5z" data-fill />,
  friends: (
    <>
      <circle cx="9" cy="9" r="3" />
      <path d="M4 20c.5-3.5 2.5-5.5 5-5.5s4.5 2 5 5.5" />
      <path d="M15.5 7.5a3 3 0 0 1 0 5.4" />
      <path d="M17 14.8c1.8.7 2.8 2.4 3 5.2" />
    </>
  ),
  user: (
    <>
      <circle cx="12" cy="8" r="3.5" />
      <path d="M5 20c.6-4 3.2-6.2 7-6.2s6.4 2.2 7 6.2" />
    </>
  ),
  chat: (
    <>
      <path d="M4 6.5A2.5 2.5 0 0 1 6.5 4h11A2.5 2.5 0 0 1 20 6.5v8a2.5 2.5 0 0 1-2.5 2.5H9l-4.2 3.4V6.5z" />
      <path d="M8.5 9.5h7" />
      <path d="M8.5 12.5h4.5" />
    </>
  ),
  send: <path d="M4 12 20 4l-3.2 16-4.3-6.4L4 12z" />,
  search: (
    <>
      <circle cx="11" cy="11" r="6" />
      <path d="m15.5 15.5 4 4" />
    </>
  ),
  plus: (
    <>
      <path d="M12 5v14" />
      <path d="M5 12h14" />
    </>
  ),
  check: <path d="m5 13 4.5 4.5L19 7" />,
  x: (
    <>
      <path d="m6.5 6.5 11 11" />
      <path d="m17.5 6.5-11 11" />
    </>
  ),
  back: (
    <>
      <path d="M10 5 4 12l6 7" />
      <path d="M4.5 12H20" />
    </>
  ),
  chevron: <path d="m9.5 6 6 6-6 6" />,
  flame: (
    <path d="M12 3.5c.4 3-1.2 4.6-2.8 6.1C7.6 11.1 6 12.7 6 15.4 6 18.9 8.7 21 12 21s6-2.1 6-5.6c0-1.9-.8-3.3-1.8-4.7-.4 1-1 1.8-2 2.3.5-3.4-.6-7.2-2.2-9.5z" />
  ),
  clock: (
    <>
      <circle cx="12" cy="12" r="8" />
      <path d="M12 7.5V12l3.5 2" />
    </>
  ),
  trophy: (
    <>
      <path d="M8 4h8v6a4 4 0 0 1-8 0V4z" />
      <path d="M8 5.5H5.5V8A3.5 3.5 0 0 0 8.7 11.4" />
      <path d="M16 5.5h2.5V8a3.5 3.5 0 0 1-3.2 3.4" />
      <path d="M12 14v3" />
      <path d="M8.5 20h7" />
      <path d="M10 20c0-1.7.9-3 2-3s2 1.3 2 3" />
    </>
  ),
  settings: (
    <>
      <circle cx="12" cy="12" r="3" />
      <path d="M12 3.5v2.2M12 18.3v2.2M4.9 7.8l1.9 1.1M17.2 15.1l1.9 1.1M4.9 16.2l1.9-1.1M17.2 8.9l1.9-1.1" />
    </>
  ),
  moon: <path d="M20 14.5A8.5 8.5 0 0 1 9.5 4a8.5 8.5 0 1 0 10.5 10.5z" />,
  sun: (
    <>
      <circle cx="12" cy="12" r="4" />
      <path d="M12 3v2.5M12 18.5V21M3 12h2.5M18.5 12H21M5.6 5.6l1.8 1.8M16.6 16.6l1.8 1.8M5.6 18.4l1.8-1.8M16.6 7.4l1.8-1.8" />
    </>
  ),
  eye: (
    <>
      <path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z" />
      <circle cx="12" cy="12" r="2.5" />
    </>
  ),
  shuffle: (
    <>
      <path d="M4 7h3.5c4 0 5.5 10 9.5 10H20" />
      <path d="M4 17h3.5c1.8 0 3-1.9 4-4M13.5 11c1-2.1 2.2-4 4-4H20" />
      <path d="m17.5 4.5 3 2.5-3 2.5M17.5 14.5l3 2.5-3 2.5" />
    </>
  ),
  more: (
    <>
      <circle cx="6" cy="12" r="1.1" data-fill />
      <circle cx="12" cy="12" r="1.1" data-fill />
      <circle cx="18" cy="12" r="1.1" data-fill />
    </>
  ),
};

export function Icon({ name, size = 24 }: { name: IconKey; size?: number }) {
  return (
    <span
      className="ic"
      style={size !== 24 ? { width: size, height: size } : undefined}
      aria-hidden="true"
    >
      <svg viewBox="0 0 24 24" focusable="false">
        {PATHS[name]}
      </svg>
    </span>
  );
}

/* The flame is the only "icon" that is not a UI glyph — it represents a
   streak. It renders outside the .ic stroke rules when a tier is set. */
export function Flame({
  tier = 0,
  size = 24,
}: {
  tier?: 0 | 1 | 2 | 3;
  size?: number;
}) {
  return (
    <span
      className={`flame t${tier}`}
      style={{ width: size, height: size }}
      role="img"
      aria-label={tier > 0 ? 'Streak' : undefined}
    >
      <svg viewBox="0 0 24 24" focusable="false">
        <use href="#yn-flame-path" />
      </svg>
    </span>
  );
}
