/* RaceRun.tsx — the shared race play surface for /match/:id and
   /solo/:gameId (§9.7). Loads the game module on demand, calibrates
   the clock, plays a run, reports via submit_run (match) or
   record_solo (solo). The race games' own ui.tsx components receive
   seed/startAt/onFinish and handle input + render. */

import { useEffect, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { supabase } from '../../lib/supabase';
import { netError } from '../../lib/net';
import { calibrate, now as syncedNow, isCalibrated } from '../../lib/clocksync';
import { pushToast } from '../../ui/Toast';

export interface RaceGameModule {
  default: React.ComponentType<{
    seed: number;
    startAt?: number;
    onFinish?: (score: number, ticks: number, durationMs: number) => void;
    /** solo difficulty (sliding-puzzle boards; other games ignore it) */
    difficulty?: 'easy' | 'normal' | 'hard';
  }>;
}

const LOADERS: Record<string, () => Promise<RaceGameModule>> = {
  'reaction-duel': () => import('../reaction-duel/ui'),
  snake: () => import('../snake/ui'),
  'sliding-puzzle': () => import('../sliding-puzzle/ui'),
  'flappy-duel': () => import('../flappy-duel/ui'),
  '2048-race': () => import('../2048-race/ui'),
  'space-shooter': () => import('../space-shooter/ui'),
  'memory-match': () => import('../memory-match/ui'),
  five: () => import('../five/ui'),
  'brick-buster': () => import('../brick-buster/ui'),
};

export function useRaceGameModule(gameId: string | null): RaceGameModule | null {
  const [mod, setMod] = useState<RaceGameModule | null>(null);
  useEffect(() => {
    let alive = true;
    setMod(null);
    if (!gameId || !LOADERS[gameId]) return;
    void LOADERS[gameId]!().then((m) => {
      if (alive) setMod(m);
    });
    return () => {
      alive = false;
    };
  }, [gameId]);
  return mod;
}

/* One calibrated start instant shared by both clients (§9.7):
   startAt = server_now + 3000. Host decides; guests receive via
   broadcast or fall back to the same +3 s from their own sync. */
export function useStartAt(kind: 'host' | 'guest' | 'solo'): number | null {
  const [at, setAt] = useState<number | null>(null);
  useEffect(() => {
    let alive = true;
    void (async () => {
      if (!isCalibrated()) {
        await calibrate();
        if (!alive) return;
        if (!isCalibrated()) {
          pushToast('Clock not synced; using device time.');
        }
      }
      // solo starts a touch faster; matches want both sides ready
      setAt(syncedNow() + (kind === 'solo' ? 1500 : 3000));
    })();
    return () => {
      alive = false;
    };
  }, [kind]);
  return at;
}

/* report a finished run to the right surface */
export async function reportRun(
  mode: 'match' | 'solo',
  matchId: string | null,
  gameId: string,
  score: number,
  ticks: number,
  durationMs: number
) {
  if (mode === 'match' && matchId) {
    const { error } = await supabase.rpc('submit_run', {
      p_match: matchId,
      p_score: score,
      p_duration_ms: durationMs,
      p_ticks: ticks,
    });
    if (error) {
      netError(error, 'submit run');
      return;
    }
    // server decides when both reports exist; poll the match row
    return;
  }
  const { error } = await supabase.rpc('record_solo', {
    p_game: gameId,
    p_score: score,
    p_duration_ms: durationMs,
  });
  if (error) netError(error, 'record solo');
}

/* poll a race match row until the server finalizes it */
export function useRaceResultPoll(matchId: string | null, active: boolean) {
  const qc = useQueryClient();
  const [result, setResult] = useState<{
    winner: string | null;
    scores?: number[];
  } | null>(null);
  const stop = useRef(false);

  useEffect(() => {
    if (!matchId || !active) return;
    stop.current = false;
    const iv = setInterval(async () => {
      const { data, error } = await supabase
        .from('matches')
        .select('result')
        .eq('id', matchId)
        .maybeSingle();
      if (error) return;
      const r = (data as { result: { winner: string | null; scores?: number[] } | null } | null)
        ?.result;
      if (r && !stop.current) {
        stop.current = true;
        setResult(r);
        clearInterval(iv);
        void qc.invalidateQueries({ queryKey: ['match', matchId] });
      }
    }, 2000);
    return () => clearInterval(iv);
  }, [matchId, active, qc]);

  return result;
}
