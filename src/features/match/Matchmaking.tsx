/* Matchmaking — /play/:gameId/random. Full-screen sheet in the game's
   skin: glyph breathing, elapsed timer, Cancel. On match found:
   opponent slides up, 3-2-1, redirect. After 15 s: "Still looking."
   with [Play a bot now] [Keep waiting] (§12.6). */

import { useEffect, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { supabase } from '../../lib/supabase';
import { myId } from '../../lib/session';
import { netError } from '../../lib/net';
import { findGame } from '../../games/core/registry';
import { applySkin } from '../../games/core/skins';
import { Button } from '../../ui/Button';
import { pushToast } from '../../ui/Toast';
import { play as sfx } from '../../lib/sound';
import './Matchmaking.css';

export function Matchmaking() {
  const { gameId } = useParams();
  const go = useNavigate();
  const me = myId();
  const game = findGame(gameId ?? '');
  const [elapsed, setElapsed] = useState(0);
  const [phase, setPhase] = useState<'search' | 'found' | 'countdown'>('search');
  const [countdown, setCountdown] = useState(3);
  const matchedId = useRef<string | null>(null);
  const dead = useRef(false);

  useEffect(() => {
    applySkin(game?.meta.skinId ?? null);
    return () => {
      applySkin(null);
      dead.current = true;
    };
  }, [game]);

  /* join the queue; poll for a match every 2.5 s (also covers the case
     where the OTHER side's join_queue created the match for us). */
  useEffect(() => {
    if (!gameId || !me) return;
    let joined = false;
    const tick = setInterval(async () => {
      setElapsed((e) => e + 1);
      if (!joined) {
        const { data, error } = await supabase.rpc('join_queue', {
          p_game: gameId,
        });
        if (error) {
          netError(error, 'join queue');
          return;
        }
        joined = true;
        if (data) {
          // matched immediately
          onFound(data as string);
          return;
        }
      }
      // already queued: check if a match exists for me
      const { data: rows, error } = await supabase
        .from('matches')
        .select('id')
        .eq('game_id', gameId)
        .eq('mode', 'random')
        .eq('status', 'playing')
        .or(`host_id.eq.${me},guest_id.eq.${me}`)
        .order('created_at', { ascending: false })
        .limit(1);
      if (error) return;
      const hit = (rows ?? [])[0] as { id: string } | undefined;
      if (hit && !matchedId.current) onFound(hit.id);
    }, 2500);
    return () => {
      clearInterval(tick);
      void supabase.rpc('leave_queue', { p_game: gameId });
    };
  }, [gameId, me]);

  const onFound = (id: string) => {
    if (matchedId.current || dead.current) return;
    matchedId.current = id;
    setPhase('found');
    sfx('notify');
    setTimeout(() => setPhase('countdown'), 900);
  };

  /* 3-2-1 then redirect */
  useEffect(() => {
    if (phase !== 'countdown') return;
    if (countdown <= 0) {
      const id = matchedId.current;
      if (id) go(`/match/${id}`);
      return;
    }
    sfx('tap');
    const t = setTimeout(() => setCountdown((c) => c - 1), 1000);
    return () => clearTimeout(t);
  }, [phase, countdown, go]);

  if (!game) {
    go('/');
    return null;
  }

  const showFallback = elapsed >= 15 && phase === 'search';

  return (
    <section className="mm" aria-label="Finding an opponent">
      <button
        type="button"
        className="mm-cancel"
        onClick={() => go(`/play/${game.meta.id}`)}
      >
        Cancel
      </button>

      {phase === 'search' ? (
        <>
          <span className="mm-glyph" aria-hidden="true">
            {'#◉⌗⌘'.split('')[
              ['tic-tac-toe', 'four-in-a-row', 'dots-and-boxes', 'codebreaker'].indexOf(
                game.meta.id
              ) >= 0
                ? ['tic-tac-toe', 'four-in-a-row', 'dots-and-boxes', 'codebreaker'].indexOf(
                    game.meta.id
                  )
                : 0
            ]}
          </span>
          <p className="mm-line">Finding someone who regrets this.</p>
          <p className="mm-elapsed num">{elapsed}s</p>

          {showFallback ? (
            <div className="mm-fallback">
              <p>Still looking.</p>
              <div className="mm-fb-act">
                <Button variant="primary" onClick={() => go(`/solo/${game.meta.id}`)}>
                  Play a bot now
                </Button>
                <Button onClick={() => setElapsed(0)}>Keep waiting</Button>
              </div>
            </div>
          ) : null}
        </>
      ) : phase === 'found' ? (
        <p className="mm-found">Matched. Settle it.</p>
      ) : (
        <p className="mm-count num" aria-live="assertive">
          {countdown > 0 ? countdown : 'Go'}
        </p>
      )}
    </section>
  );
}

void pushToast;
