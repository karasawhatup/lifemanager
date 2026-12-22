-- 長期プロジェクトと習慣。LIFEMANAGER と同じ Supabase に足す。
-- SQL Editor にこのファイルを全部貼って、一度 Run する。
-- もう一度 Run しても、予定・英語・小さなやりたいこと（wishes）は消えない。
-- wishes の表は残す。画面から外しただけで、行は削除しない。
-- 記録は life_logs の1つの形だけ。学習・筋トレ・食事・バイトはプリセットであり、表は分けない。
-- 各行は date（logged_on）、指標名、数値、単位、メモ。習慣かプロジェクトのどちらかに付く。
-- service_role の値も API キーも、このファイルには書かない。
-- ボットは service_role で RLS を通る。insert では必ず owner_id を入れる。

begin;

create extension if not exists pgcrypto;

create or replace function public.touch_updated_at()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

create table if not exists public.long_projects (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  title text not null,
  goal text not null default '',
  start_date date,
  end_date date,
  status text not null default 'active',
  target_metric text,
  target_unit text,
  target_value numeric,
  tags text[] not null default '{}',
  view_id text,
  notes text,
  source text not null default 'app',
  created_by text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint long_projects_title check (char_length(btrim(title)) between 1 and 120),
  constraint long_projects_goal check (char_length(goal) <= 2000),
  constraint long_projects_status check (status in ('active', 'paused', 'done')),
  constraint long_projects_dates check (start_date is null or end_date is null or end_date >= start_date),
  constraint long_projects_target check (
    (target_metric is null and target_value is null)
    or (
      target_metric is not null
      and char_length(btrim(target_metric)) between 1 and 80
      and target_value is not null
      and target_value > 0
      and target_value <= 100000000
    )
  ),
  constraint long_projects_unit check (target_unit is null or char_length(btrim(target_unit)) between 1 and 20),
  constraint long_projects_tags check (cardinality(tags) <= 16),
  constraint long_projects_view check (view_id is null or view_id ~ '^[a-z0-9-]{1,40}$'),
  constraint long_projects_notes check (notes is null or char_length(notes) <= 4000),
  constraint long_projects_source check (source in ('app', 'bot'))
);

create index if not exists long_projects_owner_status_idx
  on public.long_projects (owner_id, status, end_date);

create table if not exists public.project_milestones (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  project_id uuid not null references public.long_projects (id) on delete cascade,
  parent_id uuid references public.project_milestones (id) on delete cascade,
  title text not null,
  kind text not null default 'milestone',
  due_date date,
  status text not null default 'open',
  progress integer not null default 0,
  sort_order integer not null default 0,
  notes text,
  node_x integer,
  node_y integer,
  prereq_ids uuid[] not null default '{}',
  source text not null default 'app',
  created_by text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint project_milestones_title check (char_length(btrim(title)) between 1 and 160),
  constraint project_milestones_kind_value check (kind in ('milestone', 'subtask')),
  constraint project_milestones_status check (status in ('open', 'done')),
  constraint project_milestones_progress check (progress between 0 and 100),
  constraint project_milestones_parent_kind check (
    parent_id is null or parent_id <> id
  ),
  constraint project_milestones_notes check (notes is null or char_length(notes) <= 4000),
  constraint project_milestones_source check (source in ('app', 'bot'))
);

create index if not exists project_milestones_project_idx
  on public.project_milestones (project_id, sort_order, due_date);

