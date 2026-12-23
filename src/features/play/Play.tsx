import { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useSessionStore } from '../auth/useSessionStore';
import { GAMES, findGame } from '../../games/core/registry';
import { applySkin } from '../../games/core/skins';
import { supabase } from '../../lib/supabase';
import { myId } from '../../lib/session';
import { qk } from '../../lib/queries';
import { netError } from '../../lib/net';
import { Button } from '../../ui/Button';
import { EmptyState } from '../../ui/EmptyState';
import { Flame } from '../../ui/icons/Icon';
import { GameIcon } from '../../ui/icons/GameIcon';
import { GameCard } from '../../ui/GameCard';
import './Play.css';

/* No text glyphs on the game cards — each game gets a hand-drawn
   GameIcon emblem (custom SVG, no emoji, no font characters). */

/* Play (/) — the arcade entry: waiting-on-you card + your-turn row +
   the game grid, each card a mini-window into its own world (§12.1). */
export function Play() {
  const profile = useSessionStore((s) => s.profile);
  const go = useNavigate();
  const me = myId();

  const waiting = useQuery({
    queryKey: ['play-waiting'],
    enabled: !!me,
    queryFn: async () => {
      const { data, error } = await supabase
        .from('matches')
        .select('id, game_id, status, turn, host_id, guest_id')
        .or(`host_id.eq.${me},guest_id.eq.${me}`)
        .in('status', ['waiting', 'playing'])
        .order('created_at', { ascending: false })
        .limit(10);
      if (error) {
        netError(error, 'load matches');
        return [];
      }
      return (data ?? []) as {
        id: string;
        game_id: string;
        status: string;
        turn: number | null;
        host_id: string | null;
        guest_id: string | null;
      }[];
    },
    refetchInterval: 15_000,
  });

  const rows = waiting.data ?? [];
  const invites = rows.filter((m) => m.status === 'waiting' && m.guest_id === me);
  const myMove = rows.filter(
    (m) =>
      m.status === 'playing' &&
      m.turn !== null &&
      ((m.turn === 0 && m.host_id === me) || (m.turn === 1 && m.guest_id === me))
  );

  return (
    <section className="play">
      <h1 className="page-title">
        {profile ? `Evening, ${profile.display_name}.` : 'Evening.'}
      </h1>

      {invites.length > 0 && (
        <div className="play-continue" role="region" aria-label="Waiting on you">
          {invites.slice(0, 1).map((m) => (
            <Link key={m.id} to={`/match/${m.id}`} className="play-cont-link">
              <span className="num">1 invite waiting</span>
              <span className="play-cont-game">
                {findGame(m.game_id)?.meta.title ?? m.game_id}
              </span>
              <span aria-hidden="true">→</span>
            </Link>
          ))}
        </div>
      )}

      {myMove.length > 0 && (
        <div className="play-turn" role="region" aria-label="Your turn">
          <p className="play-turn-h">
            <Flame tier={1} size={14} /> Your turn in {myMove.length}
            {myMove.length === 1 ? ' match' : ' matches'}
          </p>
          <ul className="play-turn-list">
            {myMove.slice(0, 3).map((m) => (
              <li key={m.id}>
                <Link to={`/match/${m.id}`}>
                  {findGame(m.game_id)?.meta.title ?? m.game_id} →
                </Link>
              </li>
            ))}
          </ul>
        </div>
      )}

      {rows.length === 0 && (
        <p className="page-sub">Pick a game. Four worlds, one thumb.</p>
      )}

      <div className="play-grid">
        {GAMES.map((g) => (
          <div key={g.meta.id} className="play-card-link">
            <GameCard
              title={g.meta.title}
              blurb={g.meta.blurb}
              icon={<GameIcon id={g.meta.id} size={34} />}
              skinId={g.meta.skinId}
              onOpen={() => go(`/play/${g.meta.id}`)}
            />
          </div>
        ))}
      </div>
    </section>
  );
}

/* Game hub (/play/:gameId) — full skin, stacked buttons (§12.2). */
export function GameHub() {
  const { gameId } = useParams();
  const go = useNavigate();
  const me = myId();
  const game = findGame(gameId ?? '');
  const [picker, setPicker] = useState(false);

  useEffect(() => {
    applySkin(game?.meta.skinId ?? null);
    return () => applySkin(null);
  }, [game]);

  if (!game) {
    return (
      <EmptyState
        icon="play"
        title="No such game."
        action="Back"
        onAction={() => go('/')}
      />
    );
  }

  return (
    <section className="hub">
      <header className="hub-head">
        <button
          type="button"
          className="hub-back"
          onClick={() => go('/')}
          aria-label="Back"
        >
          ←
        </button>
        <h1 className="hub-title">{game.meta.title}</h1>
      </header>
      <p className="hub-blurb">{game.meta.blurb}</p>

      <div className="hub-act">
        {game.meta.supportsSolo ? (
          <Button variant="primary" block onClick={() => go(`/solo/${game.meta.id}`)}>
            Play solo
          </Button>
        ) : (
          <p className="hub-no-random">Two players only for this one.</p>
        )}
        <Button block onClick={() => setPicker(true)}>
          Play with a friend
        </Button>
        {game.meta.supportsRandom ? (
          <Button block onClick={() => go(`/play/${game.meta.id}/random`)}>
            Play random
          </Button>
        ) : (
          <p className="hub-no-random">Random matchmaking off for this one.</p>
        )}
      </div>

      <details className="hub-rules">
        <summary>How to play</summary>
        <ul>
          {game.meta.rules.map((r) => (
            <li key={r}>{r}</li>
          ))}
        </ul>
      </details>

      {picker && (
        <FriendPicker
          onPick={(id) => {
            setPicker(false);
            void createFriendMatch(game.meta.id, id, go);
          }}
          onClose={() => setPicker(false)}
        />
      )}
      {void me}
    </section>
  );
}

async function createFriendMatch(
  gameId: string,
  guestId: string,
  go: ReturnType<typeof useNavigate>
) {
  const { data, error } = await supabase.rpc('create_match', {
    p_game: gameId,
    p_mode: 'friend',
    p_guest: guestId,
  });
  if (error) {
    netError(error, 'create match');
    return;
  }
  go(`/match/${data as string}`);
}

/* Friend picker sheet (§12.2). */
function FriendPicker({
  onPick,
  onClose,
}: {
  onPick: (friendId: string) => void;
  onClose: () => void;
}) {
  const me = myId();
  const friends = useQuery({
    queryKey: qk.friends(),
    enabled: !!me,
    queryFn: async () => {
      const { data, error } = await supabase.rpc('my_friends');
      if (error) return [];
      return (data ?? []) as {
        id: string;
        display_name: string;
        username: string;
      }[];
    },
  });
  return (
    <div className="picker-mask" onClick={onClose}>
      <div
        className="picker"
        role="dialog"
        aria-label="Pick a friend"
        onClick={(e) => e.stopPropagation()}
      >
        <h2 className="picker-h">Play who?</h2>
        {(friends.data ?? []).length === 0 ? (
          <p className="picker-none">No friends yet. Add one first.</p>
        ) : (
          <ul className="picker-list">
            {(friends.data ?? []).map((f) => (
              <li key={f.id}>
                <button type="button" onClick={() => onPick(f.id)}>
                  {f.display_name} <span className="num">@{f.username}</span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
