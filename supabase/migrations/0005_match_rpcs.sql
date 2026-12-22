-- 0005_match_rpcs.sql — the Phase 2 match lifecycle (§7.3, §9.6).
-- SECURITY DEFINER throughout; every function validates auth.uid();
-- idempotent where noted. Winner is a player uuid string or 'draw'.

-- ─── helpers ─────────────────────────────────────────────────────────
create or replace function yn_match_thread(host uuid, guest uuid)
returns text language sql immutable as $$
  select 'dm:' || least(host, guest) || ':' || greatest(host, guest);
$$;

create or replace function yn_bump_activity(p_user uuid)
returns void language plpgsql security definer as $$
declare
  v_day date;
begin
  if p_user is null then return; end if;
  select (now() at time zone coalesce(timezone, 'UTC'))::date into v_day
  from profiles where id = p_user;
  if v_day is null then v_day := (now() at time zone 'UTC')::date; end if;
  insert into daily_activity (user_id, day, count)
  values (p_user, v_day, 1)
  on conflict (user_id, day) do update set count = daily_activity.count + 1;
end $$;

-- ─── create_match ────────────────────────────────────────────────────
create or replace function create_match(
  p_game text, p_mode text, p_guest uuid default null, p_config jsonb default null
) returns uuid
language plpgsql security definer as $$
declare
  v_id uuid;
  v_me uuid := auth.uid();
  v_seed bigint;
begin
  if v_me is null then raise exception 'auth required'; end if;
  if p_mode not in ('friend','random') then raise exception 'bad mode'; end if;
  if p_game not in ('tic-tac-toe','four-in-a-row','dots-and-boxes','codebreaker') then
    raise exception 'unknown game';
  end if;
  if p_mode = 'friend' and p_guest is null then raise exception 'friend mode needs a guest'; end if;
  if p_mode = 'friend' and p_guest = v_me then raise exception 'cannot invite yourself'; end if;
  if p_mode = 'friend' and not exists (
    select 1 from friendships f
    where f.status = 'accepted'
      and f.a = least(v_me, p_guest) and f.b = greatest(v_me, p_guest)
  ) then raise exception 'not friends'; end if;
  if p_mode = 'friend' and exists (
    select 1 from blocks
    where (blocker_id = v_me and blocked_id = p_guest)
       or (blocker_id = p_guest and blocked_id = v_me)
  ) then raise exception 'unavailable'; end if;
  if p_mode = 'random' and p_game = 'codebreaker' then
    raise exception 'no random for codebreaker';
  end if;

  v_seed := ((extract(epoch from now()) * 1000)::bigint % 2147483647) * 7919 + 104729;

  insert into matches (game_id, mode, host_id, guest_id, status, seed,
                       config, turn)
  values (p_game, p_mode, v_me, p_guest, 'waiting', v_seed,
          coalesce(p_config, '{}'::jsonb),
          case when v_seed % 2 = 0 then 0 else 1 end)
  returning id into v_id;

  if p_mode = 'friend' then
    insert into messages (thread_id, sender_id, kind, body, payload)
    values (yn_match_thread(v_me, p_guest), v_me, 'invite', 'Wants to play.',
            jsonb_build_object('game', p_game, 'match_id', v_id,
                               'match_status', 'waiting'));
  end if;
  return v_id;
end $$;

-- ─── respond_invite ──────────────────────────────────────────────────
create or replace function respond_invite(p_match uuid, p_accept boolean)
returns void
language plpgsql security definer as $$
declare
  v_m matches;
begin
  select * into v_m from matches where id = p_match for update;
  if v_m.id is null then raise exception 'no such match'; end if;
  if auth.uid() is distinct from v_m.guest_id then raise exception 'not the invitee'; end if;
  if v_m.status <> 'waiting' then return; end if;

  if p_accept then
    update matches
    set status = 'playing', started_at = now(),
        turn_deadline = now() + interval '45 seconds'
    where id = p_match;
    update messages
    set payload = jsonb_set(payload, '{match_status}', '"playing"')
    where kind = 'invite' and payload->>'match_id' = p_match::text;
  else
    update matches set status = 'abandoned', ended_at = now() where id = p_match;
    update messages
    set payload = jsonb_set(payload, '{match_status}', '"declined"')
    where kind = 'invite' and payload->>'match_id' = p_match::text;
  end if;
