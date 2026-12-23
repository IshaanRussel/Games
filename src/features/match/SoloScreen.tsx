/* SoloScreen — /solo/:gameId. Turn games vs the bot (§12.2: counts for
   the calendar only, never head-to-head). Local play; every finished
   game calls record_solo which bumps daily_activity. */

import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { supabase } from '../../lib/supabase';

import { netError } from '../../lib/net';
import { findGame } from '../../games/core/registry';
import { applySkin } from '../../games/core/skins';
import { makeRng } from '../../games/core/rng';
import { useSessionStore } from '../auth/useSessionStore';
import { Button } from '../../ui/Button';
import { EmptyState } from '../../ui/EmptyState';
import { Segmented } from '../../ui/Segmented';
import { play as sfx, buzz } from '../../lib/sound';
import './Solo.css';
import { acquireWake, releaseWake } from '../../lib/wake';
import { useRaceGameModule, useStartAt, reportRun } from '../../games/core/RaceRun';
import { RACE_CAP_MS } from '../../games/core/race';
import { now as syncedNow } from '../../lib/clocksync';
import { GameChatDock } from '../chat/GameChatDock';
export function SoloScreen() {
  const { gameId } = useParams();
  const go = useNavigate();
  const profile = useSessionStore((s) => s.profile);
  const game = findGame(gameId ?? '');
  const [session, setSession] = useState<[number, number]>([0, 0]);
  const [seed, setSeed] = useState(() => Math.floor(Math.random() * 2 ** 30));
  const engine = useGameEngine(gameId ?? null);
  const [state, setState] = useState<unknown | null>(null);
  const [dockOpen, setDockOpen] = useState(false);
  /* which game the current `state` belongs to — guards the render
     against the stale-state race when the route's gameId changes but
     the effect hasn't re-initialised yet (SPA navigation between
     /solo pages) */
  const stateTag = useRef<string>('');
  const recorded = useRef(false);
  const [showWord, setShowWord] = useState<string | null>(null);

  useEffect(() => {
    applySkin(game?.meta.skinId ?? null);
    return () => applySkin(null);
  }, [game]);

  /* ── codebreaker solo: a real SET phase. The player commits their own
     secret first; the bot's secret is drawn from the seed. Until the
     player commits, the board runs in 'set' mode with a placeholder
     state (empty log). */
  const [cbSecret, setCbSecret] = useState<Code | null>(null);
  const cbBotSecret = useMemo<Code>(() => {
    if (gameId !== 'codebreaker') return [0, 1, 2, 3];
    const rng = makeRng(seed ^ 0x5eed);
    const pool = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9];
    const out: number[] = [];
    while (out.length < 4) {
      const i = rng.int(pool.length);
      out.push(pool.splice(i, 1)[0]!);
    }
    return out as Code;
  }, [gameId, seed]);
  const onCbSecret = (code: Code) => {
    setCbSecret(code);
  };

  useEffect(() => {
    if (gameId === 'codebreaker') setCbSecret(null);
  }, [gameId, seed]);

  /* ── difficulty (solo): supported by tic-tac-toe (bot strength),
     sliding-puzzle (board size), reversi (bot strength) and
     four-in-a-row (bot strength). Persisted per game. ── */
  type Diff = 'easy' | 'normal' | 'hard';
  const DIFF_GAMES: ['tic-tac-toe', 'sliding-puzzle', 'reversi', 'four-in-a-row'] = [
    'tic-tac-toe',
    'sliding-puzzle',
    'reversi',
    'four-in-a-row',
  ];
  const supportsDiff = DIFF_GAMES.includes(
    gameId as 'tic-tac-toe' | 'sliding-puzzle' | 'reversi' | 'four-in-a-row'
  );
  const [diff, setDiff] = useState<Diff>('normal');
  useEffect(() => {
    try {
      const saved = localStorage.getItem(`yn.diff.${gameId}`) as Diff | null;
      if (saved === 'easy' || saved === 'normal' || saved === 'hard') {
        setDiff(saved);
      } else {
        setDiff('normal');
      }
    } catch {
      setDiff('normal');
    }
  }, [gameId]);
  const changeDiff = (d: Diff) => {
    setDiff(d);
    try {
      localStorage.setItem(`yn.diff.${gameId}`, d);
    } catch {
      /* private mode */
    }
  };

  /* wake lock while a run is live (§13) */
  useEffect(() => {
    void acquireWake();
    return () => void releaseWake();
  }, []);

  /* ── race branch (§9.3): solo run, no opponent, counts for the
     calendar via record_solo. The module handles its own input/render;
     this screen supplies seed + startAt + reporting. ── */
  const isRace = game?.meta.archetype === 'race';
  const raceMod = useRaceGameModule(isRace ? game.meta.id : null);
  const raceStartAt = useStartAt(isRace ? 'solo' : 'host');
  const [raceOut, setRaceOut] = useState<{
    score: number;
    durationMs: number;
  } | null>(null);
  const raceDone = useRef(false);
  /* corner countdown for race runs: the 60 s cap, mirrored from the
     shared start instant. Freezes on the last tick once the run ends. */
  const [raceLeft, setRaceLeft] = useState<number | null>(null);
  useEffect(() => {
    if (!isRace || !raceStartAt) {
      setRaceLeft(null);
      return;
    }
    if (raceOut) {
      /* freeze on the exact final reading (cap minus the run length) */
      setRaceLeft(Math.max(0, RACE_CAP_MS - raceOut.durationMs));
      return;
    }
    const cap = RACE_CAP_MS;
    const iv = setInterval(() => {
      const left = cap - (syncedNow() - raceStartAt);
      setRaceLeft(Math.max(0, Math.min(cap, left)));
    }, 250);
    return () => clearInterval(iv);
  }, [isRace, raceStartAt, raceOut]);
  const onRaceFinish = (score: number, ticks: number, durationMs: number) => {
    if (raceDone.current) return;
    raceDone.current = true;
    setRaceOut({ score, durationMs });
    void reportRun('solo', null, game!.meta.id, score, ticks, durationMs);
    setSession(([a, b]) => [a + 1, b]); // solo runs are wins by default
    sfx('win');
    buzz([30, 60, 30]);
  };

  useEffect(() => {
    if (!engine || engine.id !== gameId) return; // engine must match the route
    // codebreaker needs two secrets: the player's own (from the SET
    // phase) and the bot's (seeded, reproducible). While the player
    // hasn't committed yet, a placeholder state keeps the board alive.
    const config: Record<string, unknown> =
      gameId === 'codebreaker'
        ? { secretP1: cbSecret ?? [0, 1, 2, 3], secretP2: cbBotSecret }
        : {};
    setState(engine.game.init(seed, config));
    stateTag.current = gameId ?? '';
    recorded.current = false;
    setShowWord(null);
  }, [engine, seed, gameId, cbSecret, cbBotSecret]);

  const status = useMemo(
    () =>
      state && engine && stateTag.current === gameId
        ? engine.game.status(state)
        : null,
    [state, engine, gameId]
  );

  /* finish: record solo, play sfx, offer another round */
  useEffect(() => {
    if (!status?.over || recorded.current) return;
    recorded.current = true;
    void (async () => {
      const { error } = await supabase.rpc('record_solo', {
        p_game: gameId,
        p_score: status.scores ? status.scores[0] : 0,
        p_duration_ms: 0,
      });
      if (error) netError(error, 'record solo');
    })();
    const word =
      status.winner === 'p1'
        ? 'You win'
        : status.winner === 'draw'
          ? 'Draw'
          : 'Bot wins';
    setShowWord(word);
    if (status.winner === 'p1') {
      sfx('win');
      buzz([30, 60, 30]);
      setSession(([a, b]) => [a + 1, b]);
    } else if (status.winner === 'draw') {
      sfx('tap');
    } else {
      sfx('lose');
      buzz(90);
      setSession(([a, b]) => [a, b + 1]);
    }
  }, [status, gameId]);

  /* did the run end by the 60 s cap rather than a miss? (±0.5 s for
     tick rounding) — the result card says so and shows the time */
  const timeUp = !!raceOut && raceOut.durationMs >= RACE_CAP_MS - 500;
  const runSecs = raceOut ? (raceOut.durationMs / 1000).toFixed(1) : '';

  if (!game || (!engine && !isRace)) {
    return (
      <EmptyState
        icon="play"
        title="No such game."
        action="Back"
        onAction={() => go('/')}
      />
    );
  }

  const myTurnNow =
    state && engine && stateTag.current === gameId
      ? engine.game.turnOf(state) === 'p1'
      : false;

  const onMove = (action: unknown) => {
    if (!state || !engine || stateTag.current !== gameId) return;
    let next;
    try {
      next = engine.game.apply(state, action, 'p1');
    } catch (e) {
      netError(e, 'apply');
      return;
    }
    setState(next);
    sfx('place');
    buzz(12);
    // bot replies if the game continues and it is bot's turn
    const after = engine.game.status(next);
    if (!after.over && engine.game.turnOf(next) === 'p2') {
      // small delay so the move lands visibly first; codebreaker gets a
      // longer beat so the player can actually read their feedback
      const delay = gameId === 'codebreaker' ? 1400 : 460;
      setTimeout(() => {
        setState((cur: unknown) => {
          if (!cur || engine.game.turnOf(cur) !== 'p2') return cur;
          /* difficulty for tic-tac-toe: the bot blunders sometimes on
             easy/normal (random legal move); hard is the unbeatable
             minimax. */
          let botAction: unknown = null;
          if (gameId === 'tic-tac-toe' && diff !== 'hard') {
            const roll = Math.random();
            if (roll < (diff === 'easy' ? 0.65 : 0.3)) {
              const cells = emptyCells((cur as TttState).board);
              if (cells.length > 0) {
                botAction = { cell: cells[Math.floor(Math.random() * cells.length)]! };
              }
            }
          }
          if (gameId === 'reversi' && diff !== 'normal') {
            /* easy = random legal, hard = 2-ply minimax */
            const rng = () => makeRng(seed + 17)();
            botAction =
              diff === 'easy'
                ? reversiBotEasy(cur as RevState, 'p2', rng)
                : reversiBotHard(cur as RevState, 'p2', rng);
          }
          if (gameId === 'four-in-a-row' && diff !== 'hard') {
            /* easy = drifts, normal = win/block only; hard = the
               depth-4 firBot below */
            const rng = () => makeRng(seed + 17)();
            botAction =
              diff === 'easy'
                ? firBotEasy.decide(cur as FirState, 'p2', rng)
                : firBotNormal.decide(cur as FirState, 'p2', rng);
          }
          if (!botAction) {
            botAction = engine.bot.decide(
              cur,
              'p2',
              () => makeRng(seed + 17)()
            );
          }
          try {
            return engine.game.apply(cur, botAction, 'p2');
          } catch {
            return cur;
          }
        });
        sfx('place');
      }, delay);
    }
  };

  const Board = engine?.Board;

  return (
    <section className="solo">
      <header className="solo-head">
        <button
          type="button"
          className="hub-back"
          onClick={() => go(`/play/${game.meta.id}`)}
          aria-label="Back"
        >
          ←
        </button>
        <h1 className="solo-title">
          {game.meta.title} <span className="solo-vs">vs Bot</span>
        </h1>
        {/* the 60 s cap, always visible in the corner while a race run
            is live — and frozen on the result card once it ends */}
        {isRace ? (
          <span className="solo-timer num" aria-live="off">
            {(() => {
              const sec = Math.ceil((raceLeft ?? RACE_CAP_MS) / 1000);
              return `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`;
            })()}
          </span>
        ) : null}
      </header>

      {supportsDiff ? (
        <div className="solo-diff">
          <Segmented
            ariaLabel="Difficulty"
            options={[
              { value: 'easy' as const, label: 'Easy' },
              { value: 'normal' as const, label: 'Normal' },
              { value: 'hard' as const, label: 'Hard' },
            ]}
            value={diff}
            onChange={changeDiff}
          />
          <p className="solo-diff-note">
            {gameId === 'tic-tac-toe'
              ? 'Easy lets the bot slip. Hard never loses.'
              : gameId === 'reversi'
                ? 'Easy plays at random. Hard looks two moves ahead.'
                : gameId === 'four-in-a-row'
                  ? 'Easy drifts. Normal wins and blocks. Hard looks four moves deep.'
                  : 'Easy 3×3 · Normal 4×4 · Hard 5×5. Switching restarts the board.'}
          </p>
        </div>
      ) : null}

      <div className="solo-board">
        {isRace ? (
          raceMod && raceStartAt ? (
            <raceMod.default
              key={seed}
              seed={seed}
              startAt={raceStartAt}
              difficulty={diff}
              onFinish={onRaceFinish}
            />
          ) : (
            <p className="solo-wait">Warming up…</p>
          )
        ) : state && Board && stateTag.current === gameId ? (
          gameId === 'codebreaker' ? (
            <CbBoard
              state={state as CbState}
              myTurn={!!cbSecret && myTurnNow}
              me="p1"
              onMove={onMove as (g: Guess) => void}
              lastAction={null}
              phase={cbSecret ? 'guess' : 'set'}
              mySecret={cbSecret}
              onSecret={onCbSecret}
              opponentCommit={null}
            />
          ) : (
            <Board
              state={state}
              myTurn={myTurnNow}
              me="p1"
              onMove={onMove}
              lastAction={null}
            />
          )
        ) : null}
      </div>

      <footer className="solo-foot">
        <span className="solo-status">
          {isRace
            ? raceOut
              ? timeUp
                ? `Time up · ${runSecs}s`
                : `Run over · ${runSecs}s`
              : 'Run solo'
            : status?.over
              ? 'Done.'
              : myTurnNow
                ? 'Your turn'
                : 'Bot thinking…'}
        </span>
        {profile ? (
          <span className="solo-session num">
            tonight {session[0]}–{session[1]}
          </span>
        ) : null}
        <button
          type="button"
          className="m-chat-pill"
          onClick={() => setDockOpen(true)}
        >
          Chat
        </button>
      </footer>

      {dockOpen && <GameChatDock onClose={() => setDockOpen(false)} />}

      {(isRace ? raceOut : showWord) && (
        <div className="solo-result" role="alertdialog" aria-label="Result">
          <h2 className="solo-word">
            {isRace ? (timeUp ? 'Time up' : 'Run over') : showWord}
          </h2>
          {isRace && raceOut ? (
            <p className="solo-score num">
              {raceOut.score} pts · {runSecs}s
            </p>
          ) : null}
          {status?.scores ? (
            <p className="solo-score num">
              {status.scores[0]} — {status.scores[1]}
            </p>
          ) : null}
          <div className="solo-act">
            <Button
              variant="primary"
              onClick={() => {
                raceDone.current = false;
                setRaceOut(null);
                setShowWord(null);
                setSeed(Math.floor(Math.random() * 2 ** 30));
              }}
            >
              Again
            </Button>
            <Button onClick={() => go(`/play/${game.meta.id}`)}>Done</Button>
          </div>
        </div>
      )}
    </section>
  );
}

