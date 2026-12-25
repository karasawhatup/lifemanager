import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { availablePlugins, defaultViewIdForPreset, resolvePlugin, type PluginTarget, type RecordPlugin } from "../src/tracks/plugins/resolve.ts";
import {
  addDays,
  checkedDates,
  currentStreak,
  describeEntries,
  dueHabits,
  formatDuration,
  habitDateLogs,
  habitStats,
  habitTimeSpent,
  homeSummary,
  isEveryDay,
  isScheduled,
  layoutSkillTree,
  milestonePercent,
  minutesFromLog,
  periodMinutes,
  projectProgress,
  projectTimeSpent,
  scheduleLabel,
  targetTimeLabel,
  weekStartSunday,
  skillNodeState,
  timeEntry,
  wouldCycle,
  studyEntries,
  weekdayIndex,
  workoutEntries,
  type HabitLike,
  type LogLike,
  type MilestoneLike,
  type ProjectLike,
} from "../supabase/functions/_shared/mcp/tracks-logic.ts";
import {
  dailyTimeLabel,
  freeSlots,
  habitPlanView,
  nextMilestones,
  remainingSessionMinutes,
  resolveDailyMinutes,
} from "../supabase/functions/_shared/mcp/plan-logic.ts";

const today = "2026-12-14";

test("14 Dec 2026 is Monday and schedules skip days off", () => {
  assert.equal(weekdayIndex(today), 1);
  assert.equal(isScheduled([1, 3, 5], today), true);
  assert.equal(isScheduled([0, 6], today), false);
  assert.equal(scheduleLabel([0, 1, 2, 3, 4, 5, 6]), "毎日");
  assert.equal(scheduleLabel([1, 2, 3, 4, 5]), "平日");
  assert.equal(scheduleLabel([1, 3, 5]), "月・水・金");
});

test("streak counts scheduled days and leaves today open", () => {
  const daily = [0, 1, 2, 3, 4, 5, 6];
  const logs: LogLike[] = [1, 2, 3].map((ago) => ({
    logged_on: addDays(today, -ago),
    habit_id: "h",
    project_id: null,
    metric_name: "英語",
    value: 30,
    unit: "分",
  }));
  logs.push({
    logged_on: addDays(today, -1),
    habit_id: "h",
    project_id: null,
    metric_name: "振り返り",
    value: null,
    unit: null,
  });
  const dates = checkedDates(logs, "h");
  assert.equal(dates.has(addDays(today, -1)), true);
  assert.equal(currentStreak(daily, dates, today), 3);
  assert.equal(currentStreak(daily, new Set([today, addDays(today, -1)]), today), 2);
  assert.equal(currentStreak(daily, new Set([addDays(today, -2)]), today), 0);
  const liftDays = [1, 3, 5];
  const friday = "2026-12-11";
  assert.equal(currentStreak(liftDays, new Set([friday]), today), 1);
});

test("study and workout records share one shape", () => {
  const study = studyEntries({
    date: today,
    subject: "英語",
    minutes: 40,
    what: "単語",
    reflection: "まだ遅い",
    groupKey: "g1",
  });
  const workout = workoutEntries({
    date: today,
    note: "調子よい",
    groupKey: "g2",
    exercises: [{ name: "ベンチプレス", sets: [{ reps: 10, weight: 40 }, { reps: 8, weight: 40 }] }],
  });
  for (const row of [...study, ...workout]) {
    assert.equal(typeof row.logged_on, "string");
    assert.equal(typeof row.metric_name, "string");
    assert.ok("value" in row && "unit" in row && "memo" in row);
  }
  assert.equal(study[0]?.metric_name, "英語");
  assert.equal(study[0]?.value, 40);
  assert.equal(study[0]?.unit, "分");
  assert.equal(study[1]?.metric_name, "振り返り");
  assert.equal(study[1]?.value, null);
  assert.equal(workout.filter((row) => row.unit === "回" || row.unit === "kg").length, 4);
  assert.deepEqual(describeEntries(workout).slice(0, 2), ["ベンチプレス セット1 · 10回 · 40kg", "ベンチプレス セット2 · 8回 · 40kg"]);
});

