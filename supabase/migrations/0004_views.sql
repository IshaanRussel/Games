-- 0004_views.sql — stats are derived, never stored.

create or replace view personal_records as
select
  p.id as user_id,
  m.game_id,
  count(*) filter (where m.result->>'winner' = p.id::text) as wins,
  count(*) filter (where m.result->>'winner' = 'draw')     as draws,
  count(*) filter (where m.result->>'winner' is not null
                   and m.result->>'winner' <> p.id::text
                   and m.result->>'winner' <> 'draw')      as losses,
  max(m.ended_at) as last_played
from profiles p
left join matches m on (m.host_id = p.id or m.guest_id = p.id)
                    and m.status = 'finished'
                    and m.mode in ('friend','random')
group by p.id, m.game_id;

create or replace view head_to_head as
select
  least(m.host_id, m.guest_id)    as user_a,
  greatest(m.host_id, m.guest_id) as user_b,
  m.game_id,
  count(*) filter (where m.result->>'winner' = least(m.host_id, m.guest_id)::text) as a_wins,
  count(*) filter (where m.result->>'winner' = greatest(m.host_id, m.guest_id)::text) as b_wins,
  count(*) filter (where m.result->>'winner' = 'draw') as draws,
  max(m.ended_at) as last_played
from matches m
where m.mode = 'friend'
  and m.status = 'finished'
  and m.host_id is not null
  and m.guest_id is not null
group by 1, 2, 3;

-- convenience wrapper used by the friend page (client calls this RPC)
create or replace function head_to_head_with(other uuid)
returns table (game_id text, a_wins bigint, b_wins bigint, draws bigint)
language sql security definer stable as $$
  select h.game_id,
         case when h.user_a = auth.uid() then h.a_wins else h.b_wins end,
         case when h.user_a = auth.uid() then h.b_wins else h.a_wins end,
         h.draws
  from head_to_head h
  where (h.user_a = auth.uid() and h.user_b = other)
     or (h.user_b = auth.uid() and h.user_a = other);
$$;