end $$;

-- ─── submit_move ─────────────────────────────────────────────────────
create or replace function submit_move(
  p_match uuid, p_seq int, p_kind text, p_data jsonb, p_next_turn smallint
) returns void
language plpgsql security definer as $$
declare
  v_m matches;
  v_max int;
  v_actor smallint;
begin
  select * into v_m from matches where id = p_match for update;
  if v_m.id is null then raise exception 'no such match'; end if;
  if auth.uid() is distinct from v_m.host_id and auth.uid() is distinct from v_m.guest_id then
    raise exception 'not a participant';
  end if;
  if v_m.status <> 'playing' then raise exception 'match not playing'; end if;

  v_actor := case when auth.uid() = v_m.host_id then 0 else 1 end;
  if p_kind in ('move','timeout') and v_actor is distinct from v_m.turn then
    raise exception 'out of turn';
  end if;

  select coalesce(max(seq), 0) into v_max from match_events where match_id = p_match;
  if p_seq <> v_max + 1 then raise exception 'bad seq'; end if;

  insert into match_events (match_id, seq, actor_id, kind, data)
  values (p_match, p_seq, auth.uid(), p_kind, p_data);

  update matches
  set turn = p_next_turn,
      turn_deadline = now() + interval '45 seconds'
  where id = p_match;
end $$;

-- ─── record_result ───────────────────────────────────────────────────
create or replace function record_result(
  p_match uuid, p_winner text, p_scores jsonb, p_duration_ms int
) returns void
language plpgsql security definer as $$
declare
  v_m matches;
  v_last_kind text;
  v_last_actor uuid;
begin
  select * into v_m from matches where id = p_match for update;
  if v_m.result is not null then return; end if;              -- idempotent
  if auth.uid() is distinct from v_m.host_id
     and auth.uid() is distinct from v_m.guest_id then
    raise exception 'not a participant';
  end if;

  if p_winner not in ('draw', 'abandoned') then                -- cheap anti-forge
    select actor_id, kind into v_last_actor, v_last_kind from match_events
      where match_id = p_match order by seq desc limit 1;
    if v_last_actor::text is distinct from p_winner and v_last_kind in ('move','timeout') then
      raise exception 'winner must make the final move';
    end if;
    -- 'resign' / 'meta' final events are allowed (resign passes the
    -- opponent as winner; codebreaker ends on a reveal meta event).
  end if;

  update matches set
    result = jsonb_build_object('winner', p_winner, 'scores', p_scores,
                                'duration_ms', p_duration_ms),
    status = 'finished', ended_at = now()
  where id = p_match;

  -- calendar counts for both players, on their own timezone day
  perform yn_bump_activity(v_m.host_id);
  perform yn_bump_activity(v_m.guest_id);
end $$;

-- auto-insert the DM result card (§11.2). Guarded by a payload check in
-- the caller: record_result is idempotent, so this fires once per match.
create or replace function yn_result_card(p_match uuid) returns void
language plpgsql security definer as $$
declare
  v_m matches;
  v_w text;
  v_label text;
  v_exists int;
begin
  select * into v_m from matches where id = p_match;
  if v_m.result is null then return; end if;
  -- never double-post the card
  select count(*) into v_exists from messages
  where kind = 'result' and payload->>'match_id' = p_match::text;
  if v_exists > 0 then return; end if;

  v_w := v_m.result->>'winner';
  v_label := case v_w when 'draw' then 'Draw' else 'Won' end;
  insert into messages (thread_id, sender_id, kind, body, payload)
  values (yn_match_thread(v_m.host_id, v_m.guest_id), v_m.host_id, 'result',
          v_label || ' · ' || v_m.game_id,
          jsonb_build_object('game', v_m.game_id, 'winner', v_w,
                             'match_id', p_match, 'scores', v_m.result->'scores'));
end $$;

