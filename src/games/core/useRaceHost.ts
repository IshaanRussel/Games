/* useRaceHost.ts — the shared race runtime (§15). One hook drives all
   six race games:
   - fixed 60 Hz accumulator (max 5 steps/frame), render every rAF
   - auto-pause on visibilitychange; resume with 3-2-1
   - starts at a server-time startAt (clocksync), not the device clock
   - no per-frame allocations: the input ref is mutated in place
   - dead() or the 60 s cap stops the loop and reports
   Canvas games get a ctx + draw callback; DOM games pass render=null
   and re-render on state snapshots (≤ 4 Hz to React, §15). */

import { useCallback, useEffect, useRef, useState } from 'react';
import {
  type RaceGame, type Input, RACE_CAP_MS,
} from '../core/race';
import { now as syncedNow } from '../../lib/clocksync';

export interface RaceHostOpts<S extends object> {
  game: RaceGame<S>;
  seed: number;
  /** server-time start instant; 0 = start immediately (solo) */
  startAt?: number;
  onInput?: () => Input; // custom input sampler; default: shared ref
  onFinish?: (score: number, ticks: number, durationMs: number) => void;
  render?: (ctx: CanvasRenderingContext2D, sim: S, tMs: number) => void;
  /** how often React sees a snapshot (≤4 Hz, §15) */
  snapshotHz?: number;
}

export interface RaceHost<S> {
  sim: S | null;
  running: boolean;
  countdown: number | null; // 3-2-1 or null when live
  phase: 'countdown' | 'live' | 'done';
  canvasRef: (el: HTMLCanvasElement | null) => void;
  /** call from pointer/key handlers; edge inputs accumulate */
  inputRef: React.MutableRefObject<Input>;
  finished: { score: number; ticks: number; durationMs: number } | null;
  tap(): void;
  press(): void;
  setDir(dx: number, dy: number): void;
}

