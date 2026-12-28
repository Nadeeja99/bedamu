begin;
\ir helpers.psql

-- One call for every function that takes a link code. %L is the link code.
-- A new function must be added here, or the first test below fails.
create temporary table calls (name text primary key, who text, call text);
insert into calls values
  ('get_group', 'anyone with the link', 'select public.get_group(%L)'),
  ('update_group', 'editors', 'select public.update_group(%L, 1, ''Changed'', ''USD'')'),
  ('save_member', 'editors', 'select public.save_member(%L, pg_temp.id(''1a''), ''Changed'', 1)'),
  ('remove_member', 'editors', 'select public.remove_member(%L, pg_temp.id(''1a''))'),
  ('save_expense', 'editors', 'select public.save_expense(%L, pg_temp.id(''e1''), ''Changed'', ''2027-02-15'', 100, ''LKR'', pg_temp.id(''1a''), ''exact'', jsonb_build_array(jsonb_build_object(''member_id'', pg_temp.id(''1a''), ''amount'', 100)))'),
  ('delete_expense', 'editors', 'select public.delete_expense(%L, pg_temp.id(''e1''), 1)'),
  ('restore_expense', 'editors', 'select public.restore_expense(%L, pg_temp.id(''e1''))'),
  ('save_payment', 'editors', 'select public.save_payment(%L, pg_temp.id(''f1''), pg_temp.id(''1a''), pg_temp.id(''1b''), 100, ''LKR'', 1)'),
  ('undo_payment', 'editors', 'select public.undo_payment(%L, pg_temp.id(''f1''))'),
  ('record_event', 'anyone with the link', 'select public.record_event(%L, gen_random_uuid(), ''expense_added'', gen_random_uuid())'),
  ('set_friends_can_edit', 'creator', 'select public.set_friends_can_edit(%L, repeat(''c'', 26), false)'),
  ('reset_link', 'creator', 'select public.reset_link(%L, repeat(''c'', 26), repeat(''z'', 26))'),
  ('delete_group', 'creator', 'select public.delete_group(%L, repeat(''c'', 26))');
grant select on calls to anon;

select set_eq(
  $$select p.proname::text from pg_proc p
    where p.pronamespace = 'public'::regnamespace and has_function_privilege('anon', p.oid, 'execute')$$,
  $$select name from calls union select 'create_group'$$,
  'every function the browser can call has a permission test');
select is_empty(
  $$select p.proname, r.role
    from pg_proc p cross join unnest(array['authenticated', 'service_role']) r (role)
    where p.pronamespace = 'public'::regnamespace and has_function_privilege(r.role, p.oid, 'execute')$$,
  'no other role can call them');
select is_empty(
  $$select proname from pg_proc
    where pronamespace in ('public'::regnamespace, 'private'::regnamespace)
      and not coalesce(proconfig @> array['search_path=""'], false)$$,
  'every function has an empty search path');

set local role anon;

-- Creating and opening
select is(
  pg_temp.new_group(1, 'a', 'c') - 'id',
  jsonb_build_object(
    'name', 'Night out', 'currency', 'LKR', 'version', 1, 'expense_version', 0, 'friends_can_edit', true, 'expenses', '[]'::jsonb, 'payments', '[]'::jsonb,
    'members', jsonb_build_array(
      jsonb_build_object('id', pg_temp.id('1a'), 'name', 'Amal'),
      jsonb_build_object('id', pg_temp.id('1b'), 'name', 'Bimal'))),
  'creates a group with its people in order, without extra spaces');
select is(pg_temp.new_group(1, 'a', 'c'), public.get_group(repeat('a', 26)),
  'creating it again returns the same group');
select isnt(pg_temp.new_group(2, 'b', 'd'), null, 'creates a second group');
select is(public.get_group(repeat('a', 26), 1), null, 'says when nothing changed');
select isnt(public.get_group(repeat('a', 26), 0), null, 'returns the group when something changed');

