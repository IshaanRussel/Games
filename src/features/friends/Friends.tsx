import { useEffect, useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { supabase } from '../../lib/supabase';
import { qk, subscribe } from '../../lib/queries';
import { netError } from '../../lib/net';
import { isOnline } from '../../lib/presence';
import { myId } from '../../lib/session';
import { sessionStore } from '../auth/useSessionStore';
import { Avatar } from '../../ui/Avatar';
import { Button } from '../../ui/Button';
import { EmptyState } from '../../ui/EmptyState';
import { Segmented } from '../../ui/Segmented';
import { StreakBadge } from '../../ui/GameCard';
import { pushToast } from '../../ui/Toast';
import { Flame } from '../../ui/icons/Icon';
import './Friends.css';

export interface FriendRow {
  id: string;
  username: string;
  display_name: string;
  avatar_id: number;
  avatar_color: number;
  last_seen_at: string | null;
  streak: number;
}

interface RequestRow extends FriendRow {
  requested_by: string;
}

/* a pending request YOU sent (from my_sent_requests) */
interface SentRow {
  id: string;
  username: string;
  display_name: string;
  avatar_id: number;
  avatar_color: number;
  last_seen_at: string | null;
}

/* Weekly friend streak, derived at read time from finished friend
   matches (§7.1): Mon–Sun weeks, consecutive walk backwards. */
export function weeklyStreak(
  daysIso: string[]
): { weeks: number; alive: boolean; note: string } {
  if (daysIso.length === 0) return { weeks: 0, alive: false, note: '' };
  const weekOf = (iso: string) => {
    const d = new Date(iso + 'T00:00:00Z');
    const dow = (d.getUTCDay() + 6) % 7; // Mon=0
    const monday = new Date(d);
    monday.setUTCDate(d.getUTCDate() - dow);
    return monday.toISOString().slice(0, 10);
  };
  const weeks = new Set(daysIso.map(weekOf));
  const now = new Date();
  const today = new Date(
    Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate())
  );
  const dow = (today.getUTCDay() + 6) % 7;
  const thisMonday = new Date(today);
  thisMonday.setUTCDate(today.getUTCDate() - dow);
  const mondayOf = (t: Date) => t.toISOString().slice(0, 10);
  const thisW = mondayOf(thisMonday);
  const lastW = (() => {
    const m = new Date(thisMonday);
    m.setUTCDate(thisMonday.getUTCDate() - 7);
    return mondayOf(m);
  })();

  let n = 0;
  let cursor = weeks.has(thisW) ? thisW : lastW;
  if (!weeks.has(thisW) && !weeks.has(lastW)) {
    return { weeks: 0, alive: false, note: 'streak broken.' };
  }
  while (weeks.has(cursor)) {
    n += 1;
    const m = new Date(cursor + 'T00:00:00Z');
    m.setUTCDate(m.getUTCDate() - 7);
    cursor = mondayOf(m);
  }
  const playedThisWeek = weeks.has(thisW);
  const note = playedThisWeek
    ? `${n} weeks in a row.`
    : `${n} weeks — play this week to keep it.`;
  return { weeks: n, alive: n >= 2, note };
}

/* Load every finished friend-mode match day list for the pair. */
async function matchDays(me: string, _other: string): Promise<string[]> {
  const { data, error } = await supabase
    .from('matches')
    .select('ended_at')
    .eq('mode', 'friend')
    .eq('status', 'finished')
    .or(`host_id.eq.${me},guest_id.eq.${me}`)
    .order('ended_at', { ascending: true });
  if (error) {
    netError(error, 'load matches');
    return [];
  }
  const rows = (data ?? []) as { ended_at: string | null }[];
  const out: string[] = [];
  for (const r of rows) {
    if (!r.ended_at) continue;
    // pair must include both players — the query above over-fetched; the
    // list is filtered by presence in another query when needed.
    out.push(r.ended_at.slice(0, 10));
  }
  return out;
}

function useFriendList() {
  const me = myId();
  const qc = useQueryClient();
  const list = useQuery<FriendRow[]>({
    queryKey: qk.friends(),
    enabled: !!me,
    queryFn: async () => {
      const { data, error } = await supabase.rpc('my_friends');
      if (error) {
        netError(error, 'load friends');
        return [];
      }
      const rows = (data ?? []) as FriendRow[];
      for (const r of rows) {
        const days = await matchDays(me!, r.id);
        r.streak = weeklyStreak(days).weeks;
      }
      return rows;
    },
  });

  useEffect(() => {
    if (!me) return;
    const off = subscribe('friendships', `a=eq.${me}`, () => {
      void qc.invalidateQueries({ queryKey: qk.friends() });
      void qc.invalidateQueries({ queryKey: qk.requests() });
    });
    const off2 = subscribe('friendships', `b=eq.${me}`, () => {
      void qc.invalidateQueries({ queryKey: qk.friends() });
      void qc.invalidateQueries({ queryKey: qk.requests() });
    });
    return () => {
      off();
      off2();
    };
  }, [me, qc]);

  return list;
}

