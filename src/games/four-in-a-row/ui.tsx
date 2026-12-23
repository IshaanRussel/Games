/* ui.tsx — Four in a Row board. "Candy Pop": discs bounce in, column
   preview, winning discs pulse. */

import { useEffect, useMemo, useState } from 'react';
import {
  fir, landingRow, findLine, WIDTH, HEIGHT,
  type Drop, type FirState,
} from './core';
import { firBot } from './bot';
import { play, buzz } from '../../lib/sound';
import './fir.css';

export interface FirBoardProps {
  state: FirState;
  myTurn: boolean;
  me: 'p1' | 'p2';
  onMove: (d: Drop) => void;
  lastAction?: Drop | null;
}

export function FirBoard({ state, myTurn, me, onMove, lastAction }: FirBoardProps) {
  const [hover, setHover] = useState<number | null>(null);
  const [bouncedCol, setBouncedCol] = useState<number | null>(null);

  const winCells = useMemo(() => findLine(state.grid)?.cells ?? null, [state.grid]);
  const winSet = useMemo(
    () => new Set((winCells ?? []).map(([c, r]) => `${c}-${r}`)),
    [winCells]
  );

  const legalCols = useMemo(() => {
    const s = new Set<number>();
    if (myTurn) for (const a of fir.legal(state, me)) s.add(a.col);
    return s;
  }, [state, myTurn, me]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!myTurn) return;
      const cur = hover ?? 3;
      let col = cur;
      if (e.key === 'ArrowRight') col = Math.min(WIDTH - 1, cur + 1);
      if (e.key === 'ArrowLeft') col = Math.max(0, cur - 1);
      if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
        e.preventDefault();
        setHover(col);
        return;
      }
      if (e.key === 'Enter') {
        e.preventDefault();
        tap(col);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  const tap = (col: number) => {
    if (!myTurn) return;
    if (legalCols.has(col)) {
      const land = landingRow(state.grid, col); // physical row, 0 = bottom
      onMove({ col });
      play('place');
      buzz(14);
      // the disc thunks when it lands — the fall is distance-proportional
      const steps = land !== null ? HEIGHT - land : HEIGHT;
      const fallMs = 140 + steps * 55;
      window.setTimeout(() => {
        play('boom');
        buzz(18);
      }, fallMs + 30);
    } else {
      setBouncedCol(col);
      play('error');
      setTimeout(() => setBouncedCol(null), 260);
    }
  };

  const previewRow = hover !== null && legalCols.has(hover)
    ? landingRow(state.grid, hover)
    : null;

  return (
    <div
      className="fir-board"
      onPointerLeave={() => setHover(null)}
      role="grid"
      aria-label="Four in a Row board"
    >
      {Array.from({ length: WIDTH }, (_, c) => (
        <button
          key={c}
          type="button"
          className={`fir-col${bouncedCol === c ? ' bounce' : ''}`}
          aria-label={`Column ${c + 1}`}
          disabled={!legalCols.has(c)}
          onPointerEnter={() => setHover(c)}
          onClick={() => tap(c)}
        >
          {/* preview disc at the landing row */}
          {previewRow !== null && hover === c ? (
            <span
              className={`fir-preview ${me === 'p1' ? 'p1' : 'p2'}`}
              style={{ gridRow: HEIGHT - previewRow }}
              aria-hidden="true"
            />
          ) : null}
          {Array.from({ length: HEIGHT }, (_, r) => {
            const up = HEIGHT - 1 - r; // physical row, 0 = bottom
            const v = state.grid[c]![up]!;
            const id = `${c}-${up}`;
            const just =
              lastAction?.col === c &&
              up === (landingRow(state.grid, c) ?? 0) - 1; // last disc in this column
            /* gravity: a disc falls from above the column top down to
               its cell — distance and duration both scale with how far
               it has to travel */
            const steps = HEIGHT - up; // 1 (top row) .. 6 (bottom row)
            return (
              <span
                key={r}
                className={`fir-cell${v === 1 ? ' d1' : v === 2 ? ' d2' : ''}${
                  winSet.has(id) ? ' win' : ''
                }${just ? ' just' : ''}`}
                role="gridcell"
                aria-label={`Column ${c + 1} row ${up + 1}${
                  v === 1 ? ', mine' : v === 2 ? ', theirs' : ''
                }`}
              >
                {v !== 0 ? (
                  <span
                    className="fir-disc"
                    aria-hidden="true"
                    style={
                      {
                        '--fall': `-${steps * 128}%`,
                        '--dur': `${140 + steps * 55}ms`,
                      } as React.CSSProperties
                    }
                  />
                ) : null}
              </span>
            );
          })}
        </button>
      ))}
    </div>
  );
}

export default function FirGame(props: FirBoardProps) {
  return <FirBoard {...props} />;
}

export { firBot };
