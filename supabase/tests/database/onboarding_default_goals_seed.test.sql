begin;
create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions, pg_catalog;

select plan(15);

insert into auth.users (id, email, raw_user_meta_data)
values (
  '7a111111-1111-4111-8111-111111111111',
  'seeded-onboarding@example.com',
  '{"username":"seeded_onboarding","seed_default_goals":true}'::jsonb
)
on conflict (id) do nothing;

select ok(
  exists(
    select 1
    from public.profiles profile
    where profile.id = '7a111111-1111-4111-8111-111111111111'
  ),
  'signup trigger creates profile for seeded account'
);

select is(
  (
    select count(*)::integer
    from public.goals goal
    where goal.owner_id = '7a111111-1111-4111-8111-111111111111'
      and goal.is_deleted = false
  ),
  4,
  'seeded account receives four onboarding goals'
);

select is(
  (
    select count(*)::integer
    from public.planner_tasks task
    join public.goals goal
      on goal.owner_id = task.owner_id
     and goal.title = 'Take a 10-minute walk'
    where task.owner_id = '7a111111-1111-4111-8111-111111111111'
      and task.is_deleted = false
      and task.scheduled_date = goal.start_date
      and task.title in ('Finish onboarding', 'Create your first goal')
  ),
  2,
  'starter tasks are scheduled on the signup day'
);

select is(
  (
    select count(*)::integer
    from public.goals goal
    where goal.owner_id = '7a111111-1111-4111-8111-111111111111'
      and goal.title = 'Take a 10-minute walk'
      and goal.frequency_type = 'recurring'::public.goal_frequency_type
      and goal.recurrence_interval = 'weekly'::public.recurrence_interval
      and goal.target_basis = 'period'::public.goal_target_basis
      and goal.target_count = 1
      and goal.category_key = 'health'
      and (goal.end_date - goal.start_date)::integer = 28
  ),
  1,
  'starter walk is a weekly goal due four weeks after signup'
);

select is(
  (
    select count(*)::integer
    from public.goals goal
    where goal.owner_id = '7a111111-1111-4111-8111-111111111111'
      and goal.title = 'Cook a new meal'
      and goal.frequency_type = 'fixed_milestones'::public.goal_frequency_type
      and goal.target_count = 3
      and goal.milestone_names = array['Choose a recipe', 'Shop for the ingredients', 'Cook it']::text[]
      and (goal.end_date - goal.start_date)::integer = 30
  ),
  1,
  'starter meal is a three-step goal due 30 days after signup'
);

select is(
  (
    select count(*)::integer
    from public.goals goal
    where goal.owner_id = '7a111111-1111-4111-8111-111111111111'
      and goal.title = 'Invite your first teammate'
      and goal.category_key = 'relationships'
      and goal.frequency_type = 'fixed_milestones'::public.goal_frequency_type
      and goal.target_count = 1
      and goal.milestone_names = array['Send the invite']::text[]
      and (goal.end_date - goal.start_date)::integer = 30
  ),
  1,
  'starter invite is a one-step goal due 30 days after signup'
);

select is(
  (
    select count(*)::integer
    from public.goals goal
    where goal.owner_id = '7a111111-1111-4111-8111-111111111111'
      and goal.title = 'Climb the early levels'
      and goal.category_key = 'personal'
      and goal.target_count = 3
      and goal.milestone_names = array['Reach level 2', 'Reach level 4', 'Reach level 6']::text[]
      and (goal.end_date - goal.start_date)::integer = 90
  ),
  1,
  'starter level climb is due 90 days after signup'
);

insert into auth.users (id, email, raw_user_meta_data)
values (
  '7a222222-2222-4222-8222-222222222222',
  'unseeded-onboarding@example.com',
  '{"username":"unseeded_onboarding","seed_default_goals":false}'::jsonb
)
on conflict (id) do nothing;

select is(
  (
    select
      (
        select count(*)
        from public.goals goal
        where goal.owner_id = '7a222222-2222-4222-8222-222222222222'
          and goal.is_deleted = false
      ) + (
        select count(*)
        from public.planner_tasks task
        where task.owner_id = '7a222222-2222-4222-8222-222222222222'
          and task.is_deleted = false
      )
  )::integer,
  0,
  'accounts with explicit seed_default_goals=false do not receive defaults'
);

insert into auth.users (id, email, raw_user_meta_data)
values (
  '7a333333-3333-4333-8333-333333333333',
  'missing-seed-flag@example.com',
  '{"username":"missing_seed_flag"}'::jsonb
)
on conflict (id) do nothing;

select is(
  (
    select
      (
        select count(*)
        from public.goals goal
        where goal.owner_id = '7a333333-3333-4333-8333-333333333333'
          and goal.is_deleted = false
      ) + (
        select count(*)
        from public.planner_tasks task
        where task.owner_id = '7a333333-3333-4333-8333-333333333333'
          and task.is_deleted = false
      )
  )::integer,
  0,
  'accounts without seed_default_goals metadata do not receive defaults'
);

select is(
  (
    select count(*)::integer
    from public.goals goal
    where goal.owner_id = '7a111111-1111-4111-8111-111111111111'
      and goal.category_key in ('health', 'personal', 'relationships')
  ),
  4,
  'seeded defaults use canonical category keys'
);

insert into auth.users (id, email, raw_user_meta_data)
values (
  '7a444444-4444-4444-8444-444444444444',
  'timezone-onboarding@example.com',
  '{"username":"tz_onboarding","seed_default_goals":true,"timezone":"Pacific/Kiritimati"}'::jsonb
)
on conflict (id) do nothing;

select is(
  (
    select profile.timezone
    from public.profiles profile
    where profile.id = '7a444444-4444-4444-8444-444444444444'
  ),
  'Pacific/Kiritimati',
  'signup timezone metadata is stored on the new profile'
);

select is(
  (
    select goal.start_date
    from public.goals goal
    where goal.owner_id = '7a444444-4444-4444-8444-444444444444'
      and goal.title = 'Take a 10-minute walk'
  ),
  (clock_timestamp() at time zone 'Pacific/Kiritimati')::date,
  'seeded start dates use the device timezone local date'
);

select is(
  (
    select task.scheduled_date
    from public.planner_tasks task
    where task.owner_id = '7a444444-4444-4444-8444-444444444444'
      and task.title = 'Finish onboarding'
  ),
  (clock_timestamp() at time zone 'Pacific/Kiritimati')::date,
  'starter tasks use the device timezone local date'
);

insert into auth.users (id, email, raw_user_meta_data)
values (
  '7a555555-5555-4555-8555-555555555555',
  'invalid-timezone-onboarding@example.com',
  '{"username":"bad_tz_onboarding","seed_default_goals":true,"timezone":"Mars/Olympus_Mons"}'::jsonb
)
on conflict (id) do nothing;

select is(
  (
    select count(*)::integer
    from public.goals goal
    where goal.owner_id = '7a555555-5555-4555-8555-555555555555'
      and goal.is_deleted = false
  ),
  4,
  'invalid signup timezone still seeds default goals'
);

select is(
  (
    select count(*)::integer
    from public.planner_tasks task
    where task.owner_id = '7a555555-5555-4555-8555-555555555555'
      and task.is_deleted = false
  ),
  2,
  'invalid signup timezone still seeds starter tasks'
);

select * from finish();
rollback;
