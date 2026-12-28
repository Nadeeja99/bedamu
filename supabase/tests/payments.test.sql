begin;
\ir helpers.psql

create function pg_temp.pay(
  id text, amount bigint, version int,
  paid_by text default '1b', paid_to text default '1a', link text default 'a', currency text default 'LKR'
) returns jsonb language sql as $$
  select public.save_payment(repeat(link, 26), pg_temp.id(id), pg_temp.id(paid_by), pg_temp.id(paid_to), amount, currency, version);
$$;
create function pg_temp.summary(answer jsonb) returns text language sql as $$
  select (answer ->> 'version') || ' ' || (answer ->> 'expense_version') || ': '
    || coalesce(string_agg(p ->> 'amount', ', '), 'none')
  from jsonb_array_elements(answer -> 'payments') p;
$$;
create function pg_temp.save_food(amount bigint, version int) returns jsonb language sql as $$
  select public.save_expense(
    repeat('a', 26), pg_temp.id('e1'), 'Food', '2027-02-15', amount, 'LKR', pg_temp.id('1a'), 'exact',
    jsonb_build_array(jsonb_build_object('member_id', pg_temp.id('1b'), 'amount', amount)), version);
$$;
grant execute on all functions in schema pg_temp to anon;

set local role anon;
select isnt(pg_temp.new_group(1, 'a', 'c'), null, 'creates a group');
select isnt(pg_temp.new_group(2, 'b', 'd'), null, 'creates another group');
select is(pg_temp.summary(pg_temp.save_food(100000, null)), '2 1: none', 'Bimal owes Amal 1,000');

-- Paying
select is(
  pg_temp.pay('f1', 60000, 2) -> 'payments',
  jsonb_build_array(jsonb_build_object(
    'id', pg_temp.id('f1'), 'from_member_id', pg_temp.id('1b'), 'to_member_id', pg_temp.id('1a'),
    'amount', 60000, 'currency', 'LKR', 'expense_version', 1)),
  'saves a payment with the expense version it belongs to');
select is(pg_temp.summary(pg_temp.pay('f1', 60000, 2)), '3 1: 60000', 'the same request again changes nothing');
select pg_temp.fails($$select pg_temp.pay('f2', 60000, 2)$$, 409, 'stale', 'a second person cannot pay the same line');
select is(pg_temp.summary(public.get_group(repeat('a', 26))), '3 1: 60000', 'so it is saved once');
select is(pg_temp.summary(pg_temp.pay('f2', 40000, 3)), '4 1: 60000, 40000', 'the next payment uses the new version');
select is(pg_temp.summary(pg_temp.save_food(120000, 1)), '5 2: 60000, 40000', 'editing an expense keeps the payments');
select is(
  (select jsonb_agg(p -> 'expense_version') from jsonb_array_elements(pg_temp.pay('f3', 20000, 5) -> 'payments') p),
  '[1, 1, 2]', 'later payments belong to the new expense version');

-- Rejected
select pg_temp.fails(v.call, 400, 'invalid', v.description) from (values
  ($$select pg_temp.pay('f9', 0, 6)$$, 'rejects a zero payment'),
  ($$select pg_temp.pay('f9', -100, 6)$$, 'rejects a negative payment'),
  ($$select pg_temp.pay('f9', null, 6)$$, 'rejects a missing amount'),
  ($$select pg_temp.pay('f9', 2000000000000001, 6)$$, 'rejects an amount above the limit'),
  ($$select pg_temp.pay('f9', 100, 6, paid_to => '1b')$$, 'nobody can pay themselves')
) v (call, description);
select pg_temp.fails($$select pg_temp.pay('f9', 100, null)$$, 409, 'stale', 'a payment needs the version');
select pg_temp.fails($$select pg_temp.pay('f9', 100, 6, currency => 'USD')$$, 409, 'currency_changed', 'rejects another currency');
select pg_temp.fails($$select pg_temp.pay('f9', 100, 6, paid_by => '2a')$$, 409, 'member_removed', 'nobody from another group can pay');
select pg_temp.fails($$select pg_temp.pay('f9', 100, 6, paid_to => '2a')$$, 409, 'member_removed', 'nobody can pay someone in another group');
select is(pg_temp.summary(public.get_group(repeat('a', 26))), '6 2: 60000, 40000, 20000', 'nothing was saved by these attempts');

-- Undoing
select pg_temp.fails($$select public.undo_payment(repeat('b', 26), pg_temp.id('f1'))$$, 404, 'not_found', 'another group cannot undo it');
select is(pg_temp.summary(public.undo_payment(repeat('a', 26), pg_temp.id('f1'))), '7 2: 40000, 20000', 'undoes one payment and keeps the others');
select is(pg_temp.summary(public.undo_payment(repeat('a', 26), pg_temp.id('f1'))), '7 2: 40000, 20000', 'undoing it again changes nothing');
select pg_temp.fails($$select pg_temp.pay('f1', 60000, 7)$$, 404, 'not_found', 'a late repeat does not bring it back');
select is(pg_temp.summary(pg_temp.pay('f4', 60000, 7)), '8 2: 40000, 20000, 60000', 'it can be paid again as a new payment');
select pg_temp.fails($$select public.undo_payment(repeat('a', 26), pg_temp.id('f9'))$$, 404, 'not_found', 'an unknown payment cannot be undone');
select is(pg_temp.summary(public.get_group(repeat('b', 26))), '1 0: none', 'the other group stays the same');

select is(pg_temp.summary(pg_temp.pay('f2', 500, 1, paid_by => '2b', paid_to => '2a', link => 'b')), '2 0: 500', 'an ID used by another group is a new payment here');

-- Removed people
select isnt(public.save_member(repeat('a', 26), pg_temp.id('1c'), 'Chathu'), null, 'adds Chathu');
select isnt(public.remove_member(repeat('a', 26), pg_temp.id('1c')), null, 'removes Chathu');
select pg_temp.fails($$select pg_temp.pay('f9', 100, 10, paid_by => '1c')$$, 409, 'member_removed', 'a removed person cannot pay');

-- Limit. 4 payments so far, one of them undone.
set local role postgres;
insert into private.payments (group_id, id, from_member_id, to_member_id, amount, currency, expense_version)
select pg_temp.id('1'), gen_random_uuid(), pg_temp.id('1b'), pg_temp.id('1a'), 1, 'LKR', 2 from generate_series(5, 1999);
set local role anon;
select is(jsonb_array_length(pg_temp.pay('f5', 1, 10) -> 'payments'), 1999, 'a group can have 2,000 payments, counting undone ones');
select pg_temp.fails($$select pg_temp.pay('f6', 1, 11)$$, 409, 'too_many_payments', 'but not more');

select * from finish();
rollback;
