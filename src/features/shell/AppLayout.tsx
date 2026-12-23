import { useEffect, useState } from 'react';
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Icon } from '../../ui/icons/Icon';
import { GAMES } from '../../games/core/registry';
import { supabase } from '../../lib/supabase';
import { isOnline } from '../../lib/presence';
import { myId } from '../../lib/session';
import { netError } from '../../lib/net';
import { openDmWith } from '../../lib/dm';
import { Avatar } from '../../ui/Avatar';
import { ThemeToggle } from './ThemeToggle';
import './AppLayout.css';

const NAV = [
  { to: '/', label: 'Play', icon: 'play', end: true },
  { to: '/friends', label: 'Friends', icon: 'friends', end: false },
  { to: '/chat', label: 'Chat', icon: 'chat', end: false },
  { to: '/me', label: 'You', icon: 'user', end: false },
] as const;

interface OnlineFriend {
  id: string;
  username: string;
  display_name: string;
  avatar_id: number;
  avatar_color: number;
  last_seen_at: string | null;
}

export function AppLayout() {
  const loc = useLocation();
  /* game surfaces are full-screen with their own skins and their own
     back buttons (§6: no app chrome in a game). On phones the fixed
     bottom nav otherwise OVERLAPS the on-screen D-pad and the launch
     pill — the arrows were literally useless under it. */
  const inGame = /^\/(solo|match|play)\b/.test(loc.pathname);
  if (inGame) return <Outlet />;
  return (
    <div className="shell">
      <nav className="rail" aria-label="Main">
        {NAV.map((n) => (
          <NavLink
            key={n.to}
            to={n.to}
            end={n.end}
            className={({ isActive }) => `rail-item${isActive ? ' on' : ''}`}
          >
            <Icon name={n.icon} />
            <span>{n.label}</span>
          </NavLink>
        ))}
        <OnlineFriends />
      </nav>
      <div className="shell-main">
        <header className="topbar">
          <a className="wordmark" href="#/">
            Y/N
          </a>
          <ThemeToggle />
        </header>
        <main className="content">
          <Outlet />
        </main>
        <nav className="bottomnav" aria-label="Main">
          {NAV.map((n) => (
            <NavLink
              key={n.to}
              to={n.to}
              end={n.end}
              className={({ isActive }) => `bn-item${isActive ? ' on' : ''}`}
            >
              <Icon name={n.icon} size={22} />
              <span>{n.label}</span>
            </NavLink>
          ))}
        </nav>
      </div>
    </div>
  );
}

/* Every online friend, always visible in the rail. Tap a name and a
   popup opens right next to it with Duel / Chat / View. Presence rides
   on profiles.last_seen_at (the 45 s heartbeat), refreshed here every
   20 s. Own cache key so it never fights the heavier /friends query. */
function OnlineFriends() {
  const me = myId();
  const friends = useQuery<OnlineFriend[]>({
    queryKey: ['friends', 'online'],
    enabled: !!me,
    refetchInterval: 20_000,
    queryFn: async () => {
      const { data, error } = await supabase.rpc('my_friends');
      if (error) return [];
      return (data ?? []) as OnlineFriend[];
    },
  });

  const rows = (friends.data ?? []).filter((f) => isOnline(f.last_seen_at));

  return (
    <div className="rail-friends" aria-label="Online friends">
      <p className="rail-friends-h">
        Online {rows.length > 0 ? `(${rows.length})` : ''}
      </p>
      {rows.length === 0 ? (
        <p className="rail-friends-none">No one online.</p>
      ) : (
        rows.slice(0, 12).map((f) => (
          <FriendRailItem key={f.id} friend={f} />
        ))
      )}
    </div>
  );
}

/* One friend row + its popup. */
function FriendRailItem({ friend }: { friend: OnlineFriend }) {
  const me = myId();
  const go = useNavigate();
  const [open, setOpen] = useState(false);
  const [duelOpen, setDuelOpen] = useState(false);
  const [busyGame, setBusyGame] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpen(false);
        setDuelOpen(false);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open]);

  const close = () => {
    setOpen(false);
    setDuelOpen(false);
  };

  const openDm = () => {
    close();
    if (!me) return;
    /* the DM thread must be created server-side first (find_or_create_dm
       also writes the members rows) — the old direct hash link hit a
       thread that was never created and showed "Thread missing" */
    void openDmWith(me, friend.id, (path) => {
      window.location.hash = path.replace(/^#/, '');
    });
  };

  const duel = async (gameId: string) => {
    if (busyGame) return;
    setBusyGame(gameId);
    const { data, error } = await supabase.rpc('create_match', {
      p_game: gameId,
      p_mode: 'friend',
      p_guest: friend.id,
    });
    setBusyGame(null);
    if (error) {
      netError(error, 'create match');
      return;
    }
    close();
    go(`/match/${data as string}`);
  };

  return (
    <div className="rail-friend">
      {open && <div className="rflyout-mask" onClick={close} aria-hidden="true" />}
      <button
        type="button"
        className={`rail-friend-btn${open ? ' on' : ''}`}
        aria-expanded={open}
        aria-haspopup="menu"
        onClick={() => {
          setOpen(!open);
          if (open) setDuelOpen(false);
        }}
      >
        <Avatar
          id={friend.avatar_id}
          color={friend.avatar_color}
          size={22}
          online
          name={friend.display_name}
        />
        <span className="rail-friend-name">{friend.display_name}</span>
      </button>

      {open && (
        <div className="rflyout" role="menu" aria-label={`Actions for ${friend.display_name}`}>
          <div className="rflyout-act">
            <button
              type="button"
              className={duelOpen ? 'rf-act on' : 'rf-act'}
              aria-expanded={duelOpen}
              onClick={() => setDuelOpen(!duelOpen)}
            >
              Duel
            </button>
            <button type="button" className="rf-act" onClick={openDm}>
              Chat
            </button>
            <button
              type="button"
              className="rf-act"
              onClick={() => {
                close();
                go(`/friends/${friend.username}`);
              }}
            >
              View
            </button>
          </div>

          {duelOpen && (
            <ul className="rflyout-games">
              {GAMES.map((g) => (
                <li key={g.meta.id}>
                  <button
                    type="button"
                    disabled={busyGame !== null}
                    onClick={() => void duel(g.meta.id)}
                  >
                    {g.meta.title}
                    {busyGame === g.meta.id ? '…' : ''}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
