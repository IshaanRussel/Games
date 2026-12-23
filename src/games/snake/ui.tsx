/* ui.tsx — Snake · "Dot Matrix" (§10.6). Canvas render with a smoothly
   gliding body: every segment interpolates between grid moves in
   unwrapped path space, the body is a rounded continuous stroke (rim +
   core two-pass), the head is a cap with direction-aware eyes. The
   wrap is rendered as a true torus: the snake is drawn at nine board
   offsets, so it glides out one edge and in the opposite edge in the
   same frame. Swipe + arrow keys + on-screen D-pad; an a11y DOM mirror
   narrates state (§14). */

import { useEffect, useRef } from 'react';
import { useRaceHost, type RaceHost } from '../core/useRaceHost';
import {
  snake, SNAKE_W, SNAKE_H, SNAKE_MOVE_EVERY, type SnakeSim, type Dir,
} from './core';
import { snakeBot } from '../racebots';
import { play as sfx, buzz } from '../../lib/sound';
import './snake.css';

const DIRV: Record<Dir, [number, number]> = {
  U: [0, -1],
  D: [0, 1],
  L: [-1, 0],
  R: [1, 0],
};

const PAD_BTNS: { dx: number; dy: number; cls: string; label: string; rot: number }[] = [
  { dx: 0, dy: -1, cls: 'pad-u', label: 'Up', rot: 0 },
  { dx: -1, dy: 0, cls: 'pad-l', label: 'Left', rot: -90 },
  { dx: 1, dy: 0, cls: 'pad-r', label: 'Right', rot: 90 },
  { dx: 0, dy: 1, cls: 'pad-d', label: 'Down', rot: 180 },
];

export default function SnakeGame({
  seed,
  startAt,
  onFinish,
}: {
  seed: number;
  startAt?: number;
  onFinish?: (score: number, ticks: number, durationMs: number) => void;
}) {
  const host: RaceHost<SnakeSim> = useRaceHost<SnakeSim>({
    game: snake,
    seed,
    startAt,
    onFinish,
    render: draw,
  });

  const lastEaten = useRef(0);

  /* keyboard arrows → host.setDir */
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const map: Record<string, [number, number]> = {
        ArrowUp: [0, -1], ArrowDown: [0, 1], ArrowLeft: [-1, 0], ArrowRight: [1, 0],
      };
      const d = map[e.key];
      if (!d) return;
      e.preventDefault();
      host.setDir(d[0], d[1]);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [host]);

  /* swipes on the canvas */
  const swipeRef = useRef<{ x: number; y: number } | null>(null);
  const onDown = (e: React.PointerEvent) => {
    swipeRef.current = { x: e.clientX, y: e.clientY };
  };
  const onUp = (e: React.PointerEvent) => {
    const s = swipeRef.current;
    swipeRef.current = null;
    if (!s) return;
    const dx = e.clientX - s.x;
    const dy = e.clientY - s.y;
    if (Math.abs(dx) < 18 && Math.abs(dy) < 18) return;
    if (Math.abs(dx) > Math.abs(dy)) host.setDir(Math.sign(dx), 0);
    else host.setDir(0, Math.sign(dy));
  };

  /* food + death feedback */
  useEffect(() => {
    if (!host.sim) return;
    if (host.sim.eaten > lastEaten.current) {
      lastEaten.current = host.sim.eaten;
      sfx('notify');
      buzz(12);
    }
    if (host.sim.dead && host.finished) {
      sfx('lose');
      buzz(90);
    }
  }, [host.sim, host.finished]);

  const sim = host.sim;

  return (
    <div className="snake-wrap">
      <canvas
        ref={host.canvasRef}
        className="snake-cv"
        onPointerDown={onDown}
        onPointerUp={onUp}
        aria-label="Snake board"
      />
      <div className="snake-hud num" aria-hidden="true">
        <span>SCORE {sim?.eaten ?? 0}</span>
        {host.phase === 'countdown' ? (
          <span className="snake-count">
            {host.countdown && host.countdown > 0 ? host.countdown : '…'}
          </span>
        ) : null}
      </div>
      {/* on-screen steering pad (§13: thumb reach, no scroll side-effects) */}
      <div className="snake-pad" role="group" aria-label="Steering pad">
        {PAD_BTNS.map((b) => (
          <button
            key={b.cls}
            type="button"
            className={`pad-btn ${b.cls}`}
            aria-label={`Turn ${b.label.toLowerCase()}`}
            onPointerDown={(e) => {
              e.preventDefault();
              host.setDir(b.dx, b.dy);
            }}
          >
            <svg viewBox="0 0 24 24" aria-hidden="true" style={{ transform: `rotate(${b.rot}deg)` }}>
            <path
              d="M6 15l6-6 6 6"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.4"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
        </button>
        ))}
      </div>
      {/* §14 off-screen DOM mirror (visually hidden, not display:none) */}
      <div className="sr-only" aria-live="polite">
        {sim
          ? `Score ${sim.eaten}. Head at row ${sim.snake[0]?.[1] ?? 0}, column ${
              sim.snake[0]?.[0] ?? 0
            }. ${sim.dead ? 'Run over.' : `Heading ${sim.dir}.`}`
          : 'Starting.'}
        {host.finished ? ` Final: ${host.finished.score} food.` : ''}
      </div>
    </div>
  );
}