create table if not exists public.habit_tasks (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  title text not null,
  preset text not null default 'custom',
  weekdays smallint[] not null default '{0,1,2,3,4,5,6}',
  project_id uuid references public.long_projects (id) on delete set null,
  tags text[] not null default '{}',
  view_id text,
  notes text,
  content text not null default '',
  target_minutes integer,
  target_cadence text not null default 'day',
  daily_minutes integer,
  status text not null default 'active',
  source text not null default 'app',
  created_by text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint habit_tasks_title check (char_length(btrim(title)) between 1 and 120),
  constraint habit_tasks_preset check (preset in ('study', 'workout', 'meal', 'work', 'custom')),
  constraint habit_tasks_weekdays check (
    cardinality(weekdays) between 1 and 7
    and weekdays <@ array[0, 1, 2, 3, 4, 5, 6]::smallint[]
  ),
  constraint habit_tasks_status check (status in ('active', 'paused')),
  constraint habit_tasks_tags check (cardinality(tags) <= 16),
  constraint habit_tasks_view check (view_id is null or view_id ~ '^[a-z0-9-]{1,40}$'),
  constraint habit_tasks_notes check (notes is null or char_length(notes) <= 4000),
  constraint habit_tasks_content check (char_length(content) <= 2000),
  constraint habit_tasks_target_minutes check (
    target_minutes is null
    or (target_minutes >= 1 and target_minutes <= 10080)
  ),
  constraint habit_tasks_target_cadence check (target_cadence in ('day', 'week')),
  constraint habit_tasks_daily_minutes check (
    daily_minutes is null
    or (daily_minutes >= 1 and daily_minutes <= 1440)
  ),
  constraint habit_tasks_source check (source in ('app', 'bot'))
);

create index if not exists habit_tasks_owner_idx on public.habit_tasks (owner_id, status);
create index if not exists habit_tasks_project_idx on public.habit_tasks (project_id);

create table if not exists public.life_logs (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  logged_on date not null default ((timezone('Asia/Tokyo', now()))::date),
  project_id uuid references public.long_projects (id) on delete cascade,
  habit_id uuid references public.habit_tasks (id) on delete cascade,
  metric_name text not null,
  value numeric,
  unit text,
  memo text,
  group_key uuid,
  source text not null default 'app',
  created_by text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint life_logs_one_subject check (
    (project_id is not null and habit_id is null)
    or (project_id is null and habit_id is not null)
  ),
  constraint life_logs_metric check (char_length(btrim(metric_name)) between 1 and 80),
  constraint life_logs_value check (value is null or (value >= 0 and value <= 100000000)),
  constraint life_logs_unit check (unit is null or char_length(btrim(unit)) between 1 and 20),
  constraint life_logs_memo check (memo is null or char_length(memo) <= 2000),
  constraint life_logs_source check (source in ('app', 'bot'))
);

create index if not exists life_logs_owner_date_idx on public.life_logs (owner_id, logged_on desc);
create index if not exists life_logs_habit_date_idx on public.life_logs (habit_id, logged_on desc);
create index if not exists life_logs_project_date_idx on public.life_logs (project_id, logged_on desc);

comment on table public.long_projects is '長期の取り組み。資格や学期の目標。目標の指標名と数値は任意。';
comment on table public.project_milestones is '長期プロジェクトの節目。parent_id でスキルツリーの枝になる。';
comment on table public.habit_tasks is 'くり返す習慣。内容、曜日、日ごとまたは週ごとの目標時間、1日に掛ける時間。preset は入力の初期値だけで、記録の形は変えない。project_id で長期プロジェクトへつなげられる。';
comment on table public.life_logs is 'プロジェクトと習慣の共通の記録。日付、指標名、数値、単位、メモ。学習も筋トレのセットも食事も、この形の複数行。';
comment on column public.life_logs.group_key is '同じ記録操作で足した行を束ねる。セットや1回の学習。';
comment on column public.life_logs.metric_name is '指標の名前。振り返り、チェックイン、科目、種目など。新しい種類は行を足すだけでよい。';
comment on column public.habit_tasks.weekdays is '0=日曜 … 6=土曜。東京の曜日。毎日は7つ全部。';
comment on column public.habit_tasks.content is '習慣の内容。何をするか。';
comment on column public.habit_tasks.target_minutes is '目標の分数。日ごとか週ごとかは target_cadence。空なら目標なし。';
comment on column public.habit_tasks.target_cadence is 'day は日ごと、week は週ごと。週は東京の日曜始まり。';
comment on column public.habit_tasks.daily_minutes is '1日に掛ける時間。予定に置く1回分の分数。空なら、日ごとの目標があればそれを使う。';
comment on column public.habit_tasks.preset is 'study, workout, meal, work, custom。プラグインが対象を選ぶ印。入力そのものは変えない。';
comment on column public.habit_tasks.view_id is '選んだプラグインの id。空ならふつうの記録。';
comment on column public.habit_tasks.tags is 'プラグインが対象を選ぶタグ。記録の形ではない。';
comment on column public.long_projects.view_id is '選んだプラグインの id。空ならふつうの記録。';
comment on column public.long_projects.tags is 'プラグインが対象を選ぶタグ。記録の形ではない。';