/* engine loader — mirrors MatchScreen but local-first */
import { ttt } from '../../games/tic-tac-toe/core';
import { tttBot } from '../../games/tic-tac-toe/bot';
import { fir, type FirState, type Drop } from '../../games/four-in-a-row/core';
import { firBot, firBotEasy, firBotNormal } from '../../games/four-in-a-row/bot';
import { dab } from '../../games/dots-and-boxes/core';
import { dabBot } from '../../games/dots-and-boxes/bot';
import { cb, type Code, type CbState, type Guess } from '../../games/codebreaker/core';
import { cbBot } from '../../games/codebreaker/bot';
import { CbBoard } from '../../games/codebreaker/ui';
import { reversi, type RevState, type RevMove } from '../../games/reversi/core';
import { reversiBot, reversiBotEasy, reversiBotHard } from '../../games/reversi/bot';
import { emptyCells, type TttState } from '../../games/tic-tac-toe/core';

interface Engine {
  id: string; // the gameId this engine was loaded FOR — guards
  // against the stale-engine race when the route's gameId changes
  // before the new engine has loaded
  Board: React.ComponentType<{
    state: unknown;
    myTurn: boolean;
    me: 'p1' | 'p2';
    onMove: (a: never) => void;
    lastAction?: unknown;
  }>;
  game: {
    init(seed: number, config: Record<string, unknown>): unknown;
    turnOf(s: unknown): 'p1' | 'p2';
    apply(s: unknown, a: unknown, by: 'p1' | 'p2'): unknown;
    status(s: unknown): {
      over: boolean;
      winner?: 'p1' | 'p2' | 'draw';
      scores?: [number, number];
    };
  };
  bot: { decide(s: unknown, me: 'p1' | 'p2', rng: () => number): unknown };
}