test("linked habit minutes count toward the project and other habits do not", () => {
  const project: ProjectLike = {
    id: "p",
    title: "TOEIC",
    status: "active",
    target_metric: "英語",
    target_unit: "分",
    target_value: 100,
  };
  const habits: HabitLike[] = [
    { id: "study", title: "英語", status: "active", weekdays: [0, 1, 2, 3, 4, 5, 6], project_id: "p" },
    { id: "meal", title: "昼食", status: "active", weekdays: [0, 1, 2, 3, 4, 5, 6], project_id: null },
  ];
  const milestones: MilestoneLike[] = [
    { id: "m", project_id: "p", parent_id: null, title: "単語", status: "open", progress: 0, due_date: "2026-12-21" },
    { id: "s1", project_id: "p", parent_id: "m", title: "1章", status: "done", progress: 100, due_date: null },
    { id: "s2", project_id: "p", parent_id: "m", title: "2章", status: "open", progress: 50, due_date: null },
    { id: "exam", project_id: "p", parent_id: null, title: "模試", status: "open", progress: 0, due_date: "2026-12-18" },
  ];
  const logs: LogLike[] = [
    { logged_on: today, habit_id: "study", project_id: null, metric_name: "英語", value: 40, unit: "分" },
    { logged_on: today, habit_id: null, project_id: "p", metric_name: "英語", value: 10, unit: "分" },
    { logged_on: addDays(today, -1), habit_id: "meal", project_id: null, metric_name: "カレー", value: 700, unit: "kcal" },
  ];
  assert.equal(milestonePercent(milestones), Math.round((75 + 0) / 2));
  const progress = projectProgress({ project, milestones, habits, logs });
  assert.equal(progress.targetTotal, 50);
  assert.equal(progress.targetPercent, 50);
  assert.equal(progress.habits.find((habit) => habit.habitId === "study")?.targetTotal, 40);
  assert.equal(progress.habits.some((habit) => habit.habitId === "meal"), false);
  const home = homeSummary([project], milestones, habits, logs, today);
  assert.equal(home.nearest?.itemTitle, "模試");
  assert.deepEqual(
    dueHabits(habits, logs, today).unchecked.map((habit) => habit.id),
    ["meal"],
  );
});

function fakePlugin(id: string, match: (target: PluginTarget) => boolean): RecordPlugin {
  return {
    id,
    name: id,
    appliesTo: match,
    createState: () => ({}),
    renderInput: () => "",
    toEntries: () => ({ entries: [] }),
  };
}

test("a missing or mismatched plugin falls back to the generic view", () => {
  const study = fakePlugin("study", (target) => target.preset === "study" || target.tags.includes("学習"));
  const list = [study];
  const habit: PluginTarget = { kind: "habit", preset: "study", tags: [], viewId: null };
  assert.equal(resolvePlugin(list, habit), null);
  assert.equal(resolvePlugin([], { ...habit, viewId: "study" }), null);
  assert.equal(resolvePlugin(list, { ...habit, viewId: "missing" }), null);
  assert.equal(resolvePlugin(list, { ...habit, preset: "meal", viewId: "study" }), null);
  assert.equal(resolvePlugin(list, { ...habit, viewId: "study" })?.id, "study");
  assert.equal(resolvePlugin(list, { kind: "project", preset: null, tags: ["学習"], viewId: "study" })?.id, "study");
  assert.deepEqual(
    availablePlugins(list, { kind: "habit", preset: "meal", tags: [], viewId: null }).map((plugin) => plugin.id),
    [],
  );
  assert.deepEqual(availablePlugins([], habit).map((plugin) => plugin.id), []);
  assert.equal(defaultViewIdForPreset("study"), "study");
  assert.equal(defaultViewIdForPreset("workout"), "workout");
  assert.equal(defaultViewIdForPreset("custom"), null);
});

test("core screens do not own the study or workout forms", () => {
  const habitUi = readFileSync("src/habits/ui.ts", "utf8");
  const projectUi = readFileSync("src/projects/ui.ts", "utf8");
  const registry = readFileSync("src/tracks/plugins/registry.ts", "utf8");
  assert.match(registry, /studyPlugin/);
  assert.match(registry, /workoutPlugin/);
  assert.doesNotMatch(habitUi, /studyPlugin|workoutPlugin|studyEntries|workoutEntries/);
  assert.doesNotMatch(projectUi, /studyPlugin|workoutPlugin/);
  assert.match(habitUi, /resolvePlugin/);
  assert.match(readFileSync("src/tracks/plugins/study.ts", "utf8"), /studyEntries/);
});

