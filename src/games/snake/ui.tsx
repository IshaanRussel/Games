/* ui.tsx — Snake · "Dot Matrix" (§10.6). Canvas render with chunky
   pixels; swipes + arrows; an a11y DOM mirror narrates state (§14). */

import { useEffect, useRef } from 'react';
import { useRaceHost, type RaceHost } from '../core/useRaceHost';
import { snake, SNAKE_W, SNAKE_H, type SnakeSim } from './core';
import { snakeBot } from '../racebots';
import { play as sfx, buzz } from '../../lib/sound';
import './snake.css';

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

  const lastDir = useRef<string>('');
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
      lastDir.current = e.key;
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

  function draw(ctx: CanvasRenderingContext2D, sim: SnakeSim, tMs: number) {
    const cw = ctx.canvas.clientWidth || 320;
    const ch = ctx.canvas.clientHeight || 480;
    const cell = Math.floor(Math.min(cw / SNAKE_W, ch / SNAKE_H));
    const ox = Math.floor((cw - cell * SNAKE_W) / 2);
    const oy = Math.floor((ch - cell * SNAKE_H) / 2);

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

    // snake: chunky segments; head has eyes
    for (let i = sim.snake.length - 1; i >= 0; i--) {
      const [x, y] = sim.snake[i]!;
      const px = ox + x * cell;
      const py = oy + y * cell;
      const inset = i === 0 ? 0 : Math.min(3, cell / 6); // grow-in look
      ctx.fillStyle = i === 0 ? '#b7ff00' : '#00ff7f';
      ctx.fillRect(px + inset, py + inset, cell - inset * 2, cell - inset * 2);
      if (i === 0) {
        // eyes follow the direction
        ctx.fillStyle = '#0a0a0a';
        const d = sim.dir;
        const ex = d === 'L' ? 0.22 : d === 'R' ? 0.78 : 0.5;
        const ey = d === 'U' ? 0.22 : d === 'D' ? 0.78 : 0.5;
        const off = cell * 0.18;
        ctx.fillRect(px + cell * ex - off / 2, py + cell * ey - off / 2, off, off);
        ctx.fillRect(px + cell * (1 - ex) - off / 2, py + cell * (1 - ey) - off / 2, off, off);
      }
    }

    // food
    if (sim.food) {
      const [fx, fy] = sim.food;
      ctx.fillStyle = '#ffde59';
      ctx.fillRect(ox + fx * cell + 2, oy + fy * cell + 2, cell - 4, cell - 4);
    }

    // dead frame: freeze one beat — invert palette hint
    if (sim.dead) {
      ctx.fillStyle = 'rgba(255,92,92,0.12)';
      ctx.fillRect(0, 0, cw, ch);
    }
    void tMs;
  }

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

export { snakeBot };
