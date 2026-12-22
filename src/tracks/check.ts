import { FIELD_LIMITS, TARGET_CADENCES, cadenceOf, normalizeWeekdays } from "../../supabase/functions/_shared/mcp/tracks-logic";
import type { HabitInput, LogInput, MilestoneInput, ProjectInput } from "./types";

function clean(value: string): string {
  return value.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, "").trim();
}

export function cleanText(value: string, max: number): string {
  return clean(value).slice(0, max);
}

function isoDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [y, m, d] = value.split("-").map(Number);
  const utc = new Date(Date.UTC(y, (m ?? 1) - 1, d ?? 1));
  return utc.getUTCFullYear() === y && utc.getUTCMonth() === (m ?? 1) - 1 && utc.getUTCDate() === d;
}

function dateOrNull(value: string | null, label: string): string | null {
  if (!value) return null;
  if (!isoDate(value)) throw new Error(`${label}の日付を確認してください`);
  return value;
}

export function checkProject(input: ProjectInput): ProjectInput {
  const title = clean(input.title);
  if (title.length < 1 || title.length > FIELD_LIMITS.title) throw new Error("名前は1〜120文字にしてください");
  const goal = clean(input.goal);
  if (goal.length > FIELD_LIMITS.goal) throw new Error("目標は2000文字までです");
  const start = dateOrNull(input.start_date, "開始");
  const end = dateOrNull(input.end_date, "期限");
  if (start && end && end < start) throw new Error("期限は開始日以降にしてください");
  const metric = input.target_metric ? clean(input.target_metric) : null;
  const unit = input.target_unit ? clean(input.target_unit) : null;
  const value = input.target_value;
  if ((metric != null && metric !== "") !== (value != null)) throw new Error("目標の指標名と数値はセットで入れてください");
  if (metric && metric.length > FIELD_LIMITS.metric) throw new Error("指標名は80文字までです");
  if (unit && unit.length > FIELD_LIMITS.unit) throw new Error("単位は20文字までです");
  if (value != null && (!Number.isFinite(value) || value <= 0 || value > FIELD_LIMITS.value)) {
    throw new Error("目標の数値を確認してください");
  }
  const notes = input.notes ? clean(input.notes) : null;
  if (notes && notes.length > FIELD_LIMITS.notes) throw new Error("メモは4000文字までです");
  return {
    title,
    goal,
    start_date: start,
    end_date: end,
    status: input.status,
    target_metric: metric || null,
    target_unit: unit || null,
    target_value: value,
    tags: checkTags(input.tags),
    view_id: checkViewId(input.view_id),
    notes,
  };
}

export function checkHabit(input: HabitInput): HabitInput {
  const title = clean(input.title);
  if (title.length < 1 || title.length > FIELD_LIMITS.title) throw new Error("名前は1〜120文字にしてください");
  const weekdays = normalizeWeekdays(input.weekdays);
  if (weekdays.length < 1) throw new Error("曜日を1つ以上選んでください");
  const notes = input.notes ? clean(input.notes) : null;
  if (notes && notes.length > FIELD_LIMITS.notes) throw new Error("メモは4000文字までです");
  const content = clean(input.content ?? "");
  if (content.length > FIELD_LIMITS.content) throw new Error("習慣の内容は2000文字までです");
  const cadence = cadenceOf(input.target_cadence);
  if (!(TARGET_CADENCES as readonly string[]).includes(cadence)) throw new Error("日ごとか週ごとを選んでください");
  let target = input.target_minutes;
  if (target != null) {
    target = Math.round(target);
    if (!Number.isFinite(target) || target < 0) throw new Error("目標の時間を確認してください");
    if (target === 0) target = null;
    else if (target > (cadence === "week" ? 10080 : 1440)) {
      throw new Error(cadence === "week" ? "週の目標は168時間までです" : "1日の目標は24時間までです");
    }
  }
  let daily = input.daily_minutes;
  if (daily != null) {
    daily = Math.round(daily);
    if (!Number.isFinite(daily) || daily < 0) throw new Error("1日に掛ける時間を確認してください");
    if (daily === 0) daily = null;
    else if (daily > 1440) throw new Error("1日に掛ける時間は24時間までです");
  }
  return {
    ...input,
    title,
    weekdays,
    notes,
    content,
    target_minutes: target,
    target_cadence: cadence,
    daily_minutes: daily ?? null,
    project_id: input.project_id || null,
    tags: checkTags(input.tags),
    view_id: checkViewId(input.view_id),
  };
}

function checkTags(tags: string[]): string[] {
  if (tags.length > 16) throw new Error("タグは16個までです");
  return tags.map((tag) => {
    const text = clean(tag);
    if (!text || text.length > 20) throw new Error("タグは1〜20文字です");
    return text;
  });
}

function checkViewId(viewId: string | null): string | null {
  if (!viewId) return null;
  if (!/^[a-z0-9-]{1,40}$/.test(viewId)) throw new Error("表示の指定を確認してください");
  return viewId;
}

export function checkMilestone(input: MilestoneInput): MilestoneInput {
  const title = clean(input.title);
  if (title.length < 1 || title.length > 160) throw new Error("名前は1〜160文字にしてください");
  const due = dateOrNull(input.due_date, "期限");
  const progress = Math.min(100, Math.max(0, Math.round(input.progress)));
  const notes = input.notes ? clean(input.notes) : null;
  if (notes && notes.length > FIELD_LIMITS.notes) throw new Error("メモは4000文字までです");
  const prereq = [...new Set((input.prereq_ids ?? []).map((id) => id.trim()).filter(Boolean))];
  if (prereq.length > 8) throw new Error("前提は8個までです");
  const kind = input.parent_id ? "subtask" : "milestone";
  return {
    ...input,
    title,
    kind,
    due_date: due,
    progress: input.status === "done" ? 100 : progress,
    notes,
    prereq_ids: prereq,
    node_x: input.node_x ?? null,
    node_y: input.node_y ?? null,
  };
}

export function checkLog(input: LogInput): LogInput {
  if (!isoDate(input.logged_on)) throw new Error("日付を確認してください");
  if ((input.project_id == null) === (input.habit_id == null)) throw new Error("記録の付け先を確認してください");
  const metric = clean(input.metric_name);
  if (metric.length < 1 || metric.length > FIELD_LIMITS.metric) throw new Error("指標名は1〜80文字です");
  const unit = input.unit ? clean(input.unit) : null;
  if (unit && unit.length > FIELD_LIMITS.unit) throw new Error("単位は20文字までです");
  const memo = input.memo ? clean(input.memo) : null;
  if (memo && memo.length > FIELD_LIMITS.memo) throw new Error("メモは2000文字までです");
  if (input.value != null && (!Number.isFinite(input.value) || input.value < 0 || input.value > FIELD_LIMITS.value)) {
    throw new Error("数値を確認してください");
  }
  return {
    ...input,
    metric_name: metric,
    unit: unit || null,
    memo,
    value: input.value == null ? null : Math.round(input.value * 100) / 100,
    project_id: input.project_id,
    habit_id: input.habit_id,
  };
}
