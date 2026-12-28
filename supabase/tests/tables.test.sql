begin;
-- The CLI connects to an online project as a temporary user, so choose the owner and the path here.
set local role postgres;
set local search_path = public, extensions;
-- If the connection drops, let go of the tables soon.
set local idle_in_transaction_session_timeout = '30s';
create extension if not exists pgtap with schema extensions;
select no_plan();

-- Two groups. IDs end in the group's number and the person's letter.
insert into private.groups (id, name, currency, code_hash, creator_code_hash) values
  ('00000000-0000-4000-8000-000000000001', 'Night out', 'LKR', sha256('link 1'), sha256('creator 1')),
  ('00000000-0000-4000-8000-000000000002', 'Lunch', 'LKR', sha256('link 2'), sha256('creator 2'));

insert into private.members (group_id, id, name, position) values
  ('00000000-0000-4000-8000-000000000001', '00000000-0000-4000-8000-00000000001a', 'Amal', 0),
  ('00000000-0000-4000-8000-000000000001', '00000000-0000-4000-8000-00000000001b', 'Bimal', 1),
  ('00000000-0000-4000-8000-000000000002', '00000000-0000-4000-8000-00000000002a', 'Amal', 0);

-- Saves an expense with its shares, then runs the checks that normally wait for the commit.
create function pg_temp.save_expense(
  amount bigint,
  shares jsonb,
  id uuid default gen_random_uuid(),
  group_no int default 1,
  paid_by text default '1a',
  currency text default 'LKR',
  share_currency text default 'LKR'
) returns void language plpgsql as $$
declare
  group_id uuid := ('00000000-0000-4000-8000-00000000000' || group_no)::uuid;
begin
  set constraints all deferred;
  insert into private.expenses
    (group_id, id, title, spent_on, amount, currency, paid_by_member_id, split_type)
  values
    (group_id, id, 'Food', '2027-02-15', amount, currency,
     ('00000000-0000-4000-8000-0000000000' || paid_by)::uuid, 'exact');
  insert into private.expense_shares (group_id, expense_id, member_id, amount, currency)
  select group_id, id, ('00000000-0000-4000-8000-0000000000' || key)::uuid, value::bigint, share_currency
  from jsonb_each_text(shares);
  set constraints all immediate;
end;
$$;

create function pg_temp.pay(
  from_member text, to_member text, amount bigint, currency text default 'LKR'
) returns void language sql as $$
  insert into private.payments
    (group_id, id, from_member_id, to_member_id, amount, currency, expense_version)
  values
    ('00000000-0000-4000-8000-000000000001', gen_random_uuid(),
     ('00000000-0000-4000-8000-0000000000' || from_member)::uuid,
     ('00000000-0000-4000-8000-0000000000' || to_member)::uuid,
     amount, currency, 1);
$$;

-- Totals
select lives_ok(
  $$select pg_temp.save_expense(550000, '{"1a": 275000, "1b": 275000}', '00000000-0000-4000-8000-0000000000e1')$$,
  'saves an expense whose shares add up');
select lives_ok(
  $$select pg_temp.save_expense(100, '{"1a": 100, "1b": 0}')$$,
  'a share can be zero');
select lives_ok(
  $$select pg_temp.save_expense(112000, '{"1b": 112000}')$$,
  'the payer does not have to share the expense');
select throws_ok(
  $$select pg_temp.save_expense(1000, '{"1a": 500, "1b": 499}')$$,
  '23514', 'Shares do not add up to the expense', 'rejects shares that are too low');
select throws_ok(
  $$select pg_temp.save_expense(1000, '{"1a": 500, "1b": 501}')$$,
  '23514', 'Shares do not add up to the expense', 'rejects shares that are too high');
select throws_ok(
  $$select pg_temp.save_expense(1000, '{}')$$,
  '23514', 'Shares do not add up to the expense', 'rejects an expense nobody shares');
select throws_ok(
  $$select pg_temp.save_expense(1000, '{"1a": 1100, "1b": -100}')$$,
  '23514', null, 'rejects a negative share, even if the total is right');
select throws_ok(
  $$update private.expenses set amount = 550001 where id = '00000000-0000-4000-8000-0000000000e1'$$,
  '23514', 'Shares do not add up to the expense', 'rejects changing only the total');
