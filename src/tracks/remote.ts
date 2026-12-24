import type { SupabaseClient } from "@supabase/supabase-js";
import { cadenceOf, normalizeWeekdays, type Preset, type TargetCadence } from "../../supabase/functions/_shared/mcp/tracks-logic";
import type {
  HabitInput,
  HabitStatus,
  HabitTask,
  LifeLog,
  LogInput,
  LongProject,
  Milestone,
  MilestoneInput,
  MilestoneKind,
  MilestoneStatus,
  ProjectInput,
  ProjectStatus,
  TrackBundle,
  TrackSource,
} from "./types";

export type TrackResult<T> = { ok: true; data: T; extrasMissing?: boolean; dailyMinutesMissing?: boolean } | { ok: false; error: string; missing: boolean };

function messageOf(err: unknown): string {
  if (err && typeof err === "object" && "message" in err) return String((err as { message: unknown }).message);
  return "";
}

export function isMissingTable(raw: string): boolean {
  return /schema cache|does not exist|PGRST205|Could not find the table/i.test(raw);
}

export function isMissingColumn(raw: string): boolean {
  return /Could not find the .* column|column .* does not exist|PGRST204/i.test(raw);
}

export function trackError(err: unknown): string {
  const raw = messageOf(err);
  if (isMissingTable(raw)) {
    return "長期プロジェクトと習慣の表がまだありません。Supabase の SQL Editor で life_tracks.sql を一度実行してください";
  }
  if (/long_projects_target/i.test(raw)) return "目標は指標名と数値をセットで入れてください";
  if (/long_projects_dates/i.test(raw)) return "期限は開始日以降にしてください";
  if (/project_milestones_cycle/i.test(raw)) return "輪になるつなぎ方はできません";
  if (/project_milestones_parent|project_milestones_owner/i.test(raw)) return "節目は同じプロジェクトの中に置いてください";
  if (isMissingColumn(raw) && /daily_minutes/i.test(raw)) {
    return "習慣の1日に掛ける時間の列がまだありません。Supabase の SQL Editor で habit_daily_minutes.sql を一度実行してください";
  }
  if (isMissingColumn(raw) && /content|target_minutes|target_cadence/i.test(raw)) {
    return "習慣の内容と目標時間の列がまだありません。Supabase の SQL Editor で habit_schedule.sql を一度実行してください";
  }
  if (isMissingColumn(raw)) return "スキルツリーの新しい列がまだありません。Supabase の SQL Editor で project_skill_tree.sql を一度実行してください";
  if (/habit_tasks_weekdays/i.test(raw)) return "曜日を1つ以上選んでください";
  if (/habit_tasks_content/i.test(raw)) return "習慣の内容は2000文字までです";
  if (/habit_tasks_target_minutes|habit_tasks_target_cadence/i.test(raw)) return "目標の時間を確認してください";
  if (/habit_tasks_daily_minutes/i.test(raw)) return "1日に掛ける時間を確認してください";
  if (/habit_tasks_project|life_logs_project|life_logs_habit|life_logs_one_subject/i.test(raw)) {
    return "記録は自分の習慣かプロジェクトのどちらかに付けてください";
  }
  if (/JWT|session/i.test(raw)) return "ログインの期限が切れました。もう一度ログインしてください";
  if (/Failed to fetch|NetworkError|network/i.test(raw)) return "ネットワークに接続できません";
  return "保存できませんでした。少し待ってからもう一度試してください";
}

function sourceOf(value: unknown): TrackSource {
  return value === "bot" ? "bot" : "app";
}

function text(value: unknown): string | null {
  if (value == null) return null;
  const raw = String(value).trim();
  return raw.length ? raw : null;
}

function num(value: unknown): number | null {
  if (value == null || value === "") return null;
  const n = Number(value);
  return Number.isFinite(n) ? Math.round(n * 100) / 100 : null;
}

function presetOf(value: unknown): Preset {
  if (value === "study" || value === "workout" || value === "meal" || value === "work" || value === "custom") return value;
  return "custom";
}

