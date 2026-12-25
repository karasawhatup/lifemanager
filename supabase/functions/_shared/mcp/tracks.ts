import { eq, gte, lt } from "./db.ts";
import { defined, deleteOwned, getOwned, insertOwned, listOwned, listed, ok, updateOwned } from "./query.ts";
import type { Tool } from "./tool.ts";
import {
  CHECKIN_METRIC,
  CHECKIN_UNIT,
  FIELD_LIMITS,
  HABIT_STATUSES,
  MILESTONE_KINDS,
  MILESTONE_STATUSES,
  PRESETS,
  PROJECT_STATUSES,
  REFLECTION_METRIC,
  TARGET_CADENCES,
  TIME_METRIC,
  TIME_UNIT,
  addDays,
  cadenceOf,
  checkedDates,
  dailyTimeLabel,
  habitStats,
  isEveryDay,
  layoutSkillTree,
  normalizeWeekdays,
  projectProgress,
  projectTimeSpent,
  resolveDailyMinutes,
  scheduleLabel,
  targetTimeLabel,
  timeEntry,
  wouldCycle,
  type HabitLike,
  type LogLike,
  type MilestoneLike,
  type ProjectLike,
  type TargetCadence,
} from "./tracks-logic.ts";
import {
  ToolError,
  optionalBool,
  optionalEnum,
  optionalText,
  readLimit,
  readTags,
  readText,
  readUuid,
  requireConfirm,
  requireDate,
  tokyoDate,
  type Json,
} from "./validate.ts";
import type { Row } from "./db.ts";

const MARK = "追加した行は source=app、created_by=mcp です。 / Rows use source=app and created_by=mcp.";

const confirm = {
  type: "boolean",
  const: true,
  description: "本当に削除するときだけ true / Must be true to delete",
};
const limitProp = { type: "integer", minimum: 1, maximum: 200, description: "最大件数。省略時は50 / Max rows, default 50" };
const idProp = { type: "string", format: "uuid", description: "対象の id / Row id" };
const dateProp = { type: "string", description: "東京の日付 YYYY-MM-DD / Tokyo calendar date" };
const notesProp = { type: ["string", "null"], description: "メモ。空なら null / Notes, or null to clear" };
const weekdaysProp = {
  type: "array",
  items: { type: "integer", minimum: 0, maximum: 6 },
  minItems: 1,
  maxItems: 7,
  description: "0=日 … 6=土。毎日は 0 から 6 を全部 / 0=Sun through 6=Sat. Every day is all seven",
};
const contentProp = { type: "string", description: "習慣の内容。2000文字まで / Habit content, up to 2000 characters" };
const cadenceProp = { type: "string", enum: [...TARGET_CADENCES], description: "day は日ごと、week は週ごと / day or week" };
const targetMinutesProp = {
  type: ["integer", "null"],
  minimum: 0,
  maximum: 10080,
  description: "目標の分数。target_hours があるときは余りの分。消すときは null / Target minutes. With target_hours, this is the remainder. null clears the target",
};
const everyDayProp = { type: "boolean", description: "true なら毎日。weekdays より優先 / true means every day and overrides weekdays" };
const dailyMinutesProp = {
  type: ["integer", "null"],
  minimum: 0,
  maximum: 1440,
  description: "1日に掛ける時間。予定に置く1回分の分数。daily_hours があるときは余りの分。消すときは null / Minutes to spend on a scheduled day. With daily_hours, this is the remainder. null clears it",
};

const entryShape = {
  type: "object",
  additionalProperties: false,
  properties: {
    date: dateProp,
    habit_id: { type: "string", format: "uuid", description: "習慣の id。project_id とは同時に付けない / Habit id. Do not also set project_id" },
    project_id: { type: "string", format: "uuid", description: "長期プロジェクトの id。habit_id とは同時に付けない / Project id. Do not also set habit_id" },
    metric_name: { type: "string", description: "指標の名前。科目、種目、食べたもの、チェックイン、振り返り / Metric name" },
    value: { type: ["number", "null"], description: "数値。メモだけの振り返りは null / Number, or null for a note" },
    unit: { type: ["string", "null"], description: "単位。分、回、kg、kcal など / Unit such as 分, 回, kg, kcal" },
    memo: { type: ["string", "null"], description: "メモ。セット番号や内容 / Memo, set label, or what was done" },
    group_key: { type: ["string", "null"], format: "uuid", description: "同じ操作の行を束ねる uuid。省略可 / Optional uuid shared by rows from one action" },
  },
  required: ["date", "metric_name"],
};

function schema(properties: Record<string, unknown>, required: string[]): Record<string, unknown> {
  return { type: "object", additionalProperties: false, properties, required };
}

function readViewId(value: unknown): string | null {
  if (value == null) return null;
  if (typeof value !== "string" || !/^[a-z0-9-]{1,40}$/.test(value)) {
    throw new ToolError("view_id は英小文字、数字、ハイフンで40文字までです。空ならふつうの記録です / view_id is a plugin id, or null for the generic form");
  }
  return value;
}

function has(args: Json, key: string): boolean {
  return Object.prototype.hasOwnProperty.call(args, key);
}

function readNumber(value: unknown, key: string, min: number, max: number): number {
  if (typeof value !== "number" || !Number.isFinite(value) || value < min || value > max) {
    throw new ToolError(`${key} は ${min} から ${max} の数値です / ${key} must be a number from ${min} to ${max}`);
  }
  return Math.round(value * 100) / 100;
}

function optionalNumber(args: Json, key: string, min: number, max: number): number | null | undefined {
  if (!has(args, key)) return undefined;
  if (args[key] === null) return null;
  return readNumber(args[key], key, min, max);
}

function nullableUuid(args: Json, key: string): string | null | undefined {
  if (!has(args, key)) return undefined;
  if (args[key] === null) return null;
  return readUuid(args, key);
}

function readWeekdays(value: unknown): number[] {
  if (!Array.isArray(value) || value.length < 1 || value.length > 7) {
    throw new ToolError("weekdays は 0（日）から 6（土）を1つ以上です / weekdays are integers 0 (Sun) through 6 (Sat)");
  }
  const days: number[] = [];
  for (const day of value) {
    if (typeof day !== "number" || !Number.isInteger(day) || day < 0 || day > 6) {
      throw new ToolError("weekdays は 0（日）から 6（土）です / weekdays are integers 0 (Sun) through 6 (Sat)");
    }
    if (!days.includes(day)) days.push(day);
  }
  days.sort((a, b) => a - b);
  return days;
}

function assertTarget(metric: string | null, value: number | null): void {
  const hasMetric = metric != null && metric.trim() !== "";
  if (hasMetric !== (value != null)) {
    throw new ToolError("目標は指標名と数値をセットで入れてください。消すときは両方 null です / Set target_metric and target_value together, or clear both with null.");
  }
}