alter table public.long_projects add column if not exists tags text[] not null default '{}';
alter table public.long_projects add column if not exists view_id text;
alter table public.habit_tasks add column if not exists tags text[] not null default '{}';
alter table public.habit_tasks add column if not exists view_id text;
alter table public.habit_tasks add column if not exists content text not null default '';
alter table public.habit_tasks add column if not exists target_minutes integer;
alter table public.habit_tasks add column if not exists target_cadence text not null default 'day';
alter table public.habit_tasks add column if not exists daily_minutes integer;
alter table public.project_milestones add column if not exists node_x integer;
alter table public.project_milestones add column if not exists node_y integer;
alter table public.project_milestones add column if not exists prereq_ids uuid[] not null default '{}';

do $$ begin
  alter table public.long_projects add constraint long_projects_tags check (cardinality(tags) <= 16);
exception when duplicate_object then null;
end $$;
do $$ begin
  alter table public.long_projects add constraint long_projects_view check (view_id is null or view_id ~ '^[a-z0-9-]{1,40}$');
exception when duplicate_object then null;
end $$;
do $$ begin
  alter table public.habit_tasks add constraint habit_tasks_tags check (cardinality(tags) <= 16);
exception when duplicate_object then null;
end $$;
do $$ begin
  alter table public.habit_tasks add constraint habit_tasks_view check (view_id is null or view_id ~ '^[a-z0-9-]{1,40}$');
exception when duplicate_object then null;
end $$;
do $$ begin
  alter table public.habit_tasks add constraint habit_tasks_content check (char_length(content) <= 2000);
exception when duplicate_object then null;
end $$;
do $$ begin
  alter table public.habit_tasks add constraint habit_tasks_target_minutes check (
    target_minutes is null
    or (target_minutes >= 1 and target_minutes <= 10080)
  );
exception when duplicate_object then null;
end $$;
do $$ begin
  alter table public.habit_tasks add constraint habit_tasks_target_cadence check (target_cadence in ('day', 'week'));
exception when duplicate_object then null;
end $$;
do $$ begin
  alter table public.habit_tasks add constraint habit_tasks_daily_minutes check (
    daily_minutes is null
    or (daily_minutes >= 1 and daily_minutes <= 1440)
  );
exception when duplicate_object then null;
end $$;

create or replace function public.life_tracks_owner_guard()
returns trigger
language plpgsql
set search_path = public
as $$
declare
  parent_owner uuid;
  parent_project uuid;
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

do $$
declare t text;
begin
  foreach t in array array['long_projects', 'project_milestones', 'habit_tasks', 'life_logs']
  loop
    execute format('alter table public.%I enable row level security', t);
    execute format('alter table public.%I force row level security', t);
    execute format('drop policy if exists %I on public.%I', t || '_owner', t);
    execute format(
      'create policy %I on public.%I for all to authenticated using (owner_id = auth.uid()) with check (owner_id = auth.uid())',
      t || '_owner',
      t
    );
    execute format('drop trigger if exists %I on public.%I', 'trg_' || t || '_updated', t);
    execute format(
      'create trigger %I before update on public.%I for each row execute function public.touch_updated_at()',
      'trg_' || t || '_updated',
      t
    );
    execute format('revoke all on table public.%I from anon', t);
  end loop;
end $$;

drop trigger if exists trg_project_milestones_guard on public.project_milestones;
create trigger trg_project_milestones_guard
  before insert or update on public.project_milestones
  for each row execute function public.life_tracks_owner_guard();

drop trigger if exists trg_habit_tasks_guard on public.habit_tasks;
create trigger trg_habit_tasks_guard
  before insert or update on public.habit_tasks
  for each row execute function public.life_tracks_owner_guard();

drop trigger if exists trg_life_logs_guard on public.life_logs;
create trigger trg_life_logs_guard
  before insert or update on public.life_logs
  for each row execute function public.life_tracks_owner_guard();

grant select, insert, update, delete on
  public.long_projects,
  public.project_milestones,
  public.habit_tasks,
  public.life_logs
to authenticated, service_role;

commit;
