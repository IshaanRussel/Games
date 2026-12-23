/* MatchScreen — /match/:id. Full game skin (§12.7):
   header (back · opponent · game · menu) / board / status line + chat.
   Postgres is truth; realtime is the fast path. Reload restores state
   from the move log via replay(). */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate, useParams } from 'react-router-dom';
import { supabase } from '../../lib/supabase';
import { now as syncedNow } from '../../lib/clocksync';
import { myId } from '../../lib/session';
import { netError } from '../../lib/net';
import { findGame } from '../../games/core/registry';
import { applySkin } from '../../games/core/skins';
import { replay, type LoggedEvent } from '../../games/core/referee';
import { useSessionStore } from '../auth/useSessionStore';
import { Button } from '../../ui/Button';
import { EmptyState } from '../../ui/EmptyState';
import { Spinner } from '../../ui/Spinner';
import { TimerRing } from '../../ui/TimerRing';
import { pushToast } from '../../ui/Toast';
import { play as sfx, buzz } from '../../lib/sound';
import { ResultOverlay } from './ResultOverlay';
import { GameChatDock } from '../chat/GameChatDock';
import type { PlayerId } from '../../games/core/types';
import './Match.css';
import { acquireWake, releaseWake } from '../../lib/wake';
import {
  useRaceGameModule, useStartAt, reportRun, useRaceResultPoll,
} from '../../games/core/RaceRun';

export interface MatchRow {
  id: string;
  game_id: string;
  mode: 'friend' | 'random';
  status: string;
  seed: number;
  config: Record<string, unknown>;
  turn: number | null;
  turn_deadline: string | null;
  result: { winner: string | null; scores?: number[] } | null;
  host_id: string | null;
  guest_id: string | null;
}

interface PeerRow {
  id: string;
  username: string;
  display_name: string;
  avatar_id: number;
  avatar_color: number;
}

const TURN_SECONDS = 45;

const RACE_IDS: Record<string, true> = {
  'reaction-duel': true,
  snake: true,
  'sliding-puzzle': true,
  'flappy-duel': true,
  '2048-race': true,
  'space-shooter': true,
  'memory-match': true,
  five: true,
  'brick-buster': true,
};

