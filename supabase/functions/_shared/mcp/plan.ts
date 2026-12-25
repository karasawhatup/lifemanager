import { eq, gte, lt } from "./db.ts";
import { listOwned, ok } from "./query.ts";
import type { Tool } from "./tool.ts";
import {
  addDays,
  cadenceOf,
  checkedDates,
  normalizeWeekdays,
  weekdayIndex,
  type HabitLike,
  type LogLike,
  type MilestoneLike,
} from "./tracks-logic.ts";
import {
  PLAN_GUIDE,
  applicableHabits,
  dayWindow,
  freeSlots,
  habitPlanView,
  projectPlanView,
  tokyoClock,
  tokyoDateOf,
  type HabitPlanInput,
  type ProjectPlanInput,
} from "./plan-logic.ts";
import { ToolError, optionalDate, tokyoDate, tokyoDayBounds, type Json } from "./validate.ts";
import type { Row } from "./db.ts";

const dateProp = { type: "string", description: "東京の日付 YYYY-MM-DD / Tokyo calendar date" };

function schema(properties: Record<string, unknown>, required: string[]): Record<string, unknown> {
  return { type: "object", additionalProperties: false, properties, required };
}

function textOrNull(value: unknown): string | null {
  if (value == null) return null;
  const text = String(value).trim();
  return text.length ? text : null;
}

function numOrNull(value: unknown): number | null {
  if (value == null || value === "") return null;
  const n = Number(value);
  return Number.isFinite(n) ? Math.round(n * 100) / 100 : null;
}

function asHabit(row: Row): HabitPlanInput {
  const weekdays = Array.isArray(row.weekdays) ? normalizeWeekdays(row.weekdays.map(Number)) : [0, 1, 2, 3, 4, 5, 6];
  const target = numOrNull(row.target_minutes);
  const daily = numOrNull(row.daily_minutes);
  return {
    id: String(row.id),
    title: String(row.title ?? ""),
    status: String(row.status ?? "active"),
    weekdays: weekdays.length ? weekdays : [0, 1, 2, 3, 4, 5, 6],
    project_id: row.project_id == null ? null : String(row.project_id),
    content: typeof row.content === "string" ? row.content : "",
    target_minutes: target != null && target > 0 ? Math.round(target) : null,
    target_cadence: cadenceOf(typeof row.target_cadence === "string" ? row.target_cadence : null),
    daily_minutes: daily != null && daily > 0 ? Math.round(daily) : null,
    notes: textOrNull(row.notes),
    preset: typeof row.preset === "string" ? row.preset : "custom",
  };
}

function asLog(row: Row): LogLike {
  return {
    logged_on: String(row.logged_on),
    project_id: row.project_id == null ? null : String(row.project_id),
    habit_id: row.habit_id == null ? null : String(row.habit_id),
    metric_name: String(row.metric_name ?? ""),
    value: numOrNull(row.value),
    unit: textOrNull(row.unit),
    memo: textOrNull(row.memo),
  };
}

function asMilestone(row: Row): MilestoneLike {
  return {
    id: String(row.id),
    project_id: String(row.project_id),
    parent_id: row.parent_id == null ? null : String(row.parent_id),
    title: String(row.title ?? ""),
    status: String(row.status ?? "open"),
    progress: Number(row.progress ?? 0),
    due_date: row.due_date == null ? null : String(row.due_date),
    prereq_ids: Array.isArray(row.prereq_ids) ? row.prereq_ids.map(String) : [],
    sort_order: Number(row.sort_order ?? 0),
    node_x: row.node_x == null ? null : Number(row.node_x),
    node_y: row.node_y == null ? null : Number(row.node_y),
  };
}

function asProject(row: Row): ProjectPlanInput {
  return {
    id: String(row.id),
    title: String(row.title ?? ""),
    status: String(row.status ?? "active"),
    target_metric: textOrNull(row.target_metric),
    target_unit: textOrNull(row.target_unit),
    target_value: numOrNull(row.target_value),
    goal: typeof row.goal === "string" ? row.goal : "",
    start_date: row.start_date == null ? null : String(row.start_date),
    end_date: row.end_date == null ? null : String(row.end_date),
  };
}

