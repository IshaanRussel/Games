/* ui.tsx — Dots & Boxes board. "Notebook": hand-drawn lines, pencil
   wash on completion. SVG with generous invisible hit zones (§10.3
   ≥44px targets). */

import { useMemo, useState } from 'react';
import { dab, boxEdges, BOX_COLS, BOX_ROWS, TOTAL_EDGES, type DabState, type Edge } from './core';
import { dabBot } from './bot';
import { play, buzz } from '../../lib/sound';
import './dab.css';

export interface DabBoardProps {
  state: DabState;
  myTurn: boolean;
  me: 'p1' | 'p2';
  onMove: (e: Edge) => void;
  lastAction?: Edge | null;
}

const DOT = 5; // 5×5 dots
const PAD = 26; // px padding inside the svg viewBox

export function DabBoard({ state, myTurn, me, onMove, lastAction }: DabBoardProps) {
  const [hover, setHover] = useState<string | null>(null);

  /* NOTE: `key` must be declared BEFORE the useMemo — the memo factory
     runs synchronously on the first render, and a const referenced from
     it before its declaration is a TDZ ReferenceError that unmounts the
     whole React tree (the "black screen on play" bug). */
  const key = (e: Edge) => `${e.kind}${e.c}-${e.r}`;

  const legalEdges = useMemo(() => {
    const s = new Set<string>();
    if (myTurn) for (const e of dab.legal(state, me)) s.add(key(e));
    return s;
  }, [state, myTurn, me]);

  const cell = 96; // distance between dots in viewBox units
  const size = PAD * 2 + cell * (DOT - 1);

  const tap = (e: Edge) => {
    if (!myTurn || !legalEdges.has(key(e))) return;
    onMove(e);
    play('place');
    buzz(10);
  };

  const lastKey = lastAction ? key(lastAction) : null;

  return (
    <svg
      className="dab-board"
      viewBox={`0 0 ${size} ${size}`}
      role="grid"
      aria-label="Dots and Boxes board"
    >
      {/* completed boxes: pencil wash */}
      {Array.from({ length: BOX_COLS }, (_, c) =>
        Array.from({ length: BOX_ROWS }, (_, r) => {
          const o = state.boxes[c]![r]!;
          if (o === 0) return null;
          const x = PAD + c * cell;
          const y = PAD + r * cell;
          return (
            <rect
              key={`b${c}-${r}`}
              className={`dab-box${o === 1 ? ' b1' : ' b2'}`}
              x={x + 6}
              y={y + 6}
              width={cell - 12}
              height={cell - 12}
              rx="6"
            />
          );
        })
      )}

      {/* horizontal edges (h: 4 across × 5 rows) */}
      {Array.from({ length: BOX_COLS }, (_, c) =>
        Array.from({ length: DOT }, (_, r) => {
          const e: Edge = { kind: 'h', c, r };
          const k = key(e);
          const owned = state.h[c]![r]!;
          const x = PAD + c * cell;
          const y = PAD + r * cell;
          const just = lastKey === k;
          return (
            <g key={k}>
              {/* invisible fat hit zone */}
              <line
                className="dab-hit"
                x1={x - 18}
                y1={y}
                x2={x + cell + 18}
                y2={y}
                stroke="transparent"
                strokeWidth={44}
                onClick={() => tap(e)}
                onPointerEnter={() => setHover(k)}
                onPointerLeave={() => setHover(null)}
              />
              {owned !== 0 ? (
                <line
                  className={`dab-edge o${owned}${just ? ' just' : ''}`}
                  x1={x + 4}
                  y1={y}
                  x2={x + cell - 4}
                  y2={y}
                />
              ) : hover === k && legalEdges.has(k) ? (
                <line
                  className="dab-edge ghost"
                  x1={x + 4}
                  y1={y}
                  x2={x + cell - 4}
                  y2={y}
                />
              ) : null}
            </g>
          );
        })
      )}

      {/* vertical edges (v: 5 across × 4 rows) */}
      {Array.from({ length: DOT }, (_, c) =>
        Array.from({ length: BOX_ROWS }, (_, r) => {
          const e: Edge = { kind: 'v', c, r };
          const k = key(e);
          const owned = state.v[c]![r]!;
          const x = PAD + c * cell;
          const y = PAD + r * cell;
          const just = lastKey === k;
          return (
            <g key={k}>
              <line
                className="dab-hit"
                x1={x}
                y1={y - 18}
                x2={x}
                y2={y + cell + 18}
                stroke="transparent"
                strokeWidth={44}
                onClick={() => tap(e)}
                onPointerEnter={() => setHover(k)}
                onPointerLeave={() => setHover(null)}
              />
              {owned !== 0 ? (
                <line
                  className={`dab-edge o${owned}${just ? ' just' : ''}`}
                  x1={x}
                  y1={y + 4}
                  x2={x}
                  y2={y + cell - 4}
                />
              ) : hover === k && legalEdges.has(k) ? (
                <line
                  className="dab-edge ghost"
                  x1={x}
                  y1={y + 4}
                  x2={x}
                  y2={y + cell - 4}
                />
              ) : null}
            </g>
          );
        })
      )}

      {/* dots last, on top */}
      {Array.from({ length: DOT }, (_, c) =>
        Array.from({ length: DOT }, (_, r) => (
          <circle
            key={`d${c}-${r}`}
            className="dab-dot"
            cx={PAD + c * cell}
            cy={PAD + r * cell}
            r="5"
          />
        ))
      )}

      {/* score tallies in the corners of the board */}
      <text x={PAD} y={size - 8} className="dab-score s1" aria-hidden="true">
        {state.score[0]}
      </text>
      <text x={size - PAD} y={size - 8} className="dab-score s2" aria-hidden="true">
        {state.score[1]}
      </text>
      <title>
        Boxes {state.score[0]} — {state.score[1]}. {TOTAL_EDGES - state.edges} edges left.
      </title>
    </svg>
  );
}

export default function DabGame(props: DabBoardProps) {
  return <DabBoard {...props} />;
}

export { dabBot, boxEdges };
