/* ui.tsx — Space Shooter · "Arcade Cabinet" (§10.10). Canvas: starfield
   (fixed pool), enemies wobble on spawn, hit = 3-frame flash, kill
   hitstop 40 ms, relative-drag ship (finger never covers it). */

import { useEffect, useRef } from 'react';
import { useRaceHost, type RaceHost } from '../core/useRaceHost';
import { shooter, SHIP_Y, type ShotSim } from './core';
import { shooterBot } from '../racebots';
import { play as sfx, buzz } from '../../lib/sound';
import './shoot.css';

export default function ShooterGame({
  seed,
  startAt,
  onFinish,
}: {
  seed: number;
  startAt?: number;
  onFinish?: (score: number, ticks: number, durationMs: number) => void;
}) {
  const host: RaceHost<ShotSim> = useRaceHost<ShotSim>({
    game: shooter,
    seed,
    startAt,
    onFinish,
    render: draw,
  });

  const lastKills = useRef(0);
  const wasDead = useRef(false);

  useEffect(() => {
    if (!host.sim) return;
    if (host.sim.kills > lastKills.current) {
      lastKills.current = host.sim.kills;
      sfx('tap');
      buzz(16);
    }
    if (host.sim.dead && !wasDead.current) {
      wasDead.current = true;
      sfx('lose');
      buzz(120);
    }
  }, [host.sim]);

  /* relative drag: pointer deltas nudge the ship; arrows on desktop */
  const drag = useRef<{ x: number; y: number } | null>(null);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const map: Record<string, [number, number]> = {
        ArrowLeft: [-1, 0], ArrowRight: [1, 0],
      };
      const d = map[e.key];
      if (!d) return;
      e.preventDefault();
      host.setDir(d[0], d[1]);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [host]);

  const lastHp = useRef(3);
  useEffect(() => {
    if (!host.sim) return;
    if (host.sim.ship.hp < lastHp.current) {
      lastHp.current = host.sim.ship.hp;
      sfx('error');
      buzz(60);
    }
  }, [host.sim]);

  function draw(ctx: CanvasRenderingContext2D, sim: ShotSim, tMs: number) {
    const cw = ctx.canvas.clientWidth || 320;
    const ch = ctx.canvas.clientHeight || 448;
    const sx = cw / 100;
    const sy = ch / 140;

    // deep-space bg
    ctx.fillStyle = '#0a0014';
    ctx.fillRect(0, 0, cw, ch);

    // starfield: 3 fixed layers from a tiny hash table (no allocation)
    for (let i = 0; i < 24; i++) {
      const layer = i % 3;
      const speed = 0.02 + layer * 0.03;
      const yy = (((i * 53 + tMs * speed * 60) / 140) % 1) * 140;
      const xx = (i * 37) % 100;
      const s = layer === 2 ? 2 : 1;
      ctx.fillStyle = layer === 2 ? '#9adfff' : '#4d6a8a';
      ctx.fillRect(xx * sx, yy * sy, s, s);
    }

    // bullets
    ctx.fillStyle = '#00e5ff';
    for (const b of sim.shots) {
      if (!b.alive) continue;
      ctx.fillRect(b.x * sx - 1, b.y * sy - 4, 2, 8);
    }

    // enemies: wobble on spawn, 3-frame flash on hit
    for (const e of sim.enemies) {
      if (!e.alive) continue;
      const wob = Math.sin(e.wobble * 0.6) * 1.4;
      const ex = (e.x + wob) * sx;
      const ey = e.y * sy;
      if (e.flash > 0) {
        ctx.fillStyle = '#ffffff'; // hit flash
      } else if (e.kind === 1) {
        ctx.fillStyle = '#ff3eb5'; // tank
      } else {
        ctx.fillStyle = '#ff77c8';
      }
      // body: chunky ship shape
      ctx.fillRect(ex - 4, ey - 3, 8, 6);
      ctx.fillRect(ex - 1, ey + 3, 2, 3);
      if (e.kind === 1) {
        ctx.fillRect(ex - 6, ey - 1, 2, 4); // tank side fins
        ctx.fillRect(ex + 4, ey - 1, 2, 4);
      }
    }

    // player ship (with i-frame blink)
    const blink = sim.ship.flash > 0 && Math.floor(tMs / 80) % 2 === 0;
    if (!blink) {
      const px = sim.ship.x * sx;
      const py = SHIP_Y * sy;
      ctx.fillStyle = '#00e5ff';
      ctx.beginPath();
      ctx.moveTo(px, py - 7);
      ctx.lineTo(px + 6, py + 5);
      ctx.lineTo(px, py + 2);
      ctx.lineTo(px - 6, py + 5);
      ctx.closePath();
      ctx.fill();
      // glow halo
      ctx.strokeStyle = 'rgba(0,229,255,0.4)';
      ctx.strokeRect(px - 8, py - 9, 16, 16);
    }

    // hp pips
    for (let i = 0; i < 3; i++) {
      ctx.fillStyle = i < sim.ship.hp ? '#ff3eb5' : '#2a1b52';
      ctx.fillRect(6 + i * 10 * sx, 6, 7, 4);
    }
  }

  const sim = host.sim;

  return (
    <div className="shoot-wrap">
      <canvas
        ref={host.canvasRef}
        className="shoot-cv"
        onPointerDown={(e) => {
          drag.current = { x: e.clientX, y: e.clientY };
        }}
        onPointerMove={(e) => {
          const d = drag.current;
          if (!d) return;
          const dx = e.clientX - d.x;
          if (Math.abs(dx) > 6) {
            host.setDir(Math.sign(dx), 0);
            drag.current = { x: e.clientX, y: e.clientY };
          }
        }}
        onPointerUp={() => {
          drag.current = null;
          host.setDir(0, 0);
        }}
        onPointerLeave={() => {
          drag.current = null;
          host.setDir(0, 0);
        }}
        aria-label="Space shooter board. Drag to steer."
      />
      <div className="shoot-hud num" aria-hidden="true">
        <span>SCORE {sim?.score ?? 0}</span>
        <span className="shoot-streak">
          STREAK {sim?.streak ?? 0}
        </span>
        {host.phase === 'countdown' ? (
          <span className="shoot-count">
            {host.countdown && host.countdown > 0 ? host.countdown : '…'}
          </span>
        ) : null}
      </div>
      <p className="sr-only" aria-live="polite">
        {sim
          ? `Score ${sim.score}. ${sim.streak} streak. Health ${sim.ship.hp}. ${
              sim.dead ? 'Ship lost.' : 'Flying.'
            }`
          : 'Starting.'}
      </p>
    </div>
  );
}

export { shooterBot };
