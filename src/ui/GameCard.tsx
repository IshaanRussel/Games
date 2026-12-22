import type { ReactNode } from 'react';
import { Flame } from './icons/Icon';
import './GameCard.css';
/* The Play grid card: a mini-window into the game's own world. The
   card body is styled entirely by the skin's CSS variables — the Play
   screen becomes a rainbow while the app keeps its base theme. */
export function GameCard({
  title,
  blurb,
  icon,
  skinId,
  onOpen,
}: {
  title: string;
  blurb: string;
  icon: ReactNode; // hand-drawn GameIcon emblem, not a font glyph
  skinId: string;
  onOpen: () => void;
}) {
  return (
    <button
      type="button"
      className="gcard"
      data-skin={skinId}
      onClick={onOpen}
    >
      <span className="gcard-glyph" aria-hidden="true">
        {icon}
      </span>
      <span className="gcard-name">{title}</span>
      <span className="gcard-blurb">{blurb}</span>
    </button>
  );
}

/* Flame + number on friend rows and result screens (≥ 2 weeks). */
export function StreakBadge({ weeks }: { weeks: number }) {
  return (
    <span className="streak-badge num">
      <Flame tier={2} size={16} /> {weeks}
    </span>
  );
}
