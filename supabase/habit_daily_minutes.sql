-- 習慣の「1日に掛ける時間」。habit_schedule.sql のあとに、一度だけ Run する。
-- もう一度 Run しても、予定・英語・習慣・記録は消えない。
-- 日ごとの目標（target_minutes / target_cadence）と曜日はそのまま。この列は、予定に置く1回分の長さ。
-- 空なら、日ごとの目標があるときはその分数を使う。週ごとの目標だけでは、この列が空のまま。
-- service_role の値も API キーも、このファイルには書かない。

begin;

alter table public.habit_tasks add column if not exists daily_minutes integer;

do $$ begin
  alter table public.habit_tasks
    add constraint habit_tasks_daily_minutes check (
      daily_minutes is null
      or (daily_minutes >= 1 and daily_minutes <= 1440)
    );
exception when duplicate_object then null;
end $$;

comment on column public.habit_tasks.daily_minutes is '1日に掛ける時間。予定に置く1回分の分数。空なら、日ごとの目標があればそれを使う。';
comment on table public.habit_tasks is 'くり返す習慣。内容、曜日、日ごとまたは週ごとの目標時間、1日に掛ける時間。記録の形は life_logs のまま。';

commit;
