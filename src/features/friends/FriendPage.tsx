import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useNavigate, useParams } from 'react-router-dom';
import { supabase } from '../../lib/supabase';
import { qk } from '../../lib/queries';
import { netError } from '../../lib/net';
import { isOnline } from '../../lib/presence';
import { myId } from '../../lib/session';
import { Avatar } from '../../ui/Avatar';
import { Button } from '../../ui/Button';
import { Card } from '../../ui/Card';
import { EmptyState } from '../../ui/EmptyState';
import { StreakBadge } from '../../ui/GameCard';
import { pushToast } from '../../ui/Toast';
import { Dialog } from '../../ui/Dialog';
import { weeklyStreak } from './Friends';
import './Friends.css';
import './FriendPage.css';

interface H2HRow {
  game_id: string;
  a_wins: number;
  b_wins: number;
  draws: number;
}

interface RecentMatch {
  id: string;
  game_id: string;
  ended_at: string;
  result: { winner: string | null };
}

const GAME_NAMES: Record<string, string> = {
  'tic-tac-toe': 'Tic Tac Toe',
  'four-in-a-row': 'Four in a Row',
  'dots-and-boxes': 'Dots & Boxes',
  codebreaker: 'Codebreaker',
  'flappy-duel': 'Flappy Duel',
  snake: 'Snake',
  '2048-race': '2048 Race',
  'reaction-duel': 'Reaction Duel',
  'sliding-puzzle': 'Sliding Puzzle',
  'space-shooter': 'Space Shooter',
};

