/** 予定を組むときに、習慣と長期プロジェクトを1つの見取り図にする。 */

import {
  addDays,
  cadenceOf,
  dailyMinutesOf,
  dailyTimeLabel,
  habitMinutesOn,
  isEveryDay,
  isScheduled,
  layoutSkillTree,
  periodMinutes,
  projectTimeSpent,
  resolveDailyMinutes,
  scheduleLabel,
  targetTimeLabel,
  weekStartSunday,
  type DailyMinutesSource,
  type HabitLike,
  type LogLike,
  type MilestoneLike,
  type ProjectLike,
  type SkillState,
} from "./tracks-logic.ts";

export { dailyMinutesOf, dailyTimeLabel, resolveDailyMinutes, type DailyMinutesSource };

export type PlanningState = "in_progress" | "unlocked" | "locked" | "done";

export type HabitPlanInput = HabitLike & {
  daily_minutes?: number | null;
  notes?: string | null;
  preset?: string | null;
};

export type ProjectPlanInput = ProjectLike & {
  goal?: string | null;
  start_date?: string | null;
  end_date?: string | null;
};

export type ClockBlock = {
  start_time: string;
  end_time: string;
  status?: string | null;
};

export function remainingTargetMinutes(
  habit: Pick<HabitPlanInput, "id" | "target_minutes" | "target_cadence">,
  logs: LogLike[],
  date: string,
): number | null {
  const target = habit.target_minutes != null && habit.target_minutes > 0 ? habit.target_minutes : null;
  if (target == null) return null;
  const spent = periodMinutes(habit.id, logs, date, cadenceOf(habit.target_cadence));
  return Math.max(0, Math.round(target - spent));
}

export function remainingSessionMinutes(
  habit: HabitPlanInput,
  logs: LogLike[],
  date: string,
): number | null {
  if (habit.status !== "active" || !isScheduled(habit.weekdays, date)) return 0;
  const session = resolveDailyMinutes(habit).minutes;
  const loggedToday = habitMinutesOn(habit.id, logs, date);
  if (session != null) return Math.max(0, Math.round(session - loggedToday));
  const remaining = remainingTargetMinutes(habit, logs, date);
  if (remaining == null) return null;
  if (cadenceOf(habit.target_cadence) === "week") {
    const leftDays = remainingScheduledDays(habit.weekdays, date);
    if (leftDays <= 0) return remaining;
    return Math.max(0, Math.ceil(remaining / leftDays));
  }
  return remaining;
}

export function remainingScheduledDays(weekdays: number[], date: string): number {
  const start = weekStartSunday(date);
  let count = 0;
  for (let i = 0; i < 7; i += 1) {
    const day = addDays(start, i);
    if (day >= date && isScheduled(weekdays, day)) count += 1;
  }
  return count;
}

export function planningStateOf(state: SkillState): PlanningState {
  if (state === "current") return "in_progress";
  if (state === "open") return "unlocked";
  if (state === "done") return "done";
  return "locked";
}

export function planningStateLabel(state: PlanningState): string {
  if (state === "in_progress") return "進行中";
  if (state === "unlocked") return "解放";
  if (state === "done") return "完了";
  return "未解放";
}

export type NextMilestone = {
  id: string;
  title: string;
  state: SkillState;
  planning_state: PlanningState;
  state_label: string;
  progress: number;
  due_date: string | null;
  parent_id: string | null;
};

export function nextMilestones(items: MilestoneLike[], limit = 8): NextMilestone[] {
  const tree = layoutSkillTree(items);
  const ranked = tree.nodes
    .map((node) => {
      const planning = planningStateOf(node.state);
      return {
        id: node.id,
        title: node.title,
        state: node.state,
        planning_state: planning,
        state_label: planningStateLabel(planning),
        progress: node.progress,
        due_date: node.due_date,
        parent_id: node.parent_id,
      };
    })
    .filter((node) => node.planning_state === "in_progress" || node.planning_state === "unlocked")
    .sort((a, b) => {
      if (a.planning_state !== b.planning_state) return a.planning_state === "in_progress" ? -1 : 1;
      const due = (a.due_date ?? "9999-99-99").localeCompare(b.due_date ?? "9999-99-99");
      if (due !== 0) return due;
      return a.title.localeCompare(b.title, "ja");
    });
  return ranked.slice(0, limit);
}

