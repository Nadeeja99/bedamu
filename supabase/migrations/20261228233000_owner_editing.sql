-- The owner decides whether friends can edit. The owner is whoever has the creator code.
--
-- Pages that were opened before this change do not send the new inputs. For them everything works as
-- before: their groups can be edited by anyone with the link, like all groups that exist now.

alter table private.groups add column friends_can_edit boolean not null default true;

create or replace function private.group_json(group_id uuid) returns jsonb
language sql stable
set search_path = ''
as $$
  select jsonb_build_object(
    'id', g.id,
    'name', g.name,
    'currency', g.currency,
    'version', g.version,
    'expense_version', g.expense_version,
    'friends_can_edit', g.friends_can_edit,
    'members', (
      select coalesce(jsonb_agg(jsonb_build_object('id', m.id, 'name', m.name) order by m.position, m.id), '[]')
      from private.members m
      where m.group_id = g.id and m.deleted_at is null
    ),
    'expenses', (
      select coalesce(
        jsonb_agg(
          jsonb_build_object(
            'id', e.id,
            'title', e.title,
            'spent_on', e.spent_on,
            'amount', e.amount,
            'currency', e.currency,
            'paid_by_member_id', e.paid_by_member_id,
            'split_type', e.split_type,
            'version', e.version,
            'shares', (
              select jsonb_agg(jsonb_build_object('member_id', s.member_id, 'amount', s.amount) order by m.position, m.id)
              from private.expense_shares s
              join private.members m on m.group_id = s.group_id and m.id = s.member_id
              where s.group_id = e.group_id and s.expense_id = e.id
            )
          )
          order by e.spent_on desc, e.created_at desc, e.id
        ),
        '[]'
      )
      from private.expenses e
      where e.group_id = g.id and e.deleted_at is null
    ),
    'payments', (
      select coalesce(
        jsonb_agg(
          jsonb_build_object(
            'id', p.id,
            'from_member_id', p.from_member_id,
            'to_member_id', p.to_member_id,
            'amount', p.amount,
            'currency', p.currency,
            'expense_version', p.expense_version
          )
          order by p.created_at, p.id
        ),
        '[]'
      )
      from private.payments p
      where p.group_id = g.id and p.deleted_at is null
    )
  )
  from private.groups g
  where g.id = group_json.group_id;
$$;

-- As "find_group", for a change to the group. A friend who can only look already knows that the group
-- exists, so this is not "not found". The app would take that for a deleted expense.
create function private.find_group_to_edit(code text, creator_code text) returns private.groups
language plpgsql
set search_path = ''
as $$
declare
  found_group private.groups := private.find_group(code, for_change => true);
begin
  if not found_group.friends_can_edit
    and found_group.creator_code_hash is distinct from private.hash_code(creator_code) then
    perform private.fail(403, 'owner_only');
  end if;
  return found_group;
end;
$$;

create function public.set_friends_can_edit(
  code text, creator_code text, friends_can_edit boolean
) returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  this_group private.groups := private.find_group_as_creator(code, creator_code);
begin
  if this_group.friends_can_edit = set_friends_can_edit.friends_can_edit then
    return private.group_json(this_group.id);
  end if;
  update private.groups g set friends_can_edit = set_friends_can_edit.friends_can_edit
  where g.id = this_group.id;
  return private.changed_group_json(this_group.id);
exception
  when integrity_constraint_violation then
    perform private.fail(400, 'invalid');
end;
$$;

-- A new input makes a new function, so the old ones are replaced. The only changes below are the
-- setting in "create_group", and "find_group_to_edit" in all others.

drop function public.create_group(uuid, text, text, text, text, jsonb);
drop function public.update_group(text, integer, text, text);
drop function public.save_member(text, uuid, text, integer);
drop function public.remove_member(text, uuid);
drop function public.save_expense(text, uuid, text, date, bigint, text, uuid, text, jsonb, integer);
drop function public.delete_expense(text, uuid, integer);
drop function public.restore_expense(text, uuid);
drop function public.save_payment(text, uuid, uuid, uuid, bigint, text, integer);
drop function public.undo_payment(text, uuid);

