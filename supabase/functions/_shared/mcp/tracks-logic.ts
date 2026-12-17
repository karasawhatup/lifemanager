/** 長期プロジェクトと習慣が共有する記録の形。ドメインごとの表は作らない。 */

export const PRESETS = ["study", "workout", "meal", "work", "custom"] as const;
export type Preset = (typeof PRESETS)[number];

export const PROJECT_STATUSES = ["active", "paused", "done"] as const;
export const HABIT_STATUSES = ["active", "paused"] as const;
export const MILESTONE_KINDS = ["milestone", "subtask"] as const;
export const MILESTONE_STATUSES = ["open", "done"] as const;

export const REFLECTION_METRIC = "振り返り";
export const CHECKIN_METRIC = "チェックイン";
export const CHECKIN_UNIT = "回";

export const FIELD_LIMITS = {
  title: 120,
  goal: 2000,
  notes: 4000,
  memo: 2000,
  metric: 80,
  unit: 20,
  value: 100_000_000,
} as const;

const DAY = ["日", "月", "火", "水", "木", "金", "土"];

export type EntryDraft = {
  logged_on: string;
  metric_name: string;
  value: number | null;
  unit: string | null;
  memo: string | null;
  group_key: string | null;
};

export type LogLike = {
  logged_on: string;
  project_id: string | null;
  habit_id: string | null;
  metric_name: string;
  value: number | null;
  unit: string | null;
  memo?: string | null;
};

export type MilestoneLike = {
  id: string;
  project_id: string;
  parent_id: string | null;
  title: string;
  status: string;
  progress: number;
  due_date: string | null;
};

export type HabitLike = {
  id: string;
  title: string;
  status: string;
  weekdays: number[];
  project_id: string | null;
};

export type ProjectLike = {
  id: string;
  title: string;
  status: string;
  target_metric: string | null;
  target_unit: string | null;
  target_value: number | null;
};

