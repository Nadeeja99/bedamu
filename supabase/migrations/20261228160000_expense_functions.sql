-- Expenses. As in the group functions, errors never contain titles, names or amounts.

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
    )
  )
  from private.groups g
  where g.id = group_json.group_id;
$$;

-- For changes that affect who pays whom.
create function private.changed_money_json(group_id uuid) returns jsonb
language plpgsql
set search_path = ''
as $$
begin
  update private.groups g set expense_version = g.expense_version + 1
  where g.id = changed_money_json.group_id;
  return private.changed_group_json(group_id);
end;
$$;

create function private.require_members(group_id uuid, member_ids uuid[]) returns void
language plpgsql
set search_path = ''
as $$
begin
  if exists (
    select from unnest(member_ids) needed (id)
    where not exists (
      select from private.members m
      where m.group_id = require_members.group_id and m.id = needed.id and m.deleted_at is null
    )
  ) then
    perform private.fail(409, 'member_removed');
  end if;
end;
$$;

-- Adds an expense, or edits one when "version" is given. The browser calculates the shares:
-- [{"member_id": "...", "amount": 1000}]. They must add up to the amount.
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
  version integer default null
) returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  this_group private.groups := private.find_group(code, for_change => true);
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

create function public.delete_expense(code text, id uuid, version integer) returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  this_group private.groups := private.find_group(code, for_change => true);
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

create function public.restore_expense(code text, id uuid) returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  this_group private.groups := private.find_group(code, for_change => true);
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

grant execute on function public.save_expense, public.delete_expense, public.restore_expense to anon;