function projectStatus(value: unknown): ProjectStatus {
  if (value === "paused" || value === "done" || value === "active") return value;
  return "active";
}

function habitStatus(value: unknown): HabitStatus {
  return value === "paused" ? "paused" : "active";
}

function cadenceField(value: unknown): TargetCadence {
  return cadenceOf(typeof value === "string" ? value : null);
}

function targetMinutesOf(value: unknown): number | null {
  const n = intOrNull(value);
  if (n == null || n <= 0) return null;
  return n;
}

function kindOf(value: unknown): MilestoneKind {
  return value === "subtask" ? "subtask" : "milestone";
}

function tagsOf(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value.map((tag) => String(tag).trim()).filter((tag) => tag.length > 0 && tag.length <= 20).slice(0, 16);
}

function viewIdOf(value: unknown): string | null {
  if (typeof value !== "string" || !/^[a-z0-9-]{1,40}$/.test(value)) return null;
  return value;
}

function itemStatus(value: unknown): MilestoneStatus {
  return value === "done" ? "done" : "open";
}

function idsOf(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value.map((id) => String(id)).filter((id) => /^[0-9a-f-]{36}$/i.test(id)).slice(0, 8);
}

function intOrNull(value: unknown): number | null {
  if (value == null || value === "") return null;
  const n = Number(value);
  return Number.isFinite(n) ? Math.round(n) : null;
}

export function asProject(row: Record<string, unknown>): LongProject {
  return {
    id: String(row.id),
    title: String(row.title ?? ""),
    goal: String(row.goal ?? ""),
    start_date: text(row.start_date),
    end_date: text(row.end_date),
    status: projectStatus(row.status),
    target_metric: text(row.target_metric),
    target_unit: text(row.target_unit),
    target_value: num(row.target_value),
    tags: tagsOf(row.tags),
    view_id: viewIdOf(row.view_id),
    notes: text(row.notes),
    source: sourceOf(row.source),
    created_by: text(row.created_by),
    created_at: String(row.created_at ?? ""),
    updated_at: String(row.updated_at ?? ""),
  };
}

export function asMilestone(row: Record<string, unknown>): Milestone {
  return {
    id: String(row.id),
    project_id: String(row.project_id),
    parent_id: text(row.parent_id),
    title: String(row.title ?? ""),
    kind: kindOf(row.kind),
    due_date: text(row.due_date),
    status: itemStatus(row.status),
    progress: Math.min(100, Math.max(0, Math.round(Number(row.progress ?? 0)))),
    sort_order: Number(row.sort_order ?? 0),
    notes: text(row.notes),
    node_x: intOrNull(row.node_x),
    node_y: intOrNull(row.node_y),
    prereq_ids: idsOf(row.prereq_ids),
    source: sourceOf(row.source),
    created_by: text(row.created_by),
    created_at: String(row.created_at ?? ""),
    updated_at: String(row.updated_at ?? ""),
  };
}

export function asHabit(row: Record<string, unknown>): HabitTask {
  const days = Array.isArray(row.weekdays) ? normalizeWeekdays(row.weekdays.map(Number)) : [];
  return {
    id: String(row.id),
    title: String(row.title ?? ""),
    preset: presetOf(row.preset),
    weekdays: days.length ? days : [0, 1, 2, 3, 4, 5, 6],
    project_id: text(row.project_id),
    tags: tagsOf(row.tags),
    view_id: viewIdOf(row.view_id),
    notes: text(row.notes),
    content: typeof row.content === "string" ? row.content : "",
    target_minutes: targetMinutesOf(row.target_minutes),
    target_cadence: cadenceField(row.target_cadence),
    daily_minutes: targetMinutesOf(row.daily_minutes),
    status: habitStatus(row.status),
    source: sourceOf(row.source),
    created_by: text(row.created_by),
    created_at: String(row.created_at ?? ""),
    updated_at: String(row.updated_at ?? ""),
  };
}

