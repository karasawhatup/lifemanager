-- 習慣の内容、日ごと／週ごとの目標時間。life_tracks.sql のあとに、一度だけ Run する。
-- もう一度 Run しても、予定・英語・習慣・記録は消えない。
-- 曜日（weekdays）は、すでに habit_tasks にある。0=日曜 … 6=土曜。毎日は7つ全部。
-- 記録の時間は、これまでの life_logs（指標名、数値、単位）から合計する。表は増やさない。
-- service_role の値も API キーも、このファイルには書かない。

begin;

alter table public.habit_tasks add column if not exists content text not null default '';
alter table public.habit_tasks add column if not exists target_minutes integer;
alter table public.habit_tasks add column if not exists target_cadence text not null default 'day';

do $$ begin
  alter table public.habit_tasks
    add constraint habit_tasks_content check (char_length(content) <= 2000);
exception when duplicate_object then null;
end $$;

do $$ begin
  alter table public.habit_tasks
    add constraint habit_tasks_target_minutes check (
      target_minutes is null
      or (target_minutes >= 1 and target_minutes <= 10080)
    );
exception when duplicate_object then null;
end $$;

do $$ begin
  alter table public.habit_tasks
    add constraint habit_tasks_target_cadence check (target_cadence in ('day', 'week'));
exception when duplicate_object then null;
end $$;

comment on column public.habit_tasks.content is '習慣の内容。何をするか。';
comment on column public.habit_tasks.target_minutes is '目標の分数。日ごとか週ごとかは target_cadence。空なら目標なし。';
comment on column public.habit_tasks.target_cadence is 'day は日ごと、week は週ごと。週は東京の日曜始まり。';
comment on column public.habit_tasks.weekdays is '0=日曜 … 6=土曜。東京の曜日。毎日は7つ全部。';
comment on table public.habit_tasks is 'くり返す習慣。内容、曜日、日ごとまたは週ごとの目標時間。1日に掛ける時間は habit_daily_minutes.sql。記録の形は life_logs のまま。';

commit;
