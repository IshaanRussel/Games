/* ui.tsx — Space Shooter · "Deep Field" (§10.10), redone. Canvas:
   parallax starfield + soft nebula background, enemies glide in
   staggered and pulse (never flash) on hits, kill = one soft ring +
   slow sparks, ship damage = steady shield ring + a single slow red
   vignette fade — nothing strobes or blinks. Controls: D-pad with a
   centre FIRE button, drag steering, arrows + Space on desktop. */

import { useEffect, useRef } from 'react';
import { useRaceHost, type RaceHost } from '../core/useRaceHost';
import { shooter, type ShotSim } from './core';
import { shooterBot } from '../racebots';
import { play as sfx, buzz } from '../../lib/sound';
import './shoot.css';

/* cosmetic kill effects live only here: pools of rings/sparks fed by
   kill-count deltas. They fade out slowly and never affect the sim. */
interface Ring { x: number; y: number; born: number }
interface Spark { x: number; y: number; vx: number; vy: number; born: number }

const PAD_BTNS: { dx: number; dy: number; cls: string; label: string; rot: number }[] = [
  { dx: 0, dy: -1, cls: 'pad-u', label: 'Up', rot: 0 },
  { dx: -1, dy: 0, cls: 'pad-l', label: 'Left', rot: -90 },
  { dx: 1, dy: 0, cls: 'pad-r', label: 'Right', rot: 90 },
  { dx: 0, dy: 1, cls: 'pad-d', label: 'Down', rot: 180 },
];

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
  const lastHp = useRef(3);
  const wasDead = useRef(false);
  const rings = useRef<Ring[]>([]);
  const sparks = useRef<Spark[]>([]);
  const hurtAt = useRef(0); // tMs of the last ship hit (vignette fade)
  const drawKills = useRef(0); // kill counter mirrored by draw()
  const seen = useRef<Map<number, { x: number; y: number }>>(new Map());

  /* keyboard: arrows/WASD steer, Space or Z fires (hold).
     Movement tracks the SET of held keys and recomputes the vector on
     every keydown AND keyup — releasing a key must stop the thrust
     (a keyup that re-applied the direction made the ship glide
     forever into the wall). */
  useEffect(() => {
    const moveKeys: Record<string, [number, number]> = {
      ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1],
      KeyA: [-1, 0], KeyD: [1, 0], KeyW: [0, -1], KeyS: [0, 1],
    };
    const held = new Set<string>();
    const applyDir = () => {
      let dx = 0;
      let dy = 0;
      for (const k of held) {
        const m = moveKeys[k];
        if (m) {
          dx += m[0];
          dy += m[1];
        }
      }
      host.setDir(Math.sign(dx), Math.sign(dy));
    };
    const onKey = (e: KeyboardEvent) => {
      /* arrows report their name in e.code AND e.key; WASD only in
         e.code (e.key is the letter, and case varies) — look both up */
      const m = moveKeys[e.code] ?? moveKeys[e.key];
      if (m) {
        e.preventDefault();
        if (e.type === 'keydown') held.add(e.code);
        else held.delete(e.code);
        applyDir();
        return;
      }
      if (e.code === 'Space' || e.key === 'z' || e.key === 'j') {
        e.preventDefault();
        if (e.type === 'keydown' && !e.repeat) host.press();
        host.inputRef.current.hold = e.type === 'keydown';
      }
    };
    window.addEventListener('keydown', onKey);
    window.addEventListener('keyup', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('keyup', onKey);
    };
  }, [host]);

  /* relative drag steering (2D): the ship follows finger deltas */
  const drag = useRef<{ x: number; y: number } | null>(null);
  const onDown = (e: React.PointerEvent) => {
    drag.current = { x: e.clientX, y: e.clientY };
  };
  const onMove = (e: React.PointerEvent) => {
    const d = drag.current;
    if (!d) return;
    const dx = e.clientX - d.x;
    const dy = e.clientY - d.y;
    if (Math.abs(dx) > 5 || Math.abs(dy) > 5) {
      host.setDir(Math.sign(dx), Math.sign(dy));
      drag.current = { x: e.clientX, y: e.clientY };
    }
  };
  const onUp = () => {
    drag.current = null;
    host.setDir(0, 0);
  };

  /* feedback: kills, damage, death — effects + sounds */
  useEffect(() => {
    if (!host.sim) return;
    if (host.sim.kills > lastKills.current) {
      lastKills.current = host.sim.kills;
      sfx('boom');
      buzz(14);
    }
    if (host.sim.ship.hp < lastHp.current) {
      lastHp.current = host.sim.ship.hp;
      hurtAt.current = performance.now();
      sfx('error');
      buzz(60);
    }
    if (host.sim.dead && !wasDead.current) {
      wasDead.current = true;
      sfx('lose');
      buzz(120);
    }
  }, [host.sim]);

  /* the D-pad's fire button: hold = autofire, tap = single shot */
  const fireDown = (e: React.PointerEvent) => {
    e.preventDefault();
    host.press();
    host.inputRef.current.hold = true;
  };
  const fireUp = () => {
    host.inputRef.current.hold = false;
  };

  const sim = host.sim;

  return (
    <div className="shoot-wrap">
      <canvas
        ref={host.canvasRef}
        className="shoot-cv"
        onPointerDown={onDown}
        onPointerMove={onMove}
        onPointerUp={onUp}
        onPointerLeave={onUp}
        aria-label="Space shooter board. Drag to steer, or use the pad below."
      />
      <div className="shoot-hud num" aria-hidden="true">
        <span>SCORE {sim?.score ?? 0}</span>
        <span className="shoot-streak">STREAK {sim?.streak ?? 0}</span>
        {host.phase === 'countdown' ? (
          <span className="shoot-count">
            {host.countdown && host.countdown > 0 ? host.countdown : '…'}
          </span>
        ) : null}
      </div>
      {/* on-screen control pad: arrows + centre fire (§13 thumb reach) */}
      <div className="shoot-pad" role="group" aria-label="Steering pad">
        {PAD_BTNS.map((b) => (
          <button
            key={b.cls}
            type="button"
            className={`pad-btn ${b.cls}`}
            aria-label={b.label}
            onPointerDown={(e) => {
              e.preventDefault();
              host.setDir(b.dx, b.dy);
            }}
            onPointerUp={() => host.setDir(0, 0)}
            onPointerLeave={() => host.setDir(0, 0)}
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
        <button
          type="button"
          className="pad-btn pad-fire"
          aria-label="Fire"
          onPointerDown={fireDown}
          onPointerUp={fireUp}
          onPointerLeave={fireUp}
        >
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <circle cx="12" cy="12" r="4.4" fill="currentColor" />
            <circle cx="12" cy="12" r="8.6" fill="none" stroke="currentColor" strokeWidth="1.4" opacity="0.45" />
          </svg>
        </button>
      </div>
      <p className="sr-only" aria-live="polite">
        {sim
          ? `Score ${sim.score}. ${sim.streak} streak. Shields ${sim.ship.hp}. ${
              sim.dead ? 'Ship lost.' : 'Flying.'
            }`
          : 'Starting.'}
        {host.finished ? ` Final: ${host.finished.score}.` : ''}
      </p>
    </div>
  );

  function draw(ctx: CanvasRenderingContext2D, s: ShotSim, tMs: number) {
    const cw = ctx.canvas.clientWidth || 320;
    const ch = ctx.canvas.clientHeight || 448;
    const sx = cw / 100;
    const sy = ch / 140;
    const now = performance.now();

    // ── kill tracking for the cosmetic pools (frame-level diff of the
    //    enemy pool: last-seen position of anything that vanished while
    //    the kill counter moved) ──
    if (s.kills > drawKills.current) {
      drawKills.current = s.kills;
      for (const [idx, pos] of seen.current) {
        const e = s.enemies[idx];
        if (!e || !e.alive) {
          rings.current.push({ x: pos.x, y: pos.y, born: now });
          for (let k = 0; k < 5; k++) {
            const ang = (k / 5) * Math.PI * 2;
            sparks.current.push({
              x: pos.x,
              y: pos.y,
              vx: Math.cos(ang) * 2.2,
              vy: Math.sin(ang) * 2.2 + 1.1,
              born: now,
            });
          }
        }
      }
    }
    seen.current.clear();
    s.enemies.forEach((e, idx) => {
      if (e.alive) seen.current.set(idx, { x: e.x, y: e.y });
    });
    rings.current = rings.current.filter((r) => now - r.born < 700);
    sparks.current = sparks.current.filter((p) => now - p.born < 700);

    // ── background: deep space, static nebula, parallax stars ──
    ctx.fillStyle = '#080a18';
    ctx.fillRect(0, 0, cw, ch);

    // soft nebula: two faint static glows (drawn every frame, cheap)
    let g = ctx.createRadialGradient(cw * 0.72, ch * 0.3, 0, cw * 0.72, ch * 0.3, ch * 0.5);
    g.addColorStop(0, 'rgba(64, 44, 120, 0.16)');
    g.addColorStop(1, 'rgba(64, 44, 120, 0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, cw, ch);
    g = ctx.createRadialGradient(cw * 0.2, ch * 0.75, 0, cw * 0.2, ch * 0.75, ch * 0.42);
    g.addColorStop(0, 'rgba(20, 80, 96, 0.13)');
    g.addColorStop(1, 'rgba(20, 80, 96, 0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, cw, ch);

    // three star layers at different speeds (deterministic from tMs)
    for (let i = 0; i < 56; i++) {
      const layer = i % 3;
      const speed = 0.012 + layer * 0.02; // world-units per ms
      const yy = (((i * 53 + tMs * speed) / 140) % 1) * 140;
      const xx = (i * 37 + layer * 29) % 100;
      const tw = 0.75 + 0.25 * Math.sin(tMs / 900 + i); // slow twinkle
      ctx.globalAlpha = (0.35 + layer * 0.25) * tw;
      ctx.fillStyle = layer === 2 ? '#cfe6ff' : '#7d90b5';
      const size = layer === 2 ? 1.8 : 1.2;
      ctx.fillRect(xx * sx, yy * sy, size, size);
    }
    ctx.globalAlpha = 1;

    // ── kill rings + slow sparks (cosmetic pools) ──
    for (const r of rings.current) {
      const age = (now - r.born) / 700;
      ctx.strokeStyle = `rgba(120, 220, 255, ${(1 - age) * 0.5})`;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(r.x * sx, r.y * sy, 2 + age * 22, 0, Math.PI * 2);
      ctx.stroke();
    }
    for (const p of sparks.current) {
      const age = (now - p.born) / 700;
      ctx.fillStyle = `rgba(160, 230, 255, ${(1 - age) * 0.7})`;
      ctx.fillRect((p.x + age * p.vx) * sx - 1, (p.y + age * p.vy) * sy - 1, 2, 2);
    }

    // ── bullets: soft glow capsule ──
    for (const b of s.shots) {
      if (!b.alive) continue;
      const bx = b.x * sx;
      const by = b.y * sy;
      ctx.fillStyle = 'rgba(64, 224, 255, 0.25)';
      ctx.beginPath();
      ctx.arc(bx, by, 4.4, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#9ff1ff';
      ctx.fillRect(bx - 1.1, by - 5, 2.2, 10);
    }

    // ── enemies: glide in staggered, fade in below the fold, pulse
    //    (never flash) on hits ──
    for (const e of s.enemies) {
      if (!e.alive) continue;
      const ex = e.x * sx;
      const ey = e.y * sy;
      const fade = Math.max(0, Math.min(1, (e.y + 6) / 12)); // entry fade
      const pulse = e.hit > 0 ? 1 + 0.16 * (e.hit / 4) : 1; // gentle bump
      ctx.globalAlpha = fade;

      if (e.kind === 0) {
        // grunt: rounded saucer with a dome
        drawSaucer(ctx, ex, ey, 5 * pulse * sx, '#8f6fd8', '#c9b6f2');
      } else if (e.kind === 1) {
        // tank: wide plated saucer
        drawSaucer(ctx, ex, ey, 7.5 * pulse * sx, '#c96a3f', '#f2c49a');
        ctx.fillStyle = 'rgba(30, 18, 30, 0.55)';
        ctx.fillRect(ex - 6.5 * sx, ey + 1.5 * sy, 13 * sx, 1.4);
      } else {
        // weaver: slim dart
        ctx.fillStyle = '#e284c8';
        ctx.beginPath();
        ctx.moveTo(ex, ey - 5.5);
        ctx.lineTo(ex + 4.6, ey + 3.6);
        ctx.lineTo(ex - 4.6, ey + 3.6);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = '#f7d4ee';
        ctx.fillRect(ex - 1, ey - 1, 2, 2.4);
      }
      ctx.globalAlpha = 1;
    }

    // ── player ship: sleek hull + cockpit + steady engine flame ──
    const px = s.ship.x * sx;
    const py = s.ship.y * sy;
    // engine flame: slow sine sway of length, alpha — not a strobe
    const flame = 7 + 2.4 * Math.sin(tMs / 160);
    ctx.fillStyle = 'rgba(255, 154, 84, 0.8)';
    ctx.beginPath();
    ctx.moveTo(px - 2.2, py + 6);
    ctx.lineTo(px, py + 6 + flame);
    ctx.lineTo(px + 2.2, py + 6);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = '#9ff1ff';
    ctx.beginPath();
    ctx.moveTo(px, py - 10);
    ctx.quadraticCurveTo(px + 7.5, py - 1, px + 6, py + 7);
    ctx.lineTo(px - 6, py + 7);
    ctx.quadraticCurveTo(px - 7.5, py - 1, px, py - 10);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#1d2b53';
    ctx.beginPath();
    ctx.ellipse(px, py - 2, 2.3, 3.6, 0, 0, Math.PI * 2);
    ctx.fill();

    // shield ring: fades out steadily over the grace window (no blink)
    if (s.ship.shield > 0) {
      const k = s.ship.shield / 70;
      ctx.strokeStyle = `rgba(110, 220, 255, ${0.15 + 0.45 * k})`;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(px, py, 15, 0, Math.PI * 2);
      ctx.stroke();
    }

    // ── hp pips: shield segments, steady ──
    for (let i = 0; i < 3; i++) {
      ctx.fillStyle = i < s.ship.hp ? '#5fd7ff' : 'rgba(60, 70, 110, 0.5)';
      ctx.fillRect(6 + i * 12, 6, 9, 3.6);
    }

    // ── damage vignette: ONE slow fade, no repeated strobing ──
    const hurtAge = now - hurtAt.current;
    if (hurtAge < 500 && hurtAge >= 0) {
      const a = (1 - hurtAge / 500) * 0.22;
      ctx.strokeStyle = `rgba(255, 92, 92, ${a})`;
      ctx.lineWidth = 14;
      ctx.strokeRect(0, 0, cw, ch);
    }
  }
}

/* a rounded enemy saucer: dome + body + steady port lights */
function drawSaucer(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  body: string,
  dome: string
) {
  const h = w * 0.42;
  ctx.fillStyle = body;
  ctx.beginPath();
  ctx.ellipse(x, y, w, h, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = dome;
  ctx.beginPath();
  ctx.ellipse(x, y - h * 0.7, w * 0.5, h * 0.75, 0, Math.PI, Math.PI * 2);
  ctx.fill();
  // steady port lights
  ctx.fillStyle = 'rgba(180, 240, 255, 0.8)';
  for (let k = -1; k <= 1; k++) {
    ctx.beginPath();
    ctx.arc(x + k * w * 0.55, y + h * 0.25, w * 0.08, 0, Math.PI * 2);
    ctx.fill();
  }
}

export { shooterBot };