export function FriendPage() {
  const { username } = useParams();
  const me = myId();
  const go = useNavigate();
  const [confirm, setConfirm] = useState<null | 'remove' | 'block'>(null);

  const profile = useQuery({
    queryKey: qk.profile(username ?? ''),
    enabled: !!username,
    queryFn: async () => {
      const { data, error } = await supabase
        .from('profiles')
        .select('id, username, display_name, avatar_id, avatar_color, last_seen_at')
        .ilike('username', username ?? '')
        .maybeSingle();
      if (error) {
        netError(error, 'load profile');
        return null;
      }
      return data as
        | {
            id: string;
            username: string;
            display_name: string;
            avatar_id: number;
            avatar_color: number;
            last_seen_at: string | null;
          }
        | null;
    },
  });

  const friend = profile.data;

  const h2h = useQuery({
    queryKey: qk.h2h(me ?? 'me', friend?.id ?? 'x'),
    enabled: !!me && !!friend,
    queryFn: async () => {
      const { data, error } = await supabase.rpc('head_to_head_with', {
        other: friend!.id,
      });
      if (error) {
        netError(error, 'load records');
        return [] as H2HRow[];
      }
      return (data ?? []) as H2HRow[];
    },
  });

  const recent = useQuery({
    queryKey: ['recent', friend?.id ?? 'x'],
    enabled: !!friend && !!me,
    queryFn: async () => {
      const { data, error } = await supabase
        .from('matches')
        .select('id, game_id, ended_at, result')
        .eq('status', 'finished')
        .contains('host_id', [me, friend!.id])
        .order('ended_at', { ascending: false })
        .limit(10);
      if (error) {
        netError(error, 'load recent');
        return [] as RecentMatch[];
      }
      return (data ?? []) as RecentMatch[];
    },
  });

  const streak = useMemo(() => {
    const days = (recent.data ?? [])
      .map((m) => m.ended_at?.slice(0, 10))
      .filter(Boolean) as string[];
    return weeklyStreak(days);
  }, [recent.data]);

  if (profile.isLoading) return null;
  if (!friend) {
    return (
      <EmptyState
        icon="friends"
        title="Nobody by that name."
        action="Back"
        onAction={() => go('/friends')}
      />
    );
  }

  const openDm = () => {
    const tid = `dm:${[me!, friend.id].sort().join(':')}`;
    go(`/chat/${encodeURIComponent(tid)}`);
  };

  const rows = (h2h.data ?? []).slice(0, 10);
  const myWins = rows.reduce((s, r) => s + r.a_wins, 0);
  const theirWins = rows.reduce((s, r) => s + r.b_wins, 0);

  return (
    <section className="fp">
      <header className="fp-head">
        <Avatar
          id={friend.avatar_id}
          color={friend.avatar_color}
          size={56}
          online={isOnline(friend.last_seen_at)}
          name={friend.display_name}
        />
        <div className="fp-meta">
          <h1 className="fp-name">{friend.display_name}</h1>
          <p className="fp-user num">@{friend.username}</p>
          {streak.alive && (
            <p className="fp-streak">
              <StreakBadge weeks={streak.weeks} /> {streak.note}
            </p>
          )}
        </div>
      </header>

      <div className="fp-act">
        <Button variant="primary" onClick={openDm}>
          Message
        </Button>
        <Button onClick={() => pushToast('Games arrive in Phase 2.')}>
          Challenge
        </Button>
      </div>

      <Card className="fp-card">
        <h2 className="card-h">Head to head</h2>
        {rows.length === 0 ? (
          <EmptyState icon="trophy" title="No matches yet. Settle it in Phase 2." />
        ) : (
          <table className="fp-table num">
            <thead>
              <tr>
                <th>Game</th>
                <th>You</th>
                <th>Them</th>
                <th>Draws</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.game_id}>
                  <td>{GAME_NAMES[r.game_id] ?? r.game_id}</td>
                  <td>{r.a_wins}</td>
                  <td>{r.b_wins}</td>
                  <td>{r.draws}</td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr>
                <td>Total</td>
                <td>{myWins}</td>
                <td>{theirWins}</td>
                <td>{rows.reduce((s, r) => s + r.draws, 0)}</td>
              </tr>
            </tfoot>
          </table>
        )}
      </Card>

      <Card className="fp-card">
        <h2 className="card-h">Recent matches</h2>
        {(recent.data ?? []).length === 0 ? (
          <p className="fp-none">Nothing played yet.</p>
        ) : (
          <ul className="fp-recent">
            {(recent.data ?? []).map((m) => {
              const won = m.result?.winner === me;
              const draw = m.result?.winner === null;
              return (
                <li key={m.id} className="fp-rec">
                  <span className="fp-rec-game">
                    {GAME_NAMES[m.game_id] ?? m.game_id}
                  </span>
                  <span className={won ? 'fp-w' : draw ? 'fp-d' : 'fp-l'}>
                    {won ? 'Won' : draw ? 'Drew' : 'Lost'}
                  </span>
                  <span className="fp-rec-date num">
                    {m.ended_at?.slice(0, 10) ?? ''}
                  </span>
                </li>
              );
            })}
          </ul>
        )}
      </Card>

      <div className="fp-danger">
        <Button variant="ghost" onClick={() => setConfirm('remove')}>
          Remove friend
        </Button>
        <Button variant="ghost" onClick={() => setConfirm('block')}>
          Block
        </Button>
      </div>

      <Dialog
        open={confirm !== null}
        title={confirm === 'block' ? 'Block them?' : 'Remove them?'}
        onClose={() => setConfirm(null)}
      >
        <p className="fp-q">
          {confirm === 'block'
            ? 'They go. DMs close. No notification.'
            : 'They go. DMs close.'}
        </p>
        <div className="fp-q-act">
          <Button variant="danger" onClick={async () => {
            const fn = confirm === 'block' ? 'block_user' : 'remove_friend';
            const { error } = await supabase.rpc(fn, { id: friend.id });
            setConfirm(null);
            if (error) {
              netError(error, fn);
              return;
            }
            pushToast('Done.');
            go('/friends');
          }}>
            Y
          </Button>
          <Button onClick={() => setConfirm(null)}>N</Button>
        </div>
      </Dialog>
    </section>
  );
}


export default FriendPage;