export function MatchScreen() {
  const { id } = useParams();
  const go = useNavigate();
  const me = myId();
  const qc = useQueryClient();
  const profile = useSessionStore((s) => s.profile);
  const [now, setNow] = useState(() => Date.now());
  const [dockOpen, setDockOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [showResult, setShowResult] = useState(false);
  const [sessionScore, setSessionScore] = useState<[number, number]>([0, 0]);
  const finishedRef = useRef(false);

  const matchQ = useQuery({
    queryKey: ['match', id],
    enabled: !!id,
    queryFn: async () => {
      const { data, error } = await supabase
        .from('matches')
        .select(
          'id, game_id, mode, status, seed, config, turn, turn_deadline, result, host_id, guest_id'
        )
        .eq('id', id)
        .maybeSingle();
      if (error) throw error;
      return data as MatchRow | null;
    },
    refetchInterval: 20_000,
  });

  const match = matchQ.data;

  const eventsQ = useQuery({
    queryKey: ['events', id],
    enabled: !!id,
    queryFn: async () => {
      const { data, error } = await supabase
        .from('match_events')
        .select('seq, actor_id, kind, data, created_at')
        .eq('match_id', id)
        .order('seq', { ascending: true });
      if (error) throw error;
      return (data ?? []) as LoggedEvent[];
    },
    refetchInterval: 12_000,
  });

  const events = useMemo(() => eventsQ.data ?? [], [eventsQ.data]);

  const peerId = useMemo(() => {
    if (!match) return null;
    return match.host_id === me ? match.guest_id : match.host_id;
  }, [match, me]);

  const peerQ = useQuery({
    queryKey: ['peer', peerId ?? 'x'],
    enabled: !!peerId,
    queryFn: async () => {
      const { data, error } = await supabase
        .from('profiles')
        .select('id, username, display_name, avatar_id, avatar_color')
        .eq('id', peerId)
        .maybeSingle();
      if (error) throw error;
      return data as PeerRow | null;
    },
  });

  const game = match ? findGame(match.game_id) : undefined;

  /* skin on enter/leave */
  useEffect(() => {
    applySkin(game?.meta.skinId ?? null);
    return () => applySkin(null);
  }, [game]);

  /* wake lock while the match is on screen (§13) */
  useEffect(() => {
    void acquireWake();
    return () => void releaseWake();
  }, []);

  /* clock tick */
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 500);
    return () => clearInterval(t);
  }, []);

  /* realtime channel: live moves (§9.6). Missed broadcasts are caught
     by the events refetch above. The channel handle is memoised so
     submit() can broadcast on it. */
  const ch = useMemo(() => (id ? supabase.channel(`match:${id}`) : null), [id]);
  /* ── race branch (§9.7). Both sides calibrate; the host computes
     startAt and broadcasts {t:'start'}; each plays an independent run
     and calls submit_run; the server derives the winner. ── */
  const isRace = !!match && match.game_id in RACE_IDS;
  const raceMod = useRaceGameModule(isRace ? match!.game_id : null);
  const raceRole: 'host' | 'guest' | null =
    match && me === match.host_id ? 'host' : match && me === match.guest_id ? 'guest' : null;
  const myStartAt = useStartAt(isRace ? raceRole ?? 'host' : 'host');
  const [raceStartAt, setRaceStartAt] = useState<number | null>(null);
  const raceSubmitted = useRef(false);
  const [raceDone, setRaceDone] = useState(false);

  /* host broadcasts its startAt; both use it when present */
  useEffect(() => {
    if (!isRace || !ch || match?.status !== 'playing') return;
    const off = ch.on('broadcast', { event: 'start' }, ({ payload }) => {
      const at = (payload as { startAt?: number })?.startAt;
      if (typeof at === 'number' && at > syncedNow()) setRaceStartAt(at);
    });
    void off;
  }, [isRace, ch, match?.status]);

  const startRaceAt = raceStartAt ?? myStartAt;
  /* host announces once it has a startAt */
  useEffect(() => {
    if (!isRace || raceRole !== 'host' || !myStartAt || !ch) return;
    void ch.send({
      type: 'broadcast',
      event: 'start',
      payload: { startAt: myStartAt },
    });
  }, [isRace, raceRole, myStartAt, ch]);

  const onRaceFinish = (score: number, ticks: number, durationMs: number) => {
    if (raceSubmitted.current || !match) return;
    raceSubmitted.current = true;
    setRaceDone(true);
    void reportRun('match', match.id, match.game_id, score, ticks, durationMs);
  };

  /* server-derived result poll once I've reported */
  const raceResult = useRaceResultPoll(
    isRace ? match?.id ?? null : null,
    raceDone && !!match && match.result === null
  );


  useEffect(() => {
    if (!id) return;
    const ch2 = supabase
      .channel(`match:${id}`)
      .on('broadcast', { event: 'move' }, () => {
        void qc.invalidateQueries({ queryKey: ['events', id] });
      })
      .on('broadcast', { event: 'resign' }, () => {
        void qc.invalidateQueries({ queryKey: ['match', id] });
        void qc.invalidateQueries({ queryKey: ['events', id] });
      })
      .subscribe();
    return () => {
      void supabase.removeChannel(ch2);
    };
  }, [id, qc]);

  const mePlayer: PlayerId | null = useMemo(() => {
    if (!match || !me) return null;
    if (match.host_id === me) return 'p1';
    if (match.guest_id === me) return 'p2';
    return null;
  }, [match, me]);

  const gameModule = useGameModule(match?.game_id ?? null);

  /* replay state from the log — Postgres is the truth */
  const replayed = useMemo(() => {
    if (!gameModule?.game || !match) return null;
    try {
      let config = match.config ?? {};
      /* codebreaker friend matches may have been created without
         secrets in config; derive both from the match seed so the
         replay works (both clients derive the same pair) instead of
         erroring. */
      if (match.game_id === 'codebreaker' && !config.secretP1 && !config.secretP2) {
        config = { ...config, ...cbSecretsFromSeed(match.seed) };
      }
      return replay(gameModule.game, match.seed, config, events);
    } catch (e) {
      netError(e, 'replay');
      return null;
    }
  }, [gameModule, match, events]);

  const status = replayed ? gameModule?.game.status(replayed.state) : null;

  /* finished? show the overlay + post the result card once */
  useEffect(() => {
    if (!match || !status || !status.over) return;
    if (match.result) {
      if (!showResult) setShowResult(true);
      return;
    }
    if (finishedRef.current) return;
    finishedRef.current = true;
    void (async () => {
      const winner =
        status.winner === 'draw'
          ? 'draw'
          : status.winner === mePlayer
            ? (me as string)
            : (peerId as string);
      const { error } = await supabase.rpc('record_result', {
        p_match: match.id,
        p_winner: winner,
        p_scores: status.scores ?? [0, 0],
        p_duration_ms: 0,
      });
      if (error) {
        netError(error, 'record result');
        return;
      }
      await supabase.rpc('yn_result_card', { p_match: match.id });
      void qc.invalidateQueries({ queryKey: ['match', match.id] });
      if (status.winner === mePlayer) {
        sfx('win');
        buzz([30, 60, 30]);
        setSessionScore(([a, b]) => [a + 1, b]);
      } else if (status.winner === 'draw') {
        sfx('tap');
      } else {
        sfx('lose');
        buzz(80);
        setSessionScore(([a, b]) => [a, b + 1]);
      }
      setShowResult(true);
    })();
  }, [match, status, mePlayer, me, peerId, qc, showResult]);

  const secondsLeft = useMemo(() => {
    if (!match?.turn_deadline || match.status !== 'playing') return null;
    const left = (Date.parse(match.turn_deadline) - now) / 1000;
    return Math.max(0, Math.min(TURN_SECONDS, left));
  }, [match, now]);

  const myTurnNow =
    !!match &&
    match.status === 'playing' &&
    match.turn !== null &&
    ((match.turn === 0 && match.host_id === me) ||
      (match.turn === 1 && match.guest_id === me));

  /* submit a move: apply locally, submit, broadcast */
  const submit = useCallback(
    async (action: unknown) => {
      if (!match || !gameModule?.game || !replayed || !mePlayer) return;
      const by = mePlayer;
      let next;
      try {
        next = gameModule.game.apply(replayed.state, action, by);
      } catch (e) {
        netError(e, 'apply');
        return;
      }
      const after = gameModule.game.status(next);
      const seq = (events.at(-1)?.seq ?? 0) + 1;
      const nextTurnNum = gameModule.game.turnOf(next) === 'p1' ? 0 : 1;
      const { error } = await supabase.rpc('submit_move', {
        p_match: match.id,
        p_seq: seq,
        p_kind: 'move',
        p_data: { by, action },
        p_next_turn: after.over ? (match.turn ?? 0) : nextTurnNum,
      });
      if (error) {
        netError(error, 'submit move');
        return;
      }
      void ch?.send({
        type: 'broadcast',
        event: 'move',
        payload: { seq },
      });
      void qc.invalidateQueries({ queryKey: ['events', match.id] });
    },
    [match, gameModule, replayed, mePlayer, events, qc, ch]
  );

  const resign = async () => {
    if (!match) return;
    setMenuOpen(false);
    const { error } = await supabase.rpc('resign', { p_match: match.id });
    if (error) {
      netError(error, 'resign');
      return;
    }
    ch?.send({ type: 'broadcast', event: 'resign', payload: {} });
    void qc.invalidateQueries({ queryKey: ['match', match.id] });
    sfx('lose');
    buzz(90);
    setShowResult(true);
  };

  if (matchQ.isLoading || eventsQ.isLoading) {
    return (
      <div className="page-load">
        <Spinner size={28} />
      </div>
    );
  }

  if (!match || !game || !mePlayer) {
    return (
      <EmptyState
        icon="play"
        title="Match missing."
        action="Back"
        onAction={() => go('/')}
      />
    );
  }

  if (match.status === 'waiting' && match.guest_id === me) {
    return (
      <section className="m-invite" data-skin-game={match.game_id}>
        <h1 className="m-invite-h">{game.meta.title}</h1>
        <p className="m-invite-p">{peerQ.data?.display_name ?? 'Someone'} wants to play.</p>
        <div className="m-invite-act">
          <Button
            variant="primary"
            block
            onClick={async () => {
              const { error } = await supabase.rpc('respond_invite', {
                p_match: match.id,
                p_accept: true,
              });
              if (error) {
                netError(error, 'accept');
                return;
              }
              void qc.invalidateQueries({ queryKey: ['match', match.id] });
              sfx('tap');
            }}
          >
            Y
          </Button>
          <Button
            block
            onClick={async () => {
              const { error } = await supabase.rpc('respond_invite', {
                p_match: match.id,
                p_accept: false,
              });
              if (error) {
                netError(error, 'decline');
                return;
              }
              go('/');
            }}
          >
            N
          </Button>
        </div>
      </section>
    );
  }

  if (match.status === 'abandoned') {
    return (
      <EmptyState
        icon="x"
        title="Declined."
        action="Back"
        onAction={() => go('/')}
      />
    );
  }

  const Board = gameModule?.Board;
  const lastMove = events.at(-1)?.kind === 'move'
    ? (events.at(-1)?.data.action ?? null)
    : null;

  const peer = peerQ.data;

  return (
    <section className="match">
      <header className="m-head">
        <button
          type="button"
          className="m-back"
          onClick={() => go('/')}
          aria-label="Back"
        >
          ←
        </button>
        <div className="m-who">
          <span className="m-who-name">{peer?.display_name ?? 'Opponent'}</span>
          <span className="m-who-game">
            {game.meta.title} · {match.mode === 'friend' ? 'friend' : 'random'}
          </span>
        </div>
        <button
          type="button"
          className="m-menu"
          onClick={() => setMenuOpen((v) => !v)}
          aria-label="Match menu"
          aria-expanded={menuOpen}
        >
          ⋮
        </button>
      </header>

      {menuOpen && (
        <div className="m-menu-pop" role="menu">
          <button type="button" role="menuitem" onClick={resign}>
            Resign
          </button>
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              setMenuOpen(false);
              pushToast('Sound lives in You → Settings.');
            }}
          >
            Sound
          </button>
        </div>
      )}

      <div className="m-board">
        {isRace && match.status === 'playing' ? (
          raceMod && startRaceAt ? (
            <raceMod.default
              seed={match.seed}
              startAt={startRaceAt}
              onFinish={onRaceFinish}
            />
          ) : (
            <div className="m-wait">
              <Spinner size={24} />
              <p>Syncing clocks…</p>
            </div>
          )
        ) : match.status === 'playing' && Board && replayed ? (
          match.game_id === 'codebreaker' ? (
            <CbBoard
              state={replayed.state as CbState}
              myTurn={myTurnNow}
              me={mePlayer ?? 'p1'}
              onMove={(a) => void submit(a)}
              lastAction={lastMove as Guess | null}
              phase="guess"
              mySecret={
                mePlayer === 'p1'
                  ? ((match.config ?? {}).secretP1 as Code | undefined) ??
                    cbSecretsFromSeed(match.seed).secretP1
                  : ((match.config ?? {}).secretP2 as Code | undefined) ??
                    cbSecretsFromSeed(match.seed).secretP2
              }
              onSecret={() => {
                /* the match flow uses seed-derived secrets; no local set */
              }}
              opponentCommit={null}
            />
          ) : (
            <Board
              state={replayed.state}
              myTurn={myTurnNow}
              me={mePlayer}
              onMove={(a) => void submit(a)}
              lastAction={lastMove}
            />
          )
        ) : match.status === 'finished' ? (
          <div className="m-done" />
        ) : (
          <div className="m-wait">
            <Spinner size={24} />
            <p>Waiting for the other side.</p>
          </div>
        )}
      </div>

      <footer className="m-foot">
        <span className="m-status">
          {isRace
            ? raceResult || match.result
              ? 'Done.'
              : raceDone
                ? 'Waiting for their run…'
                : 'Get ready'
            : match.status === 'finished'
              ? 'Done.'
              : myTurnNow
                ? 'Your turn'
                : 'Their turn'}
          {secondsLeft !== null && match.status === 'playing' ? (
            <TimerRing seconds={secondsLeft} total={TURN_SECONDS} size={30} />
          ) : null}
          {profile ? (
            <span className="m-session num">
              tonight {sessionScore[0]}–{sessionScore[1]}
            </span>
          ) : null}
        </span>
        <button
          type="button"
          className="m-chat-pill"
          onClick={() => setDockOpen(true)}
        >
          Chat
        </button>
      </footer>

      {dockOpen && <GameChatDock onClose={() => setDockOpen(false)} />}

      {(isRace ? raceResult || match.result : showResult && match.result) && (
        <ResultOverlay
          result={(isRace ? raceResult ?? match.result : match.result)!}
          mePlayer={mePlayer}
          meId={me ?? ''}
          gameTitle={game.meta.title}
          peerName={peer?.display_name ?? 'Opponent'}
          isFriend={match.mode === 'friend'}
          sessionScore={sessionScore}
          onRematch={async () => {
            if (match.mode !== 'friend') return;
            const { data, error } = await supabase.rpc('create_match', {
              p_game: match.game_id,
              p_mode: 'friend',
              p_guest: peerId,
            });
            if (error || !data) {
              netError(error, 'rematch');
              return;
            }
            go(`/match/${data as string}`);
          }}
          onDone={() => go('/')}
        />
      )}
    </section>
  );
}

