-- 0013_dm_challenges.sql — friends can actually talk and challenge.
-- Run once in the Supabase SQL editor. Idempotent.
--
-- WHY (bug report, round 3):
--   1. "Message" on a friend opened /chat/dm:<a>:<b> directly, but no
--      `threads` row — and, worse, find_or_create_dm only inserted the
--      threads row, never the thread_members rows — so the thread read
--      policies found nothing ("Thread missing") and send_message
--      raised 'not a member'. DMs were unusable.
--   2. "Challenge" said "Games arrive in Phase 2." — the machinery
--      existed (create_match/respond_invite/match screen) but
--      create_match only accepted the four Phase-2 turn games, and the
--      Friend page never called it. Now every game in the hub can be
--      challenged to a friend, including the race games (the match
--      screen already renders race games when status='playing').
--
-- WHAT THIS DOES:
--   1. find_or_create_dm: also inserts BOTH thread_members rows
--      (idempotent), so RLS read policies, send_message, mark_read and
--      my_threads all work for the pair.
--   2. create_match: game whitelist widened to every game in the hub;
--      the DM thread (+ members) is created before the invite card is
--      posted, so the invite message is readable by both sides.
--   3. respond_invite: unchanged (already correct).

-- 1 ── find_or_create_dm: create the thread AND its members ──────────
create or replace function find_or_create_dm(other_user_id uuid)
returns text
language plpgsql security definer as $$
declare
  v_tid text;
begin
  if auth.uid() is null then raise exception 'auth required'; end if;
  if other_user_id is null then raise exception 'missing user'; end if;
  if other_user_id = auth.uid() then raise exception 'cannot dm yourself'; end if;
  -- blocks close DMs: never resurrect a blocked pair's thread
  if exists (
    select 1 from blocks
    where (blocker_id = auth.uid() and blocked_id = other_user_id)
       or (blocker_id = other_user_id and blocked_id = auth.uid())
  ) then raise exception 'unavailable'; end if;
  v_tid := 'dm:' || least(auth.uid(), other_user_id) || ':' || greatest(auth.uid(), other_user_id);
  insert into threads (id, kind) values (v_tid, 'dm')
    on conflict (id) do nothing;
  insert into thread_members (thread_id, user_id)
  values (v_tid, least(auth.uid(), other_user_id)),
         (v_tid, greatest(auth.uid(), other_user_id))
    on conflict do nothing;
  return v_tid;
end $$;

-- 2 ── create_match: every hub game, friend or random ────────────────
create or replace function create_match(
  p_game text, p_mode text, p_guest uuid default null, p_config jsonb default null
) returns uuid
language plpgsql security definer as $$
declare
  v_id uuid;
  v_me uuid := auth.uid();
  v_seed bigint;
  v_tid text;
begin
  if v_me is null then raise exception 'auth required'; end if;
  if p_mode not in ('friend','random') then raise exception 'bad mode'; end if;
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
  if p_game not in (
    -- turn games
    'tic-tac-toe', 'four-in-a-row', 'dots-and-boxes', 'codebreaker',
    'reversi', 'draw-guess',
    -- race games
    'reaction-duel', 'snake', 'sliding-puzzle', 'flappy-duel',
    '2048-race', 'space-shooter', 'memory-match', 'five', 'brick-buster'
  ) then raise exception 'unknown game'; end if;

  v_seed := ((extract(epoch from now()) * 1000)::bigint % 2147483647) * 7919 + 104729;

  insert into matches (game_id, mode, host_id, guest_id, status, seed,
                       config, turn)
  values (p_game, p_mode, v_me, p_guest, 'waiting', v_seed,
          coalesce(p_config, '{}'::jsonb),
          case when v_seed % 2 = 0 then 0 else 1 end)
  returning id into v_id;

  if p_mode = 'friend' then
    -- the DM must exist (with members) before the invite card lands,
    -- or neither side can read it
    v_tid := find_or_create_dm(p_guest);
    insert into messages (thread_id, sender_id, kind, body, payload)
    values (v_tid, v_me, 'invite', 'Wants to play.',
            jsonb_build_object('game', p_game, 'match_id', v_id,
                               'match_status', 'waiting'));
  end if;
  return v_id;
end $$;

-- VERIFY after running: open a friend, tap Message — the thread opens
-- and both sides can send. Tap Challenge, pick a game — the invite card
-- lands in the DM and the friend gets the Y/N screen.
