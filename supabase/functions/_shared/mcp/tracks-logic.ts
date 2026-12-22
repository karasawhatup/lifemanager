/** 長期プロジェクトと習慣が共有する記録の形。ドメインごとの表は作らない。 */

export const PRESETS = ["study", "workout", "meal", "work", "custom"] as const;
export type Preset = (typeof PRESETS)[number];

export const PROJECT_STATUSES = ["active", "paused", "done"] as const;
export const HABIT_STATUSES = ["active", "paused"] as const;
export const TARGET_CADENCES = ["day", "week"] as const;
export type TargetCadence = (typeof TARGET_CADENCES)[number];
export const EVERY_DAY = [0, 1, 2, 3, 4, 5, 6];
export const MILESTONE_KINDS = ["milestone", "subtask"] as const;
export const MILESTONE_STATUSES = ["open", "done"] as const;

export const REFLECTION_METRIC = "振り返り";
export const CHECKIN_METRIC = "チェックイン";
export const CHECKIN_UNIT = "回";
export const TIME_METRIC = "作業時間";
export const TIME_UNIT = "分";

export const SKILL_STATES = ["locked", "open", "current", "done"] as const;
export type SkillState = (typeof SKILL_STATES)[number];

export const FIELD_LIMITS = {
  title: 120,
  goal: 2000,
  notes: 4000,
  content: 2000,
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
  prereq_ids?: string[] | null;
  sort_order?: number;
  node_x?: number | null;
  node_y?: number | null;
};

