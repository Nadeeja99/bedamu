-- Stops a script from filling the database. Mobile users often share one address, so the limits are
-- loose, and opening a group is never counted.
--
-- Counting happens where rows are written, not before each request. A request that fails is undone
-- together with its count, but it has not stored anything either.

create table private.request_counts (
  network cidr not null,
  kind text not null,
  hour timestamptz not null,
  count integer not null,
  primary key (network, kind, hour)
);
create index on private.request_counts (hour);
alter table private.request_counts enable row level security;

-- Only Cloudflare, in front of Supabase, can set this header. It refuses requests that bring their
-- own. "x-forwarded-for" must not be used here, because anyone can start it with a made-up address.
create function private.get_network() returns cidr
language plpgsql stable
set search_path = ''
as $$
declare
  address inet := nullif(current_setting('request.headers', true), '')::json ->> 'cf-connecting-ip';
begin
  -- One home or phone usually has a whole /64 of IPv6 addresses.
  return network(case when family(address) = 6 then set_masklen(address, 64) else address end);
end;
$$;

create function private.count_request() returns trigger
language plpgsql
set search_path = ''
as $$
declare
  this_network cidr := private.get_network();
  this_kind text := tg_argv[0];
  hour_limit integer := tg_argv[1];
  day_limit integer := tg_argv[2];
  this_hour timestamptz := date_trunc('hour', now());
  hour_count integer;
  day_count integer;
begin
  -- Not from the internet, for example a scheduled job.
  if this_network is null then
    return null;
  end if;

  insert into private.request_counts as c (network, kind, hour, count)
  values (this_network, this_kind, this_hour, 1)
  on conflict (network, kind, hour) do update set count = c.count + 1
  returning c.count into hour_count;

  select sum(c.count) into day_count
  from private.request_counts c
  where c.network = this_network and c.kind = this_kind and c.hour > this_hour - interval '24 hours';

  if hour_count > hour_limit or day_count > day_limit then
    perform private.fail(429, 'too_many_requests');
  end if;
  return null;
end;
$$;

-- What is counted, the limit for an hour, and the limit for a day.
create trigger count_new_groups after insert on private.groups
  for each row execute function private.count_request('group', 30, 100);
create trigger count_changes after update of version on private.groups
  for each row execute function private.count_request('change', 2000, 5000);
create trigger count_events after insert on private.product_events
  for each row execute function private.count_request('event', 2000, 5000);

-- Addresses are personal data, so they are deleted after a day.
select cron.schedule(
  'clean-up-addresses', '5 * * * *',
  $$delete from private.request_counts where hour <= date_trunc('hour', now()) - interval '24 hours'$$
);
