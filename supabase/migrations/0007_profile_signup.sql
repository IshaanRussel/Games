-- Allow a newly authenticated user to create only their own profile.
-- Signup inserts this row after Supabase returns an authenticated session.
create policy "profiles self insert" on profiles for insert to authenticated
  with check (id = auth.uid());