export type HabitLike = {
  id: string;
  title: string;
  status: string;
  weekdays: number[];
  project_id: string | null;
  content?: string | null;
  target_minutes?: number | null;
  target_cadence?: string | null;
  daily_minutes?: number | null;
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

export function isEveryDay(weekdays: number[]): boolean {
  return normalizeWeekdays(weekdays).length === 7;
}

export function cadenceOf(value: string | null | undefined): TargetCadence {
  return value === "week" ? "week" : "day";
}

/** 東京の週は日曜始まり。weekdayIndex の 0 が日曜。 */
export function weekStartSunday(isoDate: string): string {
  return addDays(isoDate, -weekdayIndex(isoDate));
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

function childrenOf<T extends Pick<MilestoneLike, "id" | "parent_id">>(items: T[], id: string): T[] {
  return items.filter((item) => item.parent_id === id);
}

function nodeScore(
  item: Pick<MilestoneLike, "id" | "parent_id" | "status" | "progress">,
  items: Pick<MilestoneLike, "id" | "parent_id" | "status" | "progress">[],
  seen: Set<string>,
): number {
  if (item.status === "done") return 100;
  if (seen.has(item.id)) return clampProgress(item.status, item.progress);
  seen.add(item.id);
  const kids = childrenOf(items, item.id);
  if (kids.length === 0) return clampProgress(item.status, item.progress);
  const avg = kids.reduce((sum, kid) => sum + nodeScore(kid, items, seen), 0) / kids.length;
  return Math.round(avg);
}

export function milestonePercent(items: Pick<MilestoneLike, "id" | "parent_id" | "status" | "progress">[]): number | null {
  const tops = items.filter((item) => !item.parent_id);
  if (tops.length === 0) return null;
  const scores = tops.map((top) => nodeScore(top, items, new Set()));
  return Math.round(scores.reduce((sum, score) => sum + score, 0) / scores.length);
}

export function wouldCycle(
  items: Pick<MilestoneLike, "id" | "parent_id">[],
  nodeId: string,
  parentId: string | null,
): boolean {
  if (!parentId) return false;
  if (parentId === nodeId) return true;
  const byId = new Map(items.map((item) => [item.id, item]));
  let walk: string | null = parentId;
  const seen = new Set<string>([nodeId]);
  while (walk) {
    if (seen.has(walk)) return true;
    seen.add(walk);
    walk = byId.get(walk)?.parent_id ?? null;
  }
  return false;
}

function prereqsOf(item: MilestoneLike): string[] {
  return Array.isArray(item.prereq_ids) ? item.prereq_ids.filter((id) => typeof id === "string" && id.length > 0) : [];
}

function isComplete(item: Pick<MilestoneLike, "status" | "progress">): boolean {
  return item.status === "done" || clampProgress(item.status, item.progress) >= 100;
}

export function skillNodeState(item: MilestoneLike, items: MilestoneLike[]): SkillState {
  if (isComplete(item)) return "done";
  const byId = new Map(items.map((row) => [row.id, row]));
  if (item.parent_id) {
    const parent = byId.get(item.parent_id);
    if (!parent || !isComplete(parent)) return "locked";
  }
  for (const id of prereqsOf(item)) {
    const need = byId.get(id);
    if (!need || !isComplete(need)) return "locked";
  }
  if (clampProgress(item.status, item.progress) > 0) return "current";
  const kids = childrenOf(items, item.id);
  if (kids.some((kid) => isComplete(kid) || clampProgress(kid.status, kid.progress) > 0)) return "current";
  return "open";
}

export type SkillTreeNode = {
  id: string;
  title: string;
  parent_id: string | null;
  state: SkillState;
  progress: number;
  due_date: string | null;
  depth: number;
  x: number;
  y: number;
  prereq_ids: string[];
};

export type SkillTreeEdge = { from: string; to: string; kind: "parent" | "prereq" };

export type SkillTreeView = {
  nodes: SkillTreeNode[];
  edges: SkillTreeEdge[];
  width: number;
  height: number;
  currentIds: string[];
};

export const SKILL_NODE_W = 148;
export const SKILL_NODE_H = 96;

export function layoutSkillTree(items: MilestoneLike[], compact = false): SkillTreeView {
  const NODE_W = compact ? 124 : SKILL_NODE_W;
  const NODE_H = compact ? 84 : SKILL_NODE_H;
  const GAP_X = compact ? 16 : 30;
  const GAP_Y = compact ? 36 : 48;
  const PAD = compact ? 10 : 16;
  const mine = [...items].sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0) || a.title.localeCompare(b.title, "ja"));
  const ids = new Set(mine.map((item) => item.id));
  const roots = mine.filter((item) => !item.parent_id || !ids.has(item.parent_id));
  const widthOf = (id: string, seen: Set<string>): number => {
    if (seen.has(id)) return 1;
    seen.add(id);
    const kids = childrenOf(mine, id);
    if (kids.length === 0) return 1;
    return Math.max(1, kids.reduce((sum, kid) => sum + widthOf(kid.id, seen), 0));
  };
  const placed = new Map<string, { x: number; y: number; depth: number }>();
  const place = (item: MilestoneLike, left: number, depth: number, seen: Set<string>): number => {
    if (seen.has(item.id)) return 1;
    seen.add(item.id);
    const kids = childrenOf(mine, item.id);
    const span = widthOf(item.id, new Set());
    const x = item.node_x ?? Math.round(PAD + (left + span / 2) * (NODE_W + GAP_X) - NODE_W / 2);
    const y = item.node_y ?? PAD + depth * (NODE_H + GAP_Y);
    placed.set(item.id, { x, y, depth });
    let cursor = left;
    for (const kid of kids) {
      const kidSpan = widthOf(kid.id, new Set());
      place(kid, cursor, depth + 1, seen);
      cursor += kidSpan;
    }
    return span;
  };
  let cursor = 0;
  for (const root of roots) {
    const span = widthOf(root.id, new Set());
    place(root, cursor, 0, new Set());
    cursor += span;
  }
  for (const item of mine) {
    if (!placed.has(item.id)) {
      placed.set(item.id, {
        x: item.node_x ?? PAD + cursor * (NODE_W + GAP_X),
        y: item.node_y ?? PAD,
        depth: 0,
      });
      cursor += 1;
    }
  }
  const nodes: SkillTreeNode[] = mine.map((item) => {
    const pos = placed.get(item.id) ?? { x: PAD, y: PAD, depth: 0 };
    return {
      id: item.id,
      title: item.title,
      parent_id: item.parent_id,
      state: skillNodeState(item, mine),
      progress: isComplete(item) ? 100 : clampProgress(item.status, item.progress),
      due_date: item.due_date,
      depth: pos.depth,
      x: pos.x,
      y: pos.y,
      prereq_ids: prereqsOf(item),
    };
  });
  const edges: SkillTreeEdge[] = [];
  for (const item of mine) {
    if (item.parent_id && ids.has(item.parent_id)) edges.push({ from: item.parent_id, to: item.id, kind: "parent" });
    for (const pre of prereqsOf(item)) {
      if (ids.has(pre) && pre !== item.parent_id) edges.push({ from: pre, to: item.id, kind: "prereq" });
    }
  }
  const maxX = nodes.reduce((max, node) => Math.max(max, node.x + NODE_W), PAD + NODE_W);
  const maxY = nodes.reduce((max, node) => Math.max(max, node.y + NODE_H), PAD + NODE_H);
  return {
    nodes,
    edges,
    width: maxX + PAD,
    height: maxY + PAD,
    currentIds: nodes.filter((node) => node.state === "current" || node.state === "open").map((node) => node.id),
  };
}