export function addDays(isoDate: string, days: number): string {
  const [y, m, d] = isoDate.split("-").map(Number);
  const utc = new Date(Date.UTC(y, (m ?? 1) - 1, (d ?? 1) + days));
  const year = utc.getUTCFullYear();
  const month = String(utc.getUTCMonth() + 1).padStart(2, "0");
  const day = String(utc.getUTCDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

export function weekdayIndex(isoDate: string): number {
  const [y, m, d] = isoDate.split("-").map(Number);
  return new Date(Date.UTC(y, (m ?? 1) - 1, d ?? 1)).getUTCDay();
}

export function isScheduled(weekdays: number[], isoDate: string): boolean {
  return weekdays.includes(weekdayIndex(isoDate));
}

export function scheduleLabel(weekdays: number[]): string {
  const days = [...new Set(weekdays.filter((day) => day >= 0 && day <= 6))].sort((a, b) => a - b);
  if (days.length === 7) return "毎日";
  if (days.join(",") === "1,2,3,4,5") return "平日";
  if (days.join(",") === "0,6") return "週末";
  return days.map((day) => DAY[day] ?? "").join("・");
}

export function normalizeWeekdays(days: number[]): number[] {
  return [...new Set(days.filter((day) => Number.isInteger(day) && day >= 0 && day <= 6))].sort((a, b) => a - b);
}

/** 振り返りだけの行は、習慣を実施したことには数えない。 */
export function countsAsCheckIn(metricName: string): boolean {
  return metricName !== REFLECTION_METRIC;
}

export function checkedDates(logs: LogLike[], habitId: string): Set<string> {
  const dates = new Set<string>();
  for (const log of logs) {
    if (log.habit_id === habitId && countsAsCheckIn(log.metric_name)) dates.add(log.logged_on);
  }
  return dates;
}

export function currentStreak(weekdays: number[], checked: Set<string>, today: string): number {
  let cursor = today;
  if (!isScheduled(weekdays, today) || !checked.has(today)) cursor = addDays(today, -1);
  let streak = 0;
  for (let i = 0; i < 366; i += 1) {
    if (isScheduled(weekdays, cursor)) {
      if (!checked.has(cursor)) break;
      streak += 1;
    }
    cursor = addDays(cursor, -1);
  }
  return streak;
}

export function dueHabits<T extends HabitLike>(habits: T[], logs: LogLike[], today: string): { due: T[]; unchecked: T[] } {
  const due = habits.filter((habit) => habit.status === "active" && isScheduled(habit.weekdays, today));
  const unchecked = due.filter((habit) => !checkedDates(logs, habit.id).has(today));
  return { due, unchecked };
}

function clampProgress(status: string, progress: number): number {
  if (status === "done") return 100;
  if (!Number.isFinite(progress)) return 0;
  return Math.min(100, Math.max(0, Math.round(progress)));
}

export function milestonePercent(items: Pick<MilestoneLike, "id" | "parent_id" | "status" | "progress">[]): number | null {
  const tops = items.filter((item) => !item.parent_id);
  if (tops.length === 0) return null;
  const scores = tops.map((top) => {
    if (top.status === "done") return 100;
    const kids = items.filter((item) => item.parent_id === top.id);
    if (kids.length === 0) return clampProgress(top.status, top.progress);
    const avg = kids.reduce((sum, kid) => sum + clampProgress(kid.status, kid.progress), 0) / kids.length;
    return Math.round(avg);
  });
  return Math.round(scores.reduce((sum, score) => sum + score, 0) / scores.length);
}

export function roundQuantity(value: number): number {
  return Math.round(value * 100) / 100;
}

export function metricTotal(logs: Pick<LogLike, "metric_name" | "unit" | "value">[], name: string, unit: string | null): number {
  let sum = 0;
  for (const log of logs) {
    if (log.metric_name !== name || log.value == null) continue;
    if (unit && log.unit !== unit) continue;
    sum += log.value;
  }
  return roundQuantity(sum);
}

export type MetricTotal = { metric_name: string; unit: string | null; total: number };

export function metricTotals(logs: Pick<LogLike, "metric_name" | "unit" | "value">[]): MetricTotal[] {
  const map = new Map<string, MetricTotal>();
  for (const log of logs) {
    if (log.value == null || log.metric_name === REFLECTION_METRIC) continue;
    const key = `${log.metric_name}\u0000${log.unit ?? ""}`;
    const current = map.get(key) ?? { metric_name: log.metric_name, unit: log.unit, total: 0 };
    current.total = roundQuantity(current.total + log.value);
    map.set(key, current);
  }
  return [...map.values()].sort((a, b) => b.total - a.total || a.metric_name.localeCompare(b.metric_name, "ja"));
}

export function targetRatio(total: number, target: number | null): number | null {
  if (target == null || !(target > 0)) return null;
  return Math.max(0, Math.min(100, Math.round((total / target) * 100)));
}

export function overallPercent(milestone: number | null, target: number | null): number | null {
  const parts = [milestone, target].filter((value): value is number => value != null);
  if (parts.length === 0) return null;
  return Math.round(parts.reduce((sum, value) => sum + value, 0) / parts.length);
}

export function logsForProject<T extends Pick<LogLike, "project_id" | "habit_id">>(
  projectId: string,
  habits: Pick<HabitLike, "id" | "project_id">[],
  logs: T[],
): T[] {
  const ids = new Set(habits.filter((habit) => habit.project_id === projectId).map((habit) => habit.id));
  return logs.filter((log) => log.project_id === projectId || (log.habit_id != null && ids.has(log.habit_id)));
}

export type HabitContribution = {
  habitId: string;
  title: string;
  targetTotal: number | null;
  totals: MetricTotal[];
};

export type ProgressView = {
  milestonePercent: number | null;
  targetTotal: number | null;
  targetPercent: number | null;
  overallPercent: number | null;
  totals: MetricTotal[];
  habits: HabitContribution[];
};

export function projectProgress(input: {
  project: ProjectLike;
  milestones: MilestoneLike[];
  habits: HabitLike[];
  logs: LogLike[];
}): ProgressView {
  const mine = input.milestones.filter((item) => item.project_id === input.project.id);
  const linked = input.habits.filter((habit) => habit.project_id === input.project.id);
  const logs = logsForProject(input.project.id, input.habits, input.logs);
  const milestones = milestonePercent(mine);
  const metric = input.project.target_metric;
  const targetTotal = metric ? metricTotal(logs, metric, input.project.target_unit) : null;
  const ratio = targetTotal == null ? null : targetRatio(targetTotal, input.project.target_value);
  return {
    milestonePercent: milestones,
    targetTotal,
    targetPercent: ratio,
    overallPercent: overallPercent(milestones, ratio),
    totals: metricTotals(logs).slice(0, 12),
    habits: linked.map((habit) => {
      const habitLogs = logs.filter((log) => log.habit_id === habit.id);
      return {
        habitId: habit.id,
        title: habit.title,
        targetTotal: metric ? metricTotal(habitLogs, metric, input.project.target_unit) : null,
        totals: metricTotals(habitLogs).slice(0, 4),
      };
    }),
  };
}

export type NearestItem = {
  projectId: string;
  projectTitle: string;
  itemTitle: string;
  due: string;
};

export function nearestItem(projects: ProjectLike[], items: MilestoneLike[]): NearestItem | null {
  const active = new Map(projects.filter((project) => project.status === "active").map((project) => [project.id, project]));
  const dated = items
    .filter((item) => item.status === "open" && item.due_date && active.has(item.project_id))
    .sort((a, b) => (a.due_date ?? "").localeCompare(b.due_date ?? "") || a.title.localeCompare(b.title, "ja"));
  const first = dated[0];
  if (!first?.due_date) return null;
  return {
    projectId: first.project_id,
    projectTitle: active.get(first.project_id)?.title ?? "",
    itemTitle: first.title,
    due: first.due_date,
  };
}

export type HomeSummary = {
  missing: boolean;
  dueCount: number;
  unchecked: { id: string; title: string }[];
  nearest: NearestItem | null;
};

export function homeSummary(projects: ProjectLike[], milestones: MilestoneLike[], habits: HabitLike[], logs: LogLike[], today: string): HomeSummary {
  const { due, unchecked } = dueHabits(habits, logs, today);
  return {
    missing: false,
    dueCount: due.length,
    unchecked: unchecked.map((habit) => ({ id: habit.id, title: habit.title })),
    nearest: nearestItem(projects, milestones),
  };
}

export function emptyHomeSummary(): HomeSummary {
  return { missing: false, dueCount: 0, unchecked: [], nearest: null };
}

export function formatQuantity(value: number, unit: string | null): string {
  const rounded = roundQuantity(value);
  const text = Number.isInteger(rounded) ? String(rounded) : String(rounded);
  return unit ? `${text}${unit}` : text;
}

export function studyEntries(input: {
  date: string;
  subject: string;
  minutes: number;
  what: string;
  reflection: string;
  groupKey: string;
}): EntryDraft[] {
  const rows: EntryDraft[] = [
    {
      logged_on: input.date,
      metric_name: input.subject.trim() || "学習",
      value: input.minutes,
      unit: "分",
      memo: input.what.trim() || null,
      group_key: input.groupKey,
    },
  ];
  const reflection = input.reflection.trim();
  if (reflection) {
    rows.push({
      logged_on: input.date,
      metric_name: REFLECTION_METRIC,
      value: null,
      unit: null,
      memo: reflection,
      group_key: input.groupKey,
    });
  }
  return rows;
}

export function workoutEntries(input: {
  date: string;
  note: string;
  groupKey: string;
  exercises: { name: string; sets: { reps: number; weight: number | null }[] }[];
}): EntryDraft[] {
  const rows: EntryDraft[] = [];
  for (const exercise of input.exercises) {
    const name = exercise.name.trim();
    if (!name) continue;
    exercise.sets.forEach((set, index) => {
      const label = `セット${index + 1}`;
      rows.push({
        logged_on: input.date,
        metric_name: name,
        value: set.reps,
        unit: "回",
        memo: label,
        group_key: input.groupKey,
      });
      if (set.weight != null) {
        rows.push({
          logged_on: input.date,
          metric_name: name,
          value: set.weight,
          unit: "kg",
          memo: label,
          group_key: input.groupKey,
        });
      }
    });
  }
  const note = input.note.trim();
  if (note) {
    rows.push({
      logged_on: input.date,
      metric_name: "メモ",
      value: null,
      unit: null,
      memo: note,
      group_key: input.groupKey,
    });
  }
  return rows;
}

export function checkInEntry(date: string): EntryDraft {
  return {
    logged_on: date,
    metric_name: CHECKIN_METRIC,
    value: 1,
    unit: CHECKIN_UNIT,
    memo: null,
    group_key: null,
  };
}

export function reflectionEntry(date: string, memo: string, groupKey: string | null): EntryDraft {
  return {
    logged_on: date,
    metric_name: REFLECTION_METRIC,
    value: null,
    unit: null,
    memo: memo.trim(),
    group_key: groupKey,
  };
}

export type EntryView = { metric_name: string; value: number | null; unit: string | null; memo: string | null };

export function describeEntries(rows: EntryView[]): string[] {
  const unused = new Set(rows.map((_, index) => index));
  const lines: string[] = [];
  for (let index = 0; index < rows.length; index += 1) {
    if (!unused.has(index)) continue;
    const row = rows[index];
    if (!row) continue;
    if (row.metric_name === REFLECTION_METRIC) {
      lines.push(`振り返り ${row.memo ?? ""}`.trim());
      unused.delete(index);
      continue;
    }
    const pair = rows.findIndex(
      (other, otherIndex) =>
        unused.has(otherIndex) &&
        otherIndex !== index &&
        other.metric_name === row.metric_name &&
        (other.memo ?? "") === (row.memo ?? "") &&
        ((row.unit === "回" && other.unit === "kg") || (row.unit === "kg" && other.unit === "回")),
    );
    if (pair >= 0) {
      const other = rows[pair];
      if (other) {
        const reps = row.unit === "回" ? row : other;
        const weight = row.unit === "kg" ? row : other;
        const setLabel = row.memo ? `${row.memo} · ` : "";
        const weightText = weight.value == null ? "" : ` · ${formatQuantity(weight.value, "kg")}`;
        lines.push(`${row.metric_name} ${setLabel}${formatQuantity(reps.value ?? 0, "回")}${weightText}`);
        unused.delete(index);
        unused.delete(pair);
        continue;
      }
    }
    const qty = row.value == null ? "" : ` ${formatQuantity(row.value, row.unit)}`;
    const memo = row.memo ? ` — ${row.memo}` : "";
    lines.push(`${row.metric_name}${qty}${memo}`.trim());
    unused.delete(index);
  }
  return lines;
}

export function groupRecords<T extends { id: string; group_key: string | null; logged_on: string }>(
  rows: T[],
): { key: string; date: string; rows: T[] }[] {
  const groups: { key: string; date: string; rows: T[] }[] = [];
  const index = new Map<string, number>();
  for (const row of rows) {
    const key = row.group_key ?? row.id;
    const found = index.get(key);
    if (found == null) {
      index.set(key, groups.length);
      groups.push({ key, date: row.logged_on, rows: [row] });
    } else {
      groups[found]?.rows.push(row);
    }
  }
  return groups;
}

export const PRESET_LABEL: Record<Preset, string> = {
  study: "学習",
  workout: "筋トレ",
  meal: "食事",
  work: "バイト",
  custom: "自由",
};

export const PRESET_HINT: Record<Preset, { metric: string; unit: string; memo: string }> = {
  study: { metric: "科目", unit: "分", memo: "やったこと" },
  workout: { metric: "種目", unit: "回", memo: "メモ" },
  meal: { metric: "食べたもの", unit: "kcal", memo: "メモ" },
  work: { metric: "仕事の内容", unit: "分", memo: "詳細" },
  custom: { metric: "指標の名前", unit: "単位", memo: "メモ" },
};
