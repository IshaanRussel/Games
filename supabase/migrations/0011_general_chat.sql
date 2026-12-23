-- 0011_general_chat.sql — the General chat room + the threads index RPC.
-- Run once in the Supabase SQL editor. Idempotent.
--
-- WHY: the site had DMs only. Request A adds a Chat tab whose home is a
-- General group chat that every signed-in player can post in, plus a
-- list of your DM conversations. The existing threads/messages tables
-- only allow kind 'dm' | 'match' and every read path is gated on
-- thread_members rows that only exist for DM pairs.
--
-- WHAT THIS DOES:
--   1. widen the threads.kind check to include 'general';
--   2. create the single shared 'general' thread row (no per-user
--      membership rows — everyone authenticated can read/write it);
--   3. RLS: any authenticated user may read the general thread, its
--      messages; send_message() allows posting there without
--      membership (12 msgs/min there, 30 in DMs);
--   4. my_threads() RPC — the chat list: the general room + every DM
--      thread you're in, with peer profile, last message preview and
--      unread count, ordered by most recent activity.

-- 1 ── widen the threads kind check ─────────────────────────────────
do $$
begin
  if exists (
    select 1 from pg_constraint
    where conname = 'threads_kind_check'
      and conrelid = 'threads'::regclass
  ) then
    alter table threads drop constraint threads_kind_check;
  end if;
  alter table threads add constraint threads_kind_check
    check (kind in ('dm','match','general'));
end
$$;

-- 2 ── the general room ─────────────────────────────────────────────
insert into threads (id, kind) values ('general', 'general')
  on conflict (id) do nothing;

-- 3 ── RLS: everyone authenticated reads the general room ──────────
drop policy if exists "threads read"   on threads;
create policy "threads read"   on threads for select to authenticated
  using (kind = 'general'
     or exists (select 1 from thread_members tm
                where tm.thread_id = threads.id and tm.user_id = auth.uid()));

drop policy if exists "messages read"  on messages;
create policy "messages read"  on messages for select to authenticated
  using (thread_id = 'general'
     or exists (select 1 from thread_members tm
                where tm.thread_id = messages.thread_id and tm.user_id = auth.uid()));

-- send_message: allow the general room (no membership rows), with a
-- tighter rate limit there. Recreated verbatim from 0003 otherwise.
create or replace function send_message(thread text, body text, kind text default 'text', payload jsonb default null)
returns void
language plpgsql security definer as $$
declare
  v_rate int;
  v_limit int;
begin
  if auth.uid() is null then raise exception 'auth required'; end if;
  if thread = 'general' then
    v_limit := 12;
  else
    if not exists (select 1 from thread_members tm
                   where tm.thread_id = thread and tm.user_id = auth.uid()) then
      raise exception 'not a member';
    end if;
    v_limit := 30;
  end if;
  -- rate limit per thread
  select count(*) into v_rate from messages m
  where m.thread_id = thread and m.sender_id = auth.uid()
    and m.created_at > now() - interval '1 minute';
  if v_rate >= v_limit then raise exception 'slow down'; end if;
  insert into messages (thread_id, sender_id, kind, body, payload)
  values (thread, auth.uid(), kind, body, payload);
end $$;

-- 4 ── the chat list ───────────────────────────────────────────────
create or replace function my_threads()
returns table (thread_id text, kind text, peer_id uuid, peer_username citext,
               peer_display_name text, peer_avatar_id smallint, peer_avatar_color smallint,
               last_body text, last_at timestamptz, unread int)
language sql security definer stable as $$
  -- the general room: everyone's in it
  select 'general'::text, 'general'::text, null::uuid, null::citext,
         'General'::text, 0::smallint, 0::smallint,
         (select m.body from messages m where m.thread_id = 'general'
           order by m.created_at desc limit 1),
         (select max(m.created_at) from messages m where m.thread_id = 'general'),
         (select count(*)::int from messages m where m.thread_id = 'general'
            and m.sender_id <> auth.uid() and m.read_at is null)
  union all
  -- your DMs: one row per thread, joined to the *other* member
  select t.id, t.kind, p.id, p.username, p.display_name, p.avatar_id, p.avatar_color,
         (select m.body from messages m where m.thread_id = t.id
           order by m.created_at desc limit 1),
         (select max(m.created_at) from messages m where m.thread_id = t.id),
         (select count(*)::int from messages m where m.thread_id = t.id
            and m.sender_id <> auth.uid() and m.read_at is null)
  from threads t
  join thread_members tm  on tm.thread_id  = t.id and tm.user_id  = auth.uid()
  join thread_members tm2 on tm2.thread_id = t.id and tm2.user_id <> auth.uid()
  join profiles p on p.id = tm2.user_id
  where t.kind = 'dm';
$$;

-- VERIFY after running: the Chat tab opens, General is always listed,
-- and posting there works for any signed-in account.