export function clockMinutes(value: string): number {
  const matched = /^(\d{1,2}):(\d{2})/.exec(value.trim());
  if (!matched) return 0;
  const hour = Number(matched[1]);
  const minute = Number(matched[2]);
  if (hour === 24) return 24 * 60;
  return hour * 60 + minute;
}

export function minutesToClock(total: number): string {
  const clamped = Math.max(0, Math.min(24 * 60, Math.round(total)));
  if (clamped >= 24 * 60) return "24:00";
  const hour = Math.floor(clamped / 60);
  const minute = clamped % 60;
  return `${String(hour).padStart(2, "0")}:${String(minute).padStart(2, "0")}`;
}

export function roundTen(minutes: number): number {
  return Math.round(minutes / 10) * 10;
}

export type FreeSlot = { start: string; end: string; minutes: number };

export function freeSlots(windowStart: number, windowEnd: number, blocks: ClockBlock[], minMinutes = 10): FreeSlot[] {
  const start = Math.max(0, roundTen(windowStart));
  const end = Math.min(24 * 60, roundTen(windowEnd));
  if (end - start < minMinutes) return [];
  const busy = blocks
    .filter((block) => block.status !== "skipped")
    .map((block) => ({
      start: clockMinutes(block.start_time),
      end: clockMinutes(block.end_time),
    }))
    .filter((block) => block.end > block.start)
    .sort((a, b) => a.start - b.start);
  const merged: { start: number; end: number }[] = [];
  for (const block of busy) {
    const last = merged[merged.length - 1];
    if (!last || block.start > last.end) merged.push({ ...block });
    else last.end = Math.max(last.end, block.end);
  }
  const slots: FreeSlot[] = [];
  let cursor = start;
  for (const block of merged) {
    const gapEnd = Math.min(end, block.start);
    if (gapEnd - cursor >= minMinutes) {
      slots.push({ start: minutesToClock(cursor), end: minutesToClock(gapEnd), minutes: gapEnd - cursor });
    }
    cursor = Math.max(cursor, block.end);
    if (cursor >= end) break;
  }
  if (end - cursor >= minMinutes) {
    slots.push({ start: minutesToClock(cursor), end: minutesToClock(end), minutes: end - cursor });
  }
  return slots;
}

export function tokyoClock(iso: string): string | null {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return null;
  const fmt = new Intl.DateTimeFormat("en-US", {
    timeZone: "Asia/Tokyo",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  });
  const out: Record<string, string> = {};
  for (const part of fmt.formatToParts(date)) {
    if (part.type !== "literal") out[part.type] = part.value;
  }
  return `${out.hour ?? "00"}:${out.minute ?? "00"}`;
}

export function tokyoDateOf(iso: string): string | null {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return null;
  const fmt = new Intl.DateTimeFormat("en-US", {
    timeZone: "Asia/Tokyo",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  });
  const out: Record<string, string> = {};
  for (const part of fmt.formatToParts(date)) {
    if (part.type !== "literal") out[part.type] = part.value;
  }
  return `${out.year}-${out.month}-${out.day}`;
}

export type DayWindow = {
  wake: string | null;
  sleep: string | null;
  start: string;
  end: string;
  start_minutes: number;
  end_minutes: number;
};

export function dayWindow(input: {
  wakeClock: string | null;
  sleepClock: string | null;
  dayLengthHours: number;
}): DayWindow {
  const length = Math.max(8, Math.min(24, Math.round(input.dayLengthHours || 16)));
  const wakeMinutes = input.wakeClock ? roundTen(clockMinutes(input.wakeClock)) : 7 * 60;
  let endMinutes = input.sleepClock ? roundTen(clockMinutes(input.sleepClock)) : wakeMinutes + length * 60;
  if (endMinutes <= wakeMinutes) endMinutes = Math.min(24 * 60, wakeMinutes + length * 60);
  endMinutes = Math.min(24 * 60, endMinutes);
  return {
    wake: input.wakeClock,
    sleep: input.sleepClock,
    start: minutesToClock(wakeMinutes),
    end: minutesToClock(endMinutes),
    start_minutes: wakeMinutes,
    end_minutes: endMinutes,
  };
}

