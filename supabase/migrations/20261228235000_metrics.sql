-- The numbers that show how the app is doing. They come only from counts, so they stay right after a
-- group is deleted. Read them in the Supabase SQL editor:
--
--   select * from private.beta_goals;
--   select * from private.metrics;

-- Only known events with known details can be saved. A name or an amount has no place to go.
create or replace function public.record_event(
  code text, id uuid, name text, browser_id uuid, properties jsonb default '{}'
) returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  this_group private.groups := private.find_group(code, for_change => false);
  allowed text[] := case record_event.name
    -- Once for each browser and group. "owner" is false for friends.
    when 'group_opened' then '{owner}'
    when 'expense_added' then '{seconds,another}'
    -- Nobody has to pay any more, because the last payment was marked as paid.
    when 'group_settled' then '{}'
  end;
begin
  if allowed is null or exists (
    select from jsonb_each(properties) p
    where p.key <> all (allowed) or jsonb_typeof(p.value) not in ('number', 'boolean')
  ) then
    perform private.fail(400, 'invalid');
  end if;

  insert into private.product_events (id, name, browser_id, group_id, properties)
  values (record_event.id, record_event.name, record_event.browser_id, this_group.id, record_event.properties)
  on conflict do nothing;
exception
  when integrity_constraint_violation or data_exception then
    perform private.fail(400, 'invalid');
end;
$$;

-- Our own groups and tests. One is enough for each browser: all groups it started are left out.
create table private.own_groups (group_id uuid primary key);
alter table private.own_groups enable row level security;

-- Every group that counts. It is active when it has an expense and a friend opened it.
create view private.started_groups as
with openings as (
  select
    e.group_id,
    (array_agg(e.browser_id order by e.created_at) filter (where e.properties -> 'owner' = 'true'))[1] as started_by,
    min(e.created_at) filter (where e.properties -> 'owner' = 'true') as started_at,
    min(e.created_at) filter (where e.properties -> 'owner' = 'false') as friend_at,
    count(distinct e.browser_id) filter (where e.properties -> 'owner' = 'false') as friends
  from private.product_events e
  where e.name = 'group_opened'
  group by e.group_id
), activity as (
  select
    e.group_id,
    min(e.created_at) filter (where e.name = 'expense_added') as expense_at,
    max(e.created_at) filter (where e.name = 'expense_added') as last_expense_at,
    min(e.created_at) filter (where e.name = 'group_settled') as settled_at
  from private.product_events e
  group by e.group_id
), started as (
  select *, max(a.last_expense_at) over (partition by o.started_by) as last_expense_of_starter_at
  from openings o join activity a using (group_id)
  where o.started_by is not null
)
select
  s.group_id, s.started_by, s.started_at, s.expense_at, s.friends, s.settled_at,
  case when s.expense_at is not null and s.friend_at is not null then greatest(s.expense_at, s.friend_at) end as active_at,
  -- An expense at least three days after the first one, in this group or another one of the same
  -- person. So the morning after is not a second occasion.
  coalesce(s.last_expense_of_starter_at >= s.expense_at + interval '3 days', false) as came_back
from started s
where s.started_by not in (
  select own.started_by from started own join private.own_groups using (group_id)
);

-- "Move on when" of phase 1. Someone who starts a new group for every dinner counts once.
create view private.beta_goals as
select 'Groups of friends that used it' as goal, count(distinct s.started_by) as done, 10 as target
from private.started_groups s where s.expense_at is not null
union all
select 'Groups of friends that are active', count(distinct s.started_by), 6
from private.started_groups s where s.active_at is not null
union all
select 'Groups of friends that came back', count(distinct s.started_by), 3
from private.started_groups s where s.came_back
union all
select 'Expenses that do not add up', count(*), 0
from private.expenses e
where e.amount is distinct from (
  select sum(s.amount) from private.expense_shares s where s.group_id = e.group_id and s.expense_id = e.id
);

-- The business plan's numbers. "counted" says how many groups, people or expenses a result is based
-- on. The result is empty until something is old enough to be measured.
create view private.metrics as
with expenses as (
  select
    e.browser_id, e.created_at, (e.properties ->> 'seconds')::numeric as seconds,
    -- A night out ends after midnight, so a day lasts until 5 in the morning.
    ((e.created_at at time zone 'Asia/Colombo') - interval '5 hours')::date as day
  from private.product_events e join private.started_groups using (group_id)
  where e.name = 'expense_added'
), people as (
  select e.browser_id, min(e.created_at) as first_at, min(e.day) as first_day from expenses e group by e.browser_id
), friends as (
  select e.browser_id, min(e.created_at) as first_at
  from private.product_events e join private.started_groups using (group_id)
  where e.name = 'group_opened' and e.properties -> 'owner' = 'false'
  group by e.browser_id
)
select
  'Activation, %' as metric,
  round(100.0 * count(*) filter (where s.active_at <= s.started_at + interval '7 days') / nullif(count(*), 0)) as result,
  40 as target, count(*) as counted
from private.started_groups s where s.started_at <= now() - interval '7 days'
union all
select 'Friends for each active group', round(avg(s.friends), 1), 2, count(*)
from private.started_groups s where s.active_at is not null
union all
select 'People who return within 30 days, %', round(100.0 * count(*) filter (where exists (
    select from expenses e
    where e.browser_id = p.browser_id and e.day > p.first_day and e.created_at <= p.first_at + interval '30 days'
  )) / nullif(count(*), 0)), 25, count(*)
from people p where p.first_at <= now() - interval '30 days'
union all
select 'Friends who start a group, %', round(100.0 * count(*) filter (where exists (
    select from private.started_groups s
    where s.started_by = f.browser_id and s.started_at between f.first_at and f.first_at + interval '60 days'
  )) / nullif(count(*), 0)), 10, count(*)
from friends f where f.first_at <= now() - interval '60 days'
union all
select 'Paid within 14 days, %', round(100.0 * count(*) filter (
    where s.settled_at <= s.expense_at + interval '14 days'
  ) / nullif(count(*), 0)), 40, count(*)
from private.started_groups s where s.active_at is not null and s.expense_at <= now() - interval '14 days'
union all
select 'Seconds for an expense', round(percentile_cont(0.5) within group (order by e.seconds)::numeric, 1), 10, count(e.seconds)
from expenses e;
