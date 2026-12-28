-- Deletes old data for good. The time is an input, so that the tests can move the clock.

create function private.clean_up(at_time timestamptz default now()) returns void
language plpgsql
set search_path = ''
as $$
declare
  month_ago timestamptz := at_time - interval '30 days';
  year_ago timestamptz := at_time - interval '12 months';
  old_groups uuid[];
begin
  -- Locked, so that a group cannot be opened again while it is being deleted.
  select array_agg(old.id) into old_groups
  from (
    select g.id from private.groups g
    where g.deleted_at < month_ago or g.last_opened_at < year_ago
    for update skip locked
  ) old;

  delete from private.expenses e where e.group_id = any (old_groups) or e.deleted_at < month_ago;
  delete from private.payments p where p.group_id = any (old_groups) or p.deleted_at < month_ago;
  delete from private.members m
  where m.group_id = any (old_groups)
    or m.deleted_at < month_ago
      and not exists (
        select from private.expenses e
        where e.group_id = m.group_id and e.paid_by_member_id = m.id
      )
      and not exists (
        select from private.expense_shares s
        where s.group_id = m.group_id and s.member_id = m.id
      )
      and not exists (
        select from private.payments p
        where p.group_id = m.group_id and m.id in (p.from_member_id, p.to_member_id)
      );
  delete from private.groups g where g.id = any (old_groups);

  delete from private.product_events e where e.created_at < year_ago;
end;
$$;

create extension if not exists pg_cron;

-- Times are in UTC: 3:00 at night in Sri Lanka.
select cron.schedule('clean-up', '30 21 * * *', 'select private.clean_up()');
select cron.schedule(
  'clean-up-job-history', '45 21 * * *',
  $$delete from cron.job_run_details where end_time < now() - interval '7 days'$$
);