function useGameEngine(gameId: string | null): Engine | null {
  const [engine, setEngine] = useState<Engine | null>(null);
  useEffect(() => {
    let alive = true;
    setEngine(null);
    if (!gameId) return;
    void (async () => {
      const map: Record<string, () => Promise<{ default: unknown }>> = {
        'tic-tac-toe': () => import('../../games/tic-tac-toe/ui'),
        'four-in-a-row': () => import('../../games/four-in-a-row/ui'),
        'dots-and-boxes': () => import('../../games/dots-and-boxes/ui'),
        codebreaker: () => import('../../games/codebreaker/ui'),
        reversi: () => import('../../games/reversi/ui'),
      };
      const loader = map[gameId];
      if (!loader) return;
      const mod = await loader();
      const game =
        gameId === 'tic-tac-toe' ? ttt
        : gameId === 'four-in-a-row' ? fir
        : gameId === 'dots-and-boxes' ? dab
        : gameId === 'reversi' ? reversi
        : cb;
      const bot =
        gameId === 'tic-tac-toe' ? tttBot
        : gameId === 'four-in-a-row' ? firBot
        : gameId === 'dots-and-boxes' ? dabBot
        : gameId === 'reversi' ? reversiBot
        : cbBot;
      if (alive) {
        setEngine({
          id: gameId,
          Board: mod.default as Engine['Board'],
          game: game as unknown as Engine['game'],
          bot: bot as unknown as Engine['bot'],
        });
      }
    })();
    return () => {
      alive = false;
    };
  }, [gameId]);
  return engine;
}
