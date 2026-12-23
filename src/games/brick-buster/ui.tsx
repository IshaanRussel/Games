/* ui.tsx — Brick Buster · "Clay". Canvas render: warm peach court,
   rounded bricks with a thumbprint inner border, the paddle squishes
   2 px on a hit (a short spring), the ball is a soft clay marble with
   a squash-stretch along its velocity. No scanlines, no strobing:
   brick kills shrink+fade over 6 frames. Drag steering (relative) +
   arrows on desktop; taps launch a stuck ball — through THREE paths
   (React pointer events, native touch/mouse fallbacks, and a visible
   Launch pill), because on some mobile browsers pointer events can
   silently fail to reach the canvas and strand the ball. */

import { useEffect, useRef } from 'react';
import { useRaceHost, type RaceHost } from '../core/useRaceHost';
import { brick, type BrickSim } from './core';
import { brickBot } from '../racebots';
import { play as sfx, buzz } from '../../lib/sound';
import './brick.css';

/* cosmetic fading bricks — kill effects live only here */
interface DeadFx { x: number; y: number; born: number }
const FADE_MS = 140;

export default function BrickGame({
  seed,
  startAt,
  onFinish,
}: {
  seed: number;
  startAt?: number;
  onFinish?: (score: number, ticks: number, durationMs: number) => void;
}) {
  const host: RaceHost<BrickSim> = useRaceHost<BrickSim>({
    game: brick,
    seed,
    startAt,
    onFinish,
    render: draw,
  });

  const deadFx = useRef<DeadFx[]>([]);
  const seenAlive = useRef<boolean[]>([]);
  const lastLives = useRef(3);
  const lastScore = useRef(0);
  const lastBrickHit = useRef(0);

  /* drag steering: pointer deltas move the paddle. A local ref keeps
     the canvas element for the native fallback listeners below. */
  const cvRef = useRef<HTMLCanvasElement | null>(null);
  const setCanvas = (el: HTMLCanvasElement | null) => {
    cvRef.current = el;
    host.canvasRef(el);
  };
  const drag = useRef<{ x: number; useDx: number } | null>(null);
  const onDown = (e: React.PointerEvent) => {
    const rect = (e.target as HTMLCanvasElement).getBoundingClientRect();
    const rel = (e.clientX - rect.left) / rect.width;
    host.setDir(rel * 2 - 1, 0);
    drag.current = { x: e.clientX, useDx: 0 };
    /* always send the tap: the core only consumes it when the ball is
     stuck (launch) — reading host.sim?.ball.stuck here could miss by
     up to a snapshot beat and swallow the launch tap */
    host.tap();
  };
  const onMove = (e: React.PointerEvent) => {
    if (!drag.current) return;
    const rect = (e.target as HTMLCanvasElement).getBoundingClientRect();
    const rel = (e.clientX - rect.left) / rect.width;
    host.setDir(rel * 2 - 1, 0);
  };
  const onUp = () => {
    drag.current = null;
    host.setDir(0, 0);
  };

  /* keyboard: arrows steer, Space or Enter launches */
  useEffect(() => {
    const keys = new Set<string>();
    const apply = () => {
      const dx =
        (keys.has('ArrowRight') || keys.has('d') ? 1 : 0) -
        (keys.has('ArrowLeft') || keys.has('a') ? 1 : 0);
      host.setDir(dx, 0);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'ArrowLeft' || e.key === 'ArrowRight' || e.key === 'a' || e.key === 'd') {
        keys.add(e.key);
        e.preventDefault();
        apply();
      }
      if (e.code === 'Space' || e.key === 'Enter') {
        e.preventDefault();
        host.tap();
      }
    };
    const onKeyUp = (e: KeyboardEvent) => {
      keys.delete(e.key);
      apply();
    };
    window.addEventListener('keydown', onKey);
    window.addEventListener('keyup', onKeyUp);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('keyup', onKeyUp);
    };
  }, [host]);

  /* native fallback launch paths: if pointer events never reach the
     React handlers on a given mobile browser, touchstart/mousedown on
     the canvas still queue the launch tap. Extra taps are harmless —
     the core consumes one and ignores the rest once unstuck. */
  useEffect(() => {
    const cv = cvRef.current;
    if (!cv) return;
    const fallback = (e: Event) => {
      e.preventDefault();
      host.tap();
    };
    cv.addEventListener('touchstart', fallback, { passive: false });
    cv.addEventListener('mousedown', fallback);
    return () => {
      cv.removeEventListener('touchstart', fallback);
      cv.removeEventListener('mousedown', fallback);
    };
  }, [host]);

  /* sfx + fx bookkeeping from snapshots */
  useEffect(() => {
    const s = host.sim;
    if (!s) return;
    /* dead-brick fades */
    const alive = s.bricks.map((b) => b.alive);
    if (seenAlive.current.length > 0) {
      for (let i = 0; i < alive.length; i++) {
        if (seenAlive.current[i] && !alive[i]) {
          deadFx.current.push({
            x: s.bricks[i]!.x,
            y: s.bricks[i]!.y,
            born: performance.now(),
          });
        }
      }
    }
    seenAlive.current = alive;
    if (s.lives < lastLives.current) {
      lastLives.current = s.lives;
      sfx('lose');
      buzz(80);
    }
    if (s.score > lastScore.current) {
      /* a brick was hit */
      lastScore.current = s.score;
      sfx('hit');
      buzz(10);
    }
  }, [host.sim]);

  function draw(ctx: CanvasRenderingContext2D, s: BrickSim, tMs: number) {
    const cw = ctx.canvas.clientWidth || 320;
    const ch = ctx.canvas.clientHeight || 448;
    const sx = cw / 100;
    const sy = ch / 140;
    const now = performance.now();

    /* court */
    ctx.fillStyle = '#ffe4c4';
    ctx.fillRect(0, 0, cw, ch);
    /* soft ambient floor shadow */
    ctx.fillStyle = 'rgba(139, 90, 60, 0.08)';
    ctx.fillRect(0, ch * 0.92, cw, ch * 0.08);

    /* fading dead bricks (shrink + fade, never strobe) */
    deadFx.current = deadFx.current.filter((d) => now - d.born < FADE_MS);
    for (const d of deadFx.current) {
      const k = (now - d.born) / FADE_MS; // 0..1
      const w = 11 * sx * (1 - k * 0.4);
      const h = 5 * sy * (1 - k * 0.4);
      ctx.fillStyle = `rgba(232, 93, 117, ${(1 - k) * 0.35})`;
      roundedRect(ctx, d.x * sx, d.y * sy, w, h, 4, true, false);
    }

    /* bricks */
    for (const b of s.bricks) {
      if (!b.alive) continue;
      const x = b.x * sx;
      const y = b.y * sy;
      const w = 11 * sx;
      const h = 5 * sy;
      /* base */
      ctx.fillStyle = b.hp === 2 ? '#e8a54e' : '#e85d75';
      roundedRect(ctx, x, y, w, h, Math.min(6, h / 2), true, false);
      /* thumbprint inner border (2px darker) */
      ctx.strokeStyle = 'rgba(139, 90, 60, 0.45)';
      ctx.lineWidth = 2;
      roundedRect(ctx, x + 2, y + 2, w - 4, h - 4, 3, false, true);
    }

    /* paddle — squishes when the wobble timer is live */
    const px = s.paddle.x * sx;
    const pw = 18 * sx;
    const ph = 4 * sy * (s.paddle.wobble > 0 ? 0.5 : 1);
    const py = 128 * sy + (4 * sy - ph);
    ctx.fillStyle = '#8b5a3c';
    roundedRect(ctx, px - pw / 2, py, pw, ph, ph / 2, true, false);
    ctx.fillStyle = '#e8a54e';
    roundedRect(ctx, px - pw / 2 + 2, py + 1, pw - 4, ph - 2, (ph - 2) / 2, true, false);

    /* ball — clay marble with motion squash */
    const bx = s.ball.x * sx;
    const by = s.ball.y * sy;
    const r = 1.4 * sx;
    if (s.ball.stuck) {
      /* waiting bounce marker */
      ctx.fillStyle = 'rgba(139, 90, 60, 0.75)';
      ctx.beginPath();
      ctx.arc(bx, by, r, 0, Math.PI * 2);
      ctx.fill();
    } else {
      ctx.fillStyle = '#8b5a3c';
      ctx.beginPath();
      ctx.arc(bx, by, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = 'rgba(255, 228, 196, 0.55)';
      ctx.beginPath();
      ctx.arc(bx - r * 0.3, by - r * 0.3, r * 0.4, 0, Math.PI * 2);
      ctx.fill();
    }
    void tMs;
  }

  const s = host.sim;
  const stuck = !!s && s.ball.stuck && s.lives > 0;
  return (
    <div className="brick-wrap">
      <div className="brick-hud">
        <span className="brick-stat">
          score <b className="num">{s ? s.score : 0}</b>
        </span>
        <span className="brick-lives">
          {s ? Array.from({ length: s.lives }, (_, i) => <i key={i} className="brick-life" />) : null}
        </span>
        <span className="brick-note">{stuck ? 'drag to aim · tap to launch' : ''}</span>
      </div>
      <canvas
        ref={setCanvas}
        className="brick-cv"
        onPointerDown={onDown}
        onPointerMove={onMove}
        onPointerUp={onUp}
        onPointerCancel={onUp}
      />
      {/* the always-works launch affordance: a real DOM button, so a
          run can never strand on the paddle even if every canvas
          event path fails on some device */}
      {stuck ? (
        <button type="button" className="brick-launch" onClick={() => host.tap()}>
          Launch
        </button>
      ) : null}
    </div>
  );
}

function roundedRect(
  ctx: CanvasRenderingContext2D,
  x: number, y: number, w: number, h: number, r: number,
  fill: boolean, stroke: boolean
) {
  const rr = Math.max(0, Math.min(r, w / 2, h / 2));
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.lineTo(x + w - rr, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + rr);
  ctx.lineTo(x + w, y + h - rr);
  ctx.quadraticCurveTo(x + w, y + h, x + w - rr, y + h);
  ctx.lineTo(x + rr, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - rr);
  ctx.lineTo(x, y + rr);
  ctx.quadraticCurveTo(x, y, x + rr, y);
  ctx.closePath();
  if (fill) ctx.fill();
  if (stroke) ctx.stroke();
}

