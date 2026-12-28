begin;
\ir helpers.psql

-- What the owner of a group can do, and what the switch "Friends can edit" changes. That friends are
-- refused by every function is tested in groups.test.sql.

create function pg_temp.save_food(amount bigint, version int, creator text default null) returns jsonb language sql as $$
  select public.save_expense(
    repeat('a', 26), pg_temp.id('e1'), 'Food', '2027-02-15', amount, 'LKR', pg_temp.id('1a'), 'exact',
    jsonb_build_array(jsonb_build_object('member_id', pg_temp.id('1b'), 'amount', amount)), version, creator);
$$;
grant execute on all functions in schema pg_temp to anon;

set local role anon;
select isnt(
  public.create_group(pg_temp.id('1'), 'Night out', 'LKR', repeat('a', 26), repeat('c', 26),
    jsonb_build_array(
      jsonb_build_object('id', pg_temp.id('1a'), 'name', 'Amal'),
      jsonb_build_object('id', pg_temp.id('1b'), 'name', 'Bimal')), false),
  null, 'creates a group that only its owner can change');

-- The owner can do everything
select is(public.update_group(repeat('a', 26), 1, 'Dinner', 'LKR', repeat('c', 26)) ->> 'name', 'Dinner', 'the owner renames the group');
select is(pg_temp.names(public.save_member(repeat('a', 26), pg_temp.id('1c'), 'Chathu', creator_code => repeat('c', 26))),
  'Amal, Bimal, Chathu', 'the owner adds a person');
select is(pg_temp.names(public.remove_member(repeat('a', 26), pg_temp.id('1c'), repeat('c', 26))),
  'Amal, Bimal', 'the owner removes a person');
select is(pg_temp.save_food(1000, null, repeat('c', 26)) #>> '{expenses,0,amount}', '1000', 'the owner adds an expense');
select is(pg_temp.save_food(2000, 1, repeat('c', 26)) #>> '{expenses,0,amount}', '2000', 'the owner edits it');
select is(public.delete_expense(repeat('a', 26), pg_temp.id('e1'), 2, repeat('c', 26)) -> 'expenses', '[]', 'the owner deletes it');
select is(jsonb_array_length(public.restore_expense(repeat('a', 26), pg_temp.id('e1'), repeat('c', 26)) -> 'expenses'), 1, 'the owner brings it back');
select is(
  public.save_payment(repeat('a', 26), pg_temp.id('f1'), pg_temp.id('1b'), pg_temp.id('1a'), 2000, 'LKR', 8, repeat('c', 26)) #>> '{payments,0,amount}',
  '2000', 'the owner marks a payment as paid');
select is(public.undo_payment(repeat('a', 26), pg_temp.id('f1'), repeat('c', 26)) -> 'payments', '[]', 'the owner undoes it');

-- The switch
select pg_temp.fails($$select pg_temp.save_food(3000, 4)$$, 403, 'owner_only', 'a friend cannot edit an expense');
select is(
  (select jsonb_build_array(g -> 'friends_can_edit', g -> 'version') from public.set_friends_can_edit(repeat('a', 26), repeat('c', 26), true) g),
  '[true, 11]', 'the owner lets friends edit, and other browsers load the group again');
select is(public.set_friends_can_edit(repeat('a', 26), repeat('c', 26), true) ->> 'version', '11', 'repeating it changes nothing');
select is(pg_temp.save_food(3000, 4) #>> '{expenses,0,amount}', '3000', 'now a friend can edit');
select is(pg_temp.save_food(4000, 5, repeat('c', 26)) #>> '{expenses,0,amount}', '4000', 'and so can the owner');
select is(public.set_friends_can_edit(repeat('a', 26), repeat('c', 26), false) -> 'friends_can_edit', 'false', 'the owner stops friends from editing');
select pg_temp.fails($$select pg_temp.save_food(5000, 6)$$, 403, 'owner_only', 'a friend cannot edit any more');
select pg_temp.fails($$select public.set_friends_can_edit(repeat('a', 26), repeat('c', 26), null)$$, 400, 'invalid', 'the switch is on or off');
select is(public.get_group(repeat('a', 26)) #>> '{expenses,0,amount}', '4000', 'the last allowed change is still there');

-- A new link does not change who can edit
select is(public.reset_link(repeat('a', 26), repeat('c', 26), repeat('g', 26)) -> 'friends_can_edit', 'false', 'the owner resets the link');
select pg_temp.fails($$select public.remove_member(repeat('g', 26), pg_temp.id('1a'))$$, 403, 'owner_only', 'a friend with the new link cannot edit');
select is(public.update_group(repeat('g', 26), 15, 'Lunch', 'LKR', repeat('c', 26)) ->> 'version', '16', 'the owner still can');

-- Apps that were open before this setting existed do not send it
select is(pg_temp.new_group(2, 'b', 'd') -> 'friends_can_edit', 'true', 'without the setting, friends can edit');

select * from finish();
rollback;