export function skillNodeSize(compact = false): { w: number; h: number } {
  return compact ? { w: 124, h: 84 } : { w: SKILL_NODE_W, h: SKILL_NODE_H };
}

const MINUTE_UNITS = new Set(["分", "ふん", "min", "mins", "minute", "minutes"]);
const HOUR_UNITS = new Set(["時間", "時", "h", "hr", "hrs", "hour", "hours"]);
const SECOND_UNITS = new Set(["秒", "sec", "secs", "second", "seconds"]);

export function minutesFromLog(log: Pick<LogLike, "metric_name" | "unit" | "value">): number {
  if (log.value == null || !Number.isFinite(log.value) || log.value < 0) return 0;
  if (log.metric_name === REFLECTION_METRIC) return 0;
  const unit = (log.unit ?? "").trim().toLowerCase();
  if (MINUTE_UNITS.has(unit) || MINUTE_UNITS.has(log.unit ?? "")) return log.value;
  if (HOUR_UNITS.has(unit) || HOUR_UNITS.has(log.unit ?? "")) return log.value * 60;
  if (SECOND_UNITS.has(unit) || SECOND_UNITS.has(log.unit ?? "")) return log.value / 60;
  if (!unit && log.metric_name === TIME_METRIC) return log.value;
  return 0;
}

export type TimeSpentView = {
  minutes: number;
  hours: number;
  restMinutes: number;
  label: string;
  projectMinutes: number;
  habitMinutes: number;
};

export function formatDuration(totalMinutes: number): string {
  const minutes = Math.max(0, Math.round(totalMinutes));
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  if (hours === 0) return `${rest}分`;
  if (rest === 0) return `${hours}時間`;
  return `${hours}時間 ${rest}分`;
}

export function projectTimeSpent(input: {
  projectId: string;
  habits: Pick<HabitLike, "id" | "project_id">[];
  logs: LogLike[];
}): TimeSpentView {
  const logs = logsForProject(input.projectId, input.habits, input.logs);
  let projectMinutes = 0;
  let habitMinutes = 0;
  for (const log of logs) {
    const add = minutesFromLog(log);
    if (add <= 0) continue;
    if (log.project_id === input.projectId) projectMinutes += add;
    else habitMinutes += add;
  }
  const minutes = roundQuantity(projectMinutes + habitMinutes);
  const whole = Math.round(minutes);
  return {
    minutes,
    hours: Math.floor(whole / 60),
    restMinutes: whole % 60,
    label: formatDuration(minutes),
    projectMinutes: roundQuantity(projectMinutes),
    habitMinutes: roundQuantity(habitMinutes),
  };
}

export function habitMinutesOn(habitId: string, logs: LogLike[], date: string): number {
  let sum = 0;
  for (const log of logs) {
    if (log.habit_id === habitId && log.logged_on === date) sum += minutesFromLog(log);
  }
  return roundQuantity(sum);
}

export function habitTimeSpent(habitId: string, logs: LogLike[]): TimeSpentView {
  let minutes = 0;
  for (const log of logs) {
    if (log.habit_id !== habitId) continue;
    minutes += minutesFromLog(log);
  }
  minutes = roundQuantity(minutes);
  const whole = Math.round(minutes);
  return {
    minutes,
    hours: Math.floor(whole / 60),
    restMinutes: whole % 60,
    label: formatDuration(minutes),
    projectMinutes: 0,
    habitMinutes: minutes,
  };
}

export type HabitDateLog = {
  date: string;
  minutes: number;
  hours: number;
  restMinutes: number;
  label: string;
  checked: boolean;
};

export function habitDateLogs(habitId: string, logs: LogLike[]): HabitDateLog[] {
  const dates = new Map<string, { minutes: number; checked: boolean }>();
  for (const log of logs) {
    if (log.habit_id !== habitId) continue;
    const current = dates.get(log.logged_on) ?? { minutes: 0, checked: false };
    current.minutes += minutesFromLog(log);
    if (countsAsCheckIn(log.metric_name)) current.checked = true;
    dates.set(log.logged_on, current);
  }
  return [...dates.entries()]
    .sort((a, b) => b[0].localeCompare(a[0]))
    .map(([date, row]) => {
      const minutes = roundQuantity(row.minutes);
      const whole = Math.round(minutes);
      return {
        date,
        minutes,
        hours: Math.floor(whole / 60),
        restMinutes: whole % 60,
        label: minutes > 0 ? formatDuration(minutes) : row.checked ? "記録あり" : "0分",
        checked: row.checked,
      };
    });
}

