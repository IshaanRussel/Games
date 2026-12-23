-- 0009_grants.sql — the missing privileges layer. Run once in the
-- Supabase SQL editor. Idempotent.
--
-- WHY: migrations 0001–0008 create every table, view, policy and RPC,
-- but none of them GRANT anything. PostgREST talks to the database as
-- the `authenticated` role, and this project has no default privileges
-- for `postgres` in `public`, so that role has none. Every direct table
-- call from the app fails with 42501:
--   permission denied for table profiles / matches / threads / …
-- The SECURITY DEFINER RPCs (my_friends, search_players, …) keep
-- working because they run as the table owner — which is why the site
-- looks half-broken: sign-up works, the hub renders, but loadProfile,
-- the matches list, threads and messages all fail, and the browser
-- console fills with "permission denied for table …".
--
-- WHAT THIS DOES:
--   1. schema USAGE for the roles PostgREST uses;
--   2. SELECT/INSERT/UPDATE/DELETE on every table in public for
--      `authenticated` — RLS still gates every row, so this is the
--      standard Supabase model, not a hole (all tables have RLS with
--      `to authenticated` policies from 0002);
--   3. sequence USAGE so inserts into identity/serial columns work;
--   4. EXECUTE on every function for authenticated and anon;
--   5. default privileges so tables created later by `postgres` in
--      public are covered without another migration.
--
-- VERIFY after running: sign in on the site — the You tab loads, the
-- Play hub shows an empty (not error) matches list, and the console
-- has no more 42501 entries.

-- 1 ── schema access ────────────────────────────────────────────────
grant usage on schema public to authenticated, anon;

-- 2 ── tables + views (RLS still applies on top of this) ────────────
grant select, insert, update, delete on all tables in schema public
  to authenticated;

-- 3 ── sequences ───────────────────────────────────────────────────
grant usage, select on all sequences in schema public
  to authenticated;

-- 4 ── functions / RPCs ────────────────────────────────────────────
grant execute on all functions in schema public
  to authenticated, anon;

-- 5 ── future objects: never bite again ─────────────────────────────
-- If your SQL editor session is already `postgres` (it is, in the
-- Supabase dashboard), these apply to everything you create next.
alter default privileges for role postgres in schema public
  grant select, insert, update, delete on tables to authenticated;
alter default privileges for role postgres in schema public
  grant usage, select on sequences to authenticated;
alter default privileges for role postgres in schema public
  grant execute on functions to authenticated, anon;
