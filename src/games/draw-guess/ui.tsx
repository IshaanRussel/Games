/* ui.tsx — Draw & Guess · "Sketchbook". A paper canvas with faint
   ruled lines; strokes render as wobbly pencil lines (jittered
   quadratics); the picker gets 3 word buttons and a colour rack;
   the guesser sees the strokes live and guesses via a type bar.
   Buttons are outlined with a hand-drawn wobble. The word stays
   masked for the guesser — shown as dashes. */

import { useEffect, useMemo, useRef, useState } from 'react';
import {
  draw, type DrawAction, type DrawState, type Stroke,
} from './core';
import { play as sfx, buzz } from '../../lib/sound';
import './dg.css';

const PENCILS = ['#1a1a1a', '#e63946', '#2b6cb0', '#2f855a', '#b7791f'];

export function DrawBoard({
  state,
  myTurn,
  me,
  onMove,
}: {
  state: DrawState;
  myTurn: boolean;
  me: 'p1' | 'p2';
  onMove: (a: DrawAction) => void;
  lastAction?: unknown;
}) {
  /* which side picks this round */
  const picker: 'p1' | 'p2' = state.round % 2 === 0 ? 'p1' : 'p2';
  const isPicker = me === picker;

  const [pencil, setPencil] = useState(0);
  const drawing = useRef(false);
  const current = useRef<Stroke[]>([]);
  const canvasRef = useRef<HTMLCanvasElement>(null);

  /* render all strokes whenever they change */
  const strokeSig = state.strokes.length;
  useEffect(() => {
    const cv = canvasRef.current;
    if (!cv) return;
    const ctx = cv.getContext('2d');
    if (!ctx) return;
    const dpr = window.devicePixelRatio || 1;
    const w = cv.clientWidth;
    const h = cv.clientHeight;
    if (cv.width !== w * dpr) {
      cv.width = w * dpr;
      cv.height = h * dpr;
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);
    /* faint ruled lines at 5% */
    ctx.strokeStyle = 'rgba(26, 26, 26, 0.05)';
    ctx.lineWidth = 1;
    for (let y = 24; y < h; y += 24) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(w, y);
      ctx.stroke();
    }
    /* strokes as pencil polylines */
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    for (let si = 0; si < state.strokes.length; si++) {
      const pts = state.strokes[si]!;
      ctx.strokeStyle = PENCILS[si % PENCILS.length]!;
      ctx.lineWidth = 2.4;
      pencilPath(ctx, pts, w, h);
    }
    if (drawing.current && current.current.length > 0) {
      ctx.strokeStyle = PENCILS[pencil]!;
      ctx.lineWidth = 2.4;
      pencilPath(ctx, current.current, w, h);
    }
  }, [strokeSig, pencil, state.strokes]);

  /* pointer → normalised stroke points */
  const pos = (e: React.PointerEvent): Stroke => {
    const cv = canvasRef.current!;
    const r = cv.getBoundingClientRect();
    return {
      x: Math.max(0, Math.min(1, (e.clientX - r.left) / r.width)),
      y: Math.max(0, Math.min(1, (e.clientY - r.top) / r.height)),
    };
  };
  const onDown = (e: React.PointerEvent) => {
    if (!isPicker || !state.picked) return;
    drawing.current = true;
    current.current = [pos(e)];
  };
  const trackMove = (e: React.PointerEvent) => {
    if (!drawing.current) return;
    current.current.push(pos(e));
    /* live re-render via signature hack: bump state's stroke count */
    setLiveTick((t) => t + 1);
  };
  const onUp = () => {
    if (!drawing.current) return;
    drawing.current = false;
    if (current.current.length > 1) {
      onMove({ kind: 'stroke', stroke: current.current });
      sfx('tap');
    }
    current.current = [];
  };

  const [liveTick, setLiveTick] = useState(0);
  void liveTick;

  /* the guess bar */
  const [guess, setGuess] = useState('');

  const masked = useMemo(() => {
    const w = state.pickerWord;
    if (!w) return '';
    return '_ '.repeat(w.replace(/ /g, '·').length).trim();
  }, [state.pickerWord]);

  return (
    <div className="dg-wrap">
      <div className="dg-hud">
        <span className="dg-stat">
          round <b className="num">{Math.min(state.round + 1, 3)}/3</b>
        </span>
        <span className="dg-score num">
          {state.scores[0]} – {state.scores[1]}
        </span>
        <span className="dg-role">{isPicker ? 'you draw' : 'you guess'}</span>
      </div>

      {!state.picked && isPicker && (
        <div className="dg-pick">
          <p>pick a word to draw</p>
          <div className="dg-pick-row">
            {state.options.map((w, i) => (
              <button
                key={w}
                type="button"
                className="dg-word mo-hover"
                onClick={() => {
                  onMove({ kind: 'pick', wordIdx: i as 0 | 1 | 2 });
                  sfx('place');
                }}
              >
                {w}
              </button>
            ))}
          </div>
        </div>
      )}

      {state.picked && !isPicker && (
        <p className="dg-masked num">{masked || '· · · · ·'}</p>
      )}

      <canvas
        ref={canvasRef}
        className="dg-cv"
        onPointerDown={onDown}
        onPointerMove={trackMove}
        onPointerUp={onUp}
        onPointerLeave={onUp}
      />

      {isPicker && state.picked && (
        <div className="dg-tools" role="group" aria-label="Pencil colours">
          {PENCILS.map((c, i) => (
            <button
              key={c}
              type="button"
              className={`dg-pencil${pencil === i ? ' on' : ''}`}
              style={{ background: c }}
              aria-label={`Pencil ${i + 1}`}
              onClick={() => setPencil(i)}
            />
          ))}
        </div>
      )}

      {!isPicker && state.picked && !state.over && (
        <form
          className="dg-guess"
          onSubmit={(e) => {
            e.preventDefault();
            const w = guess.trim();
            if (!w) return;
            onMove({ kind: 'guess', word: w });
            setGuess('');
            buzz(10);
          }}
        >
          <input
            className="dg-in"
            value={guess}
            placeholder="type your guess"
            aria-label="Your guess"
            maxLength={40}
            onChange={(e) => setGuess(e.target.value)}
          />
          <button type="submit" className="dg-send mo-hover">
            guess
          </button>
        </form>
      )}
    </div>
  );
}

/* a hand-drawn path: quadratic curves with tiny jitter */
function pencilPath(
  ctx: CanvasRenderingContext2D,
  pts: Stroke[],
  w: number,
  h: number
) {
  if (pts.length < 2) {
    if (pts.length === 1) {
      ctx.beginPath();
      ctx.arc(pts[0]!.x * w, pts[0]!.y * h, 1.2, 0, Math.PI * 2);
      ctx.fillStyle = ctx.strokeStyle as string;
      ctx.fill();
    }
    return;
  }
  ctx.beginPath();
  ctx.moveTo(pts[0]!.x * w, pts[0]!.y * h);
  for (let i = 1; i < pts.length - 1; i++) {
    const cx = pts[i]!.x * w;
    const cy = pts[i]!.y * h;
    const nx = ((pts[i]!.x + pts[i + 1]!.x) / 2) * w;
    const ny = ((pts[i]!.y + pts[i + 1]!.y) / 2) * h;
    ctx.quadraticCurveTo(cx, cy, nx, ny);
  }
  ctx.lineTo(pts[pts.length - 1]!.x * w, pts[pts.length - 1]!.y * h);
  ctx.stroke();
}

export default DrawBoard;
