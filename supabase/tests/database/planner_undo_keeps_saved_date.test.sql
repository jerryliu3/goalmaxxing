begin;
create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions, pg_catalog;
select plan(14);

insert into auth.users (id, email)
values (
  'd1000000-0000-4000-8000-000000000001',
  'planner-undo-saved-date@example.com'
)
on conflict (id) do nothing;

insert into public.profiles (id, username, timezone)
values (
  'd1000000-0000-4000-8000-000000000001',
  'planner_undo_saved_date',
  'UTC'
)
on conflict (id) do update set timezone = excluded.timezone;

set local role service_role;

insert into public.goals (
  id,
  owner_id,
  title,
  category,
  frequency_type,
  target_count,
  target_basis,
  start_date,
  end_date,
  is_private
)
values (
  'd2000000-0000-4000-8000-000000000001',
  'd1000000-0000-4000-8000-000000000001',
  'Open milestone goal',
  'test',
  'fixed_milestones',
  2,
  'lifetime',
  current_date - 30,
  null,
  true
);

insert into public.planner_items (
  owner_id,
  goal_id,
  unit_key,
  scheduled_date,
  original_scheduled_date,
  locked
)
values
  (
    'd1000000-0000-4000-8000-000000000001',
    'd2000000-0000-4000-8000-000000000001',
    'milestone:1',
    current_date,
    date '2027-02-17',
    false
  ),
  (
    'd1000000-0000-4000-8000-000000000001',
    'd2000000-0000-4000-8000-000000000001',
    'milestone:2',
    current_date + 40,
    current_date + 40,
    false
  );

reset role;
set local role authenticated;
select set_config(
  'request.jwt.claim.sub',
  'd1000000-0000-4000-8000-000000000001',
  true
);
select set_config('request.jwt.claim.role', 'authenticated', true);

select lives_ok(
  format(
    $tap$select * from public.complete_planner_item_on_date_service(
      'd2000000-0000-4000-8000-000000000001',
      'milestone:1',
      current_date,
      %L
    )$tap$,
    public.get_planner_schedule_digest()
  ),
  'completing a session on its saved date does not move it'
);

select is(
  (
    select scheduled_date
    from public.planner_items
    where goal_id = 'd2000000-0000-4000-8000-000000000001'
      and unit_key = 'milestone:1'
  ),
  current_date,
  'the saved date stays in place while the session is complete'
);

reset role;
select is(
  (
    select count(*)
    from private.completion_schedule_restores restore
    join public.completions completion on completion.id = restore.completion_id
    where completion.goal_id = 'd2000000-0000-4000-8000-000000000001'
  ),
  0::bigint,
  'an in-place completion records no date to rewind'
);
set local role authenticated;

select lives_ok(
  format(
    $tap$select * from public.uncomplete_planner_item_on_date_service(
      'd2000000-0000-4000-8000-000000000001',
      current_date,
      %L
    )$tap$,
    public.get_planner_schedule_digest()
  ),
  'undo of an in-place completion succeeds'
);

select is(
  (
    select scheduled_date
    from public.planner_items
    where goal_id = 'd2000000-0000-4000-8000-000000000001'
      and unit_key = 'milestone:1'
  ),
  current_date,
  'undo keeps the session on the saved date'
);

select is(
  (
    select original_scheduled_date
    from public.planner_items
    where goal_id = 'd2000000-0000-4000-8000-000000000001'
      and unit_key = 'milestone:1'
  ),
  date '2027-02-17',
  'undo keeps the saved move anchor'
);

select is(
  (
    select scheduled_date
    from public.planner_items
    where goal_id = 'd2000000-0000-4000-8000-000000000001'
      and unit_key = 'milestone:2'
  ),
  current_date + 40,
  'undo does not move the other milestone'
);

set local role service_role;
insert into public.goals (
  id,
  owner_id,
  title,
  category,
  frequency_type,
  target_count,
  target_basis,
  start_date,
  end_date
)
values (
  'd2000000-0000-4000-8000-000000000002',
  'd1000000-0000-4000-8000-000000000001',
  'Moved then completed elsewhere',
  'test',
  'fixed_milestones',
  1,
  'lifetime',
  current_date - 30,
  null
);

insert into public.planner_items (
  owner_id,
  goal_id,
  unit_key,
  scheduled_date,
  original_scheduled_date
)
values (
  'd1000000-0000-4000-8000-000000000001',
  'd2000000-0000-4000-8000-000000000002',
  'milestone:1',
  current_date + 20,
  date '2027-02-17'
);
set local role authenticated;

select lives_ok(
  format(
    $tap$select * from public.complete_planner_item_on_date_service(
      'd2000000-0000-4000-8000-000000000002',
      'milestone:1',
      current_date,
      %L
    )$tap$,
    public.get_planner_schedule_digest()
  ),
  'completing on another date still moves the session'
);

reset role;
select is(
  (
    select restore.restore_date
    from private.completion_schedule_restores restore
    join public.completions completion on completion.id = restore.completion_id
    where completion.goal_id = 'd2000000-0000-4000-8000-000000000002'
  ),
  current_date + 20,
  'the rewind target is the date this completion left'
);
set local role authenticated;

select lives_ok(
  format(
    $tap$select * from public.uncomplete_planner_item_on_date_service(
      'd2000000-0000-4000-8000-000000000002',
      current_date,
      %L
    )$tap$,
    public.get_planner_schedule_digest()
  ),
  'undo of a real completion move succeeds'
);

select is(
  (
    select scheduled_date
    from public.planner_items
    where goal_id = 'd2000000-0000-4000-8000-000000000002'
      and unit_key = 'milestone:1'
  ),
  current_date + 20,
  'undo returns the session to the date the completion left'
);

select is(
  (
    select original_scheduled_date
    from public.planner_items
    where goal_id = 'd2000000-0000-4000-8000-000000000002'
      and unit_key = 'milestone:1'
  ),
  date '2027-02-17',
  'undo keeps an older saved anchor when it is not the date just left'
);

select ok(
  not exists (
    select 1
    from public.completions
    where goal_id = 'd2000000-0000-4000-8000-000000000002'
      and completed_on = current_date
  ),
  'the completion fact is removed'
);

reset role;
select ok(
  not exists (
    select 1
    from private.completion_schedule_restores restore
    join public.completions completion on completion.id = restore.completion_id
    where completion.goal_id = 'd2000000-0000-4000-8000-000000000002'
  ),
  'the rewind record is removed with the completion'
);

select * from finish();
rollback;
