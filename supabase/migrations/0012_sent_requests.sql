-- 0012_sent_requests.sql — outgoing friend requests for the Friends tab.
-- Run once in the Supabase SQL editor. Idempotent.
--
-- WHY: after tapping Add, the button went straight back to "Add" and
-- the Requests tab only listed people who had asked YOU. There was no
-- way to see who YOU had asked, and nothing confirmed the send. The
-- client needs two small read/cancel helpers:
--   my_sent_requests()  — the people you have a PENDING request out to
--   cancel_friend_request(to_id) — take it back before they answer
--
-- WHAT THIS DOES: two SECURITY DEFINER RPCs on the existing
-- friendships table (no schema change). Both validate against
-- auth.uid(). 0009 already granted EXECUTE on all functions and set
-- default privileges for future functions, so the grants are repeated
-- here only as belt-and-braces for projects that ran 0009 before this
-- file existed.

-- 1 ── who you asked ─────────────────────────────────────────────────
create or replace function my_sent_requests()
returns table (id uuid, username citext, display_name text,
               avatar_id smallint, avatar_color smallint,
               last_seen_at timestamptz)
language sql security definer stable as $$
  select p.id, p.username, p.display_name, p.avatar_id, p.avatar_color,
         p.last_seen_at
  from friendships f
  join profiles p on p.id = case when f.a = auth.uid() then f.b else f.a end
  where f.status = 'pending'
    and f.requested_by = auth.uid();
$$;

-- 2 ── take it back ──────────────────────────────────────────────────
create or replace function cancel_friend_request(to_id uuid) returns void
language sql security definer as $$
  delete from friendships
  where status = 'pending'
    and requested_by = auth.uid()
    and a = least(auth.uid(), to_id)
    and b = greatest(auth.uid(), to_id);
$$;

-- 3 ── privileges (idempotent) ──────────────────────────────────────
grant execute on function my_sent_requests() to authenticated, anon;
grant execute on function cancel_friend_request(uuid) to authenticated, anon;

-- VERIFY after running: search someone, tap Add — the button flips to
-- "Requested" and the Requests tab gains a "Sent by you" list with a
-- Cancel button; cancelling removes them again.
