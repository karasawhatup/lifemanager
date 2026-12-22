-- 設定画面の「BOTが読む内容」。ボットと MCP が読む項目を、アプリからも足す・変える・消す。
-- SQL Editor にこのファイルを全部貼って、一度 Run する。
-- もう一度 Run しても、予定・設定の数字・英語の記録は消えない。
-- 既存の settings の7つの数字はそのまま残す。ボットの REST と、いまの get_settings の列は変わらない。
-- 各ユーザーの行は owner_id で分かれ、ログインした本人だけが読み書きする。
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

create table if not exists public.bot_read_items (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  title text not null,
  value text not null,
  unit text,
  notes text,
  builtin_key text,
  sort_order integer not null default 100,
  source text not null default 'app',
  created_by text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint bot_read_items_title check (char_length(btrim(title)) between 1 and 80),
  constraint bot_read_items_value check (char_length(btrim(value)) between 1 and 500),
  constraint bot_read_items_unit check (unit is null or char_length(btrim(unit)) between 1 and 20),
  constraint bot_read_items_notes check (notes is null or char_length(notes) <= 2000),
  constraint bot_read_items_builtin check (
    builtin_key is null
    or builtin_key in (
      'buffer_minutes_per_day',
      'prep_minutes',
      'english_minutes_per_day',
      'meal_minutes',
      'bath_minutes',
      'laundry_interval_days',
      'day_length_hours'
    )
  ),
  constraint bot_read_items_sort check (sort_order between 0 and 100000),
  constraint bot_read_items_source check (source in ('app', 'bot'))
);

create index if not exists bot_read_items_owner_sort_idx
  on public.bot_read_items (owner_id, sort_order, created_at);

create unique index if not exists bot_read_items_owner_builtin_idx
  on public.bot_read_items (owner_id, builtin_key)
  where builtin_key is not null;

comment on table public.bot_read_items is 'ボットが予定を組むときに読む項目。設定画面から足す・変える・消す。builtin_key がある行は settings の数字と揃える。';
comment on column public.bot_read_items.builtin_key is 'settings の列名。自分で足した項目は null。';

alter table public.bot_read_items enable row level security;
alter table public.bot_read_items force row level security;
drop policy if exists bot_read_items_owner on public.bot_read_items;
create policy bot_read_items_owner
  on public.bot_read_items
  for all
  to authenticated
  using (owner_id = auth.uid())
  with check (owner_id = auth.uid());

drop trigger if exists trg_bot_read_items_updated on public.bot_read_items;
create trigger trg_bot_read_items_updated
  before update on public.bot_read_items
  for each row execute function public.touch_updated_at();

revoke all on table public.bot_read_items from anon;
grant select, insert, update, delete on public.bot_read_items to authenticated, service_role;

create or replace function public.bot_read_builtin_ok(p_key text, p_value text)
returns boolean
language plpgsql
immutable
set search_path = public
as $$
declare n integer;
begin
  if p_value !~ '^-?[0-9]+$' then
    return false;
  end if;
  n := p_value::integer;
  if p_key = 'buffer_minutes_per_day' then return n between 0 and 1440; end if;
  if p_key = 'prep_minutes' then return n between 0 and 600; end if;
  if p_key = 'english_minutes_per_day' then return n between 0 and 600; end if;
  if p_key = 'meal_minutes' then return n between 0 and 300; end if;
  if p_key = 'bath_minutes' then return n between 0 and 300; end if;
  if p_key = 'laundry_interval_days' then return n between 1 and 30; end if;
  if p_key = 'day_length_hours' then return n between 8 and 24; end if;
  return true;
end;
$$;

create or replace function public.bot_read_items_guard()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  new.title := btrim(new.title);
  new.value := btrim(new.value);
  if new.unit is not null then
    new.unit := nullif(btrim(new.unit), '');
  end if;
  if new.notes is not null then
    new.notes := nullif(btrim(new.notes), '');
  end if;
  if new.builtin_key is not null and not public.bot_read_builtin_ok(new.builtin_key, new.value) then
    raise exception 'bot_read_items_builtin_value' using errcode = '23514';
  end if;
  return new;
end;
$$;

drop trigger if exists trg_bot_read_items_guard on public.bot_read_items;
create trigger trg_bot_read_items_guard
  before insert or update on public.bot_read_items
  for each row execute function public.bot_read_items_guard();

