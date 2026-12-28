begin;
\ir helpers.psql

-- Events at a given number of days ago. Groups and browsers are written as short endings of an ID.
create function pg_temp.event(days numeric, name text, group_no text, browser text, properties jsonb default '{}')
returns void language sql as $$
  insert into private.product_events (id, name, browser_id, group_id, properties, created_at)
  values (gen_random_uuid(), name, pg_temp.id(browser), pg_temp.id(group_no), properties, now() - days * interval '1 day');
$$;
create function pg_temp.started(days numeric, group_no text, browser text) returns void language sql as $$
  select pg_temp.event(days, 'group_opened', group_no, browser, '{"owner": true}');
$$;
create function pg_temp.opened(days numeric, group_no text, browser text) returns void language sql as $$
  select pg_temp.event(days, 'group_opened', group_no, browser, '{"owner": false}');
$$;
create function pg_temp.added(days numeric, group_no text, browser text, seconds numeric default 8) returns void language sql as $$
  select pg_temp.event(days, 'expense_added', group_no, browser, jsonb_build_object('seconds', seconds, 'another', false));
$$;
delete from private.product_events;

select results_eq('select done, target from private.beta_goals', 'values (0::bigint, 10), (0, 6), (0, 3), (0, 0)', 'an empty app has reached nothing, and has no wrong amounts');
select results_eq('select result, counted from private.metrics', 'values (null::numeric, 0::bigint), (null, 0), (null, 0), (null, 0), (null, 0), (null, 0)', 'nothing can be measured yet');

-- Group 1, started in browser a1 100 days ago: two friends, paid after 3 days. A week later there is
-- a new group for the next dinner, which nobody else opens.
do $$ begin
  perform pg_temp.started(100, '1', 'a1');
  perform pg_temp.added(100, '1', 'a1', 6);
  perform pg_temp.opened(99.9, '1', 'b1');
  perform pg_temp.opened(99.9, '1', 'b1');
  perform pg_temp.opened(99.8, '1', 'b2');
  perform pg_temp.event(97, 'group_settled', '1', 'a1');
  perform pg_temp.started(93, '2', 'a1');
  perform pg_temp.added(93, '2', 'a1', 10);
end $$;
select results_eq('select done from private.beta_goals', 'values (1::bigint), (1), (1), (0)', 'one person with two dinners counts once, and came back');

-- Group 3: a friend opens it after 10 days, too late for activation. It is never paid.
-- Group 4: nobody adds anything. Its friend b1 starts group 5 after having opened group 1.
-- Group 6 is new, so most metrics must wait.
do $$ begin
  perform pg_temp.started(80, '3', 'a3');
  perform pg_temp.added(80, '3', 'a3', 20);
  perform pg_temp.added(78, '3', 'a3', 30);
  perform pg_temp.opened(70, '3', 'b3');
  perform pg_temp.started(75, '4', 'a4');
  perform pg_temp.opened(75, '4', 'b4');
  perform pg_temp.started(60, '5', 'b1');
  perform pg_temp.started(1, '6', 'a6');
  perform pg_temp.added(1, '6', 'a6', 9);
  perform pg_temp.opened(1, '6', 'b6');
end $$;
select results_eq('select done from private.beta_goals', 'values (3::bigint), (3), (1), (0)', 'two days later is still the same occasion');
select results_eq(
  'select metric, result, counted from private.metrics',
  $$values
    ('Activation, %', 20::numeric, 5::bigint),
    ('Friends for each active group', 1.3, 3),
    ('People who return within 30 days, %', 100, 2),
    ('Friends who start a group, %', 25, 4),
    ('Paid within 14 days, %', 50, 2),
    ('Seconds for an expense', 10, 5)$$,
  'measures each metric, only for groups that are old enough');

-- A night out ends after midnight. Both times are the evening of 1 February 2020 in Sri Lanka.
do $$ begin
  perform pg_temp.started(80, '7', 'a7');
  insert into private.product_events (id, name, browser_id, group_id, properties, created_at) values
    (gen_random_uuid(), 'expense_added', pg_temp.id('a7'), pg_temp.id('7'), '{"seconds": 8}', '2020-02-01 23:30+05:30'),
    (gen_random_uuid(), 'expense_added', pg_temp.id('a7'), pg_temp.id('7'), '{"seconds": 8}', '2020-02-02 01:30+05:30');
end $$;
select results_eq(
  $$select result, counted from private.metrics where metric like 'People who return%'$$, 'values (67::numeric, 3::bigint)', 'after midnight is not another day');

-- Our own groups
insert into private.own_groups values (pg_temp.id('2'));
select results_eq('select done from private.beta_goals', 'values (3::bigint), (2), (0), (0)', 'marking one own group leaves out all groups that browser started');
select is((select count(*) from private.started_groups where group_id in (pg_temp.id('1'), pg_temp.id('2'))), 0::bigint, 'both are gone');

-- Wrong amounts. The tables refuse them at the end of the transaction, and this one never gets there.
select isnt(pg_temp.new_group(9, 'a', 'c'), null, 'creates a group');
insert into private.expenses (group_id, id, spent_on, amount, currency, paid_by_member_id, split_type)
select pg_temp.id('9'), pg_temp.id(e), '2027-02-15', 100, 'LKR', pg_temp.id('9a'), 'exact' from unnest(array['e1', 'e2', 'e3']) e;
insert into private.expense_shares values
  (pg_temp.id('9'), pg_temp.id('e1'), pg_temp.id('9a'), 99, 'LKR'),
  (pg_temp.id('9'), pg_temp.id('e2'), pg_temp.id('9a'), 60, 'LKR'),
  (pg_temp.id('9'), pg_temp.id('e2'), pg_temp.id('9b'), 40, 'LKR');
select is((select done from private.beta_goals where goal like 'Expenses%'), 2::bigint, 'finds shares that do not add up, and expenses without shares');

select * from finish();
rollback;
