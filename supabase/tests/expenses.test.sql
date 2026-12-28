begin;
\ir helpers.psql

-- Shares written as {"1a": 100}.
create function pg_temp.shares(short jsonb) returns jsonb language sql as $$
  select coalesce(jsonb_agg(jsonb_build_object('member_id', pg_temp.id(key), 'amount', value)), '[]') from jsonb_each(short);
$$;
create function pg_temp.save(
  id text, amount bigint, shares jsonb,
  version int default null, paid_by text default '1a', title text default ' Food ',
  link text default 'a', currency text default 'LKR', spent_on date default '2027-02-15', split_type text default 'exact'
) returns jsonb language sql as $$
  select public.save_expense(
    repeat(link, 26), pg_temp.id(id), title, spent_on, amount, currency, pg_temp.id(paid_by),
    split_type, pg_temp.shares(shares), version);
$$;
create function pg_temp.titles(answer jsonb) returns text language sql as $$
  select string_agg(e ->> 'title', ', ') from jsonb_array_elements(answer -> 'expenses') e;
$$;
create function pg_temp.versions(answer jsonb) returns text language sql as $$
  select (answer ->> 'version') || ' ' || (answer ->> 'expense_version');
$$;
grant execute on all functions in schema pg_temp to anon;

set local role anon;
select isnt(pg_temp.new_group(1, 'a', 'c'), null, 'creates a group');
select isnt(pg_temp.new_group(2, 'b', 'd'), null, 'creates another group');

-- Adding
select is(
  pg_temp.save('e1', 100000, '{"1a": 50000, "1b": 50000}') -> 'expenses',
  jsonb_build_array(jsonb_build_object(
    'id', pg_temp.id('e1'), 'title', 'Food', 'spent_on', '2027-02-15', 'amount', 100000, 'currency', 'LKR',
    'paid_by_member_id', pg_temp.id('1a'), 'split_type', 'exact', 'version', 1,
    'shares', jsonb_build_array(
      jsonb_build_object('member_id', pg_temp.id('1a'), 'amount', 50000),
      jsonb_build_object('member_id', pg_temp.id('1b'), 'amount', 50000)))),
  'adds an expense');
select is(pg_temp.versions(public.get_group(repeat('a', 26))), '2 1', 'the group and its expenses have a new version');
select is(pg_temp.save('e1', 100000, '{"1a": 50000, "1b": 50000}'), public.get_group(repeat('a', 26)), 'the same request again returns the same group');
select is(pg_temp.versions(public.get_group(repeat('a', 26))), '2 1', 'and changes nothing');
select is(pg_temp.titles(pg_temp.save('e2', 112000, '{"1b": 112000}', title => 'Beer')), 'Food, Beer', 'the payer does not have to share the expense');
select is(pg_temp.titles(pg_temp.save('e3', 100, '{"1a": 100, "1b": 0}', title => '', spent_on => '2027-02-16')), ', Food, Beer', 'a title is optional, and the newest day comes first');
select is(jsonb_array_length(public.get_group(repeat('b', 26)) -> 'expenses'), 0, 'the other group does not see them');