create function public.create_group(
  id uuid, name text, currency text, code text, creator_code text, members jsonb,
  friends_can_edit boolean default true
) returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not private.is_code(code) or not private.is_code(creator_code) or code = creator_code
    or jsonb_array_length(members) not between 1 and 50 then
    perform private.fail(400, 'invalid');
  end if;

  insert into private.groups (id, name, currency, code_hash, creator_code_hash, friends_can_edit)
  values (
    create_group.id, btrim(create_group.name), create_group.currency,
    private.hash_code(code), private.hash_code(creator_code), create_group.friends_can_edit
  )
  on conflict do nothing;

  if not found then
    -- The same request again, after a lost reply. Anyone else gets "not found" here.
    if (private.find_group_as_creator(code, creator_code)).id <> create_group.id then
      perform private.fail(400, 'invalid');
    end if;
    return private.group_json(create_group.id);
  end if;

  insert into private.members (group_id, id, name, position)
  select create_group.id, (m.value ->> 'id')::uuid, btrim(m.value ->> 'name'), m.ordinality
  from jsonb_array_elements(members) with ordinality m;

  return private.group_json(create_group.id);
exception
  when integrity_constraint_violation or data_exception then
    perform private.fail(400, 'invalid');
end;
$$;

create function public.update_group(
  code text, version integer, name text, currency text, creator_code text default null
) returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  this_group private.groups := private.find_group_to_edit(code, creator_code);
begin
  if this_group.name = btrim(update_group.name) and this_group.currency = update_group.currency then
    return private.group_json(this_group.id);
  end if;
  if this_group.version is distinct from update_group.version then
    perform private.fail(409, 'stale');
  end if;

  if this_group.currency is distinct from update_group.currency then
    if exists (select from private.expenses e where e.group_id = this_group.id and e.deleted_at is null)
      or exists (select from private.payments p where p.group_id = this_group.id and p.deleted_at is null) then
      perform private.fail(409, 'currency_in_use');
    end if;
    -- Deleted ones are kept for undo, in the old currency. They must not block a correction.
    delete from private.expenses e where e.group_id = this_group.id;
    delete from private.payments p where p.group_id = this_group.id;
  end if;

  update private.groups g
  set name = btrim(update_group.name), currency = update_group.currency
  where g.id = this_group.id;
  return private.changed_group_json(this_group.id);
exception
  when integrity_constraint_violation or data_exception then
    perform private.fail(400, 'invalid');
end;
$$;

create function public.save_member(
  code text, id uuid, name text, version integer default null, creator_code text default null
) returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  this_group private.groups := private.find_group_to_edit(code, creator_code);
  old_member private.members;
begin
  select * into old_member from private.members m
  where m.group_id = this_group.id and m.id = save_member.id;

  if not found then
    if (select count(*) from private.members m where m.group_id = this_group.id and m.deleted_at is null) >= 50 then
      perform private.fail(409, 'too_many_members');
    end if;
    insert into private.members (group_id, id, name, position)
    select this_group.id, save_member.id, btrim(save_member.name), coalesce(max(m.position), 0) + 1
    from private.members m where m.group_id = this_group.id;
  elsif old_member.deleted_at is not null then
    perform private.fail(404, 'not_found');
  elsif old_member.name = btrim(save_member.name) then
    return private.group_json(this_group.id);
  elsif this_group.version is distinct from save_member.version then
    perform private.fail(409, 'stale');
  else
    update private.members m set name = btrim(save_member.name)
    where m.group_id = this_group.id and m.id = save_member.id;
  end if;
  return private.changed_group_json(this_group.id);
exception
  when unique_violation then
    perform private.fail(409, 'name_taken');
  when integrity_constraint_violation or data_exception then
    perform private.fail(400, 'invalid');
end;
$$;

