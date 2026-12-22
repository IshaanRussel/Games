import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { supabase } from '../../lib/supabase';
import { qk } from '../../lib/queries';
import { netError } from '../../lib/net';
import { sessionStore, useSessionStore } from '../auth/useSessionStore';
import { refreshProfile } from '../auth/useSessionStore';
import { Avatar } from '../../ui/Avatar';
import { Flame } from '../../ui/icons/Icon';
import { Button } from '../../ui/Button';
import { Card } from '../../ui/Card';
import { Segmented } from '../../ui/Segmented';
import { pushToast } from '../../ui/Toast';
import './Profile.css';
import { setSoundEnabled } from '../../lib/sound';

export interface ActivityDay {
  day: string;
  count: number;
}

/* 12 weeks × 7 days. Current week on the right. day boundaries use the
   user's own timezone (already applied server-side by record_result). */
export function useActivity() {
  const profile = useSessionStore((s) => s.profile);
  return useQuery<ActivityDay[]>({
    queryKey: qk.activity(profile?.id ?? 'me'),
    enabled: !!profile,
    queryFn: async () => {
      const { data, error } = await supabase
        .from('daily_activity')
        .select('day, count')
        .eq('user_id', profile!.id)
        .order('day', { ascending: true });
      if (error) {
        netError(error, 'load activity');
        return [];
      }
      return (data ?? []) as ActivityDay[];
    },
  });
}

export function computeStreaks(days: ActivityDay[], today: string) {
  const set = new Set(days.map((d) => d.day));
  // current: consecutive days ending today or yesterday
  let cur = 0;
  const d = new Date(today + 'T00:00:00Z');
  for (;;) {
    const iso = d.toISOString().slice(0, 10);
    if (set.has(iso)) {
      cur += 1;
      d.setUTCDate(d.getUTCDate() - 1);
    } else if (cur === 0 && iso === today) {
      d.setUTCDate(d.getUTCDate() - 1); // today not played: start at yesterday
      const y = d.toISOString().slice(0, 10);
      if (!set.has(y)) break;
    } else break;
  }
  // best: longest run in the set
  const sorted = [...set].sort();
  let best = 0;
  let run = 0;
  let prev: number | null = null;
  for (const iso of sorted) {
    const t = Date.parse(iso + 'T00:00:00Z');
    if (prev !== null && Math.round((t - prev) / 86400000) === 1) run += 1;
    else run = 1;
    best = Math.max(best, run);
    prev = t;
  }
  return { current: cur, best };
}

function flameTier(count: number): 0 | 1 | 2 | 3 {
  if (count <= 0) return 0;
  if (count < 3) return 1;
  if (count < 6) return 2;
  return 3;
}

export function CalendarGrid({ days }: { days: ActivityDay[] }) {
  const byDay = useMemo(() => {
    const m = new Map<string, number>();
    days.forEach((d) => m.set(d.day, d.count));
    return m;
  }, [days]);

  const weeks = useMemo(() => {
    // 12 weeks ending today; each week is Mon–Sun. Cells are keyed by
    // their ISO date, so the map from day → cell is stable.
    const out: { iso: string; count: number | null }[][] = [];
    const now = new Date();
    const today = new Date(
      Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate())
    );
    const dow = (today.getUTCDay() + 6) % 7;
    const monday = new Date(today);
    monday.setUTCDate(today.getUTCDate() - dow);
    const start = new Date(monday);
    start.setUTCDate(monday.getUTCDate() - 11 * 7); // 12 weeks incl current
    for (let w = 0; w < 12; w++) {
      const week: { iso: string; count: number | null }[] = [];
      for (let d = 0; d < 7; d++) {
        const cell = new Date(start);
        cell.setUTCDate(start.getUTCDate() + w * 7 + d);
        const iso = cell.toISOString().slice(0, 10);
        week.push({ iso, count: byDay.get(iso) ?? null });
      }
      out.push(week);
    }
    return out;
  }, [byDay]);

  return (
    <div className="cal" role="img" aria-label="Play calendar">
      {weeks.map((w, i) => (
        <div className="cal-col" key={i}>
          {w.map((d) =>
            d.count !== null ? (
              <Flame key={d.iso} tier={flameTier(d.count)} size={16} />
            ) : (
              <span key={d.iso} className="cal-dot" />
            )
          )}
        </div>
      ))}
    </div>
  );
}

