-- Undo restores a session only when this completion moved it.
-- A saved plan move keeps its date in original_scheduled_date. That anchor is
-- not a completion rewind, so completing the session on its saved date and
-- then undoing must leave the saved date in place.

create table private.completion_schedule_restores (
  completion_id uuid primary key references public.completions(id) on delete cascade,
  restore_date date not null
);

revoke all on private.completion_schedule_restores from public, anon, authenticated;

create or replace function public.complete_planner_item_on_date_service(
  p_goal_id uuid,
  p_unit_key text,
  p_date date,
  p_expected_digest text
)
returns table (
  schedule_digest text,
  moved_from date,
  moved_to date
)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_owner uuid := auth.uid();
  v_item public.planner_items%rowtype;
  v_current_digest text;
begin
  if v_owner is null then
    raise exception using errcode = '42501', message = 'authentication_required';
  end if;

  if not public.can_complete_goal(p_goal_id, v_owner) then
    raise exception using errcode = '42501', message = 'completion_not_allowed';
  end if;

  perform pg_catalog.pg_advisory_xact_lock(
    private.planner_owner_lock_key(v_owner)
  );

  v_current_digest := public.get_planner_schedule_digest(v_owner);
  if coalesce(p_expected_digest, '') <> coalesce(v_current_digest, '') then
    raise exception using errcode = 'P0001', message = 'stale_schedule';
  end if;

  select item.*
  into v_item
  from public.planner_items item
  where item.owner_id = v_owner
    and item.goal_id = p_goal_id
    and item.unit_key = pg_catalog.btrim(p_unit_key)
  for update;

  if v_item.id is null then
    raise exception using errcode = 'P0002', message = 'planner_item_not_found';
  end if;

  if v_item.locked and v_item.scheduled_date is distinct from p_date then
    raise exception using errcode = '55000', message = 'planner_item_locked';
  end if;

  if exists (
    select 1
    from public.planner_items other_item
    where other_item.goal_id = p_goal_id
      and other_item.scheduled_date = p_date
      and other_item.id <> v_item.id
  ) then
    raise exception using errcode = '23505', message = 'planner_destination_conflict';
  end if;

  update public.planner_items item
  set
    scheduled_date = p_date,
    original_scheduled_date = coalesce(
      item.original_scheduled_date,
      item.scheduled_date
    ),
    updated_at = pg_catalog.now()
  where item.id = v_item.id;

  perform public.mark_goal_complete(p_goal_id, p_date);

  update public.completions completion
  set planner_unit_key = pg_catalog.btrim(p_unit_key)
  where completion.goal_id = p_goal_id
    and completion.user_id = v_owner
    and completion.completed_on = p_date;

  delete from private.completion_schedule_restores restore
  using public.completions completion
  where restore.completion_id = completion.id
    and completion.goal_id = p_goal_id
    and completion.user_id = v_owner
    and completion.completed_on = p_date;

  if v_item.scheduled_date is distinct from p_date then
    insert into private.completion_schedule_restores (completion_id, restore_date)
    select completion.id, v_item.scheduled_date
    from public.completions completion
    where completion.goal_id = p_goal_id
      and completion.user_id = v_owner
      and completion.completed_on = p_date;
  end if;

  if exists (
    select 1 from public.goals goal
    where goal.id = p_goal_id and goal.owner_id = v_owner
      and goal.frequency_type = 'fixed_milestones'
  ) then
    perform private.normalize_milestone_planner_ordinals(v_owner, array[p_goal_id]);
  end if;

  return query
  select
    public.get_planner_schedule_digest(v_owner),
    v_item.scheduled_date,
    p_date;
end;
$$;

revoke all on function public.complete_planner_item_on_date_service(
  uuid,
  text,
  date,
  text
) from public, anon;

grant execute on function public.complete_planner_item_on_date_service(
  uuid,
  text,
  date,
  text
) to authenticated;

-- Undo the canonical completion fact. Restore the session only when this
-- completion moved it, and only back to the date it left.

create or replace function public.uncomplete_planner_item_on_date_service(
  p_goal_id uuid,
  p_date date,
  p_expected_digest text
)
returns table (
  schedule_digest text,
  unit_key text,
  restored_from date,
  restored_to date
)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_owner uuid := auth.uid();
  v_current_digest text;
  v_completion_id uuid;
  v_unit_key text;
  v_item public.planner_items%rowtype;
  v_restore_date date;
begin
  if v_owner is null then
    raise exception using errcode = '42501', message = 'authentication_required';
  end if;

  if not public.can_complete_goal(p_goal_id, v_owner) then
    raise exception using errcode = '42501', message = 'completion_not_allowed';
  end if;

  perform pg_catalog.pg_advisory_xact_lock(
    private.planner_owner_lock_key(v_owner)
  );

  v_current_digest := public.get_planner_schedule_digest(v_owner);
  if coalesce(p_expected_digest, '') <> coalesce(v_current_digest, '') then
    raise exception using errcode = 'P0001', message = 'stale_schedule';
  end if;

  select completion.id, completion.planner_unit_key
  into v_completion_id, v_unit_key
  from public.completions completion
  where completion.goal_id = p_goal_id
    and completion.user_id = v_owner
    and completion.completed_on = p_date
  for update;

  if v_completion_id is not null then
    select restore.restore_date
    into v_restore_date
    from private.completion_schedule_restores restore
    where restore.completion_id = v_completion_id;
  end if;

  if v_unit_key is not null then
    select item.*
    into v_item
    from public.planner_items item
    where item.owner_id = v_owner
      and item.goal_id = p_goal_id
      and item.unit_key = v_unit_key
    for update;
  end if;

  perform public.unmark_goal_complete(p_goal_id, p_date);

  if v_item.id is not null
    and v_restore_date is not null
    and v_restore_date is distinct from v_item.scheduled_date
    and exists (
      select 1
      from public.goals goal
      where goal.id = p_goal_id
        and goal.owner_id = v_owner
        and v_restore_date >= goal.start_date
        and (goal.end_date is null or v_restore_date <= goal.end_date)
    )
    and not exists (
      select 1
      from public.planner_items other_item
      where other_item.goal_id = p_goal_id
        and other_item.scheduled_date = v_restore_date
        and other_item.id <> v_item.id
    )
  then
    update public.planner_items item
    set
      scheduled_date = v_restore_date,
      original_scheduled_date = case
        when item.original_scheduled_date is not distinct from v_restore_date then null
        else item.original_scheduled_date
      end,
      updated_at = pg_catalog.now()
    where item.id = v_item.id;
  else
    v_restore_date := null;
  end if;

  if exists (
    select 1 from public.goals goal
    where goal.id = p_goal_id and goal.owner_id = v_owner
      and goal.frequency_type = 'fixed_milestones'
  ) then
    perform private.normalize_milestone_planner_ordinals(v_owner, array[p_goal_id]);
  end if;

  if v_item.id is not null then
    select item.unit_key into v_unit_key
    from public.planner_items item where item.id = v_item.id;
  end if;

  return query
  select
    public.get_planner_schedule_digest(v_owner),
    v_unit_key,
    case when v_restore_date is null then null else v_item.scheduled_date end,
    v_restore_date;
end;
$$;

revoke all on function public.uncomplete_planner_item_on_date_service(
  uuid,
  date,
  text
) from public, anon;

grant execute on function public.uncomplete_planner_item_on_date_service(
  uuid,
  date,
  text
) to authenticated;