create function public.remove_member(code text, id uuid, creator_code text default null) returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  this_group private.groups := private.find_group_to_edit(code, creator_code);
begin
  if exists (
    select from private.expenses e
    where e.group_id = this_group.id and e.deleted_at is null and (
      e.paid_by_member_id = remove_member.id
      or exists (
        select from private.expense_shares s
        where s.group_id = e.group_id and s.expense_id = e.id and s.member_id = remove_member.id
      )
    )
  ) or exists (
    select from private.payments p
    where p.group_id = this_group.id and p.deleted_at is null
      and remove_member.id in (p.from_member_id, p.to_member_id)
  ) then
    perform private.fail(409, 'member_in_use');
  end if;

  update private.members m set deleted_at = now()
  where m.group_id = this_group.id and m.id = remove_member.id and m.deleted_at is null;
  if not found then
    return private.group_json(this_group.id);
  end if;
  return private.changed_group_json(this_group.id);
end;
$$;

create function public.save_expense(
  code text,
  id uuid,
  title text,
  spent_on date,
  amount bigint,
  currency text,
  paid_by_member_id uuid,
  split_type text,
  shares jsonb,
  version integer default null,
  creator_code text default null
) returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  this_group private.groups := private.find_group_to_edit(code, creator_code);
  old_expense private.expenses;
  old_shares jsonb;
  new_shares jsonb;
  is_new boolean;
  same_money boolean;
begin
  select * into old_expense from private.expenses e
  where e.group_id = this_group.id and e.id = save_expense.id;
  is_new := not found;

  if old_expense.deleted_at is not null or (is_new and save_expense.version is not null) then
    perform private.fail(404, 'not_found');
  end if;
  -- The amount was typed in a currency that the group no longer uses.
  if save_expense.currency is distinct from this_group.currency then
    perform private.fail(409, 'currency_changed');
  end if;

  select jsonb_object_agg((s ->> 'member_id')::uuid, (s ->> 'amount')::bigint) into new_shares
  from jsonb_array_elements(shares) s;
  select jsonb_object_agg(s.member_id, s.amount) into old_shares
  from private.expense_shares s
  where s.group_id = this_group.id and s.expense_id = save_expense.id;

  same_money := not is_new
    and old_expense.amount is not distinct from save_expense.amount
    and old_expense.paid_by_member_id is not distinct from save_expense.paid_by_member_id
    and old_shares is not distinct from new_shares;

  if same_money
    and old_expense.title = btrim(save_expense.title)
    and old_expense.spent_on = save_expense.spent_on
    and old_expense.split_type = save_expense.split_type then
    return private.group_json(this_group.id);
  end if;
  if not is_new and old_expense.version is distinct from save_expense.version then
    perform private.fail(409, 'stale');
  end if;

  if save_expense.spent_on not between '2000-01-01' and '2099-12-31'
    or save_expense.amount is distinct from (select sum((s ->> 'amount')::bigint) from jsonb_array_elements(shares) s)
  then
    perform private.fail(400, 'invalid');
  end if;
  perform private.require_members(
    this_group.id,
    array(select (s ->> 'member_id')::uuid from jsonb_array_elements(shares) s) || save_expense.paid_by_member_id
  );

  if is_new then
    -- Deleted expenses count too, because they still take up space.
    if (select count(*) from private.expenses e where e.group_id = this_group.id) >= 2000 then
      perform private.fail(409, 'too_many_expenses');
    end if;
    insert into private.expenses (group_id, id, title, spent_on, amount, currency, paid_by_member_id, split_type)
    values (
      this_group.id, save_expense.id, btrim(save_expense.title), save_expense.spent_on, save_expense.amount,
      this_group.currency, save_expense.paid_by_member_id, save_expense.split_type
    );
  else
    update private.expenses e set
      title = btrim(save_expense.title),
      spent_on = save_expense.spent_on,
      amount = save_expense.amount,
      paid_by_member_id = save_expense.paid_by_member_id,
      split_type = save_expense.split_type,
      version = e.version + 1
    where e.group_id = this_group.id and e.id = save_expense.id;
  end if;

  -- Fixing a title or date must not change who pays whom.
  if same_money then
    return private.changed_group_json(this_group.id);
  end if;

  delete from private.expense_shares s
  where s.group_id = this_group.id and s.expense_id = save_expense.id;
  insert into private.expense_shares (group_id, expense_id, member_id, amount, currency)
  select this_group.id, save_expense.id, (s ->> 'member_id')::uuid, (s ->> 'amount')::bigint, this_group.currency
  from jsonb_array_elements(shares) s;

  return private.changed_money_json(this_group.id);