-- Rejected
select pg_temp.fails(v.call, 400, 'invalid', v.description) from (values
  ($$select pg_temp.save('e9', 1000, '{"1a": 500, "1b": 499}')$$, 'rejects shares that are too low'),
  ($$select pg_temp.save('e9', 1000, '{"1a": 500, "1b": 501}')$$, 'rejects shares that are too high'),
  ($$select pg_temp.save('e9', 1000, '{"1a": 1100, "1b": -100}')$$, 'rejects a negative share'),
  ($$select pg_temp.save('e9', 1000, '{"1a": 500.5, "1b": 499.5}')$$, 'rejects part of a cent'),
  ($$select pg_temp.save('e9', 1000, '{"1a": 1000, "1b": null}')$$, 'rejects a missing share amount'),
  ($$select pg_temp.save('e9', 1000, '{}')$$, 'rejects an expense nobody shares'),
  ($$select pg_temp.save('e9', 0, '{"1a": 0}')$$, 'rejects a zero expense'),
  ($$select pg_temp.save('e9', null, '{"1a": 100}')$$, 'rejects a missing amount'),
  ($$select pg_temp.save('e9', 1000000000001, '{"1a": 1000000000001}')$$, 'rejects an amount above the limit'),
  ($$select pg_temp.save('e9', 100, '{"1a": 100}', split_type => 'other')$$, 'rejects an unknown kind of split'),
  ($$select pg_temp.save('e9', 100, '{"1a": 100}', title => repeat('a', 101))$$, 'rejects a very long title'),
  ($$select pg_temp.save('e9', 100, '{"1a": 100}', title => null)$$, 'rejects a missing title'),
  ($$select pg_temp.save('e9', 100, '{"1a": 100}', spent_on => 'infinity')$$, 'rejects a date without an end'),
  ($$select pg_temp.save('e9', 100, '{"1a": 100}', spent_on => null)$$, 'rejects a missing date'),
  ($$select public.save_expense(repeat('a', 26), pg_temp.id('e9'), '', '2027-02-15', 200, 'LKR', pg_temp.id('1a'), 'exact',
      pg_temp.shares('{"1a": 100}') || pg_temp.shares('{"1a": 100}'))$$, 'rejects a person listed twice')
) v (call, description);
select pg_temp.fails($$select pg_temp.save('e9', 100, '{"1a": 100}', currency => 'USD')$$, 409, 'currency_changed', 'rejects an amount in another currency');
select pg_temp.fails($$select pg_temp.save('e9', 100, '{"1a": 100}', paid_by => '2a')$$, 409, 'member_removed', 'the payer cannot come from another group');
select pg_temp.fails($$select pg_temp.save('e9', 100, '{"2a": 100}')$$, 409, 'member_removed', 'nobody from another group can share it');
select is(pg_temp.versions(public.get_group(repeat('a', 26))), '4 3', 'nothing was saved by these attempts');

-- Editing
select is(pg_temp.versions(pg_temp.save('e1', 100000, '{"1a": 50000, "1b": 50000}', 1, title => 'Dinner', spent_on => '2027-02-14')), '5 3',
  'fixing a title or date does not change who pays whom');
select is(pg_temp.titles(public.get_group(repeat('a', 26))), ', Beer, Dinner', 'the new title and date are saved');
select pg_temp.fails($$select pg_temp.save('e1', 200000, '{"1a": 100000, "1b": 100000}', 1)$$, 409, 'stale', 'an old version cannot be edited');
select pg_temp.fails($$select pg_temp.save('e1', 200000, '{"1a": 100000, "1b": 100000}')$$, 409, 'stale', 'editing needs the version');
select is(
  (select jsonb_build_object('amount', e -> 'amount', 'shares', e -> 'shares', 'version', e -> 'version')
   from jsonb_array_elements(pg_temp.save('e1', 200000, '{"1b": 200000}', 2, title => 'Dinner', spent_on => '2027-02-14') -> 'expenses') e
   where e ->> 'title' = 'Dinner'),
  jsonb_build_object('amount', 200000, 'shares', pg_temp.shares('{"1b": 200000}'), 'version', 3),
  'changes the amount and who shares it');
select is(pg_temp.versions(pg_temp.save('e1', 200000, '{"1b": 200000}', 2, title => 'Dinner', spent_on => '2027-02-14')), '6 4', 'repeating the edit changes nothing');
select is(pg_temp.versions(pg_temp.save('e1', 200000, '{"1a": 200000}', 3, title => 'Dinner')), '7 5', 'changing only who shares it counts as a money change');
select is(pg_temp.versions(pg_temp.save('e1', 200000, '{"1a": 200000}', 4, title => 'Dinner', paid_by => '1b')), '8 6', 'changing only the payer counts too');
select is(pg_temp.versions(pg_temp.save('e1', 200000, '{"1a": 200000}', 5, title => 'Dinner', paid_by => '1b', split_type => 'equal')), '9 6', 'changing only the kind of split does not');
select pg_temp.fails($$select pg_temp.save('e1', 200000, '{"1a": 100000}', 6)$$, 400, 'invalid', 'an edit must add up too');
select pg_temp.fails($$select pg_temp.save('e1', 200001, '{"1a": 200000}', 6, title => 'Dinner', paid_by => '1b', split_type => 'equal')$$, 400, 'invalid', 'the total cannot change without the shares');
select pg_temp.fails($$select pg_temp.save('e9', 100, '{"1a": 100}', 1)$$, 404, 'not_found', 'an expense that does not exist cannot be edited');