function rangeOf(args: Json, today: string): { from: string; to: string } {
  const date = optionalDate(args, "date");
  const fromArg = optionalDate(args, "from");
  const toArg = optionalDate(args, "to");
  if (date && (fromArg || toArg)) {
    throw new ToolError("date と from/to は同時に使えません / Use either date or from/to");
  }
  const from = date ?? fromArg ?? today;
  const to = date ?? toArg ?? from;
  if (to < from) throw new ToolError("to は from 以降です / to must be on or after from");
  let count = 0;
  let cursor = from;
  while (cursor <= to) {
    count += 1;
    if (count > 7) throw new ToolError("予定を組む期間は7日までです / Planning range is at most 7 days");
    cursor = addDays(cursor, 1);
  }
  return { from, to };
}

function datesBetween(from: string, to: string): string[] {
  const days: string[] = [];
  let cursor = from;
  while (cursor <= to) {
    days.push(cursor);
    cursor = addDays(cursor, 1);
  }
  return days;
}

async function safeList(
  ctx: Parameters<Tool["handle"]>[1],
  table: string,
  filters: Parameters<typeof listOwned>[2],
  order: Parameters<typeof listOwned>[3],
  limit: number,
): Promise<{ rows: Row[]; missing: boolean }> {
  try {
    return { rows: await listOwned(ctx, table, filters, order, limit), missing: false };
  } catch {
    return { rows: [], missing: true };
  }
}

function compactBlock(row: Row): Record<string, unknown> {
  return {
    id: row.id,
    date: row.date,
    start_time: String(row.start_time ?? "").slice(0, 5),
    end_time: String(row.end_time ?? "").slice(0, 5),
    title: row.title,
    category: row.category,
    status: row.status,
    notes: row.notes ?? null,
  };
}

function compactTodo(row: Row): Record<string, unknown> {
  return {
    id: row.id,
    title: row.title,
    rank: row.rank,
    due_date: row.due_date ?? null,
    estimated_minutes: row.estimated_minutes ?? null,
    status: row.status,
  };
}