test("life tracks SQL keeps wishes and locks rows to the owner", () => {
  const sql = readFileSync("supabase/life_tracks.sql", "utf8");
  assert.match(sql, /create table if not exists public\.life_logs/);
  assert.match(sql, /create table if not exists public\.long_projects/);
  assert.match(sql, /create table if not exists public\.habit_tasks/);
  assert.match(sql, /enable row level security/);
  assert.match(sql, /force row level security/);
  assert.match(sql, /owner_id = auth\.uid\(\)/);
  assert.doesNotMatch(sql, /drop table public\.wishes/i);
  assert.doesNotMatch(sql, /service_role\s*=/);
  assert.doesNotMatch(sql, /eyJ/);
});

test("project time sums hours and minutes from shared life logs", () => {
  assert.equal(minutesFromLog({ metric_name: "英語", unit: "分", value: 40 }), 40);
  assert.equal(minutesFromLog({ metric_name: "作業時間", unit: "時間", value: 1.5 }), 90);
  assert.equal(minutesFromLog({ metric_name: "振り返り", unit: null, value: null }), 0);
  assert.equal(formatDuration(90), "1時間 30分");
  const entry = timeEntry(today, 1, 20, "単語", "g");
  assert.equal(entry.metric_name, "作業時間");
  assert.equal(entry.value, 80);
  assert.equal(entry.unit, "分");
  const spent = projectTimeSpent({
    projectId: "p",
    habits: [{ id: "study", project_id: "p" }],
    logs: [
      { logged_on: today, habit_id: "study", project_id: null, metric_name: "英語", value: 40, unit: "分" },
      { logged_on: today, habit_id: null, project_id: "p", metric_name: "作業時間", value: 50, unit: "分" },
      { logged_on: today, habit_id: "meal", project_id: null, metric_name: "カレー", value: 700, unit: "kcal" },
    ],
  });
  assert.equal(spent.minutes, 90);
  assert.equal(spent.projectMinutes, 50);
  assert.equal(spent.habitMinutes, 40);
  assert.equal(spent.label, "1時間 30分");
});

test("skill tree locks children until the parent is done and rejects cycles", () => {
  const items: MilestoneLike[] = [
    { id: "root", project_id: "p", parent_id: null, title: "基礎", status: "done", progress: 100, due_date: null },
    { id: "mid", project_id: "p", parent_id: "root", title: "単語", status: "open", progress: 40, due_date: null },
    { id: "leaf", project_id: "p", parent_id: "mid", title: "2章", status: "open", progress: 0, due_date: null },
    { id: "exam", project_id: "p", parent_id: null, title: "模試", status: "open", progress: 0, due_date: null },
    { id: "final", project_id: "p", parent_id: "exam", title: "本番", status: "open", progress: 0, due_date: null },
  ];
  assert.equal(skillNodeState(items[0]!, items), "done");
  assert.equal(skillNodeState(items[1]!, items), "current");
  assert.equal(skillNodeState(items[2]!, items), "locked");
  assert.equal(skillNodeState(items[3]!, items), "open");
  assert.equal(skillNodeState(items[4]!, items), "locked");
  assert.equal(wouldCycle(items, "root", "leaf"), true);
  assert.equal(wouldCycle(items, "exam", "root"), false);
  const tree = layoutSkillTree(items);
  assert.equal(tree.nodes.length, 5);
  assert.ok(tree.edges.some((edge) => edge.from === "root" && edge.to === "mid"));
  assert.ok(tree.currentIds.includes("mid"));
  assert.equal(milestonePercent(items) != null, true);
});

