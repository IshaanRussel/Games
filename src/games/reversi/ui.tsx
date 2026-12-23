/* ui.tsx — Reversi · "Aquarium". Glass tiles on a deep-teal felt:
   placed discs bubble-lift into place; flips rotate 180° (sticker
   peel); a faint water-caustic overlay drifts behind the board. */

import { useEffect, useMemo, useRef, useState } from 'react';
import { reversi, type Cell, type RevMove, type RevState } from './core';
import { play as sfx, buzz } from '../../lib/sound';
import './rev.css';

export function ReversiBoard({
  state,
  myTurn,
  me,
  onMove,
  lastAction,
}: {
  state: RevState;
  myTurn: boolean;
  me: 'p1' | 'p2';
  onMove: (m: RevMove) => void;
  lastAction?: RevMove | null;
}) {
  const legalSet = useMemo(() => {
    const s = new Set<string>();
    if (myTurn) for (const m of reversi.legal(state, me)) s.add(`${m[0]},${m[1]}`);
    return s;
  }, [state, myTurn, me]);

  const [counts, setCounts] = useState<[number, number]>([2, 2]);
  useEffect(() => {
    let p1 = 0;
    let p2 = 0;
    for (const row of state.board) {
      for (const c of row) {
        if (c === 1) p1++;
        else if (c === 2) p2++;
      }
    }
    setCounts([p1, p2]);
  }, [state]);

  /* announce flips for sound + haptics once */
  const lastFlips = useRef(0);
  useEffect(() => {
    if (state.flipped.length > lastFlips.current) {
      sfx('hit');
      buzz(12);
    } else if (state.flipped.length > 0 && state.flipped.length !== lastFlips.current) {
      sfx('place');
    }
    lastFlips.current = state.flipped.length;
  }, [state]);

  const tap = (x: number, y: number) => {
    if (!myTurn || !legalSet.has(`${x},${y}`)) return;
    onMove([x, y]);
    sfx('place');
    buzz(8);
  };

  const cells: React.ReactNode[] = [];
  for (let y = 0; y < 8; y++) {
    for (let x = 0; x < 8; x++) {
      const c = state.board[y]![x]!;
      const isLegal = legalSet.has(`${x},${y}`);
      const flipped = state.flipped.some(([fx, fy]) => fx === x && fy === y);
      const isLast = state.last && state.last[0] === x && state.last[1] === y;
      cells.push(
        <button
          key={`${x},${y}`}
          type="button"
          className={`rev-cell${c !== 0 ? ' taken' : ''}${flipped ? ' flipping' : ''}${isLast ? ' last' : ''}${isLegal && myTurn ? ' legal' : ''}`}
          disabled={!myTurn || !isLegal}
          onClick={() => tap(x, y)}
          aria-label={`square ${x + 1},${y + 1}${c === 0 ? '' : c === 1 ? ', dark' : ', light'}`}
        >
          {c !== 0 && (
            <span className={`rev-disc${c === 1 ? ' d1' : ' d2'}${flipped ? ' flipping' : ''}`}>
              <span className="rev-disc-face a" aria-hidden="true" />
              <span className="rev-disc-face b" aria-hidden="true" />
            </span>
          )}
          {isLegal && myTurn && <span className="rev-hint" aria-hidden="true" />}
        </button>
      );
    }
  }

  return (
    <div className="rev-wrap mo-hover">
      <div className="rev-caustics" aria-hidden="true" />
      <div className="rev-hud">
        <span className="rev-count p1 num">
          <i className="rev-dot d1" /> {counts[0]}
        </span>
        <span className="rev-turn">
          {myTurn ? 'your move' : 'their move'}
        </span>
        <span className="rev-count p2 num">
          {counts[1]} <i className="rev-dot d2" />
        </span>
      </div>
      <div className="rev-board" role="grid" aria-label="Reversi board">
        {cells}
      </div>
    </div>
  );
}

export default ReversiBoard;
