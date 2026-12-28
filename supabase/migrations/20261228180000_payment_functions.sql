-- Payments. The browser works out who pays whom, and saves a payment when someone taps "Paid".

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

-- "version" is the group's version that the browser used for its list. If anything changed since,
-- the list may be different, so the browser loads the group and tries again. This also means that
-- two people who tap "Paid" on the same line save one payment.
create function public.save_payment(
  code text,
  id uuid,
  from_member_id uuid,
  to_member_id uuid,
  amount bigint,
  currency text,
  version integer
) returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  this_group private.groups := private.find_group(code, for_change => true);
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

create function public.undo_payment(code text, id uuid) returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  this_group private.groups := private.find_group(code, for_change => true);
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

grant execute on function public.save_payment, public.undo_payment to anon;