select pg_temp.fails($$select pg_temp.new_group(1, 'e', 'c')$$, 404, 'not_found', 'a used group ID does not open the group');
select pg_temp.fails($$select pg_temp.new_group(3, 'a', 'e')$$, 404, 'not_found', 'a used link code does not open the group');
select pg_temp.fails($$select pg_temp.new_group(3, 'a', 'c')$$, 400, 'invalid', 'a used link code cannot make another group');
select pg_temp.fails($$select pg_temp.new_group(3, 'e', 'e')$$, 400, 'invalid', 'the two codes must differ');
select pg_temp.fails($$select pg_temp.new_group(3, '1', 'e')$$, 400, 'invalid', 'a badly formed link code is rejected');
select pg_temp.fails(format('select public.create_group(pg_temp.id(''3''), %L, %L, repeat(''e'', 26), repeat(''f'', 26), %L)', v.name, v.currency, v.members),
  400, 'invalid', v.description)
from (values
  ('', 'LKR', '[{"id": "00000000-0000-4000-8000-00000000003a", "name": "Amal"}]', 'a group needs a name'),
  ('Lunch', 'rupees', '[{"id": "00000000-0000-4000-8000-00000000003a", "name": "Amal"}]', 'a group needs a currency code'),
  ('Lunch', 'LKR', '[]', 'a group needs a person'),
  ('Lunch', 'LKR', '{}', 'people must be a list'),
  ('Lunch', 'LKR', '[{"id": "x", "name": "Amal"}]', 'a person needs a valid ID'),
  ('Lunch', 'LKR', '[{"id": "00000000-0000-4000-8000-00000000003a"}]', 'a person needs a name'),
  ('Lunch', 'LKR', '[{"id": "00000000-0000-4000-8000-00000000003a", "name": "Amal"}, {"id": "00000000-0000-4000-8000-00000000003b", "name": "amal"}]', 'two people cannot share a name'),
  ('Lunch', 'LKR', (select jsonb_agg(jsonb_build_object('id', gen_random_uuid(), 'name', 'P' || n)) from generate_series(1, 51) n)::text, 'a group has at most 50 people')
) v (name, currency, members, description);
select pg_temp.fails($$select public.get_group(repeat('e', 26))$$, 404, 'not_found', 'a rejected group is not saved');

-- Outsiders
select pg_temp.fails(format(c.call, w.code), 404, 'not_found', c.name || ' rejects ' || w.description)
from calls c cross join (values
  (repeat('x', 26), 'a wrong link code'),
  (null, 'a missing link code'),
  (repeat('c', 26), 'the creator code used as a link code'),
  (pg_temp.id('1')::text, 'the group ID used as a link code')
) w (code, description);
select pg_temp.fails(replace(format(c.call, repeat('a', 26)), $$repeat('c', 26)$$, w.code), 404, 'not_found',
  c.name || ' rejects ' || w.description)
from calls c cross join (values
  ($$repeat('d', 26)$$, 'the creator of another group'),
  ($$repeat('a', 26)$$, 'the link code used as a creator code'),
  ('null', 'a missing creator code')
) w (code, description)
where c.who = 'creator';
select is(public.get_group(repeat('a', 26)) - '{id,friends_can_edit,members,expenses,payments}'::text[],
  '{"name": "Night out", "currency": "LKR", "version": 1, "expense_version": 0}',
  'none of these attempts changed the group');

-- A link opens only its own group
select is(pg_temp.names(public.remove_member(repeat('b', 26), pg_temp.id('1a'))), 'Amal, Bimal',
  'removing a person from another group does nothing');
select is(pg_temp.names(public.save_member(repeat('b', 26), pg_temp.id('1a'), 'Chathu')), 'Amal, Bimal, Chathu',
  'an ID from another group makes a new person here');
select is(pg_temp.names(public.get_group(repeat('a', 26))), 'Amal, Bimal', 'the other group stays the same');

-- Renaming, currency and people
select is(public.update_group(repeat('a', 26), 1, ' Dinner ', 'USD') - '{id,friends_can_edit,members,expenses,payments}'::text[],
  '{"name": "Dinner", "currency": "USD", "version": 2, "expense_version": 0}',
  'renames the group and changes its currency');
select is(public.update_group(repeat('a', 26), 1, 'Dinner', 'USD') ->> 'version', '2', 'repeating it changes nothing');
select pg_temp.fails($$select public.update_group(repeat('a', 26), 1, 'Lunch', 'USD')$$, 409, 'stale', 'an old version cannot rename the group');
select pg_temp.fails($$select public.update_group(repeat('a', 26), 2, ' ', 'USD')$$, 400, 'invalid', 'the group name cannot be blank');
select pg_temp.fails($$select public.update_group(repeat('a', 26), 2, 'Dinner', null)$$, 400, 'invalid', 'the currency cannot be missing');

