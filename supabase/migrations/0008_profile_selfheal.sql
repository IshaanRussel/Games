-- 0008_profile_selfheal.sql — makes the signup → profile chain robust
-- end to end and repairs existing broken accounts.
--
-- WHY: the deploy workflow never touches the database, so 0007's insert
-- policy was never applied. Consequence: signUp() created the auth user,
-- the profiles INSERT was rejected by RLS, and the account ended up
-- with NO profile row — "You" stayed empty, "account already exists"
-- on the next signup attempt, and friend features had no anchor row.
--
-- WHAT THIS DOES (run once, in the Supabase SQL editor; idempotent):
--   1. the profiles self-insert policy (same as 0007) — created only if
--      missing, so running 0007 first is fine;
--   2. a trigger that creates a profile row for EVERY new auth user,
--      so a client-side insert failure can never again leave an
--      account without a row;
--   3. a one-time backfill for existing auth users that lack a row,
--      built from their signup metadata (username, display name,
--      avatar). Duplicate usernames get a short suffix.

-- 1 ── insert policy (skip if 0007 already created it) ──────────────
do $$
begin
  if not exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'profiles'
      and policyname = 'profiles self insert'
  ) then
    create policy "profiles self insert" on public.profiles
      for insert to authenticated
      with check (id = auth.uid());
  end if;
end
$$;

-- 2 ── auto-create a profile for every new auth user ───────────────
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer set search_path = public
as $$
declare
  v_username text;
begin
  v_username := lower(coalesce(nullif(new.raw_user_meta_data ->> 'username', ''), 'player'));
  v_username := regexp_replace(v_username, '[^a-z0-9_]', '', 'g');
  if char_length(v_username) not between 3 and 16 then
    v_username := 'player';
  end if;
  if exists (select 1 from public.profiles where username = v_username) then
    v_username := left(v_username, 11) || '_' || substr(replace(new.id::text, '-', ''), 1, 4);
  end if;
  insert into public.profiles
    (id, username, display_name, avatar_id, avatar_color, timezone)
  values (
    new.id,
    v_username,
    left(coalesce(nullif(new.raw_user_meta_data ->> 'display_name', ''), v_username), 20),
    coalesce((new.raw_user_meta_data ->> 'avatar_id')::int, 0),
    coalesce((new.raw_user_meta_data ->> 'avatar_color')::int, 0),
    coalesce(new.raw_user_meta_data ->> 'timezone', 'UTC')
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- 3 ── backfill: rows for existing auth users that never got one ────
with claimed as (
  select u.id,
         u.created_at,
         u.raw_user_meta_data as meta,
         coalesce(
           nullif(regexp_replace(lower(u.raw_user_meta_data ->> 'username'), '[^a-z0-9_]', '', 'g'), ''),
           'player'
         ) as uname
  from auth.users u
  where not exists (select 1 from public.profiles p where p.id = u.id)
),
ranked as (
  select c.*,
         row_number() over (partition by c.uname order by c.created_at) as rn
  from claimed c
),
final as (
  select r.*,
         case
           when r.rn = 1 then left(r.uname, 16)
           else left(r.uname, 11) || '_' || substr(replace(r.id::text, '-', ''), 1, 4)
         end as username
  from ranked r
)
insert into public.profiles
  (id, username, display_name, avatar_id, avatar_color, timezone)
select f.id,
       f.username,
       left(coalesce(nullif(f.meta ->> 'display_name', ''), f.username), 20),
       coalesce((f.meta ->> 'avatar_id')::int, 0),
       coalesce((f.meta ->> 'avatar_color')::int, 0),
       coalesce(f.meta ->> 'timezone', 'UTC')
from final f
on conflict (id) do nothing;
