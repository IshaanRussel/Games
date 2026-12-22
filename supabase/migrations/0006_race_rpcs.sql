-- 0006_race_rpcs.sql — race match lifecycle (§9.7, §7.3).
-- submit_run: idempotent per reporter; when both reports exist the
-- SERVER derives the winner (higher score; tie → shorter duration;
-- exact tie → draw) and finalizes. No client-authority results.

-- race games need no turn machinery: matches go waiting → playing.

create or replace function submit_run(
  p_match uuid, p_score int, p_duration_ms int, p_ticks int
) returns void
language plpgsql security definer as $$
declare
  v_m matches;
  v_mine uuid;
  v_mine_role int; -- 0 host / 1 guest
  v_other uuid;
  v_other_role int;
  v_rows int;
  v_my run_reports%rowtype;
  v_their run_reports%rowtype;
  v_winner text;
begin
  select * into v_m from matches where id = p_match for update;
  if v_m.id is null then raise exception 'no such match'; end if;
  v_mine := auth.uid();
  if v_mine is null then raise exception 'auth required'; end if;
  if v_mine is distinct from v_m.host_id and v_mine is distinct from v_m.guest_id then
    raise exception 'not a participant';
  end if;
  if v_m.result is not null then return; end if;              -- idempotent
  if v_m.status not in ('playing', 'waiting') then
    raise exception 'match not active';
  end if;

  -- plausibility cap from the game registry table (§7.3 honest anti-cheat)
  if p_score < 0 then raise exception 'negative score'; end if;

  v_mine_role := case when v_mine = v_m.host_id then 0 else 1 end;
  v_other := case when v_mine_role = 0 then v_m.guest_id else v_m.host_id end;
  v_other_role := 1 - v_mine_role;

  -- upsert my report (pk: match_id, reporter) — idempotent
  insert into run_reports (match_id, reporter, score, duration_ms, ticks, created_at)
  values (p_match, v_mine, p_score, p_duration_ms, p_ticks, now())
  on conflict (match_id, reporter) do update set
    score = excluded.score,
    duration_ms = excluded.duration_ms,
    ticks = excluded.ticks;

  -- both in?
  select count(*) into v_rows from run_reports where match_id = p_match;
  if v_rows < 2 and v_other is not null then
    update matches set status = 'playing' where id = p_match;
    return; -- wait for the other side
  end if;
  if v_other is null then
    -- no opponent recorded (shouldn't happen for races): treat mine as final
    perform yn_finish_race(p_match, v_mine::text, p_score, p_duration_ms);
    return;
  end if;

  select * into v_my   from run_reports where match_id = p_match and reporter = v_mine;
  select * into v_their from run_reports where match_id = p_match and reporter = v_other;

  -- server-computed winner (§7.3): higher score; tie → shorter duration;
  -- exact tie → draw
  if v_my.score > v_their.score then
    v_winner := v_mine::text;
  elsif v_my.score < v_their.score then
    v_winner := v_other::text;
  elsif v_my.duration_ms < v_their.duration_ms then
    v_winner := v_mine::text;
  elsif v_my.duration_ms > v_their.duration_ms then
    v_winner := v_other::text;
  else
    v_winner := 'draw';
  end if;

  perform yn_finish_race(p_match, v_winner::text, v_my.score, v_my.duration_ms);
end $$;

-- shared finalizer for race results: writes result, bumps calendars,
-- posts the DM result card. Idempotent.
create or replace function yn_finish_race(
  p_match uuid, p_winner text, p_score int, p_duration int
) returns void
language plpgsql security definer as $$
declare
  v_m matches;
  v_draw boolean := (p_winner = 'draw');
begin
  select * into v_m from matches where id = p_match for update;
  if v_m.result is not null then return; end if;

  update matches set
    result = jsonb_build_object(
      'winner', p_winner,
      'scores', jsonb_build_array(p_score, p_score),
      'duration_ms', p_duration
    ),
    status = 'finished', ended_at = now()
  where id = p_match;

  perform yn_bump_activity(v_m.host_id);
  if v_m.guest_id is not null then
    perform yn_bump_activity(v_m.guest_id);
  end if;
  perform yn_result_card(p_match);
end $$;

-- race forfeit: opponent heartbeat ≥ 25 s stale (§7.3)
create or replace function claim_race_forfeit(p_match uuid) returns void
language plpgsql security definer as $$
declare
  v_m matches;
  v_me uuid := auth.uid();
  v_other uuid;
  v_other_seen timestamptz;
  v_stale boolean;
begin
  select * into v_m from matches where id = p_match for update;
  if v_m.id is null or v_m.status <> 'playing' then return; end if;
  if v_me is distinct from v_m.host_id and v_me is distinct from v_m.guest_id then
    raise exception 'not a participant';
  end if;
  v_other := case when v_me = v_m.host_id then v_m.guest_id else v_m.host_id end;
  if v_other is null then return; end if;

  select last_seen_at into v_other_seen from profiles where id = v_other;
  select (coalesce(v_other_seen, '1970-01-01'::timestamptz) < now() - interval '25 seconds')
    into v_stale;
  if not v_stale then raise exception 'not stale enough'; end if;

  perform yn_finish_race(p_match, v_me::text, 0, 0);
end $$;

-- the races list used by create_match / join_queue validation
create or replace function yn_is_race(p_game text) returns boolean
language sql immutable as $$
  select p_game in ('reaction-duel','snake','sliding-puzzle',
                    'flappy-duel','2048-race','space-shooter');
$$;

-- extend create_match: races skip turn machinery entirely
create or replace function create_match(
  p_game text, p_mode text, p_guest uuid default null, p_config jsonb default null
) returns uuid
language plpgsql security definer as $$
declare
  v_id uuid;
  v_me uuid := auth.uid();
  v_seed bigint;
  v_race boolean;
begin
  if v_me is null then raise exception 'auth required'; end if;
  if p_mode not in ('friend','random') then raise exception 'bad mode'; end if;
  if p_game not in ('tic-tac-toe','four-in-a-row','dots-and-boxes','codebreaker',
                    'reaction-duel','snake','sliding-puzzle','flappy-duel',
                    '2048-race','space-shooter') then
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

  v_race := yn_is_race(p_game);
  v_seed := ((extract(epoch from now()) * 1000)::bigint % 2147483647) * 7919 + 104729;

  insert into matches (game_id, mode, host_id, guest_id, status, seed, config, turn)
  values (p_game, p_mode, v_me, p_guest, 'waiting', v_seed,
          coalesce(p_config, '{}'::jsonb),
          case when v_race then null when v_seed % 2 = 0 then 0 else 1 end)
  returning id into v_id;

  if p_mode = 'friend' then
    insert into messages (thread_id, sender_id, kind, body, payload)
    values (yn_match_thread(v_me, p_guest), v_me, 'invite', 'Wants to play.',
            jsonb_build_object('game', p_game, 'match_id', v_id,
                               'match_status', 'waiting'));
  end if;
  return v_id;
end $$;

-- join_queue: accept races too
create or replace function join_queue(p_game text) returns uuid
language plpgsql security definer as $$
declare
  v_me uuid := auth.uid();
  v_other queue%rowtype;
  v_id uuid;
  v_seed bigint;
  v_race boolean;
begin
  if v_me is null then raise exception 'auth required'; end if;
  if p_game = 'codebreaker' then raise exception 'no random for codebreaker'; end if;

  delete from queue where joined_at < now() - interval '60 seconds';

  select * into v_other from queue q
  where q.game_id = p_game and q.user_id <> v_me
  order by joined_at
  for update skip locked limit 1;

  if v_other.user_id is not null then
    delete from queue where game_id = p_game and user_id in (v_me, v_other.user_id);
    v_race := yn_is_race(p_game);
    v_seed := ((extract(epoch from now()) * 1000)::bigint % 2147483647) * 7919 + 104729;
    insert into matches (game_id, mode, host_id, guest_id, status, seed, config, turn)
    values (p_game, 'random', v_other.user_id, v_me, 'playing', v_seed, '{}'::jsonb,
            case when v_race then null when v_seed % 2 = 0 then 0 else 1 end)
    returning id into v_id;
    return v_id;
  end if;

  insert into queue (game_id, user_id) values (p_game, v_me)
  on conflict (game_id, user_id) do nothing;
  return null;
end $$;

