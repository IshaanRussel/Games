/* ui.tsx — Tic Tac Toe board. "Neon Minimal" skin flourish lives here
   (win-line glow). Loaded on demand by the registry. */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ttt, winnerOf, type Move, type TttState } from './core';
import { tttBot } from './bot';
import { makeRng } from '../core/rng';
import { play, buzz } from '../../lib/sound';
import './ttt.css';

export interface BoardProps {
  state: TttState;
  myTurn: boolean;
  me: 'p1' | 'p2';
  onMove: (m: Move) => void;
  lastAction?: Move | null;
}

export function TttBoard({ state, myTurn, me, onMove, lastAction }: BoardProps) {
  const [bounced, setBounced] = useState<number | null>(null);
  const focusRef = useRef<HTMLButtonElement | null>(null);

  const win = useMemo(() => winnerOf(state.board), [state.board]);
  const legalCells = useMemo(() => {
    const s = new Set<number>();
    if (myTurn) for (const a of ttt.legal(state, me)) s.add(a.cell);
    return s;
  }, [state, myTurn, me]);

  const tap = useCallback(
    (cell: number) => {
      if (!myTurn) return;
      if (legalCells.has(cell)) {
        onMove({ cell });
        play('place');
        buzz(12);
      } else {
        setBounced(cell);
        play('error');
        setTimeout(() => setBounced(null), 220);
      }
    },
    [myTurn, legalCells, onMove]
  );

  // keyboard: arrows + Enter (§10.1)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!myTurn) return;
      const cur = focusRef.current;
      let idx = cur ? Number((cur as HTMLElement).dataset.cell ?? 0) : 0;
      if (e.key === 'ArrowRight') idx = Math.floor(idx / 3) * 3 + ((idx % 3) + 1) % 3;
      if (e.key === 'ArrowLeft') idx = Math.floor(idx / 3) * 3 + ((idx % 3) + 2) % 3;
      if (e.key === 'ArrowDown') idx = (idx + 3) % 9;
      if (e.key === 'ArrowUp') idx = (idx + 6) % 9;
      if (['ArrowRight', 'ArrowLeft', 'ArrowDown', 'ArrowUp'].includes(e.key)) {
        e.preventDefault();
        const el = document.querySelector<HTMLButtonElement>(
          `[data-cell="${idx}"]`
        );
        el?.focus();
        focusRef.current = el;
        return;
      }
      if (e.key === 'Enter' && cur) {
        e.preventDefault();
        tap(Number((cur as HTMLElement).dataset.cell ?? 0));
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [myTurn, tap]);

  return (
    <div
      className="ttt-board"
      role="grid"
      aria-label="Tic Tac Toe board"
    >
      {state.board.map((cell, i) => {
        const winCell = win?.line.includes(i as never);
        const just = lastAction?.cell === i;
        return (
          <button
            key={i}
            type="button"
            role="gridcell"
            data-cell={i}
            className={`ttt-cell${cell === 1 ? ' x' : cell === 2 ? ' o' : ''}${
              winCell ? ' wincell' : ''
            }${bounced === i ? ' bounce' : ''}${just ? ' just' : ''}`}
            aria-label={`Cell ${i + 1}${cell === 1 ? ', X' : cell === 2 ? ', O' : ''}`}
            disabled={!myTurn || !legalCells.has(i)}
            onClick={() => tap(i)}
          >
            {cell === 1 ? <span className="ttt-x" aria-hidden="true">×</span> : null}
            {cell === 2 ? <span className="ttt-o" aria-hidden="true">○</span> : null}
          </button>
        );
      })}
    </div>
  );
}

/* default export for the registry load(): board + solo bot driver. */
export default function TttGame(props: BoardProps) {
  return <TttBoard {...props} />;
}

export { tttBot, makeRng };
