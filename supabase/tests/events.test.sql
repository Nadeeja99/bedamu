begin;
\ir helpers.psql

create function pg_temp.record(properties text, name text default 'expense_added', id text default 'c1') returns void
language sql as $$
  select public.record_event(repeat('a', 26), pg_temp.id(id), name, pg_temp.id('b1'), properties::jsonb);
$$;
grant execute on all functions in schema pg_temp to anon;

set local role anon;
select isnt(pg_temp.new_group(1, 'a', 'c'), null, 'creates a group');
select lives_ok($$select pg_temp.record('{"seconds": 9.5, "another": true}')$$, 'records an event');
select lives_ok($$select pg_temp.record('{"seconds": 9.5, "another": true}')$$, 'the same request again is fine');
select pg_temp.fails(v.call, 400, 'invalid', v.description) from (values
  ($$select pg_temp.record('{"title": "Food"}', id => 'c2')$$, 'rejects text'),
  ($$select pg_temp.record('{"people": ["Amal"]}', id => 'c2')$$, 'rejects a list'),
  ($$select pg_temp.record('{"who": {"name": "Amal"}}', id => 'c2')$$, 'rejects nested details'),
  ($$select pg_temp.record('{"Amal paid": 1}', id => 'c2')$$, 'rejects text used as a label'),
  ($$select pg_temp.record('[]', id => 'c2')$$, 'details must be labelled'),
  ($$select pg_temp.record(null, id => 'c2')$$, 'details cannot be missing'),
  ($$select pg_temp.record('{}', 'Amal paid', id => 'c2')$$, 'rejects free text as the event name')
) v (call, description);

set local role postgres;
select results_eq(
  $$select name, group_id, browser_id, properties from private.product_events where group_id = pg_temp.id('1')$$,
  $$values ('expense_added', pg_temp.id('1'), pg_temp.id('b1'), '{"seconds": 9.5, "another": true}'::jsonb)$$,
  'the event is saved once, for its group');

select * from finish();
rollback;
