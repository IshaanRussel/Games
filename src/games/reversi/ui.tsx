/* ui.tsx — Reversi · "Aquarium". Glass tiles on a deep-teal felt:
   placed discs bubble-lift into place; flips rotate 180° (sticker
   peel); a faint water-caustic overlay drifts behind the board. */

import { useEffect, useMemo, useRef, useState } from 'react';
import { reversi, type Cell, type RevMove, type RevState } from './core';
import { play as sfx, buzz } from '../../lib/sound';
import { Dialog } from '../../ui/Dialog';
import './rev.css';

/* the explainer demo: one row of cells showing the sandwich rule.
   Pressing play places the disc and flips the bracketed run. */
function FlipDemo() {
  const [played, setPlayed] = useState(false);
  /* [empty-place, theirs, theirs, theirs, mine-anchor] */
  const cells = played ? ['mine', 'mine', 'mine', 'mine', 'mine'] : ['place', 'theirs', 'theirs', 'theirs', 'mine'];
  return (
    <div className="rev-demo">
      <div className="rev-demo-row">
        {cells.map((c, i) => (
          <span
            key={i}
            className={`rev-demo-cell ${c}${
              c === 'mine' && played && i > 0 && i < 4 ? ' flipping' : ''
            }`}
            style={{ transitionDelay: played ? `${(i - 1) * 160}ms` : '0ms' }}
          >
            {c === 'place' && !played ? '·' : ''}
          </span>
        ))}
      </div>
      <div className="rev-demo-cap">
        {played
          ? 'every disc between your new one and your old one flips'
          : 'place here — the three pale discs are sandwiched'}
      </div>
      <button
        type="button"
        className="rev-demo-btn"
        onClick={() => {
          setPlayed(!played);
          sfx('hit');
        }}
      >
        {played ? 'Reset' : 'Show the flip'}
      </button>
    </div>
  );
}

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
  /* the rules explainer — Reversi's mass flips confuse everyone the
     first time, so the board carries its own tutor */
  const [helpOpen, setHelpOpen] = useState(false);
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
          <button
            type="button"
            className="rev-help"
            onClick={() => setHelpOpen(true)}
            aria-label="How Reversi works"
          >
            ?
          </button>
        </span>
        <span className="rev-count p2 num">
          {counts[1]} <i className="rev-dot d2" />
        </span>
      </div>

      {helpOpen && (
        <Dialog
          open
          title="How Reversi works"
          onClose={() => setHelpOpen(false)}
        >
          <div className="rev-help-body">
            <ol className="rev-help-steps">
              <li>
                Place a disc so that a <b>straight run of their discs</b> —
                one or more — is <b>sandwiched</b> between the disc you
                place and one of your discs already on the board.
              </li>
              <li>
                The whole sandwiched run flips to your colour — and a
                single placement flips <b>every sandwich at once</b>, in
                all eight directions (left-right, up-down, both
                diagonals). That is why one move can seem to flip whole
                rows of theirs back to yours.
              </li>
              <li>
                The small dots mark the squares where a legal sandwich
                exists right now. No legal move? The turn passes.
              </li>
              <li>
                Board full (or both stuck): the <b>most discs</b> wins.
              </li>
            </ol>
            <FlipDemo />
          </div>
        </Dialog>
      )}
      <div className="rev-board" role="grid" aria-label="Reversi board">
        {cells}
      </div>
    </div>
  );
}

export default ReversiBoard;