export function asLog(row: Record<string, unknown>): LifeLog {
  return {
    id: String(row.id),
    logged_on: String(row.logged_on ?? "").slice(0, 10),
    project_id: text(row.project_id),
    habit_id: text(row.habit_id),
    metric_name: String(row.metric_name ?? ""),
    value: num(row.value),
    unit: text(row.unit),
    memo: text(row.memo),
    group_key: text(row.group_key),
    source: sourceOf(row.source),
    created_by: text(row.created_by),
    created_at: String(row.created_at ?? ""),
    updated_at: String(row.updated_at ?? ""),
  };
}

function fail(err: unknown): TrackResult<never> {
  const raw = messageOf(err);
  return { ok: false, error: trackError(err), missing: isMissingTable(raw) };
}

export async function fetchBundle(sb: SupabaseClient): Promise<TrackResult<TrackBundle>> {
  const [projects, milestones, habits, logs] = await Promise.all([
    sb.from("long_projects").select("*").order("updated_at", { ascending: false }).limit(200),
    sb.from("project_milestones").select("*").order("sort_order").limit(500),
    sb.from("habit_tasks").select("*").order("created_at").limit(200),
    sb.from("life_logs").select("*").order("logged_on", { ascending: false }).limit(4000),
  ]);
  const error = projects.error || milestones.error || habits.error || logs.error;
  if (error) return fail(error);
  const habitRows = (habits.data ?? []) as Record<string, unknown>[];
  const extrasMissing = habitRows.length > 0 && habitRows.every((row) => !("content" in row) || !("target_minutes" in row) || !("target_cadence" in row));
  const dailyMinutesMissing = habitRows.length > 0 && habitRows.every((row) => !("daily_minutes" in row));
  return {
    ok: true,
    extrasMissing,
    dailyMinutesMissing,
    data: {
      projects: ((projects.data ?? []) as Record<string, unknown>[]).map(asProject),
      milestones: ((milestones.data ?? []) as Record<string, unknown>[]).map(asMilestone),
      habits: habitRows.map(asHabit),
      logs: ((logs.data ?? []) as Record<string, unknown>[]).map(asLog),
    },
  };
}

const STAMP = { source: "app", created_by: "app" };

export async function insertProject(sb: SupabaseClient, input: ProjectInput): Promise<TrackResult<LongProject>> {
  const { data, error } = await sb.from("long_projects").insert({ ...input, ...STAMP }).select("*").single();
  if (error) return fail(error);
  return { ok: true, data: asProject(data as Record<string, unknown>) };
}

export async function patchProject(sb: SupabaseClient, id: string, input: ProjectInput): Promise<TrackResult<LongProject>> {
  const { data, error } = await sb.from("long_projects").update(input).eq("id", id).select("*").single();
  if (error) return fail(error);
  return { ok: true, data: asProject(data as Record<string, unknown>) };
}

export async function removeProject(sb: SupabaseClient, id: string): Promise<TrackResult<true>> {
  const { error } = await sb.from("long_projects").delete().eq("id", id);
  if (error) return fail(error);
  return { ok: true, data: true };
}

function withoutTreeMeta<T extends Record<string, unknown>>(input: T): T {
  const next = { ...input };
  delete next.node_x;
  delete next.node_y;
  delete next.prereq_ids;
  return next;
}

export async function insertMilestone(sb: SupabaseClient, input: MilestoneInput & { sort_order: number }): Promise<TrackResult<Milestone>> {
  const payload = { ...input, ...STAMP };
  const first = await sb.from("project_milestones").insert(payload).select("*").single();
  if (!first.error) return { ok: true, data: asMilestone(first.data as Record<string, unknown>) };
  if (!isMissingColumn(messageOf(first.error))) return fail(first.error);
  const retry = await sb.from("project_milestones").insert(withoutTreeMeta(payload)).select("*").single();
  if (retry.error) return fail(retry.error);
  return { ok: true, data: asMilestone(retry.data as Record<string, unknown>) };
}

