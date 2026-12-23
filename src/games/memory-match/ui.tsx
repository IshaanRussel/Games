/* ui.tsx — Memory Match · "Polaroid Album". Instant-photo frames in a
   4×4 grid; pairs "develop" (a white-to-image fade); the mismatch
   blush is a soft sepia wash, never a harsh flash. Film grain sits
   over the whole album at 3%. DOM-rendered (no canvas): the host runs
   with render=null and React snapshots at 4 Hz — flips are discrete
   events, so that is plenty. */

import { useEffect, useRef } from 'react';
import { useRaceHost, type RaceHost } from '../core/useRaceHost';
import { memory, N_CARDS, type MemSim } from './core';
import { play as sfx, buzz } from '../../lib/sound';
import './mem.css';

/* pair symbols as simple glyph shapes (canvas-free, pure DOM) */
const SYMBOLS = ['✦', '❍', '△', '◇', '✕', '☰', '◈', '❖'];

export default function MemoryGame({
  seed,
  startAt,
  onFinish,
}: {
  seed: number;
  startAt?: number;
  onFinish?: (score: number, ticks: number, durationMs: number) => void;
}) {
  const host: RaceHost<MemSim> = useRaceHost<MemSim>({
    game: memory,
    seed,
    startAt,
    onFinish,
    snapshotHz: 4,
  });

  const lastMatched = useRef(0);
  const lastFlips = useRef(0);
  useEffect(() => {
    if (!host.sim) return;
    if (host.sim.matched > lastMatched.current) {
      lastMatched.current = host.sim.matched;
      sfx('win');
      buzz([20, 40, 20]);
    } else if (host.sim.flips > lastFlips.current) {
      lastFlips.current = host.sim.flips;
      sfx('tap');
    }
  }, [host.sim]);

  /* a card tap: edge tap + the card index in the press slot */
  const flip = (i: number) => {
    if (!host.sim) return;
    const c = host.sim.cards[i]!;
    if (host.sim.mismatchFreeze > 0 || c.faceUp || c.cleared) return;
    host.inputRef.current.press = i;
    host.tap();
  };

  const sim = host.sim;
  const freeze = sim ? sim.mismatchFreeze > 0 : false;

  return (
    <div className="mem-wrap">
      <div className="mem-grain" aria-hidden="true" />
      <div className="mem-hud">
        <span className="mem-stat">
          pairs <b className="num">{sim ? `${sim.matched}/8` : '0/8'}</b>
        </span>
        <span className="mem-stat">
          flips <b className="num">{sim ? sim.flips : 0}</b>
        </span>
        <span className="mem-note">{freeze ? 'look…' : ''}</span>
      </div>
      <div className="mem-grid" role="grid" aria-label="Memory grid">
        {Array.from({ length: N_CARDS }, (_, i) => {
          const c = sim ? sim.cards[i]! : { symbol: 0, cleared: false, faceUp: false };
          return (
            <button
              key={i}
              type="button"
              className={`mem-card${c.faceUp ? ' up' : ''}${c.cleared ? ' cleared' : ''}${
                freeze ? ' frozen' : ''
              }`}
              onClick={() => flip(i)}
              aria-label={
                c.cleared || c.faceUp
                  ? `card ${i + 1}, ${SYMBOLS[c.symbol]}`
                  : `card ${i + 1}, face down`
              }
              disabled={freeze || c.cleared}
            >
              <span className="mem-face mem-back" aria-hidden="true">
                <span className="mem-frame" />
              </span>
              <span className="mem-face mem-front" aria-hidden="true">
                {SYMBOLS[c.symbol]}
              </span>
            </button>
          );
        })}
      </div>
      <p className="mem-hint">two of a kind clears the pair</p>
    </div>
  );
}