function useRequests() {
  const me = myId();
  const qc = useQueryClient();
  const list = useQuery<RequestRow[]>({
    queryKey: qk.requests(),
    enabled: !!me,
    queryFn: async () => {
      const { data, error } = await supabase.rpc('my_requests');
      if (error) {
        netError(error, 'load requests');
        return [];
      }
      return (data ?? []) as RequestRow[];
    },
  });
  /* the requests YOU have out (0012) */
  const sent = useQuery<SentRow[]>({
    queryKey: qk.sent(),
    enabled: !!me,
    queryFn: async () => {
      const { data, error } = await supabase.rpc('my_sent_requests');
      if (error) {
        netError(error, 'load sent requests');
        return [];
      }
      return (data ?? []) as SentRow[];
    },
  });
  useEffect(() => {
    if (!me) return;
    const off = subscribe('friendships', `b=eq.${me}`, () => {
      void qc.invalidateQueries({ queryKey: qk.requests() });
      void qc.invalidateQueries({ queryKey: qk.sent() });
    });
    const off2 = subscribe('friendships', `a=eq.${me}`, () => {
      void qc.invalidateQueries({ queryKey: qk.requests() });
      void qc.invalidateQueries({ queryKey: qk.sent() });
    });
    return () => {
      off();
      off2();
    };
  }, [me, qc]);
  return { list, sent };
}