function draw(ctx: CanvasRenderingContext2D, sim: SnakeSim, tMs: number) {
  const cw = ctx.canvas.clientWidth || 320;
  const ch = ctx.canvas.clientHeight || 480;
  const cell = Math.min(cw / SNAKE_W, ch / SNAKE_H);
  const ox = (cw - cell * SNAKE_W) / 2;
  const oy = (ch - cell * SNAKE_H) / 2;
  const px = (gx: number) => ox + (gx + 0.5) * cell;
  const py = (gy: number) => oy + (gy + 0.5) * cell;

  // bg
  ctx.fillStyle = '#0a0f0c';
  ctx.fillRect(0, 0, cw, ch);

  // dot-matrix lattice: dots at cell corners
  ctx.fillStyle = '#123a1f';
  for (let y = 0; y <= SNAKE_H; y += 2) {
    for (let x = 0; x <= SNAKE_W; x += 2) {
      ctx.fillRect(ox + x * cell - 1, oy + y * cell - 1, 2, 2);
    }
  }

  // food: a gently pulsing apple (slow pulse, no strobing)
  if (sim.food) {
    const [fx, fy] = sim.food;
    const pulse = 0.92 + 0.08 * Math.sin(tMs / 320);
    const fr = cell * 0.33 * pulse;
    ctx.fillStyle = '#ffde59';
    ctx.beginPath();
    ctx.arc(px(fx), py(fy), fr, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#3fae5c';
    ctx.beginPath();
    ctx.ellipse(px(fx) + cell * 0.1, py(fy) - fr - cell * 0.07, cell * 0.15, cell * 0.07, -0.6, 0, Math.PI * 2);
    ctx.fill();
  }

  // ── smooth body: interpolate every segment toward its next cell in
  //    UNWRAPPED path space, then draw the snake NINE times (offset by
  //    whole board sizes). Around the wrap the body simply glides out
  //    one edge and in the opposite edge in the same frame — no seam
  //    freeze, no teleport, no stuck edge artifacts. ──
  //
  // The whole body is first chain-unwrapped into ONE continuous
  // coordinate space: the head is re-expressed relative to the neck
  // (so after crossing an edge it keeps gliding OUT on the side it
  // actually exited), and every following cell is re-expressed as the
  // representative nearest the cell before it. Without this the head
  // point jumped to the opposite edge the instant it wrapped while the
  // neck stayed on the exit edge — the polyline between them drew a
  // full-board band across that row/column until the wrap completed.
  const p = sim.sub / SNAKE_MOVE_EVERY;
  const [dvx, dvy] = DIRV[sim.dir];
  const halfW = SNAKE_W / 2;
  const halfH = SNAKE_H / 2;
  const uPts: [number, number][] = [];
  for (let i = 0; i < sim.snake.length; i++) {
    let x = sim.snake[i]![0];
    let y = sim.snake[i]![1];
    if (i === 0) {
      if (sim.snake.length > 1) {
        const neckX = sim.snake[1]![0];
        const neckY = sim.snake[1]![1];
        if (x - neckX > halfW) x -= SNAKE_W;
        else if (neckX - x > halfW) x += SNAKE_W;
        if (y - neckY > halfH) y -= SNAKE_H;
        else if (neckY - y > halfH) y += SNAKE_H;
      }
    } else {
      const prevX = uPts[i - 1]![0];
      const prevY = uPts[i - 1]![1];
      if (x - prevX > halfW) x -= SNAKE_W;
      else if (prevX - x > halfW) x += SNAKE_W;
      if (y - prevY > halfH) y -= SNAKE_H;
      else if (prevY - y > halfH) y += SNAKE_H;
    }
    uPts.push([x, y]);
  }
  const pts: { x: number; y: number }[] = uPts.map(([x, y], i) => {
    // head extends along the heading; body segments slide toward the
    // cell the segment ahead of it occupies now — all in the same
    // continuous space, so no stroke can span the board
    const tx = i === 0 ? x + dvx : uPts[i - 1]![0];
    const ty = i === 0 ? y + dvy : uPts[i - 1]![1];
    return { x: px(x + (tx - x) * p), y: py(y + (ty - y) * p) };
  });

  const strokePoly = (f: { x: number; y: number }[], width: number, color: string) => {
    if (f.length === 1) {
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.arc(f[0]!.x, f[0]!.y, (cell * width) / 2, 0, Math.PI * 2);
      ctx.fill();
      return;
    }
    ctx.strokeStyle = color;
    ctx.lineWidth = cell * width;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(f[0]!.x, f[0]!.y);
    for (let k = 1; k < f.length; k++) ctx.lineTo(f[k]!.x, f[k]!.y);
    ctx.stroke();
  };

  const drawSnakeAt = (dx: number, dy: number) => {
    ctx.save();
    ctx.translate(dx, dy);
    // two-pass: dark rim then bright core — reads as a lit snake
    strokePoly(pts, 0.88, '#0d2818');
    strokePoly(pts, 0.7, '#3fdc7e');

    // head cap + eyes (direction aware)
    const head = pts[0]!;
    ctx.fillStyle = '#aef15c';
    ctx.beginPath();
    ctx.arc(head.x, head.y, cell * 0.44, 0, Math.PI * 2);
    ctx.fill();
    // eyes: offset toward the heading, spread perpendicular
    const perpX = -dvy;
    const perpY = dvx;
    const e1x = head.x + dvx * cell * 0.14 + perpX * cell * 0.17;
    const e1y = head.y + dvy * cell * 0.14 + perpY * cell * 0.17;
    const e2x = head.x + dvx * cell * 0.14 - perpX * cell * 0.17;
    const e2y = head.y + dvy * cell * 0.14 - perpY * cell * 0.17;
    ctx.fillStyle = '#f2fff2';
    ctx.beginPath(); ctx.arc(e1x, e1y, cell * 0.13, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.arc(e2x, e2y, cell * 0.13, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#0a1a0f';
    ctx.beginPath(); ctx.arc(e1x + dvx * cell * 0.03, e1y + dvy * cell * 0.03, cell * 0.06, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.arc(e2x + dvx * cell * 0.03, e2y + dvy * cell * 0.03, cell * 0.06, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  };
  /* the 9 torus copies: centre + one board-width/height out in every
     direction; everything off-canvas is clipped for free */
  for (const ox of [-SNAKE_W, 0, SNAKE_W]) {
    for (const oy of [-SNAKE_H, 0, SNAKE_H]) {
      drawSnakeAt(ox * cell, oy * cell);
    }
  }

  // dead frame: one static tint, no flashing
  if (sim.dead) {
    ctx.fillStyle = 'rgba(255,92,92,0.12)';
    ctx.fillRect(0, 0, cw, ch);
  }
}

export { snakeBot };
