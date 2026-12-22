/* ui.tsx — Flappy Duel · "Kiddy" (§10.5). Canvas: parallax clouds,
   240 ms wing sine, pipe caps wiggle, hit pauses a beat. */

import { useEffect, useRef } from 'react';
import { useRaceHost, type RaceHost } from '../core/useRaceHost';
import {
  flappy, PIPE_W, CEIL, FLOOR, GAP_BASE, GAP_MIN, type FlapSim,
} from './core';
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

    // sky
    ctx.fillStyle = '#87dbff';
    ctx.fillRect(0, 0, cw, ch);

    // parallax clouds (2 layers, fixed positions from a tiny hash — no
    // per-frame allocation: reuse the array below)
    for (let i = 0; i < 6; i++) {
      const layer = i % 2;
      const speed = layer === 0 ? 0.012 : 0.03;
      const cx = (((i * 167 + tMs * speed) % 130) + 130) % 130 - 15;
      const cy = 12 + ((i * 37) % 30);
      const r = 9 + (i % 3) * 3;
      ctx.fillStyle = layer === 0 ? '#d9f3ff' : '#ffffff';
      ctx.beginPath();
      ctx.arc(cx * sx, cy * sy, r * sx, 0, Math.PI * 2);
      ctx.fill();
    }

    // hills
    ctx.fillStyle = '#4cd964';
    ctx.beginPath();
    ctx.moveTo(0, ch);
    ctx.lineTo(0, ch - 30);
    for (let x = 0; x <= 100; x += 10) {
      const h = 30 + Math.sin(x * 0.4) * 8;
      ctx.lineTo(x * sx, ch - h * sy);
    }
    ctx.lineTo(cw, ch);
    ctx.fill();

    // pipes: sun-bright caps wiggle
    const gapNow = Math.max(GAP_MIN, GAP_BASE - sim.passed);
    for (const p of sim.pipes) {
      const px = p.x * sx;
      const top = (p.gapY - gapNow / 2) * sy;
      const bot = (p.gapY + gapNow / 2) * sy;
      ctx.fillStyle = '#2fa84f';
      ctx.fillRect(px, 0, PIPE_W * sx, top);
      ctx.fillRect(px, bot, PIPE_W * sx, ch - bot);
      // caps
      const wig = Math.sin((sim.wobble + p.x) * 0.5) * 1.5;
      ctx.fillStyle = '#37c25e';
      ctx.fillRect(px - 3, top - 10 * sy, PIPE_W * sx + 6, 10 * sy + wig);
      ctx.fillRect(px - 3, bot, PIPE_W * sx + 6, 10 * sy - wig);
    }

    // bird: 240 ms flap sine
    const flapPhase = Math.sin(tMs / 240 * Math.PI * 2);
    const by = sim.y * sy;
    const bx = 50 * sx;
    // body
    ctx.fillStyle = '#ffd93d';
    ctx.beginPath();
    ctx.ellipse(bx, by, 5.5 * sx, 4.5 * sy, 0, 0, Math.PI * 2);
    ctx.fill();
    // wing
    ctx.fillStyle = '#ffb300';
    ctx.beginPath();
    ctx.ellipse(
      bx - 1.5 * sx,
      by + 1 * sy + flapPhase * 1.5 * sy,
      2.6 * sx, 1.4 * sy,
      flapPhase * 0.4, 0, Math.PI * 2
    );
    ctx.fill();
    // eye + beak
    ctx.fillStyle = '#173a5e';
    ctx.beginPath();
    ctx.arc(bx + 2.4 * sx, by - 1.2 * sy, 0.9 * sx, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#ff7043';
    ctx.beginPath();
    ctx.moveTo(bx + 4 * sx, by);
    ctx.lineTo(bx + 6.4 * sx, by + 0.6 * sy);
    ctx.lineTo(bx + 4 * sx, by + 1.2 * sy);
    ctx.fill();

    // ceiling / floor hints
    ctx.fillStyle = 'rgba(255,255,255,0.5)';
    ctx.fillRect(0, 0, cw, CEIL * 0.4 * sy);
    ctx.fillStyle = '#2fa84f';
    ctx.fillRect(0, FLOOR * sy, cw, ch - FLOOR * sy);

    // hit pauses a beat: red wash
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
      </div>
      <p className="sr-only" aria-live="polite">
        {sim
          ? `${sim.passed} pipes. ${sim.dead ? 'Crashed.' : 'Flying.'}`
          : 'Starting.'}
      </p>
    </div>
  );
}

export { flappyBot };
