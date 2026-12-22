-- 0002_rls.sql — row level security. The anon key is public; RLS is the
-- security boundary. SELECT-only under RLS everywhere; writes happen
-- inside SECURITY DEFINER RPCs. No INSERT/UPDATE/DELETE policies exist
-- on any table except profiles self-update.

alter table profiles       enable row level security;
alter table friendships    enable row level security;
alter table blocks         enable row level security;
alter table messages       enable row level security;
alter table thread_members enable row level security;
alter table threads        enable row level security;
alter table matches        enable row level security;
alter table match_events   enable row level security;
alter table run_reports    enable row level security;
alter table daily_activity enable row level security;
alter table queue          enable row level security;

-- profiles: everyone read (search by exact username); self-update limited columns
create policy "profiles read"  on profiles for select to authenticated using (true);
create policy "profiles self"  on profiles for update to authenticated
  using (id = auth.uid()) with check (id = auth.uid());

create policy "friendships read" on friendships for select to authenticated
  using (a = auth.uid() or b = auth.uid());
create policy "blocks read"      on blocks for select to authenticated
  using (blocker_id = auth.uid());

create policy "threads read"   on threads for select to authenticated
  using (exists (select 1 from thread_members tm where tm.thread_id = threads.id and tm.user_id = auth.uid()));
create policy "thread_members read" on thread_members for select to authenticated
  using (user_id = auth.uid() or exists (select 1 from thread_members tm
         where tm.thread_id = thread_members.thread_id and tm.user_id = auth.uid()));
create policy "messages read"  on messages for select to authenticated
  using (exists (select 1 from thread_members tm where tm.thread_id = messages.thread_id and tm.user_id = auth.uid()));

create policy "matches read"   on matches for select to authenticated
  using (host_id = auth.uid() or guest_id = auth.uid());
create policy "events read"    on match_events for select to authenticated
  using (exists (select 1 from matches m where m.id = match_events.match_id
                 and (m.host_id = auth.uid() or m.guest_id = auth.uid())));
create policy "runs read"      on run_reports for select to authenticated
  using (exists (select 1 from matches m where m.id = run_reports.match_id
                 and (m.host_id = auth.uid() or m.guest_id = auth.uid())));

create policy "daily read"   on daily_activity for select to authenticated using (user_id = auth.uid());
create policy "queue read"   on queue for select to authenticated using (user_id = auth.uid());

-- Realtime channel policy: broadcasts on a private match channel must
-- be authorised.
create policy "match channel" on realtime.messages for select to authenticated
using (
  realtime.topic() like 'match:%' and
  exists (select 1 from matches m
          where m.id = split_part(realtime.topic(), ':', 2)::uuid
            and (m.host_id = auth.uid() or m.guest_id = auth.uid()))
);