export function periodMinutes(habitId: string, logs: LogLike[], today: string, cadence: TargetCadence): number {
  if (cadence === "week") {
    const start = weekStartSunday(today);
    const end = addDays(start, 6);
    let sum = 0;
    for (const log of logs) {
      if (log.habit_id === habitId && log.logged_on >= start && log.logged_on <= end) sum += minutesFromLog(log);
    }
    return roundQuantity(sum);
  }
  return habitMinutesOn(habitId, logs, today);
}

export function targetTimeLabel(minutes: number | null | undefined, cadence: string | null | undefined): string {
  if (minutes == null || !(minutes > 0)) return "目標時間はまだありません";
  return `${cadenceOf(cadence) === "week" ? "週ごと" : "日ごと"} ${formatDuration(minutes)}`;
}

export type DailyMinutesSource = "set" | "daily_target" | "none";

export function dailyMinutesOf(value: unknown): number | null {
  if (value == null || value === "") return null;
  const n = Math.round(Number(value));
  if (!Number.isFinite(n) || n <= 0) return null;
  return Math.min(1440, n);
}

export function resolveDailyMinutes(habit: Pick<HabitLike, "daily_minutes" | "target_minutes" | "target_cadence">): {
  minutes: number | null;
  source: DailyMinutesSource;
} {
  const set = dailyMinutesOf(habit.daily_minutes);
  if (set != null) return { minutes: set, source: "set" };
  if (cadenceOf(habit.target_cadence) === "day") {
    const target = dailyMinutesOf(habit.target_minutes);
    if (target != null) return { minutes: target, source: "daily_target" };
  }
  return { minutes: null, source: "none" };
}

export function dailyTimeLabel(habit: Pick<HabitLike, "daily_minutes" | "target_minutes" | "target_cadence">): string {
  const resolved = resolveDailyMinutes(habit);
  if (resolved.minutes == null) return "1日に掛ける時間はまだありません";
  if (resolved.source === "daily_target") return `1日 ${formatDuration(resolved.minutes)}（日ごとの目標）`;
  return `1日 ${formatDuration(resolved.minutes)}`;
}

export type HabitStats = {
  streak: number;
  totalTime: TimeSpentView;
  dateLogs: HabitDateLog[];
  cadence: TargetCadence;
  targetMinutes: number | null;
  periodMinutes: number;
  periodLabel: string;
  targetLabel: string;
  targetPercent: number | null;
  schedule: string;
  everyDay: boolean;
};

export function habitStats(habit: HabitLike, logs: LogLike[], today: string): HabitStats {
  const dates = checkedDates(logs, habit.id);
  const cadence = cadenceOf(habit.target_cadence);
  const target = habit.target_minutes != null && habit.target_minutes > 0 ? habit.target_minutes : null;
  const spent = periodMinutes(habit.id, logs, today, cadence);
  return {
    streak: currentStreak(habit.weekdays, dates, today),
    totalTime: habitTimeSpent(habit.id, logs),
    dateLogs: habitDateLogs(habit.id, logs),
    cadence,
    targetMinutes: target,
    periodMinutes: spent,
    periodLabel: formatDuration(spent),
    targetLabel: targetTimeLabel(target, cadence),
    targetPercent: targetRatio(spent, target),
    schedule: scheduleLabel(habit.weekdays),
    everyDay: isEveryDay(habit.weekdays),
  };
}

export function timeEntry(date: string, hours: number, minutes: number, memo: string, groupKey: string | null): EntryDraft {
  const total = Math.max(0, hours) * 60 + Math.max(0, minutes);
  return {
    logged_on: date,
    metric_name: TIME_METRIC,
    value: roundQuantity(total),
    unit: TIME_UNIT,
    memo: memo.trim() || null,
    group_key: groupKey,
  };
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
  timeSpent: TimeSpentView;
  skillTree: SkillTreeView;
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
    timeSpent: projectTimeSpent({ projectId: input.project.id, habits: input.habits, logs: input.logs }),
    skillTree: layoutSkillTree(mine),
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