export const planTools: Tool[] = [
  {
    name: "get_schedule_plan",
    description:
      "予定づくりの入口。今日の予定を組んで、明日のスケジュール、空き時間に勉強や筋トレを入れて、と頼まれたら最初に呼ぶ。1日または最大7日について、習慣（1日に掛ける時間と残り）、長期プロジェクトの次の節目、既存の予定、Todo、起床就寝、移動、空き時間をまとめて返す。1件の予定だけ見るときは list_schedule_blocks。 / Entry point for planning a day or week. Call first when asked to plan today's schedule, fill free time, or rebuild the day. Returns habits, long-project next steps, existing blocks, todos, wake/sleep, travel, and free slots for up to 7 days. Use list_schedule_blocks to inspect one day's blocks only.",
    scope: "read",
    inputSchema: schema(
      {
        date: { ...dateProp, description: "1日だけ見るとき。省略時は今日。from/to とは同時に使わない / One Tokyo date. Defaults to today. Do not combine with from/to" },
        from: { ...dateProp, description: "期間の始まり / Range start" },
        to: { ...dateProp, description: "期間の終わり。from から最大7日 / Range end, at most 7 days from from" },
      },
      [],
    ),
    async handle(args, ctx) {
      const today = tokyoDate(ctx.now);
      const { from, to } = rangeOf(args, today);
      const days = datesBetween(from, to);
      const weekFrom = addDays(from, -6);

      const [settingsRows, botRead, todos, travel, blocks, wakes, habits, projects, milestones, logs] = await Promise.all([
        safeList(ctx, "settings", [], [], 1),
        safeList(ctx, "bot_read_items", [], [{ column: "sort_order", ascending: true }], 40),
        safeList(ctx, "todos", [eq("status", "open")], [{ column: "rank", ascending: true }, { column: "due_date", ascending: true }], 50),
        safeList(ctx, "travel_times", [], [{ column: "from_place", ascending: true }], 80),
        safeList(ctx, "schedule_blocks", [gte("date", from), lt("date", addDays(to, 1))], [{ column: "date", ascending: true }, { column: "start_time", ascending: true }], 200),
        safeList(ctx, "wake_sleep_logs", [gte("logged_at", tokyoDayBounds(from).start), lt("logged_at", tokyoDayBounds(to).end)], [{ column: "logged_at", ascending: true }], 80),
        safeList(ctx, "habit_tasks", [], [{ column: "created_at", ascending: true }], 200),
        safeList(ctx, "long_projects", [eq("status", "active")], [{ column: "updated_at", ascending: false }], 50),
        safeList(ctx, "project_milestones", [], [{ column: "sort_order", ascending: true }], 400),
        safeList(ctx, "life_logs", [gte("logged_on", weekFrom), lt("logged_on", addDays(to, 1))], [{ column: "logged_on", ascending: true }], 2000),
      ]);

      const settings = settingsRows.rows[0] ?? null;
      const dayLength = Number(settings?.day_length_hours ?? 16);
      const habitRows = habits.rows.map(asHabit);
      const projectRows = projects.rows.map(asProject);
      const projectTitle = new Map(projectRows.map((project) => [project.id, project.title]));
      const milestoneRows = milestones.rows.map(asMilestone);
      const logRows = logs.rows.map(asLog);
      const habitLikes: HabitLike[] = habitRows;

      const projectViews = projectRows.map((project) =>
        projectPlanView({
          project,
          milestones: milestoneRows,
          habits: habitLikes,
          logs: logRows,
        }),
      );

      const dayViews = days.map((date) => {
        const dayBlocks = blocks.rows.filter((row) => String(row.date) === date).map(compactBlock);
        const dayWakes = wakes.rows.filter((row) => tokyoDateOf(String(row.logged_at ?? "")) === date);
        const wake = [...dayWakes].reverse().find((row) => row.type === "wake");
        const sleep = [...dayWakes].reverse().find((row) => row.type === "sleep");
        const window = dayWindow({
          wakeClock: wake ? tokyoClock(String(wake.logged_at)) : null,
          sleepClock: sleep ? tokyoClock(String(sleep.logged_at)) : null,
          dayLengthHours: Number.isFinite(dayLength) ? dayLength : 16,
        });
        const due = applicableHabits(habitRows, date).map((habit) =>
          habitPlanView({
            habit,
            logs: logRows,
            date,
            projectTitle: habit.project_id ? projectTitle.get(habit.project_id) ?? null : null,
            checkedToday: checkedDates(logRows, habit.id).has(date),
          }),
        );
        return {
          date,
          weekday: ["日", "月", "火", "水", "木", "金", "土"][weekdayIndex(date)] ?? "",
          wake_sleep: {
            wake: wake ? { logged_at: wake.logged_at, clock: tokyoClock(String(wake.logged_at)) } : null,
            sleep: sleep ? { logged_at: sleep.logged_at, clock: tokyoClock(String(sleep.logged_at)) } : null,
          },
          window,
          schedule_blocks: dayBlocks,
          free_slots: freeSlots(
            window.start_minutes,
            window.end_minutes,
            dayBlocks.map((block) => ({
              start_time: String(block.start_time ?? ""),
              end_time: String(block.end_time ?? ""),
              status: typeof block.status === "string" ? block.status : null,
            })),
          ),
          habits: due,
        };
      });

      const missing = [
        habits.missing ? "habit_tasks" : null,
        projects.missing ? "long_projects" : null,
        milestones.missing ? "project_milestones" : null,
        logs.missing ? "life_logs" : null,
        botRead.missing ? "bot_read_items" : null,
      ].filter((name): name is string => Boolean(name));

      return ok({
        timezone: "Asia/Tokyo",
        today,
        from,
        to,
        guide: PLAN_GUIDE,
        settings,
        bot_read_items: botRead.rows.map((row) => ({
          title: row.title,
          value: row.value,
          unit: row.unit ?? null,
          notes: row.notes ?? null,
          builtin_key: row.builtin_key ?? null,
        })),
        travel_times: travel.rows.map((row) => ({
          from_place: row.from_place,
          to_place: row.to_place,
          minutes: row.minutes,
        })),
        todos: todos.rows.map(compactTodo),
        long_projects: projectViews,
        days: dayViews,
        missing_tables: missing,
        note: missing.length
          ? "一部の表がまだありません。予定と設定は返せます。習慣と長期プロジェクトは、life_tracks.sql などを実行すると入ります。 / Some tables are missing. Schedule and settings are still returned."
          : "習慣は daily_minutes（1日に掛ける時間）の長さで空き時間へ置く。長期プロジェクトは next_milestones の進行中と解放を優先する。既存の予定と重ねない。",
      });
    },
  },
];
