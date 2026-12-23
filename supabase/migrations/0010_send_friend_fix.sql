-- 0010_send_friend_fix.sql — fixes the "add friend" 42702 error.
-- Run once in the Supabase SQL editor. Idempotent.
--
-- WHY: send_friend_request(username citext) uses the parameter name
-- `username` unqualified inside a query on profiles:
--     select * into v_them from profiles where profiles.username = username;
-- `username` is BOTH the plpgsql parameter AND a profiles column, and on
-- PostgreSQL 14+ (every current Supabase project) that is an error:
--   42702: column reference "username" is ambiguous
-- So every "Add friend" tap failed with "That didn't work. Try again."
-- while the console logged: send request: ... 'column reference
-- "username" is ambiguous'.
--
-- WHAT THIS DOES: recreates the function with the parameter copied into
-- `v_username` first, so the WHERE clause is unambiguous. Everything
-- else — blocking checks, rate limits, auto-accept of the reverse
-- request, DM thread creation, unique-violation swallow — is unchanged.

create or replace function send_friend_request(username citext)
returns void
language plpgsql security definer as $$
declare
  v_me uuid := auth.uid();
  v_username citext := username;
  v_them profiles;
  v_a uuid; v_b uuid;
  v_pending_out int;
  v_reverse friendships;
begin
  if v_me is null then raise exception 'auth required'; end if;
  select * into v_them from profiles where profiles.username = v_username;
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