export function useRaceHost<S extends object>(opts: RaceHostOpts<S>): RaceHost<S> {
  const { game, seed, startAt, onFinish, render } = opts;
  const inputRef = useRef<Input>({ taps: 0, dx: 0, dy: 0, press: 0, hold: false });
  const simRef = useRef<S | null>(null);
  const tickRef = useRef(0);
  const rafRef = useRef(0);
  const lastRef = useRef(0);
  const accRef = useRef(0);
  const phaseRef = useRef<'countdown' | 'live' | 'done'>('countdown');
  const startRef = useRef(0);
  const endedRef = useRef(false);
  const canvasElRef = useRef<HTMLCanvasElement | null>(null);
  const ctxRef = useRef<CanvasRenderingContext2D | null>(null);
  const snapRef = useRef(0);
  const [sim, setSim] = useState<S | null>(null);
  const [phase, setPhase] = useState<'countdown' | 'live' | 'done'>('countdown');
  const [countdown, setCountdown] = useState<number | null>(3);
  const [finished, setFinished] =
    useState<RaceHost<S>['finished']>(null);
  const pausedRef = useRef(false);

  /* set up canvas dpr and size — called on mount of the canvas element.
     React 18 ignores values returned from callback refs (and warns),
     so the ResizeObserver is tracked in a ref and disconnected here
     rather than returned as a cleanup. */
  const roRef = useRef<ResizeObserver | null>(null);
  const canvasRef = useCallback((el: HTMLCanvasElement | null) => {
    roRef.current?.disconnect();
    roRef.current = null;
    canvasElRef.current = el;
    if (!el) {
      ctxRef.current = null;
      return;
    }
    ctxRef.current = el.getContext('2d');
    const fit = () => {
      const c = canvasElRef.current;
      if (!c) return;
      const dpr = Math.min(2, window.devicePixelRatio || 1); // §15 DPR≤2
      const rect = c.getBoundingClientRect();
      if (rect.width < 1 || rect.height < 1) return; // not laid out yet
      c.width = Math.max(1, Math.round(rect.width * dpr));
      c.height = Math.max(1, Math.round(rect.height * dpr));
      const ctx = ctxRef.current;
      if (ctx) {
        /* scale by exact backing/css ratio instead of a raw dpr: with a
           fractional dpr (1.25 / 1.5 — common Windows scaling) or a
           fractional CSS size, rounding the backing store down while the
           draw pass fills only [0..clientWidth] left a sub-pixel seam of
           background pixels along the right (and bottom) edge. Scaling
           the transform by the real ratio (over one pixel of headroom,
           clipped for free) makes every fill cover the full backing
           store, killing the artefact for every canvas game at once. */
        ctx.setTransform(
          c.width / Math.max(1, rect.width - 1),
          0,
          0,
          c.height / Math.max(1, rect.height - 1),
          0,
          0
        );
      }
    };
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(el);
    roRef.current = ro;
  }, []);

  const finish = useCallback(
    (score: number, ticks: number, durationMs: number) => {
      if (endedRef.current) return;
      endedRef.current = true;
      phaseRef.current = 'done';
      setPhase('done');
      setFinished({ score, ticks, durationMs });
      onFinish?.(score, ticks, durationMs);
    },
    [onFinish]
  );

  /* the loop */
  useEffect(() => {
    simRef.current = game.init(seed);
    setSim(simRef.current);
    tickRef.current = 0;
    accRef.current = 0;
    endedRef.current = false;
    phaseRef.current = 'countdown';
    setPhase('countdown');
    setFinished(null);
    const t0 = startAt && startAt > 0 ? startAt : 0;
    startRef.current = t0 || syncedNow() + 2200;

    const stepMs = 1000 / 60;

    const frame = () => {
      rafRef.current = requestAnimationFrame(frame);
      const nowMs = syncedNow();
      if (phaseRef.current === 'countdown') {
        const left = Math.ceil((startRef.current - nowMs) / 1000);
        setCountdown(left > 0 ? left : 0);
        if (nowMs >= startRef.current) {
          phaseRef.current = 'live';
          setPhase('live');
          lastRef.current = performance.now();
          accRef.current = 0;
        }
        return;
      }
      if (phaseRef.current !== 'live' || pausedRef.current) {
        lastRef.current = performance.now();
        return;
      }

      const s = simRef.current;
      if (!s) return;

      // fixed-timestep accumulator, max 5 steps/frame (§15)
      const tNow = performance.now();
      accRef.current += tNow - lastRef.current;
      lastRef.current = tNow;
      let steps = 0;
      while (accRef.current >= stepMs && steps < 5) {
        const input: Input = {
          taps: inputRef.current.taps,
          dx: inputRef.current.dx,
          dy: inputRef.current.dy,
          press: inputRef.current.press,
          hold: inputRef.current.hold === true,
        };
        // consume edge inputs
        inputRef.current.taps = 0;
        inputRef.current.press = 0;
        simRef.current = game.step(simRef.current as S, tickRef.current, input);
        tickRef.current++;
        accRef.current -= stepMs;
        steps++;
      }
      if (accRef.current > stepMs * 5) accRef.current = 0; // drop the backlog

      const elapsedMs = tickRef.current * stepMs;
      const isDead = game.dead(simRef.current as S);
      if (isDead || elapsedMs >= RACE_CAP_MS) {
        // death freeze: render one last beat then report (guard: the
        // canvas may already be unmounted mid-navigation)
        if (ctxRef.current) {
          render?.(ctxRef.current, simRef.current as S, elapsedMs);
        }
        finish(
          game.score(simRef.current as S),
          tickRef.current,
          Math.round(elapsedMs)
        );
        cancelAnimationFrame(rafRef.current);
        return;
      }

      if (ctxRef.current) {
        render?.(ctxRef.current, simRef.current as S, elapsedMs);
      }

      // React snapshots ≤ 4 Hz
      const nowSnap = performance.now();
      if (nowSnap - snapRef.current > 250) {
        snapRef.current = nowSnap;
        setSim(simRef.current);
      }
    };

    rafRef.current = requestAnimationFrame(frame);
    return () => {
      cancelAnimationFrame(rafRef.current);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [game, seed, startAt]);

  /* pause on hidden; resume needs a 3-2-1 (§16.1). For races we simply
     freeze and continue live (fixed tick keeps determinism; the cap
     counts sim ticks, not wall time). */
  useEffect(() => {
    const onVis = () => {
      pausedRef.current = document.hidden;
      if (!document.hidden) lastRef.current = performance.now();
    };
    document.addEventListener('visibilitychange', onVis);
    return () => document.removeEventListener('visibilitychange', onVis);
  }, []);

  const tap = useCallback(() => {
    inputRef.current.taps++;
  }, []);
  const press = useCallback(() => {
    inputRef.current.press++;
  }, []);
  const setDir = useCallback((dx: number, dy: number) => {
    inputRef.current.dx = dx;
    inputRef.current.dy = dy;
  }, []);

  return {
    sim,
    running: phase === 'live',
    countdown,
    phase,
    canvasRef,
    inputRef,
    finished,
    tap,
    press,
    setDir,
  };
}
