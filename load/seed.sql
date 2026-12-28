-- Fills an EMPTY test project with 5,000 made-up groups, for load/loadTest.ts. Never use it on the
-- real project. It stops when there is already a group, so it cannot mix with real data.
do $$
begin
  if exists (select from private.groups) then
    raise exception 'This database already has groups. Use a new, empty test project.';
  end if;
end;
$$;

-- An ID made from a group's number and a second number.
create function pg_temp.id(group_no int, no int) returns uuid language sql immutable as $$
  select (lpad(group_no::text, 8, '0') || '-0000-4000-8000-' || lpad(no::text, 12, '0'))::uuid;
$$;
-- The same codes as in load/loadTest.ts. Codes have no 0, 1, 8 or 9.
create function pg_temp.code(group_no int, filler text) returns text language sql immutable as $$
  select translate(lpad(group_no::text, 26, filler), '0189', 'wxyz');
$$;

insert into private.groups (id, name, currency, code_hash, creator_code_hash, friends_can_edit)
select pg_temp.id(g, 0), 'Load test ' || g, 'LKR',
  private.hash_code(pg_temp.code(g, 'a')), private.hash_code(pg_temp.code(g, 'b')), false
from generate_series(1, 5000) g;

-- Five people in each group
insert into private.members (group_id, id, name, position)
select pg_temp.id(g, 0), pg_temp.id(g, p), 'Person ' || p, p
from generate_series(1, 5000) g, generate_series(1, 5) p;

-- 5 to 14 expenses in each group. Each amount is five equal shares, so there is nothing to round.
insert into private.expenses (group_id, id, title, spent_on, amount, currency, paid_by_member_id, split_type)
select pg_temp.id(g, 0), pg_temp.id(g, 100 + e), 'Expense ' || e, current_date - e, 5 * 1000 * e, 'LKR',
  pg_temp.id(g, 1 + e % 5), 'equal'
from generate_series(1, 5000) g, generate_series(1, 5 + g % 10) e;

insert into private.expense_shares (group_id, expense_id, member_id, amount, currency)
select e.group_id, e.id, m.id, e.amount / 5, e.currency
from private.expenses e join private.members m using (group_id);

analyze private.groups, private.members, private.expenses, private.expense_shares;

select (select count(*) from private.groups) as groups, (select count(*) from private.expenses) as expenses;