test("habit time totals, weekday plans, and date logs stay on Tokyo days", () => {
  assert.equal(isEveryDay([0, 1, 2, 3, 4, 5, 6]), true);
  assert.equal(isEveryDay([1, 3, 5]), false);
  assert.equal(scheduleLabel([0, 1, 2, 3, 4, 5, 6]), "毎日");
  assert.equal(weekStartSunday(today), "2026-12-13");
  const habit = {
    id: "study",
    title: "英語",
    status: "active",
    weekdays: [0, 1, 2, 3, 4, 5, 6],
    project_id: null,
    content: "単語",
    target_minutes: 60,
    target_cadence: "day",
  };
  const logs: LogLike[] = [
    { logged_on: today, habit_id: "study", project_id: null, metric_name: "英語", value: 40, unit: "分" },
    { logged_on: today, habit_id: "study", project_id: null, metric_name: "作業時間", value: 20, unit: "分" },
    { logged_on: addDays(today, -1), habit_id: "study", project_id: null, metric_name: "英語", value: 1, unit: "時間" },
    { logged_on: addDays(today, -1), habit_id: "study", project_id: null, metric_name: "振り返り", value: null, unit: null },
    { logged_on: today, habit_id: "other", project_id: null, metric_name: "英語", value: 90, unit: "分" },
  ];
  const spent = habitTimeSpent("study", logs);
  assert.equal(spent.minutes, 120);
  assert.equal(spent.label, "2時間");
  const days = habitDateLogs("study", logs);
  assert.equal(days[0]?.date, today);
  assert.equal(days[0]?.minutes, 60);
  assert.equal(days[0]?.label, "1時間");
  assert.equal(days[1]?.minutes, 60);
  assert.equal(periodMinutes("study", logs, today, "day"), 60);
  assert.equal(periodMinutes("study", logs, today, "week"), 120);
  assert.equal(targetTimeLabel(90, "week"), "週ごと 1時間 30分");
  const stats = habitStats(habit, logs, today);
  assert.equal(stats.streak, 2);
  assert.equal(stats.totalTime.minutes, 120);
  assert.equal(stats.targetPercent, 100);
  assert.equal(stats.everyDay, true);
  const lift = habitStats({ ...habit, id: "lift", weekdays: [1, 3, 5], target_cadence: "week", target_minutes: 90 }, logs, today);
  assert.equal(lift.schedule, "月・水・金");
  assert.equal(lift.everyDay, false);
});

test("habit schedule SQL is idempotent and the habits screen shows the new frames", () => {
  const sql = readFileSync("supabase/habit_schedule.sql", "utf8");
  assert.match(sql, /add column if not exists content/);
  assert.match(sql, /add column if not exists target_minutes/);
  assert.match(sql, /add column if not exists target_cadence/);
  assert.match(sql, /habit_tasks_target_cadence check \(target_cadence in \('day', 'week'\)\)/);
  assert.doesNotMatch(sql, /service_role\s*=/);
  assert.doesNotMatch(sql, /eyJ/);
  const tracksSql = readFileSync("supabase/life_tracks.sql", "utf8");
  assert.match(tracksSql, /content text not null default ''/);
  assert.match(tracksSql, /target_cadence text not null default 'day'/);
  const ui = readFileSync("src/habits/ui.ts", "utf8");
  assert.match(ui, /習慣の内容/);
  assert.match(ui, /かける時間 · 行う曜日/);
  assert.match(ui, /連続日数 · 合計時間/);
  assert.match(ui, /何日に何時間行ったか/);
  assert.match(ui, /日ごと/);
  assert.match(ui, /週ごと/);
  assert.match(ui, /timeEntry/);
  assert.match(readFileSync("src/tracks/kit.ts", "utf8"), /毎日/);
  assert.match(readFileSync("src/tracks/remote.ts", "utf8"), /withoutHabitExtras/);
});

test("daily minutes fall back to the daily target and stay separate from a weekly goal", () => {
  assert.deepEqual(resolveDailyMinutes({ daily_minutes: 45, target_minutes: 60, target_cadence: "day" }), { minutes: 45, source: "set" });
  assert.deepEqual(resolveDailyMinutes({ daily_minutes: null, target_minutes: 60, target_cadence: "day" }), { minutes: 60, source: "daily_target" });
  assert.deepEqual(resolveDailyMinutes({ daily_minutes: null, target_minutes: 300, target_cadence: "week" }), { minutes: null, source: "none" });
  assert.equal(dailyTimeLabel({ daily_minutes: 60, target_minutes: 300, target_cadence: "week" }), "1日 1時間");
  const weekly = {
    id: "lift",
    title: "筋トレ",
    status: "active",
    weekdays: [1, 3, 5],
    project_id: null,
    target_minutes: 90,
    target_cadence: "week",
    daily_minutes: 30,
  };
  const logs: LogLike[] = [
    { logged_on: today, habit_id: "lift", project_id: null, metric_name: "作業時間", value: 10, unit: "分" },
  ];
  assert.equal(remainingSessionMinutes(weekly, logs, today), 20);
  const view = habitPlanView({ habit: weekly, logs, date: today, checkedToday: true });
  assert.equal(view.daily_minutes, 30);
  assert.equal(view.logged_today_minutes, 10);
  assert.equal(view.logged_week_minutes, 10);
  assert.equal(view.remaining_target_minutes, 80);
  assert.equal(view.remaining_session_minutes, 20);
});

