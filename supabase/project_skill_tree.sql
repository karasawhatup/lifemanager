-- 長期プロジェクトのスキルツリー用。life_tracks.sql のあとに、一度だけ Run する。
-- もう一度 Run しても、予定・英語・習慣・記録は消えない。
-- 目標（goal）と期間（start_date / end_date）は、すでに long_projects にある。
-- このファイルは、節目を深い木としてつなぐ制約と、配置・前提の列を足す。
-- service_role の値も API キーも、このファイルには書かない。

begin;

alter table public.project_milestones add column if not exists node_x integer;
alter table public.project_milestones add column if not exists node_y integer;
alter table public.project_milestones add column if not exists prereq_ids uuid[] not null default '{}';

alter table public.project_milestones drop constraint if exists project_milestones_parent_kind;

do $$ begin
  alter table public.project_milestones
    add constraint project_milestones_parent_kind check (parent_id is null or parent_id <> id);
exception when duplicate_object then null;
end $$;

do $$ begin
  alter table public.project_milestones
    add constraint project_milestones_prereq check (cardinality(prereq_ids) <= 8);
exception when duplicate_object then null;
end $$;

do $$ begin
  alter table public.project_milestones
    add constraint project_milestones_node_x check (node_x is null or (node_x >= 0 and node_x <= 4000));
exception when duplicate_object then null;
end $$;

do $$ begin
  alter table public.project_milestones
    add constraint project_milestones_node_y check (node_y is null or (node_y >= 0 and node_y <= 4000));
exception when duplicate_object then null;
end $$;

comment on column public.project_milestones.parent_id is 'スキルツリーの親。根は null。同じプロジェクトのどの節目にもつなげる。';
comment on column public.project_milestones.prereq_ids is '親以外の前提ノード。すべて完了するまで、このノードは未解放。';
comment on column public.project_milestones.node_x is 'スキルツリー上の任意の横位置。空なら画面が自動配置する。';
comment on column public.project_milestones.node_y is 'スキルツリー上の任意の縦位置。空なら画面が自動配置する。';
comment on table public.project_milestones is '長期プロジェクトの節目。parent_id でスキルツリーの枝になる。';

create or replace function public.life_tracks_owner_guard()
returns trigger
language plpgsql
set search_path = public
as $$
declare
  parent_owner uuid;
  parent_project uuid;
  walk uuid;
  hops integer := 0;
  extra uuid;
begin
  if tg_table_name = 'project_milestones' then
    select owner_id into parent_owner from public.long_projects where id = new.project_id;
    if parent_owner is null or parent_owner is distinct from new.owner_id then
      raise exception 'project_milestones_owner';
    end if;
    if new.parent_id is not null then
      if new.parent_id = new.id then
        raise exception 'project_milestones_parent';
      end if;
      select project_id, owner_id
        into parent_project, parent_owner
      from public.project_milestones
      where id = new.parent_id;
      if parent_project is null
        or parent_project is distinct from new.project_id
        or parent_owner is distinct from new.owner_id then
        raise exception 'project_milestones_parent';
      end if;
      walk := new.parent_id;
      while walk is not null loop
        hops := hops + 1;
        if hops > 32 or walk = new.id then
          raise exception 'project_milestones_cycle';
        end if;
        select parent_id into walk from public.project_milestones where id = walk;
      end loop;
    end if;
    if new.prereq_ids is not null then
      foreach extra in array new.prereq_ids
      loop
        if extra = new.id then
          raise exception 'project_milestones_parent';
        end if;
        select project_id, owner_id
          into parent_project, parent_owner
        from public.project_milestones
        where id = extra;
        if parent_project is null
          or parent_project is distinct from new.project_id
          or parent_owner is distinct from new.owner_id then
          raise exception 'project_milestones_parent';
        end if;
      end loop;
    end if;
  elsif tg_table_name = 'habit_tasks' then
    if new.project_id is not null then
      select owner_id into parent_owner from public.long_projects where id = new.project_id;
      if parent_owner is null or parent_owner is distinct from new.owner_id then
        raise exception 'habit_tasks_project';
      end if;
    end if;
  elsif tg_table_name = 'life_logs' then
    if new.project_id is not null then
      select owner_id into parent_owner from public.long_projects where id = new.project_id;
      if parent_owner is null or parent_owner is distinct from new.owner_id then
        raise exception 'life_logs_project';
      end if;
    end if;
    if new.habit_id is not null then
      select owner_id into parent_owner from public.habit_tasks where id = new.habit_id;
      if parent_owner is null or parent_owner is distinct from new.owner_id then
        raise exception 'life_logs_habit';
      end if;
    end if;
  end if;
  return new;
end;
$$;

commit;