export function Profile() {
  const profile = useSessionStore((s) => s.profile);
  const [sound, setSound] = useState(profile?.settings?.sound ?? false);
  const [haptics, setHaptics] = useState(profile?.settings?.haptics ?? true);
  const [motion, setMotion] = useState(profile?.settings?.motion ?? 'auto');
  const { data: days = [] } = useActivity();

  /* Friends count in the header. Own cache key: the /friends page caches a
     heavier row under qk.friends(), a plain count here must not fight it. */
  const friendCount = useQuery<number>({
    queryKey: ['friends', 'count'],
    enabled: !!profile,
    queryFn: async () => {
      const { data, error } = await supabase.rpc('my_friends');
      if (error) return 0;
      return (data ?? []).length;
    },
  });

  const today = new Date().toISOString().slice(0, 10);
  const { current, best } = useMemo(
    () => computeStreaks(days, today),
    [days, today]
  );

  if (!profile) {
    return (
      <section className="me">
        <h1 className="me-name">Your profile</h1>
        <p className="page-sub">
          Your profile row is missing in the database. This heals itself
          once the SQL from supabase/migrations/0008 is applied — or press
          retry below if it was a hiccup.
        </p>
        <div className="me-retry">
          <Button onClick={() => void refreshProfile()}>Retry</Button>
          <Button
            variant="ghost"
            onClick={async () => {
              await sessionStore.signOut();
              window.location.hash = '#/sign-in';
            }}
          >
            Sign out
          </Button>
        </div>
      </section>
    );
  }

  const save = async (patch: Partial<typeof profile.settings>) => {
    const settings = { ...profile.settings, ...patch };
    const { error } = await supabase
      .from('profiles')
      .update({ settings })
      .eq('id', profile.id);
    if (error) {
      netError(error, 'save settings');
      return;
    }
    await refreshProfile();
  };

  return (
    <section className="me">
      <header className="me-head">
        <Avatar
          id={profile.avatar_id}
          color={profile.avatar_color}
          size={56}
          name={profile.display_name}
        />
        <div>
          <h1 className="me-name">{profile.display_name}</h1>
          <p className="me-user num">@{profile.username}</p>
          <p className="me-friends num">
            {friendCount.data ?? 0} friend{(friendCount.data ?? 0) === 1 ? '' : 's'}
          </p>
        </div>
      </header>

      <Card className="me-card">
        <h2 className="card-h">This year at a glance</h2>
        <CalendarGrid days={days} />
        <div className="cal-legend">
          <span><Flame tier={1} size={14} /> 1–2</span>
          <span><Flame tier={2} size={14} /> 3–5</span>
          <span><Flame tier={3} size={14} /> 6+</span>
        </div>
        <div className="cal-stats num">
          <span>Current streak {current}</span>
          <span>Best streak {best}</span>
        </div>
      </Card>

      <Card className="me-card">
        <h2 className="card-h">Settings</h2>
        <div className="set-row">
          <span>Sound</span>
          <Segmented
            ariaLabel="Sound"
            options={[
              { value: 'off', label: 'N' },
              { value: 'on', label: 'Y' },
            ]}
            value={sound ? 'on' : 'off'}
            onChange={(v) => {
              const on = v === 'on';
              setSound(on);
              setSoundEnabled(on);
              void save({ sound: on });
            }}
          />
        </div>
        <div className="set-row">
          <span>Haptics</span>
          <Segmented
            ariaLabel="Haptics"
            options={[
              { value: 'off', label: 'N' },
              { value: 'on', label: 'Y' },
            ]}
            value={haptics ? 'on' : 'off'}
            onChange={(v) => {
              const on = v === 'on';
              setHaptics(on);
              void save({ haptics: on });
            }}
          />
        </div>
        <div className="set-row">
          <span>Motion</span>
          <Segmented
            ariaLabel="Motion"
            options={[
              { value: 'auto', label: 'Auto' },
              { value: 'reduced', label: 'Reduced' },
              { value: 'full', label: 'Full' },
            ]}
            value={motion}
            onChange={(v) => {
              setMotion(v);
              void save({ motion: v });
            }}
          />
        </div>
        <div className="set-row">
          <span>Theme</span>
          <Segmented
            ariaLabel="Theme"
            options={[
              { value: 'dark', label: 'Dark' },
              { value: 'light', label: 'Light' },
            ]}
            value={(document.documentElement.dataset.theme as 'dark' | 'light') ?? 'dark'}
            onChange={(v) => {
              document.documentElement.dataset.theme = v;
              try {
                localStorage.setItem('yn.theme', v);
              } catch {
                /* private */
              }
              void save({ theme: v });
              pushToast('Saved.');
            }}
          />
        </div>
        <div className="me-signout">
          <Button
            variant="danger"
            onClick={async () => {
              await sessionStore.signOut();
              window.location.hash = '#/sign-in';
            }}
          >
            Sign out
          </Button>
        </div>
      </Card>
    </section>
  );
}


export default Profile;
