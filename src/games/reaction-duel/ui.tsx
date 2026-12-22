/* ui.tsx — Reaction Duel · "Hazard" (§10.8). Full-screen flash on the
   prompt, strobe on the hit, one big button. DOM implementation (the
   flash IS the screen) — no canvas needed; the mirror for a11y is the
   same DOM. */

import { useEffect, useRef, useState } from 'react';
import {
  useRaceHost, type RaceHost,
} from '../core/useRaceHost';
import { rduel, type RduelSim } from './core';
import { rduelBot } from './bot';
import { play as sfx, buzz } from '../../lib/sound';
import './rduel.css';

export interface RduelViewProps {
  seed: number;
  startAt?: number;
  onFinish?: (score: number, ticks: number, durationMs: number) => void;
  running?: boolean;
}

export default function RduelGame({
  seed, startAt, onFinish,
}: RduelViewProps) {
  const [mirror, setMirror] = useState('Waiting for the flash.');
  const lastPhase = useRef<string>('');

  const host: RaceHost<RduelSim> = useRaceHost<RduelSim>({
    game: rduel,
    seed,
    startAt,
    onFinish,
    snapshotHz: 8, // the flash needs fast DOM updates
  });

  const sim = host.sim;

  /* announce phase changes (a11y + sound + haptics) */
  useEffect(() => {
    if (!sim) return;
    const phaseKey = `${sim.phase}:${sim.round}:${sim.finished}`;
    if (phaseKey === lastPhase.current) return;
    lastPhase.current = phaseKey;
    if (sim.phase === 'flash') {
      sfx('notify');
      buzz([15, 40, 15]);
      setMirror('Flash! Tap now.');
    } else if (sim.finished) {
      setMirror(
        `Finished. ${sim.wins[0]}–${sim.wins[1]}.`
      );
    } else {
      setMirror(`Round ${sim.round + 1} of 5. Wait for the flash.`);
    }
  }, [sim]);

  const phase = sim?.phase ?? 'wait';
  const locked = !!sim && sim.lockedUntilTick > 0 && phase === 'wait';

  return (
    <div className="rduel">
      {/* scoreboard */}
      <div className="rduel-board num" aria-hidden="true">
        <span className="rduel-wins">
          {'●'.repeat(sim?.wins[0] ?? 0)}
          {'○'.repeat(3 - (sim?.wins[0] ?? 0))}
        </span>
        <span className="rduel-round">
          R{(sim?.round ?? 0) + 1}/5
        </span>
        <span className="rduel-wins them">
          {'●'.repeat(sim?.wins[1] ?? 0)}
          {'○'.repeat(3 - (sim?.wins[1] ?? 0))}
        </span>
      </div>

      {/* the arena is the button */}
      <button
        type="button"
        className={`rduel-btn ${phase} ${locked ? 'locked' : ''} ${
          host.phase === 'countdown' ? 'pre' : ''
        }`}
        aria-label="Reaction button. Tap when the screen flashes yellow."
        aria-live="polite"
        disabled={host.phase === 'countdown' || host.phase === 'done'}
        onPointerDown={(e) => {
          e.preventDefault();
          host.tap();
        }}
      >
        {host.phase === 'countdown' ? (
          <span className="rduel-count num">
            {host.countdown && host.countdown > 0 ? host.countdown : '…'}
          </span>
        ) : host.phase === 'done' ? (
          <span className="rduel-done">
            {sim?.wins[0] ?? 0}–{sim?.wins[1] ?? 0}
          </span>
        ) : locked ? (
          <span className="rduel-locked">Early. Breathe.</span>
        ) : phase === 'flash' ? (
          <span className="rduel-go">NOW</span>
        ) : (
          <span className="rduel-wait">wait…</span>
        )}
      </button>

      {/* a11y mirror (§14): same info, text only */}
      <p className="sr-only" aria-live="polite">
        {mirror}
      </p>
    </div>
  );
}

export { rduelBot };