create or replace function public.sync_settings_from_bot_read_item()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if new.builtin_key is null then
    return new;
  end if;
  if tg_op = 'UPDATE' and new.value is not distinct from old.value and new.builtin_key is not distinct from old.builtin_key then
    return new;
  end if;
  if new.builtin_key = 'buffer_minutes_per_day' then
    update public.settings set buffer_minutes_per_day = new.value::integer where owner_id = new.owner_id and buffer_minutes_per_day is distinct from new.value::integer;
  elsif new.builtin_key = 'prep_minutes' then
    update public.settings set prep_minutes = new.value::integer where owner_id = new.owner_id and prep_minutes is distinct from new.value::integer;
  elsif new.builtin_key = 'english_minutes_per_day' then
    update public.settings set english_minutes_per_day = new.value::integer where owner_id = new.owner_id and english_minutes_per_day is distinct from new.value::integer;
  elsif new.builtin_key = 'meal_minutes' then
    update public.settings set meal_minutes = new.value::integer where owner_id = new.owner_id and meal_minutes is distinct from new.value::integer;
  elsif new.builtin_key = 'bath_minutes' then
    update public.settings set bath_minutes = new.value::integer where owner_id = new.owner_id and bath_minutes is distinct from new.value::integer;
  elsif new.builtin_key = 'laundry_interval_days' then
    update public.settings set laundry_interval_days = new.value::integer where owner_id = new.owner_id and laundry_interval_days is distinct from new.value::integer;
  elsif new.builtin_key = 'day_length_hours' then
    update public.settings set day_length_hours = new.value::integer where owner_id = new.owner_id and day_length_hours is distinct from new.value::integer;
  end if;
  return new;
end;
$$;

drop trigger if exists trg_bot_read_items_sync_settings on public.bot_read_items;
create trigger trg_bot_read_items_sync_settings
  after insert or update on public.bot_read_items
  for each row execute function public.sync_settings_from_bot_read_item();

create or replace function public.sync_bot_read_items_from_settings()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  update public.bot_read_items
    set value = new.buffer_minutes_per_day::text
    where owner_id = new.owner_id
      and builtin_key = 'buffer_minutes_per_day'
      and value is distinct from new.buffer_minutes_per_day::text;
  update public.bot_read_items
    set value = new.prep_minutes::text
    where owner_id = new.owner_id
      and builtin_key = 'prep_minutes'
      and value is distinct from new.prep_minutes::text;
  update public.bot_read_items
    set value = new.english_minutes_per_day::text
    where owner_id = new.owner_id
      and builtin_key = 'english_minutes_per_day'
      and value is distinct from new.english_minutes_per_day::text;
  update public.bot_read_items
    set value = new.meal_minutes::text
    where owner_id = new.owner_id
      and builtin_key = 'meal_minutes'
      and value is distinct from new.meal_minutes::text;
  update public.bot_read_items
    set value = new.bath_minutes::text
    where owner_id = new.owner_id
      and builtin_key = 'bath_minutes'
      and value is distinct from new.bath_minutes::text;
  update public.bot_read_items
    set value = new.laundry_interval_days::text
    where owner_id = new.owner_id
      and builtin_key = 'laundry_interval_days'
      and value is distinct from new.laundry_interval_days::text;
  update public.bot_read_items
    set value = new.day_length_hours::text
    where owner_id = new.owner_id
      and builtin_key = 'day_length_hours'
      and value is distinct from new.day_length_hours::text;
  return new;
end;
$$;

drop trigger if exists trg_settings_sync_bot_read_items on public.settings;
create trigger trg_settings_sync_bot_read_items
  after insert or update on public.settings
  for each row execute function public.sync_bot_read_items_from_settings();