select throws_ok(
  $$update private.expense_shares set amount = 275001
    where expense_id = '00000000-0000-4000-8000-0000000000e1' and member_id = '00000000-0000-4000-8000-00000000001a'$$,
  '23514', 'Shares do not add up to the expense', 'rejects changing only a share');
select throws_ok(
  $$delete from private.expense_shares
    where expense_id = '00000000-0000-4000-8000-0000000000e1' and member_id = '00000000-0000-4000-8000-00000000001a'$$,
  '23514', 'Shares do not add up to the expense', 'rejects removing a share');

-- Amounts
select throws_ok($$select pg_temp.save_expense(0, '{"1a": 0}')$$, '23514', null, 'rejects a zero expense');
select throws_ok($$select pg_temp.save_expense(-5, '{"1a": -5}')$$, '23514', null, 'rejects a negative expense');
select throws_ok(
  $$select pg_temp.save_expense(1000000000001, '{"1a": 1000000000001}')$$,
  '23514', null, 'rejects an amount above the limit');
select throws_ok($$select pg_temp.pay('1b', '1a', 0)$$, '23514', null, 'rejects a zero payment');
select throws_ok($$select pg_temp.pay('1a', '1a', 100)$$, '23514', null, 'nobody can pay themselves');
select lives_ok($$select pg_temp.pay('1b', '1a', 275000)$$, 'records a payment');

-- Other groups
select throws_ok(
  $$select pg_temp.save_expense(1000, '{"1a": 1000}', paid_by => '2a')$$,
  '23503', null, 'the payer cannot come from another group');
select throws_ok(
  $$select pg_temp.save_expense(1000, '{"1a": 500, "2a": 500}')$$,
  '23503', null, 'nobody from another group can share an expense');
select throws_ok(
  $$select pg_temp.pay('1b', '2a', 100)$$, '23503', null, 'nobody can pay someone in another group');
select throws_ok(
  $$select pg_temp.pay('2a', '1a', 100)$$, '23503', null, 'nobody from another group can pay');
select throws_ok(
  $$insert into private.expense_shares values
    ('00000000-0000-4000-8000-000000000002', '00000000-0000-4000-8000-0000000000e1',
     '00000000-0000-4000-8000-00000000002a', 0, 'LKR')$$,
  '23503', null, 'a share cannot point to another group''s expense');

-- Currencies
select throws_ok(
  $$select pg_temp.save_expense(1000, '{"1a": 1000}', currency => 'USD', share_currency => 'USD')$$,
  '23503', null, 'an expense must use the group''s currency');
select throws_ok(
  $$select pg_temp.save_expense(1000, '{"1a": 1000}', share_currency => 'USD')$$,
  '23503', null, 'a share must use the expense''s currency');
select throws_ok(
  $$select pg_temp.pay('1b', '1a', 100, 'USD')$$,
  '23503', null, 'a payment must use the group''s currency');
select throws_ok(
  $$update private.groups set currency = 'USD' where id = '00000000-0000-4000-8000-000000000001'$$,
  '23503', null, 'the currency cannot change once there is an expense');
select lives_ok(
  $$update private.groups set currency = 'USD' where id = '00000000-0000-4000-8000-000000000002'$$,
  'the currency can change while the group is empty');

-- People and repeated requests
select throws_ok(
  $$insert into private.members (group_id, id, name, position) values
    ('00000000-0000-4000-8000-000000000001', gen_random_uuid(), 'AMAL', 2)$$,
  '23505', null, 'names are unique in a group, ignoring case');
select throws_ok(
  $$insert into private.members (group_id, id, name, position) values
    ('00000000-0000-4000-8000-000000000001', gen_random_uuid(), '  ', 2)$$,
  '23514', null, 'a name cannot be blank');
select throws_ok(
  $$delete from private.members where id = '00000000-0000-4000-8000-00000000001b'$$,
  '23503', null, 'a person with expenses cannot be deleted');
select throws_ok(
  $$select pg_temp.save_expense(100, '{"1a": 100}', '00000000-0000-4000-8000-0000000000e1')$$,
  '23505', null, 'the same expense cannot be added twice');
select lives_ok(
  $$delete from private.expenses where id = '00000000-0000-4000-8000-0000000000e1'$$,
  'removing an expense for good removes its shares');

-- Codes and other values
select throws_ok(
  $$update private.groups set code_hash = 'link 1' where id = '00000000-0000-4000-8000-000000000001'$$,
  '23514', null, 'a link code cannot be stored without hashing it');
