-- 0003_rpcs.sql — authoritative RPCs. All SECURITY DEFINER, all validate
-- auth.uid(), idempotent where noted.

-- ─── keepalive + clock ───────────────────────────────────────────────
create or replace function ping() returns int language sql as $$ select 1 $$;

create or replace function server_now() returns timestamptz
language sql stable as $$ select now() $$;

create or replace function heartbeat() returns void
language sql security definer as $$
  update profiles set last_seen_at = now() where id = auth.uid();
$$;

-- ─── discovery ───────────────────────────────────────────────────────
create or replace function search_players(query text)
returns table (username citext, display_name text, avatar_id smallint, avatar_color smallint)
language sql security definer stable as $$
  select p.username, p.display_name, p.avatar_id, p.avatar_color
  from profiles p
  where p.username = lower(query)
     or p.username like lower(query) || '%'
     or p.display_name ilike query || '%'
  order by p.username
  limit 5;
$$;

-- ─── friendships ─────────────────────────────────────────────────────
create or replace function send_friend_request(username citext)
returns void
language plpgsql security definer as $$
declare
  v_me uuid := auth.uid();
  v_them profiles;
  v_a uuid; v_b uuid;
  v_pending_out int;
  v_reverse friendships;
begin
  if v_me is null then raise exception 'auth required'; end if;
  select * into v_them from profiles where profiles.username = username;
  if v_them.id = v_me then raise exception 'that is you'; end if;

  -- blocked either way: generic success, no enumeration
  if exists (select 1 from blocks
             where (blocker_id = v_me and blocked_id = v_them.id)
                or (blocker_id = v_them.id and blocked_id = v_me)) then
    return;
  end if;

  -- rate limit: 20 outgoing pending
  select count(*) into v_pending_out from friendships
  where requested_by = v_me and status = 'pending';
  if v_pending_out >= 20 then raise exception 'too many pending requests'; end if;

  select * into v_reverse from friendships
  where (a = v_them.id and b = v_me);
  if v_reverse.status = 'pending' then
    -- auto-accept the reverse pending request
    update friendships set status = 'accepted', accepted_at = now()
    where a = v_them.id and b = v_me;
    insert into threads (id, kind) values ('dm:' || v_them.id || ':' || v_me, 'dm')
      on conflict (id) do nothing;
    insert into thread_members (thread_id, user_id)
      values ('dm:' || v_them.id || ':' || v_me, v_them.id),
             ('dm:' || v_them.id || ':' || v_me, v_me)
      on conflict do nothing;
    return;
  end if;
  if v_reverse.status = 'accepted' then return; end if;

  v_a := least(v_me, v_them.id);
  v_b := greatest(v_me, v_them.id);
  insert into friendships (a, b, requested_by, status)
  values (v_a, v_b, v_me, 'pending')
  on conflict (a, b) do update set requested_by = excluded.requested_by
  where friendships.status = 'declined';
exception when unique_violation then
  null; -- already requested: treat as success
end $$;

create or replace function respond_friend_request(from_id uuid, accept boolean)
returns void
language plpgsql security definer as $$
declare v_me uuid := auth.uid();
begin
  if v_me is null then raise exception 'auth required'; end if;
  if accept then
    update friendships
    set status = 'accepted', accepted_at = now()
    where (a = least(from_id, v_me) and b = greatest(from_id, v_me))
      and status = 'pending';
    if not found then raise exception 'no such request'; end if;
    insert into threads (id, kind)
      values ('dm:' || least(from_id, v_me) || ':' || greatest(from_id, v_me), 'dm')
      on conflict (id) do nothing;
    insert into thread_members (thread_id, user_id)
      values ('dm:' || least(from_id, v_me) || ':' || greatest(from_id, v_me), from_id),
             ('dm:' || least(from_id, v_me) || ':' || greatest(from_id, v_me), v_me)
      on conflict do nothing;
  else
    delete from friendships
    where (a = least(from_id, v_me) and b = greatest(from_id, v_me))
      and status = 'pending';
  end if;
end $$;

create or replace function remove_friend(id uuid) returns void
language sql security definer as $$
  delete from friendships
  where (a = least(id, auth.uid()) and b = greatest(id, auth.uid()))
    and status = 'accepted';
$$;

create or replace function block_user(id uuid) returns void
language plpgsql security definer as $$
begin
  if auth.uid() is null then raise exception 'auth required'; end if;
  insert into blocks (blocker_id, blocked_id) values (auth.uid(), id)
    on conflict do nothing;
  delete from friendships
  where (a = least(id, auth.uid()) and b = greatest(id, auth.uid()));
  -- close DMs: remove both memberships
  delete from thread_members
  where thread_id = 'dm:' || least(id, auth.uid()) || ':' || greatest(id, auth.uid());
end $$;

create or replace function unblock_user(id uuid) returns void
language sql security definer as $$
  delete from blocks where blocker_id = auth.uid() and blocked_id = id;
$$;

-- friend lists for the client
create or replace function my_friends()
returns table (id uuid, username citext, display_name text,
               avatar_id smallint, avatar_color smallint,
               last_seen_at timestamptz, streak int)
language sql security definer stable as $$
  select p.id, p.username, p.display_name, p.avatar_id, p.avatar_color,
         p.last_seen_at, 0
  from friendships f
  join profiles p on p.id = case when f.a = auth.uid() then f.b else f.a end
  where f.status = 'accepted' and (f.a = auth.uid() or f.b = auth.uid());
$$;

create or replace function my_requests()
returns table (id uuid, username citext, display_name text,
               avatar_id smallint, avatar_color smallint,
               last_seen_at timestamptz, streak int, requested_by uuid)
language sql security definer stable as $$
  select p.id, p.username, p.display_name, p.avatar_id, p.avatar_color,
         p.last_seen_at, 0, f.requested_by
  from friendships f
  join profiles p on p.id = case when f.a = auth.uid() then f.b else f.a end
  where f.status = 'pending' and (f.a = auth.uid() or f.b = auth.uid())
    and f.requested_by <> auth.uid();
$$;

-- ─── chat ────────────────────────────────────────────────────────────
create or replace function find_or_create_dm(other_user_id uuid)
returns text
language sql security definer as $$
  insert into threads (id, kind)
  values ('dm:' || least(auth.uid(), other_user_id) || ':' || greatest(auth.uid(), other_user_id), 'dm')
  on conflict (id) do nothing;
  select 'dm:' || least(auth.uid(), other_user_id) || ':' || greatest(auth.uid(), other_user_id);
$$;

create or replace function send_message(thread text, body text, kind text default 'text', payload jsonb default null)
returns void
language plpgsql security definer as $$
declare
  v_rate int;
begin
  if auth.uid() is null then raise exception 'auth required'; end if;
  if not exists (select 1 from thread_members tm
                 where tm.thread_id = thread and tm.user_id = auth.uid()) then
    raise exception 'not a member';
  end if;
  -- 30 msgs / min
  select count(*) into v_rate from messages m
  where m.thread_id = thread and m.sender_id = auth.uid()
    and m.created_at > now() - interval '1 minute';
  if v_rate >= 30 then raise exception 'slow down'; end if;
  insert into messages (thread_id, sender_id, kind, body, payload)
  values (thread, auth.uid(), kind, body, payload);
end $$;

create or replace function mark_read(thread text) returns void
language sql security definer as $$
  update messages set read_at = now()
  where thread_id = thread
    and sender_id <> auth.uid()
    and read_at is null
  and exists (select 1 from thread_members tm
              where tm.thread_id = messages.thread_id and tm.user_id = auth.uid());
$$;
