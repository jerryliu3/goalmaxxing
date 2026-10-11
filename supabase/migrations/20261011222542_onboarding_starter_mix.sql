-- New accounts get two signup-day tasks plus goals with room to move:
-- a weekly walk for four weeks, and three milestone goals spanning 30 or 90 days.

create or replace function private.seed_default_onboarding_goals()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_seed_default_goals boolean := false;
  v_anchor_date date;
begin
  select
    case
      when lower(coalesce(user_row.raw_user_meta_data->>'seed_default_goals', '')) in ('1', 't', 'true', 'yes')
        then true
      else false
    end
    into v_seed_default_goals
  from auth.users user_row
  where user_row.id = new.id;

  if coalesce(v_seed_default_goals, false) = false then
    return new;
  end if;

  -- If a row was backfilled for an existing account, do not duplicate starter data.
  if exists (
    select 1
    from public.goals goal
    where goal.owner_id = new.id
      and goal.is_deleted = false
  ) then
    return new;
  end if;

  if new.timezone is not null and private.is_valid_planner_timezone(new.timezone) then
    v_anchor_date := private.local_today_for_timezone(new.timezone);
  else
    v_anchor_date := (clock_timestamp() at time zone 'UTC')::date;
  end if;

  insert into public.planner_tasks (
    owner_id,
    title,
    scheduled_date,
    completed_at,
    is_deleted
  )
  values
    (
      new.id,
      'Finish onboarding',
      v_anchor_date,
      null,
      false
    ),
    (
      new.id,
      'Create your first goal',
      v_anchor_date,
      null,
      false
    );

  insert into public.goals (
    id,
    owner_id,
    title,
    description,
    category,
    category_key,
    color,
    frequency_type,
    recurrence_interval,
    target_count,
    target_basis,
    milestone_names,
    start_date,
    end_date,
    team_id,
    is_private,
    difficulty,
    is_deleted
  )
  values
    (
      gen_random_uuid(),
      new.id,
      'Take a 10-minute walk',
      'A weekly walk you can move to another day in the same week.',
      'Health',
      'health',
      '#ffa583',
      'recurring'::public.goal_frequency_type,
      'weekly'::public.recurrence_interval,
      1,
      'period'::public.goal_target_basis,
      null,
      v_anchor_date,
      v_anchor_date + 28,
      null,
      false,
      'easy'::public.goal_difficulty,
      false
    ),
    (
      gen_random_uuid(),
      new.id,
      'Cook a new meal',
      'Choose a recipe, shop for the ingredients, and cook it.',
      'Personal',
      'personal',
      '#c4a8f5',
      'fixed_milestones'::public.goal_frequency_type,
      null,
      3,
      'lifetime'::public.goal_target_basis,
      array['Choose a recipe', 'Shop for the ingredients', 'Cook it'],
      v_anchor_date,
      v_anchor_date + 30,
      null,
      false,
      'easy'::public.goal_difficulty,
      false
    ),
    (
      gen_random_uuid(),
      new.id,
      'Invite your first teammate',
      'Open Community Team and send one partner invite.',
      'Relationships',
      'relationships',
      '#de93b6',
      'fixed_milestones'::public.goal_frequency_type,
      null,
      1,
      'lifetime'::public.goal_target_basis,
      array['Send the invite'],
      v_anchor_date,
      v_anchor_date + 30,
      null,
      false,
      'easy'::public.goal_difficulty,
      false
    ),
    (
      gen_random_uuid(),
      new.id,
      'Climb the early levels',
      'Check off each step as your level reaches 2, 4, and 6.',
      'Personal',
      'personal',
      '#c4a8f5',
      'fixed_milestones'::public.goal_frequency_type,
      null,
      3,
      'lifetime'::public.goal_target_basis,
      array['Reach level 2', 'Reach level 4', 'Reach level 6'],
      v_anchor_date,
      v_anchor_date + 90,
      null,
      false,
      'easy'::public.goal_difficulty,
      false
    );

  return new;
end;
$$;

revoke all on function private.seed_default_onboarding_goals() from public, anon, authenticated;