select throws_ok(
  $$update private.groups set creator_code_hash = 'creator 1' where id = '00000000-0000-4000-8000-000000000001'$$,
  '23514', null, 'a creator code cannot be stored without hashing it');
select throws_ok(
  $$update private.groups set code_hash = sha256('link 1') where id = '00000000-0000-4000-8000-000000000002'$$,
  '23505', null, 'two groups cannot share a link');
select throws_ok(
  $$update private.groups set currency = 'usd' where id = '00000000-0000-4000-8000-000000000002'$$,
  '23514', null, 'a currency is a three-letter code');
select throws_ok(
  $$update private.groups set name = ' '$$, '23514', null, 'a group name cannot be blank');
select throws_ok(
  $$insert into private.members (group_id, id, name, position)
    values (gen_random_uuid(), gen_random_uuid(), 'Chathu', 0)$$,
  '23503', null, 'a person must belong to a group');
select throws_ok(
  $$update private.members set position = -1$$, '23514', null, 'a position cannot be negative');
select throws_ok(
  $$update private.expenses set split_type = 'other'$$, '23514', null, 'a split is equal or exact');
select throws_ok(
  $$update private.expenses set title = repeat('a', 101)$$, '23514', null, 'a title has a length limit');
select throws_ok(
  $$update private.payments set expense_version = -1$$, '23514', null, 'an expense version cannot be negative');
select throws_ok(
  $$insert into private.product_events (id, name, browser_id)
    values (gen_random_uuid(), 'Amal paid', gen_random_uuid())$$,
  '23514', null, 'an event name is a short fixed word');
select throws_ok(
  $$insert into private.product_events (id, name, browser_id, properties)
    values (gen_random_uuid(), 'saved', gen_random_uuid(), jsonb_build_object('a', repeat('a', 500)))$$,
  '23514', null, 'event details have a size limit');

-- Access
select is_empty(
  $$select t.relname, r.role, p.privilege
    from pg_class t
    cross join unnest(array['anon', 'authenticated', 'service_role']) r (role)
    cross join unnest(array['select', 'insert', 'update', 'delete', 'truncate', 'references', 'trigger']) p (privilege)
    where t.relnamespace in ('private'::regnamespace, 'public'::regnamespace)
      and t.relkind in ('r', 'p', 'v', 'm', 'f')
      and has_table_privilege(r.role, t.oid, p.privilege)$$,
  'browser roles have no rights on any table');
select is_empty(
  $$select relname from pg_class
    where relnamespace = 'private'::regnamespace and relkind = 'r' and not relrowsecurity$$,
  'every table has row level security');
select is_empty(
  $$select r.role from unnest(array['anon', 'authenticated', 'service_role']) r (role)
    where has_schema_privilege(r.role, 'private', 'usage')$$,
  'browser roles cannot enter the private schema');
select is_empty(
  $$select p.proname, r.role
    from pg_proc p cross join unnest(array['anon', 'authenticated', 'service_role']) r (role)
    where p.pronamespace in ('private'::regnamespace, 'public'::regnamespace)
      and has_function_privilege(r.role, p.oid, 'execute')$$,
  'browser roles can call only the functions listed here');

-- The app will save through functions like this one, called by a role that cannot see the tables.
create function public.test_save(share bigint) returns void
language sql security definer set search_path = '' as $$
  insert into private.expenses
    (group_id, id, spent_on, amount, currency, paid_by_member_id, split_type)
  values
    ('00000000-0000-4000-8000-000000000001', '00000000-0000-4000-8000-0000000000e2',
     '2027-02-15', 1000, 'LKR', '00000000-0000-4000-8000-00000000001a', 'exact');
  insert into private.expense_shares values
    ('00000000-0000-4000-8000-000000000001', '00000000-0000-4000-8000-0000000000e2',
     '00000000-0000-4000-8000-00000000001a', share, 'LKR');
$$;
grant execute on function public.test_save to anon;
set constraints all deferred;

set local role anon;
select throws_ok('select * from private.groups', '42501', null, 'the browser cannot read a table');
select throws_ok(
  'select public.test_save(999); set constraints all immediate',
  '23514', 'Shares do not add up to the expense', 'the browser cannot save a wrong total');
select lives_ok(
  'select public.test_save(1000); set constraints all immediate',
  'a correct expense passes the check when the browser saves it');
set local role postgres;

select * from finish();
rollback;