function assertDates(start: string | null, end: string | null): void {
  if (start && end && end < start) {
    throw new ToolError("期限は開始日以降です / end_date must be on or after start_date");
  }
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

function asProject(row: Row): ProjectLike {
  return {
    id: String(row.id),
    title: String(row.title ?? ""),
    status: String(row.status ?? "active"),
    target_metric: textOrNull(row.target_metric),
    target_unit: textOrNull(row.target_unit),
    target_value: numOrNull(row.target_value),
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

function readPrereqs(value: unknown): string[] {
  if (value == null) return [];
  if (!Array.isArray(value) || value.length > 8) {
    throw new ToolError("prereq_ids は uuid を8個までです / prereq_ids is up to 8 uuids");
  }
  const ids: string[] = [];
  for (const item of value) {
    if (typeof item !== "string") throw new ToolError("prereq_ids は uuid の配列です / prereq_ids must be uuids");
    const id = readUuid({ id: item }, "id");
    if (!ids.includes(id)) ids.push(id);
  }
  return ids;
}

function asHabit(row: Row): HabitLike {
  const weekdays = Array.isArray(row.weekdays) ? normalizeWeekdays(row.weekdays.map(Number)) : [0, 1, 2, 3, 4, 5, 6];
  const target = numOrNull(row.target_minutes);
  return {
    id: String(row.id),
    title: String(row.title ?? ""),
    status: String(row.status ?? "active"),
    weekdays: weekdays.length ? weekdays : [0, 1, 2, 3, 4, 5, 6],
    project_id: row.project_id == null ? null : String(row.project_id),
    content: typeof row.content === "string" ? row.content : "",
    target_minutes: target != null && target > 0 ? Math.round(target) : null,
    target_cadence: cadenceOf(typeof row.target_cadence === "string" ? row.target_cadence : null),
    daily_minutes: (() => {
      const daily = numOrNull(row.daily_minutes);
      return daily != null && daily > 0 ? Math.round(daily) : null;
    })(),
  };
}

function habitSummary(row: Row): Record<string, unknown> {
  const habit = asHabit(row);
  return {
    ...row,
    content: habit.content ?? "",
    weekdays: habit.weekdays,
    schedule: scheduleLabel(habit.weekdays),
    every_day: isEveryDay(habit.weekdays),
    target_minutes: habit.target_minutes ?? null,
    target_cadence: habit.target_cadence ?? "day",
    target_label: targetTimeLabel(habit.target_minutes, habit.target_cadence),
    daily_minutes: habit.daily_minutes ?? null,
    daily_minutes_resolved: resolveDailyMinutes(habit).minutes,
    daily_label: dailyTimeLabel(habit),
  };
}

function readCadence(args: Json, fallback: TargetCadence): TargetCadence {
  return optionalEnum(args, "target_cadence", TARGET_CADENCES) ?? fallback;
}

function readTargetMinutes(args: Json, cadence: TargetCadence, fallback: number | null): number | null {
  if (!has(args, "target_minutes") && !has(args, "target_hours")) return fallback;
  if (!has(args, "target_hours") && args.target_minutes === null) return null;
  const maxMinutes = cadence === "week" ? 10080 : 1440;
  const maxHours = cadence === "week" ? 168 : 24;
  let total = 0;
  if (has(args, "target_hours")) {
    const hours = args.target_hours == null ? 0 : readNumber(args.target_hours, "target_hours", 0, maxHours);
    const rest = has(args, "target_minutes") && args.target_minutes != null ? readNumber(args.target_minutes, "target_minutes", 0, 59) : 0;
    total = Math.round(hours * 60 + rest);
  } else {
    total = Math.round(readNumber(args.target_minutes, "target_minutes", 0, maxMinutes));
  }
  if (total <= 0) return null;
  if (total > maxMinutes) {
    throw new ToolError(cadence === "week" ? "週の目標は10080分までです / Weekly target is at most 10080 minutes" : "1日の目標は1440分までです / Daily target is at most 1440 minutes");
  }
  return total;
}

function readHabitDays(args: Json, fallback: number[]): number[] {
  if (optionalBool(args, "every_day") === true) return [0, 1, 2, 3, 4, 5, 6];
  if (has(args, "weekdays")) return readWeekdays(args.weekdays);
  return fallback;
}

function habitExtras(payload: Row): Row {
  const next = { ...payload };
  delete next.content;
  delete next.target_minutes;
  delete next.target_cadence;
  delete next.daily_minutes;
  return next;
}

function withoutDailyMinutes(payload: Row): Row {
  const next = { ...payload };
  delete next.daily_minutes;
  return next;
}

function missingHabitColumn(err: unknown): boolean {
  const raw = err instanceof Error ? err.message : "";
  return /content|target_minutes|target_cadence|daily_minutes|schema cache|column/i.test(raw);
}

function missingDailyMinutes(err: unknown): boolean {
  const raw = err instanceof Error ? err.message : "";
  return /daily_minutes/i.test(raw);
}

function readDailyMinutes(args: Json, fallback: number | null): number | null {
  if (!has(args, "daily_minutes") && !has(args, "daily_hours")) return fallback;
  if (!has(args, "daily_hours") && args.daily_minutes === null) return null;
  let total = 0;
  if (has(args, "daily_hours")) {
    const hours = args.daily_hours == null ? 0 : readNumber(args.daily_hours, "daily_hours", 0, 24);
    const rest = has(args, "daily_minutes") && args.daily_minutes != null ? readNumber(args.daily_minutes, "daily_minutes", 0, 59) : 0;
    total = Math.round(hours * 60 + rest);
  } else {
    total = Math.round(readNumber(args.daily_minutes, "daily_minutes", 0, 1440));
  }
  if (total <= 0) return null;
  if (total > 1440) throw new ToolError("1日に掛ける時間は1440分までです / Daily session time is at most 1440 minutes");
  return total;
}

async function insertHabitRow(ctx: Parameters<Tool["handle"]>[1], payload: Row): Promise<Row> {
  try {
    return await insertOwned(ctx, "habit_tasks", payload);
  } catch (err) {
    if (!missingHabitColumn(err)) throw err;
    if (missingDailyMinutes(err) || "daily_minutes" in payload) {
      try {
        return await insertOwned(ctx, "habit_tasks", withoutDailyMinutes(payload));
      } catch (retryErr) {
        if (!missingHabitColumn(retryErr)) throw retryErr;
      }
    }
    return await insertOwned(ctx, "habit_tasks", habitExtras(payload));
  }
}

async function updateHabitRow(ctx: Parameters<Tool["handle"]>[1], id: string, patch: Row): Promise<Row> {
  try {
    return await updateOwned(ctx, "habit_tasks", id, patch);
  } catch (err) {
    if (!missingHabitColumn(err)) throw err;
    if ("daily_minutes" in patch) {
      const withoutDaily = withoutDailyMinutes(patch);
      if (Object.keys(withoutDaily).length > 0) {
        try {
          return await updateOwned(ctx, "habit_tasks", id, withoutDaily);
        } catch (retryErr) {
          if (!missingHabitColumn(retryErr)) throw retryErr;
        }
      }
    }
    const legacy = habitExtras(patch);
    if (Object.keys(legacy).length === 0) {
      throw new ToolError("内容と目標時間、または1日に掛ける時間の列がまだありません。habit_schedule.sql と habit_daily_minutes.sql を一度実行してください / Habit schedule columns are missing. Run habit_schedule.sql and habit_daily_minutes.sql once.");
    }
    return await updateOwned(ctx, "habit_tasks", id, legacy);
  }
}

function asLog(row: Row): LogLike & { id: string; group_key: string | null; memo: string | null } {
  return {
    id: String(row.id),
    logged_on: String(row.logged_on),
    project_id: row.project_id == null ? null : String(row.project_id),
    habit_id: row.habit_id == null ? null : String(row.habit_id),
    metric_name: String(row.metric_name ?? ""),
    value: numOrNull(row.value),
    unit: textOrNull(row.unit),
    memo: textOrNull(row.memo),
    group_key: row.group_key == null ? null : String(row.group_key),
  };
}

function publicEntry(
  row: ReturnType<typeof asLog>,
  habits: Map<string, Row>,
  projects: Map<string, Row>,
): Record<string, unknown> {
  const habit = row.habit_id ? habits.get(row.habit_id) : undefined;
  const project = row.project_id ? projects.get(row.project_id) : undefined;
  const linked = habit?.project_id ? projects.get(String(habit.project_id)) : undefined;
  return {
    id: row.id,
    date: row.logged_on,
    metric_name: row.metric_name,
    value: row.value,
    unit: row.unit,
    memo: row.memo,
    habit_id: row.habit_id,
    project_id: row.project_id,
    group_key: row.group_key,
    habit_title: habit ? String(habit.title ?? "") : null,
    project_title: project ? String(project.title ?? "") : linked ? String(linked.title ?? "") : null,
    preset: habit ? String(habit.preset ?? "custom") : null,
  };
}

async function ownedMaps(ctx: Parameters<Tool["handle"]>[1]): Promise<{ habits: Map<string, Row>; projects: Map<string, Row> }> {
  const [habits, projects] = await Promise.all([
    listOwned(ctx, "habit_tasks", [], [{ column: "created_at", ascending: true }], 200),
    listOwned(ctx, "long_projects", [], [{ column: "created_at", ascending: true }], 200),
  ]);
  return {
    habits: new Map(habits.map((row) => [String(row.id), row])),
    projects: new Map(projects.map((row) => [String(row.id), row])),
  };
}

function assertRange(from: string, to: string): void {
  if (to < from) throw new ToolError("to は from 以降です / to must be on or after from");
  let count = 0;
  let cursor = from;
  while (cursor <= to) {
    count += 1;
    if (count > 120) throw new ToolError("期間は120日までです / The range is at most 120 days");
    cursor = addDays(cursor, 1);
  }
}

const ENTRY_KEYS = new Set(["date", "habit_id", "project_id", "metric_name", "value", "unit", "memo", "group_key"]);

function readEntry(value: unknown, index: number): Row {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new ToolError(`entries[${index}] はオブジェクトです / entries[${index}] must be an object`);
  }
  const args = value as Json;
  for (const key of Object.keys(args)) {
    if (!ENTRY_KEYS.has(key)) throw new ToolError(`未知の項目 ${key} は使えません / Unknown field ${key}`);
  }
  const habitId = typeof args.habit_id === "string" ? readUuid(args, "habit_id") : null;
  const projectId = typeof args.project_id === "string" ? readUuid(args, "project_id") : null;
  if ((habitId == null) === (projectId == null)) {
    throw new ToolError("各行は habit_id か project_id のどちらか一方です / Each entry needs exactly one of habit_id or project_id");
  }
  const metric = readText(args, "metric_name", 1, FIELD_LIMITS.metric);
  const amount = has(args, "value") && args.value != null ? readNumber(args.value, "value", 0, FIELD_LIMITS.value) : null;
  const unit = optionalText(args, "unit", FIELD_LIMITS.unit) ?? null;
  const memo = optionalText(args, "memo", FIELD_LIMITS.memo) ?? null;
  const group = nullableUuid(args, "group_key") ?? null;
  return {
    logged_on: requireDate(args, "date"),
    habit_id: habitId,
    project_id: projectId,
    metric_name: metric,
    value: amount,
    unit,
    memo,
    group_key: group,
    source: "app",
    created_by: "mcp",
  };
}

export const trackTools: Tool[] = [
  {
    name: "list_long_projects",
    description: "長期プロジェクトの入口。資格、学期、長期目標の一覧と進み具合を見たいときに呼ぶ。日々の習慣は list_habits、今日の予定は get_schedule_plan。 / Entry point for long-term goals such as a qualification or semester. Call to list those projects and their status. Use list_habits for daily habits and get_schedule_plan to plan today.",
    scope: "read",
    inputSchema: schema(
      {
        status: { type: "string", enum: [...PROJECT_STATUSES], description: "active / paused / done" },
        limit: limitProp,
      },
      [],
    ),
    async handle(args, ctx) {
      const filters = [];
      const status = optionalEnum(args, "status", PROJECT_STATUSES);
      if (status) filters.push(eq("status", status));
      const limit = readLimit(args, 50, 200);
      const rows = await listOwned(ctx, "long_projects", filters, [{ column: "updated_at", ascending: false }], limit);
      return listed(rows, limit);
    },
  },
  {
    name: "get_long_project",
    description: "1つの長期目標の詳細を見たいときに呼ぶ。目標、達成期間、合計時間、スキルツリー、節目、つながった習慣、全体の進み具合を含む。一覧は list_long_projects。 / Call to inspect one long-term goal in detail, including skill tree, milestones, linked habits, and progress. Use list_long_projects for the list.",
    scope: "read",
    inputSchema: schema({ id: idProp }, ["id"]),
    async handle(args, ctx) {
      const project = await getOwned(ctx, "long_projects", readUuid(args));
      const projectId = String(project.id);
      const [milestones, habits, projectLogs] = await Promise.all([
        listOwned(ctx, "project_milestones", [eq("project_id", projectId)], [{ column: "sort_order", ascending: true }], 200),
        listOwned(ctx, "habit_tasks", [eq("project_id", projectId)], [{ column: "created_at", ascending: true }], 50),
        listOwned(ctx, "life_logs", [eq("project_id", projectId)], [{ column: "logged_on", ascending: false }], 500),
      ]);
      const habitLogs = (
        await Promise.all(
          habits.map((habit) =>
            listOwned(ctx, "life_logs", [eq("habit_id", String(habit.id))], [{ column: "logged_on", ascending: false }], 500),
          ),
        )
      ).flat();
      const logs = [...projectLogs, ...habitLogs].map(asLog);
      const progress = projectProgress({
        project: asProject(project),
        milestones: milestones.map(asMilestone),
        habits: habits.map(asHabit),
        logs,
      });
      const partial = projectLogs.length >= 500 || habitLogs.length >= 500;
      const timeSpent = projectTimeSpent({ projectId, habits: habits.map(asHabit), logs });
      const skillTree = layoutSkillTree(milestones.map(asMilestone));
      return ok({
        project,
        goal: project.goal ?? "",
        target_period: { start_date: project.start_date ?? null, end_date: project.end_date ?? null },
        total_time: timeSpent,
        skill_tree: skillTree,
        milestones,
        habits,
        progress,
        partial,
        note: partial ? "記録が多いので合計は新しい方だけです / Totals use the newest rows only." : undefined,
      });
    },
  },
  {
    name: "create_long_project",
    description: `新しい長期目標（資格、学期など）を作りたいときに呼ぶ。目標の指標名と数値はセット。毎日のくり返しは create_habit。${MARK} / Call to create a long-term goal such as a qualification. target_metric and target_value are a pair. Use create_habit for a repeating daily habit.`,
    scope: "write",
    inputSchema: schema(
      {
        title: { type: "string", description: "1〜120文字 / Title" },
        goal: { type: "string", description: "目標の文章。省略可 / Goal text" },
        start_date: { ...dateProp, type: ["string", "null"] },
        end_date: { ...dateProp, type: ["string", "null"], description: "期限 / Deadline" },
        status: { type: "string", enum: [...PROJECT_STATUSES] },
        target_metric: { type: ["string", "null"], description: "合計したい指標名。例: 英語 / Metric to sum, e.g. 英語" },
        target_unit: { type: ["string", "null"], description: "単位。例: 分 / Unit, e.g. 分" },
        target_value: { type: ["number", "null"], description: "目標の数値 / Target number" },
        tags: { type: "array", items: { type: "string" }, maxItems: 16, description: "プラグインが対象を選ぶタグ。記録の形ではない / Tags for choosing a view. Not part of a log row" },
        view_id: { type: ["string", "null"], description: "プラグインの id。null はふつうの記録 / Plugin id, or null for the generic form" },
        notes: notesProp,
      },
      ["title"],
    ),
    async handle(args, ctx) {
      const metric = optionalText(args, "target_metric", FIELD_LIMITS.metric) ?? null;
      const value = optionalNumber(args, "target_value", 0.01, FIELD_LIMITS.value) ?? null;
      assertTarget(metric, value);
      const start = args.start_date == null ? null : requireDate(args, "start_date");
      const end = args.end_date == null ? null : requireDate(args, "end_date");
      assertDates(start, end);
      const row = await insertOwned(ctx, "long_projects", {
        title: readText(args, "title", 1, FIELD_LIMITS.title),
        goal: optionalText(args, "goal", FIELD_LIMITS.goal) ?? "",
        start_date: start,
        end_date: end,
        status: optionalEnum(args, "status", PROJECT_STATUSES) ?? "active",
        target_metric: metric,
        target_unit: optionalText(args, "target_unit", FIELD_LIMITS.unit) ?? null,
        target_value: value,
        tags: has(args, "tags") ? readTags(args.tags) : [],
        view_id: has(args, "view_id") ? readViewId(args.view_id) : null,
        notes: optionalText(args, "notes", FIELD_LIMITS.notes) ?? null,
        source: "app",
        created_by: "mcp",
      });
      return ok(row);
    },
  },
  {
    name: "update_long_project",
    description: "長期プロジェクトの目標・期限・状態を直したいときに呼ぶ。渡した項目だけ変わる。目標を消すときは target_metric と target_value を両方 null。 / Call to edit a long project's goal, deadline, or status. Only sent fields change. Clear a target by nulling both metric and value.",
    scope: "write",
    inputSchema: schema(
      {
        id: idProp,
        title: { type: "string" },
        goal: { type: "string" },
        start_date: { type: ["string", "null"] },
        end_date: { type: ["string", "null"] },
        status: { type: "string", enum: [...PROJECT_STATUSES] },
        target_metric: { type: ["string", "null"] },
        target_unit: { type: ["string", "null"] },
        target_value: { type: ["number", "null"] },
        tags: { type: "array", items: { type: "string" }, maxItems: 16 },
        view_id: { type: ["string", "null"] },
        notes: notesProp,
      },
      ["id"],
    ),
    async handle(args, ctx) {
      const current = await getOwned(ctx, "long_projects", readUuid(args));
      const metric = has(args, "target_metric") ? (optionalText(args, "target_metric", FIELD_LIMITS.metric) ?? null) : textOrNull(current.target_metric);
      const value = has(args, "target_value") ? (optionalNumber(args, "target_value", 0.01, FIELD_LIMITS.value) ?? null) : numOrNull(current.target_value);
      if (has(args, "target_metric") || has(args, "target_value")) assertTarget(metric, value);
      const start = has(args, "start_date") ? (args.start_date == null ? null : requireDate(args, "start_date")) : textOrNull(current.start_date);
      const end = has(args, "end_date") ? (args.end_date == null ? null : requireDate(args, "end_date")) : textOrNull(current.end_date);
      assertDates(start, end);
      const row = await updateOwned(ctx, "long_projects", readUuid(args), defined({
        title: has(args, "title") ? readText(args, "title", 1, FIELD_LIMITS.title) : undefined,
        goal: has(args, "goal") ? (optionalText(args, "goal", FIELD_LIMITS.goal) ?? "") : undefined,
        start_date: has(args, "start_date") ? start : undefined,
        end_date: has(args, "end_date") ? end : undefined,
        status: optionalEnum(args, "status", PROJECT_STATUSES),
        target_metric: has(args, "target_metric") ? metric : undefined,
        target_unit: has(args, "target_unit") ? (optionalText(args, "target_unit", FIELD_LIMITS.unit) ?? null) : undefined,
        target_value: has(args, "target_value") ? value : undefined,
        tags: has(args, "tags") ? readTags(args.tags) : undefined,
        view_id: has(args, "view_id") ? readViewId(args.view_id) : undefined,
        notes: optionalText(args, "notes", FIELD_LIMITS.notes),
      }));
      return ok(row);
    },
  },
  {
    name: "delete_long_project",
    description: "長期プロジェクトを消したいときに呼ぶ。節目、記録、つながった習慣が残っているときは拒否する。confirm が true のときだけ。 / Call to delete a long project. Refused while milestones, logs, or linked habits remain. confirm must be true.",
    scope: "write",
    inputSchema: schema({ id: idProp, confirm }, ["id", "confirm"]),
    async handle(args, ctx) {
      requireConfirm(args);
      const id = readUuid(args);
      await getOwned(ctx, "long_projects", id);
      const [milestones, logs, habits] = await Promise.all([
        listOwned(ctx, "project_milestones", [eq("project_id", id)], [], 1),
        listOwned(ctx, "life_logs", [eq("project_id", id)], [], 1),
        listOwned(ctx, "habit_tasks", [eq("project_id", id)], [], 1),
      ]);
      if (milestones.length || logs.length || habits.length) {
        throw new ToolError("先に節目と記録を消し、習慣の project_id を外してください / Delete milestones and logs, and unlink habits, before deleting the project.");
      }
      return ok(await deleteOwned(ctx, "long_projects", id));
    },
  },
  {
    name: "list_milestones",
    description: "長期プロジェクトのスキルツリーや次の節目を見たいときに呼ぶ。プロジェクト全体は get_long_project。 / Call to list one long project's skill-tree milestones and branches. Use get_long_project for the full project view.",
    scope: "read",
    inputSchema: schema({ project_id: idProp, limit: limitProp }, ["project_id"]),
    async handle(args, ctx) {
      const limit = readLimit(args, 50, 200);
      const rows = await listOwned(
        ctx,
        "project_milestones",
        [eq("project_id", readUuid(args, "project_id"))],
        [{ column: "sort_order", ascending: true }, { column: "due_date", ascending: true }],
        limit,
      );
      return listed(rows, limit);
    },
  },
  {
    name: "create_milestone",
    description: `長期プロジェクトに節目やサブタスクを足したいときに呼ぶ。parent_id で親につなぐ。${MARK} / Call to add a milestone or subtask to a long project's skill tree. parent_id links it under another node.`,
    scope: "write",
    inputSchema: schema(
      {
        project_id: idProp,
        parent_id: { type: ["string", "null"], format: "uuid", description: "親ノード。根なら null / Parent node, or null for a root" },
        title: { type: "string" },
        kind: { type: "string", enum: [...MILESTONE_KINDS] },
        due_date: { type: ["string", "null"] },
        progress: { type: "integer", minimum: 0, maximum: 100 },
        prereq_ids: { type: "array", items: { type: "string", format: "uuid" }, maxItems: 8, description: "親以外の前提 / Extra prerequisites besides the parent" },
        notes: notesProp,
      },
      ["project_id", "title"],
    ),
    async handle(args, ctx) {
      const projectId = readUuid(args, "project_id");
      await getOwned(ctx, "long_projects", projectId);
      const parentId = nullableUuid(args, "parent_id") ?? null;
      const kind = parentId ? "subtask" : "milestone";
      if (parentId) {
        const parent = await getOwned(ctx, "project_milestones", parentId);
        if (String(parent.project_id) !== projectId) {
          throw new ToolError("parent_id は同じプロジェクトのノードです / parent_id must be a node in the same project");
        }
      }
      const prereq = has(args, "prereq_ids") ? readPrereqs(args.prereq_ids) : [];
      for (const pre of prereq) {
        const need = await getOwned(ctx, "project_milestones", pre);
        if (String(need.project_id) !== projectId) {
          throw new ToolError("前提は同じプロジェクトのノードです / Prerequisites must be nodes in the same project");
        }
      }
      const progress = has(args, "progress") ? readNumber(args.progress, "progress", 0, 100) : 0;
      if (!Number.isInteger(progress)) throw new ToolError("progress は 0 から 100 の整数です / progress is an integer from 0 to 100");
      const payload = {
        project_id: projectId,
        parent_id: parentId,
        title: readText(args, "title", 1, 160),
        kind,
        due_date: args.due_date == null ? null : requireDate(args, "due_date"),
        status: "open",
        progress,
        sort_order: Date.parse(ctx.now.toISOString()) % 1_000_000_000,
        notes: optionalText(args, "notes", FIELD_LIMITS.notes) ?? null,
        prereq_ids: prereq,
        source: "app",
        created_by: "mcp",
      };
      try {
        return ok(await insertOwned(ctx, "project_milestones", payload));
      } catch (err) {
        const raw = err instanceof Error ? err.message : "";
        if (!/prereq_ids|node_x|node_y|schema cache|column/i.test(raw)) throw err;
        const { prereq_ids: _unused, ...legacy } = payload;
        void _unused;
        return ok(await insertOwned(ctx, "project_milestones", legacy));
      }
    },
  },
  {
    name: "update_milestone",
    description: "節目の進捗を進めたい、完了したいときに呼ぶ。parent_id でつなぎ替え、status を done にすると進捗は 100。 / Call to update milestone progress or mark a skill-tree node done. parent_id relinks it. status done sets progress to 100.",
    scope: "write",
    inputSchema: schema(
      {
        id: idProp,
        title: { type: "string" },
        due_date: { type: ["string", "null"] },
        status: { type: "string", enum: [...MILESTONE_STATUSES] },
        progress: { type: "integer", minimum: 0, maximum: 100 },
        parent_id: { type: ["string", "null"], format: "uuid" },
        prereq_ids: { type: "array", items: { type: "string", format: "uuid" }, maxItems: 8 },
        notes: notesProp,
      },
      ["id"],
    ),
    async handle(args, ctx) {
      const id = readUuid(args);
      const current = await getOwned(ctx, "project_milestones", id);
      const status = optionalEnum(args, "status", MILESTONE_STATUSES);
      const progress = has(args, "progress") ? readNumber(args.progress, "progress", 0, 100) : undefined;
      if (progress != null && !Number.isInteger(progress)) {
        throw new ToolError("progress は 0 から 100 の整数です / progress is an integer from 0 to 100");
      }
      const parentId = nullableUuid(args, "parent_id");
      if (typeof parentId === "string") {
        const parent = await getOwned(ctx, "project_milestones", parentId);
        if (String(parent.project_id) !== String(current.project_id)) {
          throw new ToolError("parent_id は同じプロジェクトのノードです / parent_id must be a node in the same project");
        }
        const siblings = await listOwned(ctx, "project_milestones", [eq("project_id", String(current.project_id))], [], 200);
        if (wouldCycle(siblings.map(asMilestone), id, parentId)) {
          throw new ToolError("輪になるつなぎ方はできません / That link would make a cycle");
        }
      }
      const prereq = has(args, "prereq_ids") ? readPrereqs(args.prereq_ids) : undefined;
      if (prereq) {
        for (const pre of prereq) {
          if (pre === id) throw new ToolError("自分自身は前提にできません / A node cannot require itself");
          const need = await getOwned(ctx, "project_milestones", pre);
          if (String(need.project_id) !== String(current.project_id)) {
            throw new ToolError("前提は同じプロジェクトのノードです / Prerequisites must be nodes in the same project");
          }
        }
      }
      const patch = defined({
        title: has(args, "title") ? readText(args, "title", 1, 160) : undefined,
        due_date: has(args, "due_date") ? (args.due_date == null ? null : requireDate(args, "due_date")) : undefined,
        status,
        progress: status === "done" ? 100 : progress,
        parent_id: parentId,
        kind: parentId === undefined ? undefined : parentId ? "subtask" : "milestone",
        prereq_ids: prereq,
        notes: optionalText(args, "notes", FIELD_LIMITS.notes),
      });
      try {
        return ok(await updateOwned(ctx, "project_milestones", id, patch));
      } catch (err) {
        const raw = err instanceof Error ? err.message : "";
        if (!has(args, "prereq_ids") || !/prereq_ids|schema cache|column/i.test(raw)) throw err;
        const { prereq_ids: _unused, ...legacy } = patch;
        void _unused;
        return ok(await updateOwned(ctx, "project_milestones", id, legacy));
      }
    },
  },
  {
    name: "delete_milestone",
    description: "長期プロジェクトの節目またはサブタスクを1件消したいときに呼ぶ。サブタスクが残っている節目は拒否する。confirm が true のときだけ。 / Call to delete one long-project milestone or subtask. A milestone with subtasks is refused. confirm must be true.",
    scope: "write",
    inputSchema: schema({ id: idProp, confirm }, ["id", "confirm"]),
    async handle(args, ctx) {
      requireConfirm(args);
      const id = readUuid(args);
      await getOwned(ctx, "project_milestones", id);
      const kids = await listOwned(ctx, "project_milestones", [eq("parent_id", id)], [], 1);
      if (kids.length) throw new ToolError("先にサブタスクを削除してください / Delete subtasks first");
      return ok(await deleteOwned(ctx, "project_milestones", id));
    },
  },
  {
    name: "list_habits",
    description: "習慣の入口。学習・筋トレ・食事・バイトなど、くり返すことの一覧と目標を見たいときに呼ぶ。実施した記録の中身は list_life_entries。英語の表現帳は ENGLISHMANAGER の search_expressions。 / Entry point for daily habits such as study, workouts, meals, and work. Call to list repeating habits and targets. Use list_life_entries for the actual logs. ENGLISHMANAGER search_expressions is only the English vocabulary list.",
    scope: "read",
    inputSchema: schema(
      {
        status: { type: "string", enum: [...HABIT_STATUSES] },
        project_id: { type: "string", format: "uuid", description: "この長期プロジェクトにつながった習慣 / Habits linked to this project" },
        preset: { type: "string", enum: [...PRESETS] },
        limit: limitProp,
      },
      [],
    ),
    async handle(args, ctx) {
      const filters = [];
      const status = optionalEnum(args, "status", HABIT_STATUSES);
      const preset = optionalEnum(args, "preset", PRESETS);
      if (status) filters.push(eq("status", status));
      if (preset) filters.push(eq("preset", preset));
      if (has(args, "project_id")) filters.push(eq("project_id", readUuid(args, "project_id")));
      const limit = readLimit(args, 50, 200);
      const rows = await listOwned(ctx, "habit_tasks", filters, [{ column: "created_at", ascending: true }], limit);
      return listed(rows, limit, habitSummary);
    },
  },
  {
    name: "get_habit",
    description: "1つの習慣の連続日数・合計時間・今日できたかを見たいときに呼ぶ。振り返りだけでは実施にならない。一覧は list_habits。 / Call to inspect one habit's streak, total time, and whether it was done today. A reflection alone does not count. Use list_habits for the list.",
    scope: "read",
    inputSchema: schema({ id: idProp }, ["id"]),
    async handle(args, ctx) {
      const habit = await getOwned(ctx, "habit_tasks", readUuid(args));
      const logs = await listOwned(ctx, "life_logs", [eq("habit_id", String(habit.id))], [{ column: "logged_on", ascending: false }], 500);
      const today = tokyoDate(ctx.now);
      const view = asHabit(habit);
      const mapped = logs.map(asLog);
      const dates = checkedDates(mapped, view.id);
      const stats = habitStats(view, mapped, today);
      return ok({
        habit: habitSummary(habit),
        content: view.content ?? "",
        schedule: stats.schedule,
        every_day: stats.everyDay,
        weekdays: view.weekdays,
        target: {
          cadence: stats.cadence,
          minutes: stats.targetMinutes,
          label: stats.targetLabel,
        },
        daily_minutes: view.daily_minutes ?? null,
        daily_minutes_resolved: resolveDailyMinutes(view).minutes,
        daily_label: dailyTimeLabel(view),
        checked_today: dates.has(today),
        streak: stats.streak,
        total_time: stats.totalTime,
        period: {
          cadence: stats.cadence,
          minutes: stats.periodMinutes,
          label: stats.periodLabel,
          percent: stats.targetPercent,
        },
        date_logs: stats.dateLogs,
        today,
        partial: logs.length >= 500,
      });
    },
  },
  {
    name: "create_habit",
    description: `新しい習慣（毎日の学習、筋トレ、食事、バイトなど）を作りたいときに呼ぶ。project_id を付けると記録が長期プロジェクトに入る。長期目標そのものは create_long_project。${MARK} / Call to create a repeating habit such as daily study, workouts, meals, or work. project_id counts its logs toward a long project. Use create_long_project for the long-term goal itself.`,
    scope: "write",
    inputSchema: schema(
      {
        title: { type: "string" },
        content: contentProp,
        preset: { type: "string", enum: [...PRESETS], description: "study / workout / meal / work / custom" },
        weekdays: weekdaysProp,
        every_day: everyDayProp,
        target_cadence: cadenceProp,
        target_minutes: targetMinutesProp,
        target_hours: { type: ["number", "null"], minimum: 0, maximum: 168, description: "目標の時間。分は target_minutes の余り / Target hours. With hours, target_minutes is the remainder 0-59" },
        daily_minutes: dailyMinutesProp,
        daily_hours: { type: ["number", "null"], minimum: 0, maximum: 24, description: "1日に掛ける時間。分は daily_minutes の余り / Hours to spend on a scheduled day. With hours, daily_minutes is the remainder 0-59" },
        project_id: { type: ["string", "null"], format: "uuid" },
        tags: { type: "array", items: { type: "string" }, maxItems: 16, description: "プラグインが対象を選ぶタグ / Tags a plugin can match" },
        view_id: { type: ["string", "null"], description: "プラグインの id。null はふつうの記録 / Plugin id, or null for the generic form" },
        notes: notesProp,
        status: { type: "string", enum: [...HABIT_STATUSES] },
      },
      ["title"],
    ),
    async handle(args, ctx) {
      const projectId = nullableUuid(args, "project_id") ?? null;
      if (projectId) await getOwned(ctx, "long_projects", projectId);
      const cadence = readCadence(args, "day");
      const payload = {
        title: readText(args, "title", 1, FIELD_LIMITS.title),
        content: optionalText(args, "content", FIELD_LIMITS.content) ?? "",
        preset: optionalEnum(args, "preset", PRESETS) ?? "custom",
        weekdays: readHabitDays(args, [0, 1, 2, 3, 4, 5, 6]),
        target_cadence: cadence,
        target_minutes: readTargetMinutes(args, cadence, null),
        daily_minutes: readDailyMinutes(args, null),
        project_id: projectId,
        tags: has(args, "tags") ? readTags(args.tags) : [],
        view_id: has(args, "view_id") ? readViewId(args.view_id) : null,
        notes: optionalText(args, "notes", FIELD_LIMITS.notes) ?? null,
        status: optionalEnum(args, "status", HABIT_STATUSES) ?? "active",
        source: "app",
        created_by: "mcp",
      };
      return ok(habitSummary(await insertHabitRow(ctx, payload)));
    },
  },
  {
    name: "update_habit",
    description: "習慣の内容・曜日・目標時間・1日に掛ける時間を直したいときに呼ぶ。project_id を null にすると長期プロジェクトから外れる。 / Call to edit a habit's content, weekdays, target time, or daily minutes. null project_id unlinks it from a long project.",
    scope: "write",
    inputSchema: schema(
      {
        id: idProp,
        title: { type: "string" },
        content: contentProp,
        preset: { type: "string", enum: [...PRESETS] },
        weekdays: weekdaysProp,
        every_day: everyDayProp,
        target_cadence: cadenceProp,
        target_minutes: targetMinutesProp,
        target_hours: { type: ["number", "null"], minimum: 0, maximum: 168 },
        daily_minutes: dailyMinutesProp,
        daily_hours: { type: ["number", "null"], minimum: 0, maximum: 24 },
        project_id: { type: ["string", "null"], format: "uuid" },
        tags: { type: "array", items: { type: "string" }, maxItems: 16 },
        view_id: { type: ["string", "null"] },
        notes: notesProp,
        status: { type: "string", enum: [...HABIT_STATUSES] },
      },
      ["id"],
    ),
    async handle(args, ctx) {
      const current = await getOwned(ctx, "habit_tasks", readUuid(args));
      const projectId = nullableUuid(args, "project_id");
      if (typeof projectId === "string") await getOwned(ctx, "long_projects", projectId);
      const view = asHabit(current);
      const cadence = has(args, "target_cadence") ? readCadence(args, cadenceOf(view.target_cadence)) : cadenceOf(view.target_cadence);
      const patch = defined({
        title: has(args, "title") ? readText(args, "title", 1, FIELD_LIMITS.title) : undefined,
        content: has(args, "content") ? (optionalText(args, "content", FIELD_LIMITS.content) ?? "") : undefined,
        preset: optionalEnum(args, "preset", PRESETS),
        weekdays: has(args, "weekdays") || has(args, "every_day") ? readHabitDays(args, view.weekdays) : undefined,
        target_cadence: has(args, "target_cadence") ? cadence : undefined,
        target_minutes: has(args, "target_minutes") || has(args, "target_hours") ? readTargetMinutes(args, cadence, view.target_minutes ?? null) : undefined,
        daily_minutes: has(args, "daily_minutes") || has(args, "daily_hours") ? readDailyMinutes(args, view.daily_minutes ?? null) : undefined,
        project_id: projectId,
        tags: has(args, "tags") ? readTags(args.tags) : undefined,
        view_id: has(args, "view_id") ? readViewId(args.view_id) : undefined,
        notes: optionalText(args, "notes", FIELD_LIMITS.notes),
        status: optionalEnum(args, "status", HABIT_STATUSES),
      });
      return ok(habitSummary(await updateHabitRow(ctx, readUuid(args), patch)));
    },
  },
  {
    name: "delete_habit",
    description: "習慣を消したいときに呼ぶ。記録が残っているときは拒否する。confirm が true のときだけ。 / Call to delete a habit. Refused while records remain. confirm must be true.",
    scope: "write",
    inputSchema: schema({ id: idProp, confirm }, ["id", "confirm"]),
    async handle(args, ctx) {
      requireConfirm(args);
      const id = readUuid(args);
      await getOwned(ctx, "habit_tasks", id);
      const logs = await listOwned(ctx, "life_logs", [eq("habit_id", id)], [], 1);
      if (logs.length) throw new ToolError("先にその習慣の記録を削除してください / Delete that habit's records first");
      return ok(await deleteOwned(ctx, "habit_tasks", id));
    },
  },
  {
    name: "list_life_entries",
    description:
      "進捗確認の入口。今週の勉強と筋トレを振り返って、食事や仕事の記録を横断して見て、と頼まれたら呼ぶ。期間内の学習・筋トレ・食事・バイト・長期プロジェクトを、date / metric_name / value / unit / memo の同じ形で返す。英語の表現・作文・課題だけなら ENGLISHMANAGER の study_log_summary。 / Entry point for reviewing progress. Call when asked how study, workouts, meals, work, or long projects went over a date range. Returns one shared log shape. Use ENGLISHMANAGER study_log_summary only for English expressions, essays, and assignments.",
    scope: "read",
    inputSchema: schema(
      {
        from: dateProp,
        to: dateProp,
        habit_id: { type: "string", format: "uuid" },
        project_id: { type: "string", format: "uuid" },
        metric_name: { type: "string", description: "この指標名だけ / Only this metric name" },
        limit: { type: "integer", minimum: 1, maximum: 500, description: "省略時は200 / Default 200" },
      },
      ["from", "to"],
    ),
    async handle(args, ctx) {
      const from = requireDate(args, "from");
      const to = requireDate(args, "to");
      assertRange(from, to);
      const filters = [gte("logged_on", from), lt("logged_on", addDays(to, 1))];
      if (has(args, "habit_id")) filters.push(eq("habit_id", readUuid(args, "habit_id")));
      if (has(args, "project_id")) filters.push(eq("project_id", readUuid(args, "project_id")));
      if (has(args, "metric_name")) filters.push(eq("metric_name", readText(args, "metric_name", 1, FIELD_LIMITS.metric)));
      const limit = readLimit(args, 200, 500);
      const rows = await listOwned(ctx, "life_logs", filters, [{ column: "logged_on", ascending: true }, { column: "created_at", ascending: true }], limit);
      const maps = await ownedMaps(ctx);
      const items = rows.map((row) => publicEntry(asLog(row), maps.habits, maps.projects));
      const body: Record<string, unknown> = { items, count: items.length, shape: ["date", "metric_name", "value", "unit", "memo"] };
      if (items.length >= limit) body.note = "件数の上限に達しました。期間を狭めるか limit を上げてください / Result hit the limit.";
      return ok(body);
    },
  },
  {
    name: "log_life_entries",
    description: `記録の入口。勉強した、筋トレした、食事した、バイトした、と残したいときに呼ぶ。学習は指標名=科目・value=分数・unit=分・memo=内容、続けて metric_name=${REFLECTION_METRIC}。筋トレの1セットは同じ metric_name の2行（unit=回 と unit=kg）。食事は食べたものと unit=kcal。バイトは内容と unit=分。チェックインは metric_name=${CHECKIN_METRIC}、value=1、unit=${CHECKIN_UNIT}。時間だけなら log_habit_time / log_project_time。英語の単語追加は ENGLISHMANAGER の add_expression。習慣の行は habit_id だけ、プロジェクトの行は project_id だけ。複数行は undo_last_change が末尾の1行だけ戻す。${MARK} / Entry point for logging. Call when the user reports study, a workout, a meal, work, or similar progress. Use log_habit_time or log_project_time for time only. Use ENGLISHMANAGER add_expression only for English vocabulary. undo_last_change reverts only the last row.`,
    scope: "write",
    inputSchema: schema(
      {
        entries: {
          type: "array",
          minItems: 1,
          maxItems: 30,
          items: entryShape,
          description: "1〜30行。同じ group_key で1回の記録に束ねられる / 1 to 30 rows. Share group_key to keep one session together",
        },
      },
      ["entries"],
    ),
    async handle(args, ctx) {
      if (!Array.isArray(args.entries) || args.entries.length < 1 || args.entries.length > 30) {
        throw new ToolError("entries は1〜30行です / entries must contain 1 to 30 rows");
      }
      const drafts = args.entries.map((entry, index) => readEntry(entry, index));
      const seenHabits = new Set<string>();
      const seenProjects = new Set<string>();
      for (const draft of drafts) {
        const habitId = typeof draft.habit_id === "string" ? draft.habit_id : "";
        const projectId = typeof draft.project_id === "string" ? draft.project_id : "";
        if (habitId && !seenHabits.has(habitId)) {
          await getOwned(ctx, "habit_tasks", habitId);
          seenHabits.add(habitId);
        }
        if (projectId && !seenProjects.has(projectId)) {
          await getOwned(ctx, "long_projects", projectId);
          seenProjects.add(projectId);
        }
      }
      const saved = [];
      for (const draft of drafts) saved.push(await insertOwned(ctx, "life_logs", draft));
      return ok({ items: saved, count: saved.length, undo: "undo_last_change は末尾の1行だけ戻します / undo_last_change reverts only the last row." });
    },
  },
  {
    name: "update_life_entry",
    description: "既存の学習・筋トレ・食事などの記録を1行直したいときに呼ぶ。付け先（習慣かプロジェクト）は変えない。 / Call to correct one study, workout, meal, or similar log row. The habit or project it belongs to stays the same.",
    scope: "write",
    inputSchema: schema(
      {
        id: idProp,
        date: dateProp,
        metric_name: { type: "string" },
        value: { type: ["number", "null"] },
        unit: { type: ["string", "null"] },
        memo: { type: ["string", "null"] },
      },
      ["id"],
    ),
    async handle(args, ctx) {
      const row = await updateOwned(ctx, "life_logs", readUuid(args), defined({
        logged_on: has(args, "date") ? requireDate(args, "date") : undefined,
        metric_name: has(args, "metric_name") ? readText(args, "metric_name", 1, FIELD_LIMITS.metric) : undefined,
        value: optionalNumber(args, "value", 0, FIELD_LIMITS.value),
        unit: optionalText(args, "unit", FIELD_LIMITS.unit),
        memo: optionalText(args, "memo", FIELD_LIMITS.memo),
      }));
      return ok(row);
    },
  },
  {
    name: "log_project_time",
    description: `長期プロジェクトに作業時間を足したいときに呼ぶ。時間と分を metric_name=${TIME_METRIC}、unit=${TIME_UNIT} の共通記録にする。つながった習慣の分数とは別に、プロジェクト自身の時間になる。習慣の時間は log_habit_time。${MARK} / Call to add work time to a long project as one shared life_logs row. This is separate from linked habit minutes. Use log_habit_time for a habit.`,
    scope: "write",
    inputSchema: schema(
      {
        project_id: idProp,
        date: dateProp,
        hours: { type: "number", minimum: 0, maximum: 24, description: "時間。省略時は0 / Hours, default 0" },
        minutes: { type: "number", minimum: 0, maximum: 59, description: "分。省略時は0 / Minutes, default 0" },
        memo: { type: ["string", "null"] },
      },
      ["project_id", "date"],
    ),
    async handle(args, ctx) {
      const projectId = readUuid(args, "project_id");
      await getOwned(ctx, "long_projects", projectId);
      const hours = has(args, "hours") ? readNumber(args.hours, "hours", 0, 24) : 0;
      const minutes = has(args, "minutes") ? readNumber(args.minutes, "minutes", 0, 59) : 0;
      if (hours === 0 && minutes === 0) throw new ToolError("時間か分を入れてください / Enter hours or minutes");
      const draft = timeEntry(requireDate(args, "date"), hours, minutes, optionalText(args, "memo", FIELD_LIMITS.memo) ?? "", crypto.randomUUID());
      const row = await insertOwned(ctx, "life_logs", {
        logged_on: draft.logged_on,
        project_id: projectId,
        habit_id: null,
        metric_name: draft.metric_name,
        value: draft.value,
        unit: draft.unit,
        memo: draft.memo,
        group_key: draft.group_key,
        source: "app",
        created_by: "mcp",
      });
      const logs = await listOwned(ctx, "life_logs", [eq("project_id", projectId)], [{ column: "logged_on", ascending: false }], 500);
      const habits = await listOwned(ctx, "habit_tasks", [eq("project_id", projectId)], [], 50);
      const habitLogs = (
        await Promise.all(
          habits.map((habit) =>
            listOwned(ctx, "life_logs", [eq("habit_id", String(habit.id))], [{ column: "logged_on", ascending: false }], 500),
          ),
        )
      ).flat();
      return ok({
        entry: row,
        total_time: projectTimeSpent({
          projectId,
          habits: habits.map(asHabit),
          logs: [...logs, ...habitLogs].map(asLog),
        }),
      });
    },
  },
  {
    name: "log_habit_time",
    description: `習慣を何分やったか残したいときに呼ぶ。時間と分を metric_name=${TIME_METRIC}、unit=${TIME_UNIT} の共通記録にする。日付ごとの履歴、合計時間、連続日数に入る。科目やセットの詳細は log_life_entries。${MARK} / Call to log how long a habit was done as one shared life_logs row. Updates date history, total time, and streak. Use log_life_entries for subject, sets, meals, or other details.`,
    scope: "write",
    inputSchema: schema(
      {
        habit_id: idProp,
        date: dateProp,
        hours: { type: "number", minimum: 0, maximum: 24, description: "時間。省略時は0 / Hours, default 0" },
        minutes: { type: "number", minimum: 0, maximum: 59, description: "分。省略時は0 / Minutes, default 0" },
        memo: { type: ["string", "null"] },
      },
      ["habit_id", "date"],
    ),
    async handle(args, ctx) {
      const habitId = readUuid(args, "habit_id");
      const habit = await getOwned(ctx, "habit_tasks", habitId);
      const hours = has(args, "hours") ? readNumber(args.hours, "hours", 0, 24) : 0;
      const minutes = has(args, "minutes") ? readNumber(args.minutes, "minutes", 0, 59) : 0;
      if (hours === 0 && minutes === 0) throw new ToolError("時間か分を入れてください / Enter hours or minutes");
      const draft = timeEntry(requireDate(args, "date"), hours, minutes, optionalText(args, "memo", FIELD_LIMITS.memo) ?? "", crypto.randomUUID());
      const row = await insertOwned(ctx, "life_logs", {
        logged_on: draft.logged_on,
        project_id: null,
        habit_id: habitId,
        metric_name: draft.metric_name,
        value: draft.value,
        unit: draft.unit,
        memo: draft.memo,
        group_key: draft.group_key,
        source: "app",
        created_by: "mcp",
      });
      const logs = await listOwned(ctx, "life_logs", [eq("habit_id", habitId)], [{ column: "logged_on", ascending: false }], 500);
      const today = tokyoDate(ctx.now);
      const stats = habitStats(asHabit(habit), logs.map(asLog), today);
      return ok({
        entry: row,
        streak: stats.streak,
        total_time: stats.totalTime,
        date_logs: stats.dateLogs,
      });
    },
  },
  {
    name: "delete_life_entry",
    description: "学習・筋トレ・食事などの記録を1行消したいときに呼ぶ。confirm が true のときだけ。セットは行ごとに消す。 / Call to delete one study, workout, meal, or similar log row. confirm must be true. A workout set is several rows.",
    scope: "write",
    inputSchema: schema({ id: idProp, confirm }, ["id", "confirm"]),
    async handle(args, ctx) {
      requireConfirm(args);
      return ok(await deleteOwned(ctx, "life_logs", readUuid(args)));
    },
  },
];
