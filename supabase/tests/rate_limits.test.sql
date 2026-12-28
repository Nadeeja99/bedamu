begin;
\ir helpers.psql

-- Pretends that the next requests come from this address.
create function pg_temp.from_address(address text, forwarded text default '9.9.9.9') returns void language sql as $$
  select set_config('request.headers',
    json_build_object('cf-connecting-ip', address, 'x-forwarded-for', forwarded || ', ' || address)::text, true);
$$;
create function pg_temp.quick_group(no int) returns jsonb language sql as $$
  select public.create_group(
    pg_temp.id(no::text), 'Night out', 'LKR',
    translate(lpad(no::text, 26, 'a'), '0189', 'wxyz'), translate(lpad(no::text, 26, 'b'), '0189', 'wxyz'),
    jsonb_build_array(jsonb_build_object('id', pg_temp.id(no || 'a'), 'name', 'Amal')));
$$;
grant execute on all functions in schema pg_temp to anon;
set local role anon;

-- New groups
select pg_temp.from_address('192.0.2.1') \g /dev/null
select is((select count(pg_temp.quick_group(n))::int from generate_series(1001, 1030) n), 30, 'one address can start 30 groups in an hour');
select pg_temp.fails('select pg_temp.quick_group(1031)', 429, 'too_many_requests', 'the next group is refused');
select pg_temp.from_address('192.0.2.1', '1.2.3.4') \g /dev/null
select pg_temp.fails('select pg_temp.quick_group(1031)', 429, 'too_many_requests', 'a made-up address in x-forwarded-for does not help');
select isnt(pg_temp.quick_group(1001), null, 'repeating an earlier request still works');

-- 200 people on the same address
select is(
  (select count(public.get_group(translate(lpad((1001 + n % 30)::text, 26, 'a'), '0189', 'wxyz')))::int from generate_series(1, 200) n),
  200, '200 people on a blocked address can still open their links');
select is(
  (select count(public.save_member(translate(lpad('1001', 26, 'a'), '0189', 'wxyz'), gen_random_uuid(), 'P' || n))::int from generate_series(1, 40) n),
  40, 'and still change their groups');

select pg_temp.from_address('192.0.2.2') \g /dev/null
select isnt(pg_temp.quick_group(1031), null, 'another address is not affected');

-- IPv6
select pg_temp.from_address('2001:db8:1:1::1') \g /dev/null
select count(pg_temp.quick_group(n)) from generate_series(2001, 2030) n \g /dev/null
select pg_temp.from_address('2001:db8:1:1:ffff::2') \g /dev/null
select pg_temp.fails('select pg_temp.quick_group(2031)', 429, 'too_many_requests', 'a new IPv6 address in the same home does not help');
select pg_temp.from_address('2001:db8:1:2::1') \g /dev/null
select isnt(pg_temp.quick_group(2031), null, 'another IPv6 network is not affected');

-- Later hours
set local role postgres;
update private.request_counts set hour = hour - interval '1 hour' where network = '192.0.2.1';
set local role anon;
select pg_temp.from_address('192.0.2.1') \g /dev/null
select isnt(pg_temp.quick_group(3001), null, 'an hour later, new groups work again');
set local role postgres;
update private.request_counts set count = 99 where network = '192.0.2.1' and kind = 'group' and hour < date_trunc('hour', now());
set local role anon;
select pg_temp.fails('select pg_temp.quick_group(3002)', 429, 'too_many_requests', 'the limit for a day also counts earlier hours');
select pg_temp.from_address('192.0.2.3') \g /dev/null
select isnt(pg_temp.quick_group(4001), null, 'but not the groups of another address');
select pg_temp.from_address('192.0.2.1') \g /dev/null
set local role postgres;
update private.request_counts set hour = date_trunc('hour', now()) - interval '24 hours' where network = '192.0.2.1' and hour < date_trunc('hour', now());
set local role anon;
select isnt(pg_temp.quick_group(3002), null, 'a day later, the earlier hours no longer count');

-- Changes and events
set local role postgres;
update private.request_counts set count = 2000 where network = '192.0.2.2';
insert into private.request_counts values
  ('192.0.2.2', 'change', date_trunc('hour', now()), 1999), ('192.0.2.2', 'event', date_trunc('hour', now()), 1999);
set local role anon;
select pg_temp.from_address('192.0.2.2') \g /dev/null
select set_config('test.code', translate(lpad('1031', 26, 'a'), '0189', 'wxyz'), true) \g /dev/null
select isnt(public.save_member(current_setting('test.code'), pg_temp.id('7a'), 'Bimal'), null, 'the last allowed change works');
select pg_temp.fails(format('select public.save_member(%L, pg_temp.id(''7b''), ''Chathu'')', current_setting('test.code')), 429, 'too_many_requests', 'the next change is refused');
select is(pg_temp.names(public.get_group(current_setting('test.code'))), 'Amal, Bimal', 'a refused change saves nothing');
select lives_ok(format('select public.record_event(%L, gen_random_uuid(), ''expense_added'', gen_random_uuid())', current_setting('test.code')), 'the last allowed event works');
select pg_temp.fails(format('select public.record_event(%L, gen_random_uuid(), ''expense_added'', gen_random_uuid())', current_setting('test.code')), 429, 'too_many_requests', 'the next event is refused');

-- Privacy
select throws_ok('select * from private.request_counts', '42501', null, 'the browser cannot read addresses');
set local role postgres;
insert into private.request_counts values
  ('192.0.2.9', 'change', date_trunc('hour', now()) - interval '24 hours', 1), ('192.0.2.9', 'change', date_trunc('hour', now()) - interval '23 hours', 1);
do $$ begin execute (select command from cron.job where jobname = 'clean-up-addresses'); end $$;
select is((select count(*)::int from private.request_counts where network = '192.0.2.9'), 1, 'addresses are deleted after a day, and not earlier');
select columns_are('private', 'request_counts', array['network', 'kind', 'hour', 'count'], 'an address is not connected to a group');

select * from finish();
rollback;