create or replace function public.seed_bot_read_items_for_owner(p_owner uuid)
returns void
language plpgsql
set search_path = public
as $$
declare s public.settings%rowtype;
begin
  select * into s from public.settings where owner_id = p_owner;
  if not found then
    return;
  end if;
  insert into public.bot_read_items (owner_id, title, value, unit, builtin_key, sort_order, source, created_by)
  select p_owner, v.title, v.value, v.unit, v.builtin_key, v.sort_order, 'app', 'app'
  from (
    values
      ('1日の余白', s.buffer_minutes_per_day::text, '分', 'buffer_minutes_per_day', 10),
      ('登校前の準備', s.prep_minutes::text, '分', 'prep_minutes', 20),
      ('英語', s.english_minutes_per_day::text, '分', 'english_minutes_per_day', 30),
      ('食事', s.meal_minutes::text, '分', 'meal_minutes', 40),
      ('風呂', s.bath_minutes::text, '分', 'bath_minutes', 50),
      ('洗濯の間隔', s.laundry_interval_days::text, '日', 'laundry_interval_days', 60),
      ('起床から予定を組む時間', s.day_length_hours::text, '時間', 'day_length_hours', 70)
  ) as v(title, value, unit, builtin_key, sort_order)
  where not exists (
    select 1 from public.bot_read_items i
    where i.owner_id = p_owner and i.builtin_key = v.builtin_key
  );
  insert into public.bot_read_items (owner_id, title, value, unit, notes, builtin_key, sort_order, source, created_by)
  select p_owner,
    '予定の組み方',
    '習慣の1日に掛ける時間と、長期プロジェクトの進行中・解放済みの節目を見て、空き時間に置く',
    null,
    'MCP の get_schedule_plan が、その日の習慣・長期プロジェクト・予定・Todo・起床就寝をまとめて返す。',
    null,
    80,
    'app',
    'app'
  where not exists (
    select 1 from public.bot_read_items i
    where i.owner_id = p_owner and i.title = '予定の組み方'
  );
end;
$$;

create or replace function public.seed_bot_read_items_on_settings()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  perform public.seed_bot_read_items_for_owner(new.owner_id);
  return new;
end;
$$;

drop trigger if exists trg_settings_seed_bot_read_items on public.settings;
create trigger trg_settings_seed_bot_read_items
  after insert on public.settings
  for each row execute function public.seed_bot_read_items_on_settings();

-- 予定の組み方の案内。同じ名前の行がすでにある人には足さない。内容は上書きしない。
insert into public.bot_read_items (owner_id, title, value, unit, notes, builtin_key, sort_order, source, created_by)
select s.owner_id,
  '予定の組み方',
  '習慣の1日に掛ける時間と、長期プロジェクトの進行中・解放済みの節目を見て、空き時間に置く',
  null,
  'MCP の get_schedule_plan が、その日の習慣・長期プロジェクト・予定・Todo・起床就寝をまとめて返す。',
  null,
  80,
  'app',
  'app'
from public.settings s
where not exists (
  select 1 from public.bot_read_items i
  where i.owner_id = s.owner_id and i.title = '予定の組み方'
);

-- すでにある設定の数字を、項目として残す。消した項目は、この SQL をもう一度 Run しても戻さない。
insert into public.bot_read_items (owner_id, title, value, unit, builtin_key, sort_order, source, created_by)
select s.owner_id, v.title, v.value, v.unit, v.builtin_key, v.sort_order, 'app', 'app'
from public.settings s
cross join lateral (
  values
    ('1日の余白', s.buffer_minutes_per_day::text, '分', 'buffer_minutes_per_day', 10),
    ('登校前の準備', s.prep_minutes::text, '分', 'prep_minutes', 20),
    ('英語', s.english_minutes_per_day::text, '分', 'english_minutes_per_day', 30),
    ('食事', s.meal_minutes::text, '分', 'meal_minutes', 40),
    ('風呂', s.bath_minutes::text, '分', 'bath_minutes', 50),
    ('洗濯の間隔', s.laundry_interval_days::text, '日', 'laundry_interval_days', 60),
    ('起床から予定を組む時間', s.day_length_hours::text, '時間', 'day_length_hours', 70)
) as v(title, value, unit, builtin_key, sort_order)
where not exists (
  select 1 from public.bot_read_items i
  where i.owner_id = s.owner_id and i.builtin_key = v.builtin_key
);

commit;

do $$
begin
  if not exists (
    select 1
    from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'bot_read_items'
  ) then
    alter publication supabase_realtime add table public.bot_read_items;
  end if;
exception
  when undefined_object then
    raise notice 'supabase_realtime が無いので、Dashboard の Database > Publications で bot_read_items を有効にしてください';
end $$;
