/* ui.tsx — 2048 Race · "Swiss Minimal" (§10.7), rebuilt. The grid is a
   STATIC layer of 16 slots (nothing in it ever re-sizes or moves — the
   "morphing grid" bug is gone) plus an absolutely-positioned tile
   layer: tiles keep their identity across moves and slide cell-to-cell
   via left/top transitions (110 ms), the spawn pops in, merged pairs
   collapse into one tile that pulses once. Sounds: slide + merge.
   Arrows/swipes. */

import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { g2048, canMove, type G2048Sim } from './core';
import { g2048Bot } from '../racebots';
import { play as sfx, buzz } from '../../lib/sound';
import './g2048.css';

interface Tile {
  id: number;
  cell: number;
  value: number;
  isNew?: boolean;
  mergedPop?: boolean;
}

const SLIDE_MS = 110;

export default function G2048Game({
  seed,
  startAt,
  onFinish,
}: {
  seed: number;
  startAt?: number;
  onFinish?: (score: number, ticks: number, durationMs: number) => void;
}) {
  const simRef = useRef<G2048Sim>(g2048.init(seed));
  const [, setTick] = useState(0);
  const force = () => setTick((t) => t + 1);
  const [tiles, setTiles] = useState<Tile[]>([]);
  const idRef = useRef(1);
  const timersRef = useRef<number[]>([]);
  const startedAt = useRef(Date.now());
  const doneRef = useRef(false);
  const lastScore = useRef(0);

  const gridRef = useRef<HTMLDivElement>(null);
  const tilesRef = useRef<HTMLDivElement>(null);
  const [geo, setGeo] = useState<{
    ox: number; oy: number; size: number; stepX: number; stepY: number;
  } | null>(null);

  const clearTimers = () => {
    for (const t of timersRef.current) clearTimeout(t);
    timersRef.current = [];
  };
  const later = (fn: () => void, ms: number) => {
    timersRef.current.push(window.setTimeout(fn, ms));
  };

  /* build the initial tile layer from a sim grid */
  const tilesFromGrid = (s: G2048Sim): Tile[] => {
    const out: Tile[] = [];
    s.grid.forEach((v, i) => {
      if (v) out.push({ id: idRef.current++, cell: i, value: v, isNew: true });
    });
    return out;
  };

  useEffect(() => {
    clearTimers();
    simRef.current = g2048.init(seed);
    startedAt.current = Date.now();
    doneRef.current = false;
    lastScore.current = 0;
    setTiles(tilesFromGrid(simRef.current));
    // clear the new-tile flags after the pop
    later(() => setTiles((cur) => cur.map((t) => ({ ...t, isNew: false }))), 260);
    force();
    return clearTimers;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [seed]);

  /* startAt countdown — declared early: the measure effect depends on it */
  const [count, setCount] = useState<number | null>(
    startAt && startAt > 0
      ? Math.max(0, Math.ceil((startAt - Date.now()) / 1000))
      : null
  );

  /* measure slot geometry (slot 0, 1 and 4 give origin, x-step, y-step).
     Re-runs when the grid mounts after the countdown. */
  useLayoutEffect(() => {
    const grid = gridRef.current;
    const layer = tilesRef.current;
    if (!grid || !layer) return;
    const measure = () => {
      const slots = grid.querySelectorAll('.g2048-slot');
      const s0 = slots[0] as HTMLElement | undefined;
      const s1 = slots[1] as HTMLElement | undefined;
      const s4 = slots[4] as HTMLElement | undefined;
      if (!s0 || !s1 || !s4) return;
      const r0 = s0.getBoundingClientRect();
      const r1 = s1.getBoundingClientRect();
      const r4 = s4.getBoundingClientRect();
      const base = layer.getBoundingClientRect();
      setGeo({
        ox: r0.left - base.left,
        oy: r0.top - base.top,
        size: r0.width,
        stepX: r1.left - r0.left,
        stepY: r4.top - r0.top,
      });
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(grid);
    return () => ro.disconnect();
  }, [count]);

  useEffect(() => {
    if (count === null) return;
    if (count <= 0) {
      startedAt.current = Date.now();
      setCount(null);
      return;
    }
    const t = setTimeout(() => setCount(count - 1), 1000);
    return () => clearTimeout(t);
  }, [count]);

  /* 60 s cap + stuck detection run on a 500 ms timer (no rAF loop for a
     DOM game — §15: React updates ≤ 4 Hz) */
  useEffect(() => {
    if (count !== null) return;
    const iv = setInterval(() => {
      const s = simRef.current;
      if (doneRef.current) return clearInterval(iv);
      if (!canMove(s.grid)) {
        finishNow();
        return;
      }
      if (Date.now() - startedAt.current >= 60_000) {
        finishNow();
      }
    }, 500);
    return () => clearInterval(iv);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [count]);

  const finishNow = () => {
    if (doneRef.current) return;
    doneRef.current = true;
    const s = simRef.current;
    sfx('win');
    buzz([20, 40, 20]);
    onFinish?.(
      s.score,
      s.moves,
      Date.now() - startedAt.current
    );
  };

  const move = (dx: number, dy: number, press = 0) => {
    if (doneRef.current || count !== null) return;
    const before = simRef.current;
    const after = g2048.step(before, 0, {
      taps: 0, dx, dy, press,
    });
    if (after.moves === before.moves + 1) {
      simRef.current = after;
      sfx('place'); // slide sound on every effective move
      if (after.score > lastScore.current) {
        lastScore.current = after.score;
        sfx('notify'); // merge gained points
        buzz(9);
      }

      /* 1 ── slide phase: move surviving tiles along lastTrail; both
         members of a merging pair travel to the same destination and
         overlap there for one beat; add the spawn tile. */
      setTiles((cur) => {
        const byCell = new Map<number, Tile>();
        for (const t of cur) byCell.set(t.cell, t);
        const out: Tile[] = [];
        const taken = new Set<number>();
        for (const tr of after.lastTrail) {
          const tile = byCell.get(tr.from);
          if (!tile || taken.has(tile.id)) continue;
          taken.add(tile.id);
          out.push({ ...tile, cell: tr.to, isNew: false, mergedPop: false });
        }
        if (after.lastSpawn >= 0) {
          out.push({
            id: idRef.current++,
            cell: after.lastSpawn,
            value: after.grid[after.lastSpawn] ?? 0,
            isNew: true,
          });
        }
        return out;
      });

      /* 2 ── collapse phase: after the slide, replace each merged pair
         with one doubled tile that pulses; drop the absorbed twin. */
      const mergedCells = after.lastMerged;
      if (mergedCells.length > 0) {
        later(() => {
          setTiles((cur) => {
            const byCell = new Map<number, Tile[]>();
            for (const t of cur) {
              const g = byCell.get(t.cell) ?? [];
              g.push(t);
              byCell.set(t.cell, g);
            }
            const out: Tile[] = [];
            for (const [cell, group] of byCell) {
              if (mergedCells.includes(cell) && group.length >= 2) {
                const survivor = group[group.length - 1]!;
                out.push({
                  ...survivor,
                  value: after.grid[cell] ?? survivor.value,
                  mergedPop: true,
                });
              } else {
                out.push(...group);
              }
            }
            return out;
          });
          // clear pop flags after the pulse
          later(() => setTiles((cur) => cur.map((t) => ({ ...t, mergedPop: false }))), 240);
        }, SLIDE_MS);
      }
      force();
    }
    // rejected moves: silent (§10.7, no shake)
  };

  /* keyboard */
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const map: Record<string, [number, number, number]> = {
        ArrowUp: [0, -1, 0], ArrowDown: [0, 1, 0],
        ArrowLeft: [-1, 0, 0], ArrowRight: [1, 0, 0],
      };
      const d = map[e.key];
      if (!d) return;
      e.preventDefault();
      move(d[0], d[1], d[2]);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [count, doneRef]);

  /* swipes */
  const swipe = useRef<{ x: number; y: number } | null>(null);

  const sim = simRef.current;

  const tilePos = (cell: number) => ({
    left: geo ? geo.ox + (cell % 4) * geo.stepX : 0,
    top: geo ? geo.oy + Math.floor(cell / 4) * geo.stepY : 0,
    width: geo ? geo.size : 0,
    height: geo ? geo.size : 0,
  });

  const fontFor = (v: number, size: number) => {
    const digits = String(v).length;
    const k = digits <= 2 ? 0.44 : digits === 3 ? 0.38 : digits === 4 ? 0.32 : 0.27;
    return Math.max(11, Math.round(size * k));
  };

  return (
    <div className="g2048-wrap">
      {count !== null ? (
        <p className="g2048-count num" aria-live="assertive">
          {count > 0 ? count : 'Go'}
        </p>
      ) : (
        <>
          <div className="g2048-score num" aria-live="polite">
            {sim.score}
          </div>
          <div
            className="g2048-grid"
            role="grid"
            aria-label="2048 grid"
            ref={gridRef}
            onPointerDown={(e) => {
              swipe.current = { x: e.clientX, y: e.clientY };
            }}
            onPointerUp={(e) => {
              const s = swipe.current;
              swipe.current = null;
              if (!s) return;
              const dx = e.clientX - s.x;
              const dy = e.clientY - s.y;
              if (Math.abs(dx) < 18 && Math.abs(dy) < 18) return;
              if (Math.abs(dx) > Math.abs(dy)) move(Math.sign(dx), 0);
              else move(0, Math.sign(dy));
            }}
          >
            {/* static slot layer: never animates, never re-sizes */}
            {Array.from({ length: 16 }, (_, i) => (
              <span key={i} className="g2048-slot" role="gridcell" aria-label="empty" />
            ))}
            {/* tile layer: absolute tiles that slide cell-to-cell */}
            <div className="g2048-tiles" ref={tilesRef} aria-hidden="true">
              {tiles.map((t) => (
                <div
                  key={t.id}
                  className={`g2048-tile v${t.value}${t.isNew ? ' pop' : ''}${
                    t.mergedPop ? ' merged' : ''
                  }`}
                  style={{
                    ...tilePos(t.cell),
                    fontSize: fontFor(t.value, geo?.size ?? 48),
                  }}
                >
                  {t.value}
                </div>
              ))}
            </div>
          </div>
          <p className="sr-only" aria-live="polite">
            Score {sim.score}. Board{' '}
            {sim.grid.map((v) => v || 0).join(' ')}.{' '}
            {doneRef.current ? 'Run over.' : ''}
          </p>
        </>
      )}
    </div>
  );
}

export { g2048Bot };