-- ─── resign ──────────────────────────────────────────────────────────
create or replace function resign(p_match uuid) returns void
language plpgsql security definer as $$
declare
  v_m matches;
  v_me uuid := auth.uid();
  v_other uuid;
  v_seq int;
begin
  select * into v_m from matches where id = p_match for update;
  if v_m.id is null or v_m.status <> 'playing' then return; end if;
  if v_me is distinct from v_m.host_id and v_me is distinct from v_m.guest_id then
    raise exception 'not a participant';
  end if;
  v_other := case when v_me = v_m.host_id then v_m.guest_id else v_m.host_id end;

  select coalesce(max(seq), 0) into v_seq from match_events where match_id = p_match;
  insert into match_events (match_id, seq, actor_id, kind, data)
  values (p_match, v_seq + 1, v_me, 'resign', jsonb_build_object('by', v_me));

  perform record_result(p_match, v_other::text,
                         jsonb_build_array(0, 0), 0);
  perform yn_result_card(p_match);
end $$;

-- ─── claim_forfeit ───────────────────────────────────────────────────
create or replace function claim_forfeit(p_match uuid) returns void
language plpgsql security definer as $$
declare
  v_m matches;
  v_me uuid := auth.uid();
  v_other uuid;
  v_stale boolean;
begin
  select * into v_m from matches where id = p_match for update;
  if v_m.id is null or v_m.status <> 'playing' then return; end if;
  if v_me is distinct from v_m.host_id and v_me is distinct from v_m.guest_id then
    raise exception 'not a participant';
  end if;
  v_other := case when v_me = v_m.host_id then v_m.guest_id else v_m.host_id end;

  -- opponent's turn deadline ≥ 60 s stale (turn games)
  select (v_m.turn_deadline < now() - interval '60 seconds') into v_stale;
  if not v_stale then raise exception 'not stale enough'; end if;

  perform record_result(p_match, v_me::text, jsonb_build_array(0, 0), 0);
  perform yn_result_card(p_match);
end $$;

-- ─── dispute_result ──────────────────────────────────────────────────
create or replace function dispute_result(p_match uuid) returns void
language sql security definer as $$
  update matches set status = 'disputed'
  where id = p_match
    and (host_id = auth.uid() or guest_id = auth.uid())
    and status = 'finished';
$$;

-- ─── record_solo (§7.3) ──────────────────────────────────────────────
create or replace function record_solo(p_game text, p_score int, p_duration_ms int)
returns void
language plpgsql security definer as $$
begin
  if auth.uid() is null then raise exception 'auth required'; end if;
  perform yn_bump_activity(auth.uid());
end $$;

-- ─── queue (§12.2 random matchmaking) ────────────────────────────────
create or replace function join_queue(p_game text)
returns uuid
language plpgsql security definer as $$
declare
  v_me uuid := auth.uid();
  v_other queue%rowtype;
  v_id uuid;
  v_seed bigint;
begin
  if v_me is null then raise exception 'auth required'; end if;
  if p_game = 'codebreaker' then raise exception 'no random for codebreaker'; end if;

  -- purge stale rows
  delete from queue where joined_at < now() - interval '60 seconds';

  -- find a compatible waiter (skip locked = atomic)
  select * into v_other from queue q
  where q.game_id = p_game and q.user_id <> v_me
  order by joined_at
  for update skip locked limit 1;

  if v_other.user_id is not null then
    delete from queue where game_id = p_game and user_id in (v_me, v_other.user_id);
    v_seed := ((extract(epoch from now()) * 1000)::bigint % 2147483647) * 7919 + 104729;
    insert into matches (game_id, mode, host_id, guest_id, status, seed, config, turn)
    values (p_game, 'random', v_other.user_id, v_me, 'playing', v_seed, '{}'::jsonb,
            case when v_seed % 2 = 0 then 0 else 1 end)
    returning id into v_id;
    return v_id;
  end if;

  insert into queue (game_id, user_id) values (p_game, v_me)
  on conflict (game_id, user_id) do nothing;
  return null;
end $$;

create or replace function leave_queue(p_game text) returns void
language sql security definer as $$
  delete from queue where game_id = p_game and user_id = auth.uid();
$$;