-- A link reaches only its own group
select pg_temp.fails($$select public.delete_expense(repeat('b', 26), pg_temp.id('e1'), 6)$$, 404, 'not_found', 'another group cannot delete it');
select pg_temp.fails($$select public.restore_expense(repeat('b', 26), pg_temp.id('e1'))$$, 404, 'not_found', 'another group cannot restore it');
select pg_temp.fails($$select pg_temp.save('e1', 100, '{"2a": 100}', 6, paid_by => '2a', link => 'b')$$, 404, 'not_found', 'another group cannot edit it');

-- Deleting and restoring
select pg_temp.fails($$select public.delete_expense(repeat('a', 26), pg_temp.id('e1'), 5)$$, 409, 'stale', 'an old version cannot be deleted');
select is(pg_temp.titles(public.delete_expense(repeat('a', 26), pg_temp.id('e1'), 6)), ', Beer', 'deletes an expense');
select is(pg_temp.versions(public.delete_expense(repeat('a', 26), pg_temp.id('e1'), 6)), '10 7', 'deleting it again changes nothing');
select pg_temp.fails($$select pg_temp.save('e1', 200000, '{"1a": 200000}')$$, 404, 'not_found', 'a late repeat of "add" does not bring it back');
select is(
  (select e - 'spent_on' - 'id' from jsonb_array_elements(public.restore_expense(repeat('a', 26), pg_temp.id('e1')) -> 'expenses') e where e ->> 'title' = 'Dinner'),
  jsonb_build_object('title', 'Dinner', 'amount', 200000, 'currency', 'LKR', 'paid_by_member_id', pg_temp.id('1b'),
    'split_type', 'equal', 'version', 8, 'shares', pg_temp.shares('{"1a": 200000}')),
  'undo brings it back with its shares');
select is(pg_temp.versions(public.restore_expense(repeat('a', 26), pg_temp.id('e1'))), '11 8', 'restoring it again changes nothing');
select pg_temp.fails($$select public.delete_expense(repeat('a', 26), pg_temp.id('e9'), 1)$$, 404, 'not_found', 'an unknown expense cannot be deleted');

-- Removed people
select isnt(public.save_member(repeat('a', 26), pg_temp.id('1c'), 'Chathu'), null, 'adds Chathu');
select isnt(pg_temp.save('e4', 100, '{"1c": 100}', title => 'Tonic'), null, 'Chathu shares an expense');
select isnt(public.delete_expense(repeat('a', 26), pg_temp.id('e4'), 1), null, 'it is deleted');
select is(pg_temp.names(public.remove_member(repeat('a', 26), pg_temp.id('1c'))), 'Amal, Bimal', 'then Chathu can be removed');
select pg_temp.fails($$select public.restore_expense(repeat('a', 26), pg_temp.id('e4'))$$, 409, 'member_removed', 'an expense of a removed person cannot be restored');
select pg_temp.fails($$select pg_temp.save('e9', 100, '{"1c": 100}')$$, 409, 'member_removed', 'a removed person cannot share a new expense');
select pg_temp.fails($$select pg_temp.save('e9', 100, '{"1a": 100}', paid_by => '1c')$$, 409, 'member_removed', 'a removed person cannot pay for a new expense');

-- Limit. 4 expenses so far, one of them deleted.
set local role postgres;
insert into private.expenses (group_id, id, spent_on, amount, currency, paid_by_member_id, split_type)
select pg_temp.id('1'), gen_random_uuid(), '2027-01-01', 100, 'LKR', pg_temp.id('1a'), 'exact' from generate_series(5, 1999);
insert into private.expense_shares (group_id, expense_id, member_id, amount, currency)
select e.group_id, e.id, pg_temp.id('1a'), 100, 'LKR' from private.expenses e where e.spent_on = '2027-01-01';
set local role anon;
select is(jsonb_array_length(pg_temp.save('e5', 100, '{"1a": 100}') -> 'expenses'), 1999, 'a group can have 2,000 expenses, counting deleted ones');
select pg_temp.fails($$select pg_temp.save('e6', 100, '{"1a": 100}')$$, 409, 'too_many_expenses', 'but not more');

-- The table's own check agrees with everything saved above.
select lives_ok('set constraints all immediate', 'every saved expense adds up');

select * from finish();
rollback;
