-- 実験公開のための一度きりの SQL。SQL Editor にこのファイルを全部貼って Run する。
-- もう一度 Run しても、入っている予定や英語の記録は消えない。
-- すでに owner_id が入っている行は、そのままの所有者のまま残す。
-- owner_id が空の行だけ、下で決めた運営者のユーザーに付ける。
-- service_role の値も、Gemini や Azure のキーも、このファイルには書かない。

begin;

-- 運営者は、いちばん早く作ったアカウントか、予定をいちばん多く持っているアカウント。
-- すでに lifemanager_owner が付いている人がいれば、その人のまま変えない。
do $$
declare
  owner uuid;
  owner_email text;
  rel record;
begin
  select id into owner
  from auth.users
  where coalesce(raw_app_meta_data ->> 'lifemanager_owner', '') = 'true'
  order by created_at
  limit 1;

  if owner is null and to_regclass('public.schedule_blocks') is not null then
    select owner_id into owner
    from public.schedule_blocks
    where owner_id is not null
    group by owner_id
    order by count(*) desc, min(created_at)
    limit 1;
  end if;

  if owner is null then
    select id into owner from auth.users order by created_at asc limit 1;
  end if;

  if owner is null then
    raise notice 'auth.users が空です。自分のアカウントを作ってから、この SQL をもう一度実行してください。';
  else
    update auth.users
    set raw_app_meta_data = coalesce(raw_app_meta_data, '{}'::jsonb) || jsonb_build_object('lifemanager_owner', true)
    where id = owner
      and coalesce(raw_app_meta_data ->> 'lifemanager_owner', '') is distinct from 'true';

    select email into owner_email from auth.users where id = owner;
    raise notice 'lifemanager_owner は % です。共有の Gemini と Azure は、このアカウントだけが使います。', owner_email;
  end if;

  if owner is not null then
    for rel in
      select c.relname as table_name
      from pg_class c
      join pg_namespace n on n.oid = c.relnamespace
      join information_schema.columns col
        on col.table_schema = 'public'
       and col.table_name = c.relname
       and col.column_name = 'owner_id'
      where n.nspname = 'public'
        and c.relkind = 'r'
        and col.is_nullable = 'YES'
    loop
      execute format('update public.%I set owner_id = $1 where owner_id is null', rel.table_name) using owner;
    end loop;
  end if;
end $$;

create table if not exists public.user_secrets (
  owner_id uuid primary key references auth.users (id) on delete cascade,
  gemini_api_key text,
  updated_at timestamptz not null default now(),
  constraint user_secrets_key_len check (gemini_api_key is null or char_length(gemini_api_key) between 20 and 200)
);

comment on table public.user_secrets is '本人の Gemini キー。ブラウザには戻さない。anon と authenticated には権限を渡さない。';
comment on column public.user_secrets.gemini_api_key is 'Edge Function だけが読む。画面や他のユーザーには出さない。';

create table if not exists public.api_usage (
  owner_id uuid not null references auth.users (id) on delete cascade,
  bucket text not null,
  day date not null,
  count integer not null default 0,
  updated_at timestamptz not null default now(),
  primary key (owner_id, bucket, day),
  constraint api_usage_bucket check (bucket in ('gemini_shared', 'gemini_byok', 'azure', 'mcp')),
  constraint api_usage_count check (count between 0 and 1000000)
);

comment on table public.api_usage is '日本時間の日付ごとの回数。本人は読める。増やすのは Edge Function だけ。';

create table if not exists public.mcp_change_log (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users (id) on delete cascade,
  token_id uuid,
  tool text not null,
  table_name text not null,
  row_id uuid,
  action text not null,
  before jsonb,
  after jsonb,
  undone_at timestamptz,
  created_at timestamptz not null default now(),
  n bigint not null,
  constraint mcp_change_log_action check (action in ('insert', 'update', 'delete')),
  constraint mcp_change_log_table check (table_name ~ '^[a-z_]+$'),
  constraint mcp_change_log_tool check (char_length(tool) between 1 and 80)
);

create index if not exists mcp_change_log_owner_n_idx
  on public.mcp_change_log (owner_id, n desc);

comment on table public.mcp_change_log is 'MCP の書き込み1件分。直前の1件を戻すために使う。本人は読める。書き込みは関数だけ。';

-- owner_id がある公開テーブルは、本人の行だけ。
-- トークン表と、キー・回数・取り消し記録は、ここでは広い権限を付けない。
do $$
declare
  rel record;
  pol record;
begin
  for rel in
    select c.oid, c.relname
    from pg_class c
    join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public'
      and c.relkind = 'r'
      and exists (
        select 1
        from information_schema.columns col
        where col.table_schema = 'public'
          and col.table_name = c.relname
          and col.column_name = 'owner_id'
      )
      and c.relname not in (
        'user_secrets',
        'api_usage',
        'mcp_change_log',
        'mcp_access_tokens',
        'mcp_oauth_codes'
      )
  loop
    execute format('alter table public.%I enable row level security', rel.relname);
    execute format('alter table public.%I force row level security', rel.relname);
    for pol in select polname from pg_policy where polrelid = rel.oid
    loop
      execute format('drop policy if exists %I on public.%I', pol.polname, rel.relname);
    end loop;
    execute format(
      'create policy %I on public.%I for all to authenticated using (owner_id = auth.uid()) with check (owner_id = auth.uid())',
      rel.relname || '_owner',
      rel.relname
    );
    execute format('revoke all on table public.%I from anon', rel.relname);
  end loop;
end $$;

alter table public.user_secrets enable row level security;
alter table public.user_secrets force row level security;
alter table public.api_usage enable row level security;
alter table public.api_usage force row level security;
alter table public.mcp_change_log enable row level security;
alter table public.mcp_change_log force row level security;

revoke all on table public.user_secrets from public, anon, authenticated;
revoke all on table public.api_usage from public, anon, authenticated;
revoke all on table public.mcp_change_log from public, anon, authenticated;

grant select, insert, update, delete on public.user_secrets to service_role;
grant select, insert, update, delete on public.api_usage to service_role;
grant select, insert, update, delete on public.mcp_change_log to service_role;

grant select on public.api_usage to authenticated;
grant select on public.mcp_change_log to authenticated;

drop policy if exists api_usage_select on public.api_usage;
create policy api_usage_select
  on public.api_usage
  for select
  to authenticated
  using (owner_id = auth.uid());

drop policy if exists mcp_change_log_select on public.mcp_change_log;
create policy mcp_change_log_select
  on public.mcp_change_log
  for select
  to authenticated
  using (owner_id = auth.uid());

alter table if exists public.settings alter column display_name set default 'あなた';

do $$
begin
  if to_regclass('public.today_blocks') is not null then
    execute 'alter view public.today_blocks set (security_invoker = true)';
  end if;
  if to_regclass('public.today_wake_sleep') is not null then
    execute 'alter view public.today_wake_sleep set (security_invoker = true)';
  end if;
  if to_regclass('public.open_change_requests') is not null then
    execute 'alter view public.open_change_requests set (security_invoker = true)';
  end if;
  if to_regclass('public.open_todos') is not null then
    execute 'alter view public.open_todos set (security_invoker = true)';
  end if;
end $$;

commit;

notify pgrst, 'reload schema';