select is(pg_temp.names(public.save_member(repeat('a', 26), pg_temp.id('1c'), 'Chathu')), 'Amal, Bimal, Chathu', 'adds a person at the end');
select is(public.save_member(repeat('a', 26), pg_temp.id('1c'), 'Chathu') ->> 'version', '3', 'adding them again changes nothing');
select pg_temp.fails($$select public.save_member(repeat('a', 26), pg_temp.id('1d'), 'CHATHU')$$, 409, 'name_taken', 'a name can be used once');
select pg_temp.fails($$select public.save_member(repeat('a', 26), pg_temp.id('1d'), ' ')$$, 400, 'invalid', 'a name cannot be blank');
select pg_temp.fails($$select public.save_member(repeat('a', 26), pg_temp.id('1c'), 'Dilini', 2)$$, 409, 'stale', 'an old version cannot rename a person');
select pg_temp.fails($$select public.save_member(repeat('a', 26), pg_temp.id('1c'), 'Dilini')$$, 409, 'stale', 'renaming a person needs the version');
select is(pg_temp.names(public.save_member(repeat('a', 26), pg_temp.id('1c'), 'Dilini', 3)), 'Amal, Bimal, Dilini', 'renames a person');
select is(pg_temp.names(public.remove_member(repeat('a', 26), pg_temp.id('1c'))), 'Amal, Bimal', 'removes a person');
select is(public.remove_member(repeat('a', 26), pg_temp.id('1c')) ->> 'version', '5', 'removing them again changes nothing');
select pg_temp.fails($$select public.save_member(repeat('a', 26), pg_temp.id('1c'), 'Dilini')$$, 404, 'not_found', 'a late repeat does not bring a removed person back');
select is(pg_temp.names(public.save_member(repeat('a', 26), pg_temp.id('1d'), 'Dilini')), 'Amal, Bimal, Dilini', 'a removed name can be used again');

-- Limits. 3 people so far.
select is(
  (select count(public.save_member(repeat('a', 26), gen_random_uuid(), 'P' || n)) from generate_series(4, 50) n),
  47::bigint, 'a group can grow to 50 people');
select pg_temp.fails($$select public.save_member(repeat('a', 26), gen_random_uuid(), 'P51')$$, 409, 'too_many_members', 'a group cannot grow past 50 people');

-- People and currency in use. Group 2 is in LKR and has Amal (2a) and Bimal (2b).
set local role postgres;
insert into private.expenses (group_id, id, spent_on, amount, currency, paid_by_member_id, split_type)
values (pg_temp.id('2'), pg_temp.id('e1'), '2027-02-15', 100, 'LKR', pg_temp.id('2a'), 'exact');
insert into private.expense_shares values (pg_temp.id('2'), pg_temp.id('e1'), pg_temp.id('2b'), 100, 'LKR');
set local role anon;
select pg_temp.fails($$select public.remove_member(repeat('b', 26), pg_temp.id('2a'))$$, 409, 'member_in_use', 'a payer cannot be removed');
select pg_temp.fails($$select public.remove_member(repeat('b', 26), pg_temp.id('2b'))$$, 409, 'member_in_use', 'someone who shares an expense cannot be removed');
select pg_temp.fails($$select public.update_group(repeat('b', 26), 2, 'Night out', 'USD')$$, 409, 'currency_in_use', 'the currency cannot change once there is an expense');
select is(public.update_group(repeat('b', 26), 2, 'Lunch', 'LKR') ->> 'name', 'Lunch', 'the group can still be renamed');

set local role postgres;
update private.expenses set deleted_at = now() where group_id = pg_temp.id('2');
insert into private.payments (group_id, id, from_member_id, to_member_id, amount, currency, expense_version)
values (pg_temp.id('2'), pg_temp.id('f1'), pg_temp.id('2b'), pg_temp.id('2a'), 100, 'LKR', 1);
set local role anon;
select pg_temp.fails($$select public.remove_member(repeat('b', 26), pg_temp.id('2b'))$$, 409, 'member_in_use', 'someone who paid cannot be removed');
select pg_temp.fails($$select public.remove_member(repeat('b', 26), pg_temp.id('2a'))$$, 409, 'member_in_use', 'someone who was paid cannot be removed');
select pg_temp.fails($$select public.update_group(repeat('b', 26), 3, 'Lunch', 'USD')$$, 409, 'currency_in_use', 'the currency cannot change once there is a payment');