test("next milestones prefer in-progress and unlocked skill-tree nodes", () => {
  const items: MilestoneLike[] = [
    { id: "root", project_id: "p", parent_id: null, title: "基礎", status: "done", progress: 100, due_date: null },
    { id: "mid", project_id: "p", parent_id: "root", title: "単語", status: "open", progress: 40, due_date: "2026-12-20" },
    { id: "leaf", project_id: "p", parent_id: "mid", title: "2章", status: "open", progress: 0, due_date: null },
    { id: "exam", project_id: "p", parent_id: null, title: "模試", status: "open", progress: 0, due_date: "2026-12-18" },
  ];
  const next = nextMilestones(items);
  assert.deepEqual(
    next.map((item) => item.title),
    ["単語", "模試"],
  );
  assert.equal(next[0]?.planning_state, "in_progress");
  assert.equal(next[1]?.planning_state, "unlocked");
  assert.equal(next.some((item) => item.title === "2章"), false);
});

test("free slots skip occupied blocks and keep 10-minute gaps", () => {
  const slots = freeSlots(7 * 60, 12 * 60, [
    { start_time: "09:00", end_time: "10:30", status: "planned" },
    { start_time: "11:00", end_time: "11:20", status: "skipped" },
  ]);
  assert.deepEqual(slots, [
    { start: "07:00", end: "09:00", minutes: 120 },
    { start: "10:30", end: "12:00", minutes: 90 },
  ]);
});

test("daily minutes SQL is idempotent and the habits form shows the new field", () => {
  const sql = readFileSync("supabase/habit_daily_minutes.sql", "utf8");
  assert.match(sql, /add column if not exists daily_minutes/);
  assert.match(sql, /habit_tasks_daily_minutes check/);
  assert.doesNotMatch(sql, /service_role\s*=/);
  assert.doesNotMatch(sql, /eyJ/);
  const tracksSql = readFileSync("supabase/life_tracks.sql", "utf8");
  assert.match(tracksSql, /daily_minutes integer/);
  const ui = readFileSync("src/habits/ui.ts", "utf8");
  assert.match(ui, /1日に掛ける時間/);
  assert.match(ui, /habit-daily-hours/);
  assert.match(ui, /habit-daily-minutes/);
  assert.match(readFileSync("src/tracks/remote.ts", "utf8"), /withoutDailyMinutes/);
  assert.match(readFileSync("src/tracks/remote.ts", "utf8"), /dailyMinutesMissing/);
});

test("skill tree SQL is idempotent and the projects screen shows the new frames", () => {
  const sql = readFileSync("supabase/project_skill_tree.sql", "utf8");
  assert.match(sql, /add column if not exists node_x/);
  assert.match(sql, /add column if not exists prereq_ids/);
  assert.match(sql, /drop constraint if exists project_milestones_parent_kind/);
  assert.doesNotMatch(sql, /service_role\s*=/);
  assert.doesNotMatch(sql, /eyJ/);
  const ui = readFileSync("src/projects/ui.ts", "utf8");
  assert.match(ui, /目標 · 目標達成期間/);
  assert.match(ui, /プロジェクトにかけた合計時間/);
  assert.match(ui, /スキルツリー/);
  assert.match(ui, /timeEntry/);
  const tree = readFileSync("src/projects/skill-tree.ts", "utf8");
  assert.match(tree, /skill-svg/);
  assert.match(tree, /<polygon /);
  assert.match(tree, /<line class="skill-edge/);
  assert.match(tree, /data-skill-zoom="fit"/);
  assert.match(tree, /skill-viewport/);
  assert.doesNotMatch(tree, / C \$\{/);
});
