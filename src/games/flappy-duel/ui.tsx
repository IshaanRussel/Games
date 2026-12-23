/* ui.tsx — Flappy Duel · "Kiddy" (§10.5), restyled. Canvas: soft sky
   wash, sun with halo, puffy two-layer parallax clouds, two hill
   ranges, pipes with steady shading (their gap is fixed at spawn —
   nothing on screen ever re-sizes), and a bird that bobs gently in
   place until the first tap arms the run. */

import { useEffect, useRef } from 'react';
import { useRaceHost, type RaceHost } from '../core/useRaceHost';
import { flappy, PIPE_W, CEIL, FLOOR, type FlapSim } from './core';
import { flappyBot } from '../racebots';
import { play as sfx, buzz } from '../../lib/sound';
import './flap.css';

export default function FlapGame({
  seed,
  startAt,
  onFinish,
}: {
  seed: number;
  startAt?: number;
  onFinish?: (score: number, ticks: number, durationMs: number) => void;
}) {
  const host: RaceHost<FlapSim> = useRaceHost<FlapSim>({
    game: flappy,
    seed,
    startAt,
    onFinish,
    render: draw,
  });

  const lastPassed = useRef(0);
  const wasDead = useRef(false);

  useEffect(() => {
    if (!host.sim) return;
    if (host.sim.passed > lastPassed.current) {
      lastPassed.current = host.sim.passed;
      sfx('notify');
      buzz(10);
    }
    if (host.sim.dead && !wasDead.current) {
      wasDead.current = true;
      sfx('lose');
      buzz(90);
    }
  }, [host.sim]);

  /* space to flap */
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.code === 'Space') {
        e.preventDefault();
        sfx('place');
        host.tap();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [host]);

  function draw(ctx: CanvasRenderingContext2D, sim: FlapSim, tMs: number) {
    const cw = ctx.canvas.clientWidth || 320;
    const ch = ctx.canvas.clientHeight || 480;
    const sx = cw / 100; // world→screen x scale
    const sy = ch / 100;

    // ── sky: soft vertical wash ──
    const sky = ctx.createLinearGradient(0, 0, 0, ch);
    sky.addColorStop(0, '#8fd7ff');
    sky.addColorStop(1, '#eef9ff');
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, cw, ch);

    // ── sun with a soft halo (static, no pulsing) ──
    ctx.fillStyle = 'rgba(255, 236, 170, 0.35)';
    ctx.beginPath();
    ctx.arc(cw * 0.8, ch * 0.15, 17 * sx, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#ffdf76';
    ctx.beginPath();
    ctx.arc(cw * 0.8, ch * 0.15, 9 * sx, 0, Math.PI * 2);
    ctx.fill();

    // ── clouds: two puffy parallax layers ──
    const puff = (x: number, y: number, r: number, color: string) => {
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.arc(x - r, y, r * 0.7, 0, Math.PI * 2);
      ctx.arc(x, y - r * 0.35, r, 0, Math.PI * 2);
      ctx.arc(x + r, y, r * 0.7, 0, Math.PI * 2);
      ctx.fill();
    };
    for (let i = 0; i < 6; i++) {
      const layer = i % 2;
      const speed = layer === 0 ? 0.008 : 0.022;
      const cx = ((((i * 167 + tMs * speed) % 130) + 130) % 130) - 15;
      const cy = 10 + ((i * 37) % 32);
      const r = 8 + (i % 3) * 3;
      puff(cx * sx, cy * sy, r * sx, layer === 0 ? '#d9f1ff' : '#ffffff');
    }

    // ── hills: far range (soft mint) + near range (green) ──
    const hills = (h0: number, amp: number, phase: number, color: string) => {
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.moveTo(0, ch);
      ctx.lineTo(0, ch - h0 * sy);
      for (let x = 0; x <= 100; x += 10) {
        const h = h0 + Math.sin(x * 0.32 + phase) * amp;
        ctx.lineTo(x * sx, ch - h * sy);
      }
      ctx.lineTo(cw, ch);
      ctx.fill();
    };
    hills(38, 6, 1.7, '#bfe8c6');
    hills(26, 5, 0.4, '#7ecf87');

    // ── pipes: steady shading, gap fixed at spawn (never re-sizes) ──
    const pipeBody = (px: number, py: number, pw: number, ph: number) => {
      ctx.fillStyle = '#2fa84f';
      ctx.fillRect(px, py, pw, ph);
      ctx.fillStyle = 'rgba(255,255,255,0.22)';
      ctx.fillRect(px + pw * 0.12, py, pw * 0.16, ph);
      ctx.fillStyle = 'rgba(0,0,0,0.14)';
      ctx.fillRect(px + pw * 0.78, py, pw * 0.16, ph);
    };
    const pipeCap = (px: number, py: number, pw: number, phh: number) => {
      roundedRect(ctx, px - 2 * sx, py, pw + 4 * sx, phh, 2.4);
      ctx.fillStyle = '#37c25e';
      ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.18)';
      ctx.fillRect(px - 2 * sx + pw * 0.1, py + 1, pw * 0.16, phh - 2);
    };
    for (const p of sim.pipes) {
      const px = p.x * sx;
      const top = (p.gapY - p.gap / 2) * sy;
      const bot = (p.gapY + p.gap / 2) * sy;
      pipeBody(px, 0, PIPE_W * sx, top);
      pipeBody(px, bot, PIPE_W * sx, ch - bot);
      pipeCap(px, top - 7 * sy, PIPE_W * sx, 7 * sy);
      pipeCap(px, bot, PIPE_W * sx, 7 * sy);
    }

    // ── ground: grass + soil ──
    ctx.fillStyle = '#59b95e';
    ctx.fillRect(0, FLOOR * sy, cw, ch - FLOOR * sy);
    ctx.fillStyle = '#8d6e63';
    ctx.fillRect(0, FLOOR * sy + 4 * sy, cw, ch - FLOOR * sy - 4 * sy);

    // ── bird: bobs in place until armed; banks with vy when live ──
    const bob = sim.armed ? 0 : Math.sin(tMs / 560) * 2.2;
    const by = (sim.armed ? sim.y : 50 + bob) * sy;
    const bx = 50 * sx;
    const tilt = sim.armed ? Math.max(-0.45, Math.min(0.95, sim.vy * 9)) : Math.sin(tMs / 560) * 0.06;
    const flapSpeed = sim.armed ? 240 : 520;
    const wingPhase = Math.sin((tMs / flapSpeed) * Math.PI * 2);

    ctx.save();
    ctx.translate(bx, by);
    ctx.rotate(tilt);
    // tail feathers
    ctx.fillStyle = '#ffb300';
    ctx.beginPath();
    ctx.moveTo(-5 * sx, -0.5 * sy);
    ctx.lineTo(-8 * sx, -1.6 * sy);
    ctx.lineTo(-7.4 * sx, 0.6 * sy);
    ctx.closePath();
    ctx.fill();
    // body
    ctx.fillStyle = '#ffd93d';
    ctx.beginPath();
    ctx.ellipse(0, 0, 5.6 * sx, 4.6 * sy, 0, 0, Math.PI * 2);
    ctx.fill();
    // belly
    ctx.fillStyle = '#ffe9a0';
    ctx.beginPath();
    ctx.ellipse(0.6 * sx, 1.6 * sy, 3.6 * sx, 2.4 * sy, 0, 0, Math.PI * 2);
    ctx.fill();
    // wing (animated)
    ctx.fillStyle = '#ffb300';
    ctx.beginPath();
    ctx.ellipse(
      -1.2 * sx,
      (0.8 + wingPhase * 1.5) * sy,
      2.7 * sx,
      1.5 * sy,
      wingPhase * 0.4,
      0,
      Math.PI * 2
    );
    ctx.fill();
    // eye: white + pupil
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(2.3 * sx, -1.4 * sy, 1.5 * sx, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#173a5e';
    ctx.beginPath();
    ctx.arc(2.7 * sx, -1.4 * sy, 0.8 * sx, 0, Math.PI * 2);
    ctx.fill();
    // beak
    ctx.fillStyle = '#ff7043';
    ctx.beginPath();
    ctx.moveTo(4 * sx, -0.2 * sy);
    ctx.lineTo(6.6 * sx, 0.4 * sy);
    ctx.lineTo(4 * sx, 1.1 * sy);
    ctx.closePath();
    ctx.fill();
    ctx.restore();

    // ── ceiling hint ──
    ctx.fillStyle = 'rgba(255,255,255,0.45)';
    ctx.fillRect(0, 0, cw, CEIL * 0.35 * sy);

    // ── pre-start hint: gentle "tap to fly" ──
    if (!sim.armed && !sim.dead) {
      const a = 0.55 + 0.2 * Math.sin(tMs / 500);
      ctx.fillStyle = `rgba(23, 58, 94, ${a})`;
      ctx.font = `700 ${Math.round(6.5 * sx)}px system-ui, sans-serif`;
      ctx.textAlign = 'center';
      ctx.fillText('tap to fly', cw / 2, 22 * sy);
    }

    // hit pauses a beat: one static wash
    if (sim.dead) {
      ctx.fillStyle = 'rgba(229,73,63,0.18)';
      ctx.fillRect(0, 0, cw, ch);
    }
  }

  const sim = host.sim;

  return (
    <div className="flap-wrap">
      <canvas
        ref={host.canvasRef}
        className="flap-cv"
        onPointerDown={(e) => {
          e.preventDefault();
          sfx('place');
          host.tap();
        }}
        aria-label="Flappy board. Tap to flap."
      />
      <div className="flap-hud num" aria-hidden="true">
        <span>PIPES {sim?.passed ?? 0}</span>
        {host.phase === 'countdown' ? (
          <span className="flap-count">
            {host.countdown && host.countdown > 0 ? host.countdown : '…'}
          </span>
        ) : null}
        {!sim?.armed && host.phase === 'live' ? <span className="flap-hint">TAP TO START</span> : null}
      </div>
      <p className="sr-only" aria-live="polite">
        {sim
          ? sim.armed
            ? `${sim.passed} pipes. ${sim.dead ? 'Crashed.' : 'Flying.'}`
            : 'Floating. Tap to start.'
          : 'Starting.'}
      </p>
    </div>
  );
}

/* rounded rect path helper (arcTo — safe in every browser) */
function roundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  const rr = Math.min(r, w / 2, Math.abs(h) / 2);
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.lineTo(x + w - rr, y);
  ctx.arcTo(x + w, y, x + w, y + Math.sign(h) * rr, rr);
  ctx.lineTo(x + w, y + h - Math.sign(h) * rr);
  ctx.arcTo(x + w, y + h, x + w - rr, y + h, rr);
  ctx.lineTo(x + rr, y + h);
  ctx.arcTo(x, y + h, x, y + h - Math.sign(h) * rr, rr);
  ctx.lineTo(x, y + Math.sign(h) * rr);
  ctx.arcTo(x, y, x + rr, y, rr);
  ctx.closePath();
}

export { flappyBot };
