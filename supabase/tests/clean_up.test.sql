begin;
\ir helpers.psql

create function pg_temp.new_expense(no int, letter text) returns jsonb language sql as $$
  select public.save_expense(
    repeat(letter, 26), pg_temp.id('e' || no), 'Food', '2027-02-15', 100, 'LKR', pg_temp.id(left(no::text, 1) || 'a'), 'exact',
    jsonb_build_array(jsonb_build_object('member_id', pg_temp.id(left(no::text, 1) || 'b'), 'amount', 100)));
$$;
create function pg_temp.rows_of(no int) returns text language sql as $$
  select format('%s group, %s people, %s expenses, %s shares, %s payments',
    (select count(*) from private.groups where id = pg_temp.id(no::text)),
    (select count(*) from private.members where group_id = pg_temp.id(no::text)),
    (select count(*) from private.expenses where group_id = pg_temp.id(no::text)),
    (select count(*) from private.expense_shares where group_id = pg_temp.id(no::text)),
    (select count(*) from private.payments where group_id = pg_temp.id(no::text)));
$$;

-- Group 1 stays in use. Group 2 is deleted by its creator.
select pg_temp.new_group(1, 'a', 'c'), pg_temp.new_group(2, 'b', 'd') \g /dev/null
select pg_temp.new_expense(11, 'a'), pg_temp.new_expense(12, 'a'), pg_temp.new_expense(21, 'b') \g /dev/null
select public.save_member(repeat('a', 26), pg_temp.id('1d'), 'Dilini') \g /dev/null
select public.remove_member(repeat('a', 26), pg_temp.id('1d')) \g /dev/null
select public.save_payment(repeat('a', 26), pg_temp.id('f' || n), pg_temp.id('1b'), pg_temp.id('1a'), 100, 'LKR',
  (public.get_group(repeat('a', 26)) ->> 'version')::int)
from generate_series(1, 1) n \g /dev/null
select public.undo_payment(repeat('a', 26), pg_temp.id('f1')) \g /dev/null
select public.delete_expense(repeat('a', 26), pg_temp.id('e12'), 1) \g /dev/null
select public.record_event(repeat('a', 26), pg_temp.id('9'), 'expense_added', pg_temp.id('8')) \g /dev/null
select public.delete_group(repeat('b', 26), repeat('d', 26)) \g /dev/null

select private.clean_up(now() + interval '29 days') \g /dev/null
select is(pg_temp.rows_of(1), '1 group, 3 people, 2 expenses, 2 shares, 1 payments', 'after 29 days, deleted rows can still be undone');
select is(pg_temp.rows_of(2), '1 group, 2 people, 1 expenses, 1 shares, 0 payments', 'after 29 days, a deleted group is still there');

create temporary table before_clean_up as select public.get_group(repeat('a', 26)) as answer;
select private.clean_up(now() + interval '31 days') \g /dev/null
select is(pg_temp.rows_of(1), '1 group, 2 people, 1 expenses, 1 shares, 0 payments', 'after 31 days, deleted rows are gone');
select is(pg_temp.rows_of(2), '0 group, 0 people, 0 expenses, 0 shares, 0 payments', 'after 31 days, a deleted group is gone completely');
select is(public.get_group(repeat('a', 26)), (select answer from before_clean_up), 'people see no difference');

-- 12 months, counted from the last time that somebody opened the group
select private.clean_up(now() + interval '12 months' - interval '1 day') \g /dev/null
select is(pg_temp.rows_of(1), '1 group, 2 people, 1 expenses, 1 shares, 0 payments', 'a group stays for 12 months');
select is((select count(*)::int from private.product_events where id = pg_temp.id('9')), 1, 'counts stay for 12 months');

update private.groups set created_at = now() - interval '11 months', last_opened_at = now() - interval '11 months' where id = pg_temp.id('1');
select public.get_group(repeat('a', 26), 1000) \g /dev/null
select private.clean_up(now() + interval '2 months') \g /dev/null
select is(pg_temp.rows_of(1), '1 group, 2 people, 1 expenses, 1 shares, 0 payments', 'opening a group starts the 12 months again');

select private.clean_up(now() + interval '12 months' + interval '1 day') \g /dev/null
select is(pg_temp.rows_of(1), '0 group, 0 people, 0 expenses, 0 shares, 0 payments', 'a group that nobody opened for 12 months is gone completely');
select is((select count(*)::int from private.product_events where id = pg_temp.id('9')), 0, 'counts are deleted after 12 months');

-- A removed person who is still part of something must not stop the clean-up.
select pg_temp.new_group(3, 'e', 'f'), pg_temp.new_expense(31, 'e') \g /dev/null
update private.members set deleted_at = now() where group_id = pg_temp.id('3');
select lives_ok($$select private.clean_up(now() + interval '31 days')$$, 'a removed person who is still needed is skipped');
select is(pg_temp.rows_of(3), '1 group, 2 people, 1 expenses, 1 shares, 0 payments', 'and nothing is lost');

select results_eq(
  $$select jobname::text, active from cron.job where jobname like 'clean-up%' order by 1$$,
  $$values ('clean-up', true), ('clean-up-addresses', true), ('clean-up-job-history', true)$$,
  'the jobs are scheduled');
select is(
  (select command from cron.job where jobname = 'clean-up'), 'select private.clean_up()', 'every night, with the real time');

select * from finish();
rollback;
