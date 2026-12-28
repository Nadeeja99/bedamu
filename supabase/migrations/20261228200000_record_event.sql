-- Counts how the app is used. Only numbers and true/false can be saved with an event, so a name,
-- title or code cannot end up here by mistake.
create function public.record_event(
  code text, id uuid, name text, browser_id uuid, properties jsonb default '{}'
) returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  this_group private.groups := private.find_group(code, for_change => false);
begin
  if exists (
    select from jsonb_each(properties) p
    where jsonb_typeof(p.value) not in ('number', 'boolean') or p.key !~ '^[a-z_]{1,20}$'
  ) then
    perform private.fail(400, 'invalid');
  end if;

  insert into private.product_events (id, name, browser_id, group_id, properties)
  values (record_event.id, record_event.name, record_event.browser_id, this_group.id, record_event.properties)
  on conflict do nothing;
exception
  when integrity_constraint_violation or data_exception then
    perform private.fail(400, 'invalid');
end;
$$;

grant execute on function public.record_event to anon;
