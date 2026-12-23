-- 0001_init.sql — schema. Run first. Requires the citext extension.

create extension if not exists citext;

-- ─── profiles ────────────────────────────────────────────────────────
create table profiles (
  id            uuid primary key references auth.users on delete cascade,
  username      citext not null unique check (username ~ '^[a-z0-9_]{3,16}$'),
  display_name  text   not null check (char_length(display_name) between 1 and 20),
  avatar_id     smallint not null default 0 check (avatar_id between 0 and 11),
  avatar_color  smallint not null default 0 check (avatar_color between 0 and 7),
  timezone      text   not null default 'UTC',
  settings      jsonb  not null default '{"sound":false,"haptics":true,"motion":"auto","theme":"dark"}',
  last_seen_at  timestamptz not null default now(),
  created_at    timestamptz not null default now()
);

-- ─── friendships: ONE row per pair, a < b ────────────────────────────
create table friendships (
  a            uuid not null references profiles(id) on delete cascade,
  b            uuid not null references profiles(id) on delete cascade,
  requested_by uuid not null references profiles(id),
  status       text not null default 'pending'
               check (status in ('pending','accepted','declined')),
  created_at   timestamptz not null default now(),
  accepted_at  timestamptz,
  primary key (a, b),
  check (a < b)
);
create index on friendships (b, status);

create table blocks (
  blocker_id uuid not null references profiles(id) on delete cascade,
  blocked_id uuid not null references profiles(id) on delete cascade,
  primary key (blocker_id, blocked_id)
);

-- ─── chat: DM and in-match share one table ───────────────────────────
create table threads (
  id         text primary key,   -- 'dm:<least>:<greatest>' | 'match:<uuid>'
  kind       text not null check (kind in ('dm','match')),
  created_at timestamptz not null default now()
);
create table thread_members (
  thread_id text not null references threads(id) on delete cascade,
  user_id   uuid not null references profiles(id) on delete cascade,
  primary key (thread_id, user_id)
);
create table messages (
  id         bigserial primary key,
  thread_id  text not null references threads(id) on delete cascade,
  sender_id  uuid not null references profiles(id),
  kind       text not null default 'text'
             check (kind in ('text','invite','result','system')),
  body       text check (char_length(body) between 1 and 500),
  payload    jsonb,
  created_at timestamptz not null default now(),
  read_at    timestamptz
);
create index on messages (thread_id, created_at desc);

-- ─── matches ─────────────────────────────────────────────────────────
create table matches (
  id           uuid primary key default gen_random_uuid(),
  code         text unique,            -- 4-char join code
  game_id      text not null,
  mode         text not null check (mode in ('solo','friend','random')),
  host_id      uuid references profiles(id) on delete cascade,
  guest_id     uuid references profiles(id) on delete cascade,
  status       text not null default 'waiting'
               check (status in ('waiting','ready','playing','finished','abandoned','disputed','expired')),
  seed         bigint not null,
  config       jsonb not null default '{}',
  turn         smallint,               -- whose turn: 0 = host, 1 = guest
  turn_deadline timestamptz,
  result       jsonb,                  -- {winner, scores, duration_ms}
  started_at   timestamptz,
  ended_at     timestamptz,
  expires_at   timestamptz,
  created_at   timestamptz not null default now()
);
create index on matches (host_id, status);
create index on matches (guest_id, status);

-- ─── the move log: source of truth for turn games ────────────────────
create table match_events (
  match_id   uuid not null references matches(id) on delete cascade,
  seq        int not null,
  actor_id   uuid,
  kind       text not null,           -- 'move' | 'meta' | 'resign' | 'timeout'
  data       jsonb not null,
  created_at timestamptz not null default now(),
  primary key (match_id, seq)
);

-- ─── race-game score submissions ─────────────────────────────────────
create table run_reports (
  match_id    uuid not null references matches(id) on delete cascade,
  reporter    uuid not null references profiles(id) on delete cascade,
  score       int  not null,
  duration_ms int  not null,
  ticks       int,
  created_at  timestamptz not null default now(),
  primary key (match_id, reporter)
);

-- ─── daily activity ──────────────────────────────────────────────────
create table daily_activity (
  user_id uuid not null references profiles(id) on delete cascade,
  day     date not null,
  count   int  not null default 0,
  primary key (user_id, day)
);

-- ─── queue for random matchmaking ────────────────────────────────────
create table queue (
  game_id   text not null,
  user_id   uuid not null references profiles(id) on delete cascade,
  joined_at timestamptz not null default now(),
  primary key (game_id, user_id)
);