export async function patchMilestone(
  sb: SupabaseClient,
  id: string,
  input: Partial<Pick<Milestone, "title" | "due_date" | "status" | "progress" | "notes" | "parent_id" | "kind" | "prereq_ids" | "node_x" | "node_y">>,
): Promise<TrackResult<Milestone>> {
  const first = await sb.from("project_milestones").update(input).eq("id", id).select("*").single();
  if (!first.error) return { ok: true, data: asMilestone(first.data as Record<string, unknown>) };
  if (!isMissingColumn(messageOf(first.error))) return fail(first.error);
  const retry = await sb.from("project_milestones").update(withoutTreeMeta(input as Record<string, unknown>)).eq("id", id).select("*").single();
  if (retry.error) return fail(retry.error);
  return { ok: true, data: asMilestone(retry.data as Record<string, unknown>) };
}

export async function removeMilestone(sb: SupabaseClient, id: string): Promise<TrackResult<true>> {
  const { error } = await sb.from("project_milestones").delete().eq("id", id);
  if (error) return fail(error);
  return { ok: true, data: true };
}

export async function removeMilestones(sb: SupabaseClient, ids: string[]): Promise<TrackResult<true>> {
  if (ids.length === 0) return { ok: true, data: true };
  const { error } = await sb.from("project_milestones").delete().in("id", ids);
  if (error) return fail(error);
  return { ok: true, data: true };
}

function withoutHabitExtras<T extends Record<string, unknown>>(input: T): T {
  const next = { ...input };
  delete next.content;
  delete next.target_minutes;
  delete next.target_cadence;
  delete next.daily_minutes;
  return next;
}

function withoutDailyMinutes<T extends Record<string, unknown>>(input: T): T {
  const next = { ...input };
  delete next.daily_minutes;
  return next;
}

async function writeHabit(
  payload: Record<string, unknown>,
  write: (row: Record<string, unknown>) => Promise<{ data: unknown; error: unknown }>,
  input: HabitInput,
): Promise<TrackResult<HabitTask>> {
  const first = await write(payload);
  if (!first.error) return { ok: true, data: asHabit(first.data as Record<string, unknown>) };
  if (!isMissingColumn(messageOf(first.error))) return fail(first.error);
  const withoutDaily = await write(withoutDailyMinutes(payload));
  if (!withoutDaily.error) {
    return { ok: true, data: asHabit({ ...(withoutDaily.data as Record<string, unknown>), ...input }) };
  }
  if (!isMissingColumn(messageOf(withoutDaily.error))) return fail(withoutDaily.error);
  const retry = await write(withoutHabitExtras(payload));
  if (retry.error) return fail(retry.error);
  return { ok: true, data: asHabit({ ...(retry.data as Record<string, unknown>), ...input }) };
}

export async function insertHabit(sb: SupabaseClient, input: HabitInput): Promise<TrackResult<HabitTask>> {
  const payload = { ...input, ...STAMP };
  return writeHabit(payload, async (row) => sb.from("habit_tasks").insert(row).select("*").single(), input);
}

export async function patchHabit(sb: SupabaseClient, id: string, input: HabitInput): Promise<TrackResult<HabitTask>> {
  return writeHabit(
    input as unknown as Record<string, unknown>,
    async (row) => sb.from("habit_tasks").update(row).eq("id", id).select("*").single(),
    input,
  );
}

export async function removeHabit(sb: SupabaseClient, id: string): Promise<TrackResult<true>> {
  const { error } = await sb.from("habit_tasks").delete().eq("id", id);
  if (error) return fail(error);
  return { ok: true, data: true };
}

export async function insertLogs(sb: SupabaseClient, rows: LogInput[]): Promise<TrackResult<LifeLog[]>> {
  const { data, error } = await sb.from("life_logs").insert(rows.map((row) => ({ ...row, ...STAMP }))).select("*");
  if (error) return fail(error);
  return { ok: true, data: ((data ?? []) as Record<string, unknown>[]).map(asLog) };
}

export async function removeLogs(sb: SupabaseClient, ids: string[]): Promise<TrackResult<true>> {
  const { error } = await sb.from("life_logs").delete().in("id", ids);
  if (error) return fail(error);
  return { ok: true, data: true };
}