export type HabitPlanView = {
  id: string;
  title: string;
  content: string;
  weekdays: number[];
  schedule: string;
  every_day: boolean;
  daily_minutes: number | null;
  daily_minutes_set: number | null;
  daily_minutes_source: DailyMinutesSource;
  daily_label: string;
  target_minutes: number | null;
  target_cadence: "day" | "week";
  target_label: string;
  logged_today_minutes: number;
  logged_week_minutes: number;
  remaining_target_minutes: number | null;
  remaining_session_minutes: number | null;
  suggested_minutes: number | null;
  checked_today: boolean;
  linked_project: { id: string; title: string } | null;
};

export function habitPlanView(input: {
  habit: HabitPlanInput;
  logs: LogLike[];
  date: string;
  projectTitle?: string | null;
  checkedToday: boolean;
}): HabitPlanView {
  const habit = input.habit;
  const resolved = resolveDailyMinutes(habit);
  const remainingSession = remainingSessionMinutes(habit, input.logs, input.date);
  return {
    id: habit.id,
    title: habit.title,
    content: habit.content ?? "",
    weekdays: habit.weekdays,
    schedule: scheduleLabel(habit.weekdays),
    every_day: isEveryDay(habit.weekdays),
    daily_minutes: resolved.minutes,
    daily_minutes_set: dailyMinutesOf(habit.daily_minutes),
    daily_minutes_source: resolved.source,
    daily_label: dailyTimeLabel(habit),
    target_minutes: habit.target_minutes != null && habit.target_minutes > 0 ? habit.target_minutes : null,
    target_cadence: cadenceOf(habit.target_cadence),
    target_label: targetTimeLabel(habit.target_minutes, habit.target_cadence),
    logged_today_minutes: habitMinutesOn(habit.id, input.logs, input.date),
    logged_week_minutes: periodMinutes(habit.id, input.logs, input.date, "week"),
    remaining_target_minutes: remainingTargetMinutes(habit, input.logs, input.date),
    remaining_session_minutes: remainingSession,
    suggested_minutes: remainingSession != null && remainingSession > 0 ? remainingSession : resolved.minutes,
    checked_today: input.checkedToday,
    linked_project: habit.project_id ? { id: habit.project_id, title: input.projectTitle ?? "" } : null,
  };
}

export type ProjectPlanView = {
  id: string;
  title: string;
  goal: string;
  target_date: string | null;
  start_date: string | null;
  status: string;
  total_time: ReturnType<typeof projectTimeSpent>;
  next_milestones: NextMilestone[];
};

export function projectPlanView(input: {
  project: ProjectPlanInput;
  milestones: MilestoneLike[];
  habits: HabitLike[];
  logs: LogLike[];
}): ProjectPlanView {
  const mine = input.milestones.filter((item) => item.project_id === input.project.id);
  return {
    id: input.project.id,
    title: input.project.title,
    goal: input.project.goal ?? "",
    target_date: input.project.end_date ?? null,
    start_date: input.project.start_date ?? null,
    status: input.project.status,
    total_time: projectTimeSpent({ projectId: input.project.id, habits: input.habits, logs: input.logs }),
    next_milestones: nextMilestones(mine),
  };
}

export function applicableHabits<T extends HabitPlanInput>(habits: T[], date: string): T[] {
  return habits.filter((habit) => habit.status === "active" && isScheduled(habit.weekdays, date));
}

export const PLAN_GUIDE = [
  "予定を組むときは get_schedule_plan を先に呼ぶ。習慣の1日に掛ける時間と、長期プロジェクトの進行中・解放の節目を、空き時間へ置く。",
  "When asked to plan a day or week, call get_schedule_plan first. Place habit sessions using daily_minutes, and place long-project work from in_progress and unlocked milestones, into free slots.",
].join("\n");