exception
  when integrity_constraint_violation or data_exception then
    perform private.fail(400, 'invalid');
end;
$$;

create function public.delete_expense(
  code text, id uuid, version integer, creator_code text default null
) returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  this_group private.groups := private.find_group_to_edit(code, creator_code);
  old_expense private.expenses;
begin
  select * into old_expense from private.expenses e
  where e.group_id = this_group.id and e.id = delete_expense.id;

  if not found then
    perform private.fail(404, 'not_found');
  end if;
  if old_expense.deleted_at is not null then
    return private.group_json(this_group.id);
  end if;
  if old_expense.version is distinct from delete_expense.version then
    perform private.fail(409, 'stale');
  end if;

  update private.expenses e set deleted_at = now(), version = e.version + 1
  where e.group_id = this_group.id and e.id = delete_expense.id;
  return private.changed_money_json(this_group.id);
end;
$$;

create function public.restore_expense(code text, id uuid, creator_code text default null) returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  this_group private.groups := private.find_group_to_edit(code, creator_code);
  old_expense private.expenses;
begin
  select * into old_expense from private.expenses e
  where e.group_id = this_group.id and e.id = restore_expense.id;

  if not found then
    perform private.fail(404, 'not_found');
  end if;
  if old_expense.deleted_at is null then
    return private.group_json(this_group.id);
  end if;
  perform private.require_members(
    this_group.id,
    array(
      select s.member_id from private.expense_shares s
      where s.group_id = this_group.id and s.expense_id = restore_expense.id
    ) || old_expense.paid_by_member_id
  );

  update private.expenses e set deleted_at = null, version = e.version + 1
  where e.group_id = this_group.id and e.id = restore_expense.id;
  return private.changed_money_json(this_group.id);
end;
$$;

create function public.save_payment(
  code text,
  id uuid,
  from_member_id uuid,
  to_member_id uuid,
  amount bigint,
  currency text,
  version integer,
  creator_code text default null
) returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  this_group private.groups := private.find_group_to_edit(code, creator_code);
  old_payment private.payments;
begin
  select * into old_payment from private.payments p
  where p.group_id = this_group.id and p.id = save_payment.id;

  if found then
    -- A late repeat must not bring back a payment that was undone.
    if old_payment.deleted_at is not null then
      perform private.fail(404, 'not_found');
    end if;
    return private.group_json(this_group.id);
  end if;
  if this_group.version is distinct from save_payment.version then
    perform private.fail(409, 'stale');
  end if;
  if save_payment.currency is distinct from this_group.currency then
    perform private.fail(409, 'currency_changed');
  end if;
  perform private.require_members(this_group.id, array[save_payment.from_member_id, save_payment.to_member_id]);
  if (select count(*) from private.payments p where p.group_id = this_group.id) >= 2000 then
    perform private.fail(409, 'too_many_payments');
  end if;

  insert into private.payments (group_id, id, from_member_id, to_member_id, amount, currency, expense_version)
  values (
    this_group.id, save_payment.id, save_payment.from_member_id, save_payment.to_member_id,
    save_payment.amount, this_group.currency, this_group.expense_version
  );
  return private.changed_group_json(this_group.id);
exception
  when integrity_constraint_violation or data_exception then
    perform private.fail(400, 'invalid');
end;
$$;

create function public.undo_payment(code text, id uuid, creator_code text default null) returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  this_group private.groups := private.find_group_to_edit(code, creator_code);
  old_payment private.payments;
begin
  select * into old_payment from private.payments p
  where p.group_id = this_group.id and p.id = undo_payment.id;

  if not found then
    perform private.fail(404, 'not_found');
  end if;
  if old_payment.deleted_at is not null then
    return private.group_json(this_group.id);
  end if;

  update private.payments p set deleted_at = now()
  where p.group_id = this_group.id and p.id = undo_payment.id;
  return private.changed_group_json(this_group.id);
end;
$$;

grant execute on function
  public.create_group, public.set_friends_can_edit, public.update_group,
  public.save_member, public.remove_member,
  public.save_expense, public.delete_expense, public.restore_expense,
  public.save_payment, public.undo_payment
to anon;
