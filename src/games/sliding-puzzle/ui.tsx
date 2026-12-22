/* ui.tsx — Sliding Puzzle · "Wooden Toy" (§10.9). DOM grid; tiles
   slide 140 ms; the gap is shadowed; serif numerals. Keyboard: tab
   focus a tile + Enter slides it. */

import { useEffect, useRef } from 'react';
import {
  slide, slideAt, adjacentToGap, type SlideSim,
} from './core';
import { slideBot } from '../racebots';
import { play as sfx, buzz } from '../../lib/sound';
import { EMPTY_INPUT } from '../core/race';
import './slide.css';

export default function SlideGame({
  seed,
  startAt,
  onFinish,
}: {
  seed: number;
  startAt?: number;
  onFinish?: (score: number, ticks: number, durationMs: number) => void;
}) {
  const simRef = useRef<SlideSim>(slide.init(seed));
  const [sim, setSim] = useStateRef<SlideSim>(simRef.current);
  const startedAt = useRef<number>(Date.now());
  const doneRef = useRef(false);
  const tickRef = useRef(0);

  useEffect(() => {
    simRef.current = slide.init(seed);
    setSim(simRef.current);
    startedAt.current = Date.now();
    doneRef.current = false;
    tickRef.current = 0;
  }, [seed, setSim]);

  const trySlide = (cell: number) => {
    if (doneRef.current) return;
    tickRef.current++;
    try {
      const after = slideAt(simRef.current, cell, tickRef.current);
      simRef.current = after;
      setSim(after);
      sfx('place');
      buzz(8);
      if (after.solved && !doneRef.current) {
        doneRef.current = true;
        sfx('win');
        buzz([30, 60, 30]);
        onFinish?.(
          slide.score(after),
          after.moves,
          Date.now() - startedAt.current
        );
      }
    } catch {
      sfx('error');
      buzz(10);
    }
  };

  /* countdown to startAt: purely visual; the clock starts when it hits 0 */
  const [count, setCount] = useStateRef<number | null>(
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
  }, [count, setCount]);

  void EMPTY_INPUT;

  return (
    <div className="slide-wrap">
      {count !== null ? (
        <p className="slide-count num" aria-live="assertive">
          {count > 0 ? count : 'Go'}
        </p>
      ) : (
        <>
          <div className="slide-grid" role="grid" aria-label="Sliding puzzle, tiles 1 to 8">
            {sim.tiles.map((v) =>
              v === 0 ? (
                <span key={v} className="slide-gap" aria-label="Gap" />
              ) : (
                <button
                  key={v}
                  type="button"
                  role="gridcell"
                  className={`slide-tile num${
                    adjacentToGap(sim.tiles, sim.tiles.indexOf(v)) ? ' can' : ''
                  }`}
                  aria-label={`Tile ${v}${adjacentToGap(sim.tiles, sim.tiles.indexOf(v)) ? ', slidable' : ''}`}
                  disabled={!adjacentToGap(sim.tiles, sim.tiles.indexOf(v))}
                  onClick={() => trySlide(sim.tiles.indexOf(v))}
                >
                  {v}
                </button>
              )
            )}
          </div>
          <div className="slide-hud num" aria-hidden="true">
            <span>MOVES {sim.moves}</span>
            <span>{sim.solved ? 'SOLVED' : 'ORDER 1–8'}</span>
          </div>
          <p className="sr-only" aria-live="polite">
            {sim.solved
              ? `Solved in ${sim.moves} moves.`
              : `Board: ${sim.tiles
                  .map((v) => (v === 0 ? 'gap' : `tile ${v}`))
                  .join(', ')}.`}
          </p>
        </>
      )}
    </div>
  );
}

/* tiny state-ref helper: state that also keeps a mutable ref in sync
   for the imperative game loop */
import { useCallback, useState } from 'react';
function useStateRef<T>(initial: T) {
  const [v, setV] = useState<T>(initial);
  const set = useCallback((next: T) => setV(next), []);
  return [v, set] as const;
}

export { slideBot };
