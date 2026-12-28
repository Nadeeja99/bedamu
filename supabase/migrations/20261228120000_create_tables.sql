-- Tables live in a schema that the Data API does not expose. The browser reaches the data only
-- through functions in "public" that are granted to it one by one.
create schema private;

-- By default, everyone may call a new function, and Supabase may open new objects in "public".
alter default privileges for role postgres
  revoke execute on functions from public;
alter default privileges for role postgres in schema public
  revoke all on tables from anon, authenticated, service_role;
alter default privileges for role postgres in schema public
  revoke all on sequences from anon, authenticated, service_role;
alter default privileges for role postgres in schema public
  revoke all on functions from anon, authenticated, service_role;

-- Browsers create the IDs, so sending a request twice cannot create a duplicate. Every key starts
-- with the group, so a row can only refer to rows of its own group.

create table private.groups (
  id uuid primary key,
  name text not null check (name = btrim(name) and char_length(name) between 1 and 80),
  currency text not null check (currency ~ '^[A-Z]{3}$'),
  -- SHA-256. The codes themselves are never stored.
  code_hash bytea not null unique check (octet_length(code_hash) = 32),
  creator_code_hash bytea not null check (octet_length(creator_code_hash) = 32),
  -- Goes up with every change, so the app can ask "anything new?".
  version integer not null default 1,
  -- Goes up when an expense changes. Payments record it, which keeps "who pays whom" steady.
  expense_version integer not null default 0,
  created_at timestamptz not null default now(),
  last_opened_at timestamptz not null default now(),
  deleted_at timestamptz,
  unique (id, currency)
);

create index on private.groups (last_opened_at);

create table private.members (
  group_id uuid not null references private.groups (id),
  id uuid not null,
  name text not null check (name = btrim(name) and char_length(name) between 1 and 40),
  position integer not null check (position >= 0),
  created_at timestamptz not null default now(),
  deleted_at timestamptz,
  primary key (group_id, id)
);

create unique index members_name_key on private.members (group_id, lower(name))
  where deleted_at is null;

-- Amounts are whole minor units, such as cents. The limit matches MAX_AMOUNT in packages/shared.

create table private.expenses (
  group_id uuid not null,
  id uuid not null,
  title text not null default '' check (char_length(title) <= 100),
  spent_on date not null,
  amount bigint not null check (amount between 1 and 1000000000000),
  currency text not null,
  paid_by_member_id uuid not null,
  split_type text not null check (split_type in ('equal', 'exact')),
  version integer not null default 1,
  created_at timestamptz not null default now(),
  deleted_at timestamptz,
  primary key (group_id, id),
  unique (group_id, id, currency),
  -- Also stops the group's currency from changing once it has an expense.
  foreign key (group_id, currency) references private.groups (id, currency),
  foreign key (group_id, paid_by_member_id) references private.members (group_id, id)
);

create index on private.expenses (group_id, spent_on desc, created_at desc);

create table private.expense_shares (
  group_id uuid not null,
  expense_id uuid not null,
  member_id uuid not null,
  -- Can be zero, for example when one rupee is split between three people.
  amount bigint not null check (amount >= 0),
  currency text not null,
  primary key (group_id, expense_id, member_id),
  foreign key (group_id, expense_id, currency)
    references private.expenses (group_id, id, currency) on delete cascade,
  foreign key (group_id, member_id) references private.members (group_id, id)
);

create table private.payments (
  group_id uuid not null,
  id uuid not null,
  from_member_id uuid not null,
  to_member_id uuid not null,
  -- One payment can cover many expenses: at most 2,000 of the largest amount.
  amount bigint not null check (amount between 1 and 2000000000000000),
  currency text not null,
  -- The group's expense_version when it was marked as paid.
  expense_version integer not null check (expense_version >= 0),
  created_at timestamptz not null default now(),
  deleted_at timestamptz,
  primary key (group_id, id),
  check (from_member_id <> to_member_id),
  foreign key (group_id, currency) references private.groups (id, currency),
  foreign key (group_id, from_member_id) references private.members (group_id, id),
  foreign key (group_id, to_member_id) references private.members (group_id, id)
);

-- Counts only. Never put names, titles or amounts here. There is no link to the group's row, so
-- the counts stay after a group is deleted.
create table private.product_events (
  id uuid primary key,
  name text not null check (name ~ '^[a-z_]{1,40}$'),
  browser_id uuid not null,
  group_id uuid,
  properties jsonb not null default '{}'
    check (jsonb_typeof(properties) = 'object' and octet_length(properties::text) <= 500),
  created_at timestamptz not null default now()
);

-- A second lock. With no policies, nobody except the owner can read or write a row.
alter table private.groups enable row level security;
alter table private.members enable row level security;
alter table private.expenses enable row level security;
alter table private.expense_shares enable row level security;
alter table private.payments enable row level security;
alter table private.product_events enable row level security;

-- An expense and its shares are saved in several steps, so they are compared at the end of the
-- transaction. That can be after a function has handed control back to the browser's role, which
-- cannot read the tables, so these two run as their owner.

create function private.check_expense_total(group_id uuid, expense_id uuid) returns void
language plpgsql
set search_path = ''
as $$
begin
  if exists (
    select
    from private.expenses e
    where e.group_id = check_expense_total.group_id
      and e.id = check_expense_total.expense_id
      and e.amount <> (
        select coalesce(sum(s.amount), 0)
        from private.expense_shares s
        where s.group_id = e.group_id and s.expense_id = e.id
      )
  ) then
    raise exception 'Shares do not add up to the expense' using errcode = 'check_violation';
  end if;
end;
$$;

create function private.on_expense_change() returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform private.check_expense_total(new.group_id, new.id);
  return null;
end;
$$;

create function private.on_share_change() returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op <> 'INSERT' then
    perform private.check_expense_total(old.group_id, old.expense_id);
  end if;
  if tg_op <> 'DELETE' then
    perform private.check_expense_total(new.group_id, new.expense_id);
  end if;
  return null;
end;
$$;

create constraint trigger expense_total_matches_shares
  after insert or update on private.expenses
  deferrable initially deferred
  for each row execute function private.on_expense_change();

create constraint trigger shares_match_expense_total
  after insert or update or delete on private.expense_shares
  deferrable initially deferred
  for each row execute function private.on_share_change();