/* load a game module on demand — the registry pattern (§9.5) */
import type { TurnGame } from '../../games/core/types';
import type { TttState, Move as TttMove } from '../../games/tic-tac-toe/core';
import { ttt } from '../../games/tic-tac-toe/core';
import type { FirState, Drop } from '../../games/four-in-a-row/core';
import { fir } from '../../games/four-in-a-row/core';
import type { DabState, Edge } from '../../games/dots-and-boxes/core';
import { dab } from '../../games/dots-and-boxes/core';
import type { CbState, Guess, Code } from '../../games/codebreaker/core';
import { cb } from '../../games/codebreaker/core';
import { CbBoard } from '../../games/codebreaker/ui';
import type { RevState, RevMove } from '../../games/reversi/core';
import { reversi } from '../../games/reversi/core';
import { draw as drawGame, type DrawState, type DrawAction } from '../../games/draw-guess/core';
import { makeRng } from '../../games/core/rng';

interface LoadedGame {
  Board: React.ComponentType<{
    state: unknown;
    myTurn: boolean;
    me: 'p1' | 'p2';
    onMove: (a: never) => void;
    lastAction?: unknown;
  }>;
  game: TurnGame<unknown, unknown>;
}

function useGameModule(gameId: string | null): LoadedGame | null {
  const [mod, setMod] = useState<LoadedGame | null>(null);
  useEffect(() => {
    let alive = true;
    setMod(null);
    if (!gameId) return;
    void (async () => {
      let m: { default: unknown } | null = null;
      let game: TurnGame<unknown, unknown> | null = null;
      if (gameId === 'tic-tac-toe') {
        const u = await import('../../games/tic-tac-toe/ui');
        m = u;
        game = ttt as unknown as TurnGame<TttState, TttMove> as never;
      } else if (gameId === 'four-in-a-row') {
        const u = await import('../../games/four-in-a-row/ui');
        m = u;
        game = fir as unknown as TurnGame<FirState, Drop> as never;
      } else if (gameId === 'dots-and-boxes') {
        const u = await import('../../games/dots-and-boxes/ui');
        m = u;
        game = dab as unknown as TurnGame<DabState, Edge> as never;
      } else if (gameId === 'codebreaker') {
        const u = await import('../../games/codebreaker/ui');
        m = u;
        game = cb as unknown as TurnGame<CbState, Guess> as never;
      } else if (gameId === 'reversi') {
        const u = await import('../../games/reversi/ui');
        m = u;
        game = reversi as unknown as TurnGame<RevState, RevMove> as never;
      } else if (gameId === 'draw-guess') {
        const u = await import('../../games/draw-guess/ui');
        m = u;
        game = drawGame as unknown as TurnGame<DrawState, DrawAction> as never;
      }
      if (alive && m && game) {
        setMod({ Board: m.default as LoadedGame['Board'], game });
      }
    })();
    return () => {
      alive = false;
    };
  }, [gameId]);
  return mod;
}

/* deterministic codebreaker secret pair for matches created without
   secrets in config — both clients derive the same pair from the match
   seed, so the replay is identical on both sides. */
function cbSecretsFromSeed(seed: number): { secretP1: Code; secretP2: Code } {
  const pick = (salt: number): Code => {
    const rng = makeRng((seed ^ salt) >>> 0);
    const pool = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9];
    const out: number[] = [];
    while (out.length < 4) {
      const i = rng.int(pool.length);
      out.push(pool.splice(i, 1)[0]!);
    }
    return out as Code;
  };
  return { secretP1: pick(0x1a2b), secretP2: pick(0x3c4d) };
}