set local role postgres;
update private.payments set deleted_at = now() where group_id = pg_temp.id('2');
set local role anon;
select is(public.update_group(repeat('b', 26), 3, 'Lunch', 'USD') ->> 'currency', 'USD', 'the currency can change after everything was deleted');

-- Resetting the link
select is(public.reset_link(repeat('a', 26), repeat('c', 26), repeat('g', 26)) ->> 'name', 'Dinner', 'the creator can reset the link');
select is(public.reset_link(repeat('a', 26), repeat('c', 26), repeat('g', 26)), public.get_group(repeat('g', 26)), 'repeating it returns the same group');
select pg_temp.fails(format(c.call, repeat('a', 26)), 404, 'not_found', c.name || ' rejects the old link')
from calls c;
select pg_temp.fails($$select public.reset_link(repeat('g', 26), repeat('c', 26), 'short')$$, 400, 'invalid', 'the new code must be well formed');
select pg_temp.fails($$select public.reset_link(repeat('g', 26), repeat('c', 26), repeat('c', 26))$$, 400, 'invalid', 'the creator code cannot become the link');
select pg_temp.fails($$select public.reset_link(repeat('g', 26), repeat('c', 26), repeat('b', 26))$$, 400, 'invalid', 'the link of another group cannot be taken');

-- Opening keeps a group from being cleaned up
set local role postgres;
update private.groups set last_opened_at = now() - interval '300 days' where id = pg_temp.id('1');
set local role anon;
select isnt(public.get_group(repeat('g', 26)), null, 'opens the group with the new link');
set local role postgres;
select is((select last_opened_at from private.groups where id = pg_temp.id('1')), now(), 'opening a group is remembered');

-- A group that only its owner can change
set local role anon;
select is(
  public.create_group(pg_temp.id('5'), 'Dinner', 'LKR', repeat('h', 26), repeat('i', 26),
    jsonb_build_array(jsonb_build_object('id', pg_temp.id('5a'), 'name', 'Amal')), friends_can_edit => false) -> 'friends_can_edit',
  'false', 'creates a group that only its owner can change');
select pg_temp.fails(format(c.call, repeat('h', 26)), 403, 'owner_only', c.name || ' refuses a friend')
from calls c where c.who = 'editors';
select pg_temp.fails(format(regexp_replace(c.call, '\)$', ', creator_code => %L)'), repeat('h', 26), w.code), 403, 'owner_only',
  c.name || ' refuses ' || w.description)
from calls c cross join (values
  (repeat('c', 26), 'the creator of another group'),
  (repeat('h', 26), 'the link code used as a creator code'),
  ('', 'an empty creator code')
) w (code, description)
where c.who = 'editors';
select pg_temp.fails(format(regexp_replace(c.call, '\)$', ', creator_code => %L)'), repeat('x', 26), repeat('i', 26)), 404, 'not_found',
  c.name || ' refuses its owner with a wrong link')
from calls c where c.who = 'editors';
select is(public.get_group(repeat('h', 26)) - '{id,members}'::text[],
  '{"name": "Dinner", "currency": "LKR", "version": 1, "expense_version": 0, "friends_can_edit": false, "expenses": [], "payments": []}',
  'a friend can still see it, and nothing changed');

-- Deleting
set local role anon;
select lives_ok($$select public.delete_group(repeat('g', 26), repeat('c', 26))$$, 'the creator can delete the group');
select pg_temp.fails(format(c.call, repeat('g', 26)), 404, 'not_found', c.name || ' cannot reach a deleted group')
from calls c;
select isnt(public.get_group(repeat('b', 26)), null, 'the other group is still there');

set local role postgres;
select is_empty(
  $$select g.id from private.groups g where g::text ~ '([a-z2-7])\1{25}'$$, 'no code is stored');

select * from finish();
rollback;