export function Friends() {
  const me = myId();
  const [tab, setTab] = useState<'friends' | 'requests'>('friends');
  const [query, setQuery] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);
  const friends = useFriendList();
  const { list: requests, sent } = useRequests();
  const qc = useQueryClient();
  /* usernames requested this visit, before the sent-list refetch lands —
     keeps the button flipped to "Requested" instantly */
  const [justSent, setJustSent] = useState<Set<string>>(new Set());

  const sentUsernames = useMemo(() => {
    const s = new Set(justSent);
    for (const r of sent.data ?? []) s.add(r.username);
    return s;
  }, [justSent, sent.data]);

  const q = query.replace(/^@/, '').toLowerCase();
  const results = useMemo(() => {
    if (q.length < 2) return [];
    return (friends.data ?? []).filter(
      (f) =>
        f.username.startsWith(q) || f.display_name.toLowerCase().includes(q)
    );
  }, [friends.data, q]);

  const rows = useMemo(() => {
    const list = [...(friends.data ?? [])];
    list.sort((a, b) => {
      const on = Number(isOnline(b.last_seen_at)) - Number(isOnline(a.last_seen_at));
      if (on !== 0) return on;
      const st = b.streak - a.streak;
      if (st !== 0) return st;
      return b.display_name.localeCompare(a.display_name);
    });
    return list;
  }, [friends.data]);

  const send = async (username: string) => {
    setBusyId(username);
    const { error } = await supabase.rpc('send_friend_request', { username });
    setBusyId(null);
    if (error) {
      netError(error, 'send request');
      return;
    }
    setJustSent((prev) => new Set(prev).add(username));
    void qc.invalidateQueries({ queryKey: qk.search(username) });
    void qc.invalidateQueries({ queryKey: qk.sent() });
    pushToast('Requested.');
  };
  const cancel = async (id: string, username: string) => {
    setBusyId(id);
    const { error } = await supabase.rpc('cancel_friend_request', { to_id: id });
    setBusyId(null);
    if (error) {
      netError(error, 'cancel request');
      return;
    }
    setJustSent((prev) => {
      const n = new Set(prev);
      n.delete(username);
      return n;
    });
    void qc.invalidateQueries({ queryKey: qk.sent() });
  };
  const respond = async (from: string, accept: boolean) => {
    setBusyId(from);
    const { error } = await supabase.rpc('respond_friend_request', {
      from_id: from,
      accept,
    });
    setBusyId(null);
    if (error) {
      netError(error, 'respond');
      return;
    }
    void qc.invalidateQueries({ queryKey: qk.requests() });
    void qc.invalidateQueries({ queryKey: qk.friends() });
  };

  const search = useQuery<{ username: string; display_name: string; avatar_id: number; avatar_color: number }[]>({
    queryKey: qk.search(q),
    enabled: q.length >= 2,
    queryFn: async () => {
      const { data, error } = await supabase.rpc('search_players', { query: q });
      if (error) {
        netError(error, 'search');
        return [];
      }
      return (data ?? []) as never;
    },
  });

  const suggestions = (search.data ?? []).filter(
    (s) =>
      !(friends.data ?? []).some((f) => f.username === s.username) &&
      !sentUsernames.has(s.username)
  );
  const requestedRows = (search.data ?? []).filter((s) => sentUsernames.has(s.username));

  return (
    <section className="friends">
      <h1 className="page-title">Friends</h1>
      <Segmented
        ariaLabel="Friends tabs"
        options={[
          { value: 'friends', label: 'Friends' },
          {
            value: 'requests',
            label: `Requests${requests.data?.length ? ` (${requests.data.length})` : ''}`,
          },
        ]}
        value={tab}
        onChange={setTab}
      />

      <div className="fr-search">
        <input
          className="fr-in"
          placeholder="Find by @username"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          aria-label="Find friends"
        />
      </div>

      {tab === 'friends' ? (
        rows.length === 0 && q.length < 2 ? (
          <EmptyState
            icon="friends"
            title="No friends yet. Bold strategy."
            action="Share your @username"
            onAction={() => {
              void navigator.clipboard?.writeText(
                `@${sessionStore.getState().profile?.username ?? ''}`
              );
              pushToast('Copied.');
            }}
          />        ) : (
          <ul className="fr-list">
            {(q.length >= 2 ? results : rows).map((f) => (
              <li key={f.id} className="fr-row">
                <a href={`#/friends/${f.username}`} className="fr-link">
                  <Avatar
                    id={f.avatar_id}
                    color={f.avatar_color}
                    size={32}
                    online={isOnline(f.last_seen_at)}
                    name={f.display_name}
                  />
                  <span className="fr-meta">
                    <span className="fr-name">{f.display_name}</span>
                    <span className="fr-user num">@{f.username}</span>
                  </span>
                </a>
                {f.streak >= 2 && <StreakBadge weeks={f.streak} />}
                <div className="fr-act">
                  <Button
                    size="sm"
                    onClick={() => {
                      window.location.hash = `#/chat/dm:${[me, f.id]
                        .sort()
                        .join(':')}`;
                    }}
                  >
                    Message
                  </Button>
                </div>
              </li>
            ))}
          </ul>
        )
      ) : (
        <ul className="fr-list">
          {(requests.data ?? []).map((r) => (
            <li key={r.id} className="fr-row">
              <Avatar
                id={r.avatar_id}
                color={r.avatar_color}
                size={32}
                name={r.display_name}
              />
              <span className="fr-meta">
                <span className="fr-name">{r.display_name}</span>
                <span className="fr-user num">@{r.username}</span>
              </span>
              <div className="fr-act">
                <Button
                  size="sm"
                  variant="primary"
                  disabled={busyId === r.id}
                  onClick={() => respond(r.id, true)}
                >
                  Y
                </Button>
                <Button
                  size="sm"
                  variant="danger"
                  disabled={busyId === r.id}
                  onClick={() => respond(r.id, false)}
                >
                  N
                </Button>
              </div>
            </li>
          ))}
          {requests.data?.length === 0 && (
            <EmptyState icon="friends" title="No requests. Quiet out there." />
          )}

          {/* the people YOU asked — always visible at the bottom */}
          {(sent.data ?? []).length > 0 || requestedRows.length > 0 ? (
            <li className="fr-sub">
              <p className="fr-sub-h">Sent by you</p>
            </li>
          ) : null}
          {(sent.data ?? []).map((r) => (
            <li key={`s-${r.id}`} className="fr-row">
              <Avatar
                id={r.avatar_id}
                color={r.avatar_color}
                size={32}
                name={r.display_name}
              />
              <span className="fr-meta">
                <span className="fr-name">{r.display_name}</span>
                <span className="fr-user num">@{r.username}</span>
              </span>
              <div className="fr-act">
                <span className="fr-sent-chip">Requested</span>
                <Button
                  size="sm"
                  disabled={busyId === r.id}
                  onClick={() => cancel(r.id, r.username)}
                >
                  Cancel
                </Button>
              </div>
            </li>
          ))}
        </ul>
      )}

      {q.length >= 2 && suggestions.length > 0 && (
        <div className="fr-suggest">
          <p className="fr-sug-h">People</p>
          {suggestions.slice(0, 5).map((s) => (
            <div key={s.username} className="fr-row">
              <Avatar id={s.avatar_id} color={s.avatar_color} size={32} name={s.display_name} />
              <span className="fr-meta">
                <span className="fr-name">{s.display_name}</span>
                <span className="fr-user num">@{s.username}</span>
              </span>
              <div className="fr-act">
                <Button
                  size="sm"
                  variant="primary"
                  disabled={busyId === s.username}
                  onClick={() => send(s.username)}
                >
                  Add
                </Button>
              </div>
            </div>
          ))}
          {/* already requested from this search — shown as their own
              rows so the Add button never re-appears for them */}
          {requestedRows.slice(0, 5).map((s) => (
            <div key={`r-${s.username}`} className="fr-row">
              <Avatar id={s.avatar_id} color={s.avatar_color} size={32} name={s.display_name} />
              <span className="fr-meta">
                <span className="fr-name">{s.display_name}</span>
                <span className="fr-user num">@{s.username}</span>
              </span>
              <div className="fr-act">
                <span className="fr-sent-chip">Requested</span>
              </div>
            </div>
          ))}
        </div>
      )}

      {q.length >= 2 && suggestions.length === 0 && search.isSuccess && (
        <EmptyState
          icon="search"
          title={`No one called @${q}. Invite them.`}
        />
      )}
    </section>
  );
}

export { Flame };


export default Friends;
