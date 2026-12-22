/* ui.tsx — 2048 Race · "Swiss Minimal" (§10.7). DOM grid; tiles slide
   120 ms; new tiles pop 1.1; merges pulse once. Arrows/swipes. */

import { useEffect, useRef } from 'react';
import { g2048, canMove, type G2048Sim } from './core';
import { g2048Bot } from '../racebots';
import { play as sfx, buzz } from '../../lib/sound';
import './g2048.css';

export default function G2048Game({
  seed,
  startAt,
  onFinish,
}: {
  seed: number;
  startAt?: number;
  onFinish?: (score: number, ticks: number, durationMs: number) => void;
}) {
  const simRef = useRef<G2048Sim>(g2048.init(seed));
  const [, force] = useReducer((x: number) => x + 1, 0);
  const startedAt = useRef(Date.now());
  const doneRef = useRef(false);
  const lastScore = useRef(0);

  useEffect(() => {
    simRef.current = g2048.init(seed);
    startedAt.current = Date.now();
    doneRef.current = false;
    lastScore.current = 0;
    force();
  }, [seed]);

  /* startAt countdown */
  const [count, setCount] = useState<number | null>(
    startAt && startAt > 0
      ? Math.max(0, Math.ceil((startAt - Date.now()) / 1000))
      : null
  );
  useEffect(() => {
    if (count === null) return;
    if (count <= 0) {
      startedAt.current = Date.now();
      setCount(null);
      return;
    }
    const t = setTimeout(() => setCount(count - 1), 1000);
    return () => clearTimeout(t);
  }, [count]);

  /* 60 s cap + stuck detection run on a 500 ms timer (no rAF loop for a
     DOM game — §15: React updates ≤ 4 Hz) */
  useEffect(() => {
    if (count !== null) return;
    const iv = setInterval(() => {
      const s = simRef.current;
      if (doneRef.current) return clearInterval(iv);
      if (!canMove(s.grid)) {
        // stuck: finish the run there
        finishNow();
        return;
      }
      if (Date.now() - startedAt.current >= 60_000) {
        finishNow();
      }
    }, 500);
    return () => clearInterval(iv);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [count]);

  const finishNow = () => {
    if (doneRef.current) return;
    doneRef.current = true;
    const s = simRef.current;
    sfx('win');
    buzz([20, 40, 20]);
    onFinish?.(
      s.score,
      s.moves,
      Date.now() - startedAt.current
    );
  };

  const move = (dx: number, dy: number, press = 0) => {
    if (doneRef.current || count !== null) return;
    const before = simRef.current;
    const after = g2048.step(before, 0, {
      taps: 0, dx, dy, press,
    });
    if (after.moves === before.moves + 1) {
      simRef.current = after;
      if (after.score > lastScore.current) {
        lastScore.current = after.score;
        sfx('notify');
        buzz(9);
      }
      force();
    }
    // rejected moves: silent (§10.7, no shake)
  };

  /* keyboard */
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const map: Record<string, [number, number, number]> = {
        ArrowUp: [0, -1, 0], ArrowDown: [0, 1, 0],
        ArrowLeft: [-1, 0, 0], ArrowRight: [1, 0, 0],
      };
      const d = map[e.key];
      if (!d) return;
      e.preventDefault();
      move(d[0], d[1], d[2]);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [count, doneRef]);

  /* swipes */
  const swipe = useRef<{ x: number; y: number } | null>(null);

  const sim = simRef.current;

  return (
    <div className="g2048-wrap">
      {count !== null ? (
        <p className="g2048-count num" aria-live="assertive">
          {count > 0 ? count : 'Go'}
        </p>
      ) : (
        <>
          <div className="g2048-score num" aria-live="polite">
            {sim.score}
          </div>
          <div
            className="g2048-grid"
            role="grid"
            aria-label="2048 grid"
            onPointerDown={(e) => {
              swipe.current = { x: e.clientX, y: e.clientY };
            }}
            onPointerUp={(e) => {
              const s = swipe.current;
              swipe.current = null;
              if (!s) return;
              const dx = e.clientX - s.x;
              const dy = e.clientY - s.y;
              if (Math.abs(dx) < 18 && Math.abs(dy) < 18) return;
              if (Math.abs(dx) > Math.abs(dy)) move(Math.sign(dx), 0);
              else move(0, Math.sign(dy));
            }}
          >
            {sim.grid.map((v, i) => (
              <span
                key={i}
                role="gridcell"
                className={`g2048-cell${v ? ` v${v}` : ''}${
                  sim.lastSpawn === i ? ' pop' : ''
                }${sim.lastMerged.includes(i) ? ' merged' : ''}`}
                aria-label={v ? `tile ${v}` : 'empty'}
              >
                {v || ''}
              </span>
            ))}
          </div>
          <p className="sr-only" aria-live="polite">
            Score {sim.score}. Board{' '}
            {sim.grid.map((v) => v || 0).join(' ')}.{' '}
            {doneRef.current ? 'Run over.' : ''}
          </p>
        </>
      )}
    </div>
  );
}

import { useReducer, useState } from 'react';

export { g2048Bot };
