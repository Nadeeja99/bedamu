-- The browser reaches groups only through the functions at the end of this file.
--
-- Errors never contain names, titles, amounts or codes, because the database writes them to its log.
-- That is also why broken table rules are caught: their messages would include the whole row.

create function private.fail(status integer, code text) returns void
language plpgsql
set search_path = ''
as $$
begin
  -- The Data API turns this into a response with the given HTTP status.
  raise sqlstate 'PGRST' using
    message = jsonb_build_object('code', code, 'message', code)::text,
    detail = jsonb_build_object('status', status, 'headers', '{}'::jsonb)::text;
end;
$$;

create function private.hash_code(code text) returns bytea
language sql immutable
set search_path = ''
as $$
  select sha256(convert_to(code, 'UTF8'));
$$;

-- 26 characters from a-z and 2-7 hold 130 random bits. None of them breaks a link in a chat.
create function private.is_code(code text) returns boolean
language sql immutable
set search_path = ''
as $$
  select coalesce(code ~ '^[a-z2-7]{26}$', false);
$$;

-- The one access guard. Every function that takes a link code starts here.
create function private.find_group(code text, for_change boolean) returns private.groups
language plpgsql
set search_path = ''
as $$
declare
  found_group private.groups;
begin
  if for_change then
    -- Changes to one group wait for each other, so limits and versions stay right.
    select * into found_group from private.groups g
    where g.code_hash = private.hash_code(code) and g.deleted_at is null
    for update;
  else
    select * into found_group from private.groups g
    where g.code_hash = private.hash_code(code) and g.deleted_at is null;
  end if;

  if not found then
    perform private.fail(404, 'not_found');
  end if;
  return found_group;
end;
$$;

-- As above, for the browser that created the group.
create function private.find_group_as_creator(code text, creator_code text) returns private.groups
language plpgsql
set search_path = ''
as $$
declare
  found_group private.groups := private.find_group(code, for_change => true);
begin
  if found_group.creator_code_hash is distinct from private.hash_code(creator_code) then
    perform private.fail(404, 'not_found');
  end if;
  return found_group;
end;
$$;

create function private.group_json(group_id uuid) returns jsonb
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
    )
  )
  from private.groups g
  where g.id = group_json.group_id;
$$;

-- Marks the group as changed, so other browsers load it again.
create function private.changed_group_json(group_id uuid) returns jsonb
language plpgsql
set search_path = ''
as $$
begin
  update private.groups g set version = g.version + 1 where g.id = changed_group_json.group_id;
  return private.group_json(group_id);
end;
$$;

-- Functions for the browser

create function public.create_group(
  id uuid, name text, currency text, code text, creator_code text, members jsonb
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

  insert into private.groups (id, name, currency, code_hash, creator_code_hash)
  values (
    create_group.id, btrim(create_group.name), create_group.currency,
    private.hash_code(code), private.hash_code(creator_code)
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

-- Returns null when nothing changed since the given version.
create function public.get_group(code text, since integer default null) returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  this_group private.groups := private.find_group(code, for_change => false);
begin
  -- Groups that nobody opens for 12 months are deleted. Once a day is exact enough.
  if this_group.last_opened_at < now() - interval '1 day' then
    update private.groups g set last_opened_at = now() where g.id = this_group.id;
  end if;

  if since = this_group.version then
    return null;
  end if;
  return private.group_json(this_group.id);
end;
$$;

create function public.update_group(code text, version integer, name text, currency text) returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  this_group private.groups := private.find_group(code, for_change => true);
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

-- Adds a person, or renames one. Only renaming needs the version.
create function public.save_member(code text, id uuid, name text, version integer default null) returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  this_group private.groups := private.find_group(code, for_change => true);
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

create function public.remove_member(code text, id uuid) returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  this_group private.groups := private.find_group(code, for_change => true);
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

create function public.reset_link(code text, creator_code text, new_code text) returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  this_group private.groups;
begin
  -- The same request again, after a lost reply: the new link already works.
  select * into this_group from private.groups g
  where g.code_hash = private.hash_code(new_code)
    and g.creator_code_hash = private.hash_code(creator_code)
    and g.deleted_at is null;
  if found then
    return private.group_json(this_group.id);
  end if;

  this_group := private.find_group_as_creator(code, creator_code);
  if not private.is_code(new_code) or new_code = creator_code then
    perform private.fail(400, 'invalid');
  end if;
  update private.groups g set code_hash = private.hash_code(new_code) where g.id = this_group.id;
  return private.changed_group_json(this_group.id);
exception
  when integrity_constraint_violation then
    perform private.fail(400, 'invalid');
end;
$$;

create function public.delete_group(code text, creator_code text) returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  this_group private.groups := private.find_group_as_creator(code, creator_code);
begin
  update private.groups g set deleted_at = now() where g.id = this_group.id;
end;
$$;

grant execute on function
  public.create_group, public.get_group, public.update_group,
  public.save_member, public.remove_member,
  public.reset_link, public.delete_group
to anon;
