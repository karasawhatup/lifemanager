import {
  addDays,
  isScheduled,
} from "../../supabase/functions/_shared/mcp/tracks-logic";
import { todayTokyo } from "../time";
import type { HabitTask, LifeLog, LongProject, Milestone, TrackBundle } from "./types";

const KEY = "lifemanager.tracks.v1";

function stamp(iso = new Date().toISOString()): string {
  return iso;
}

function normalizeBundle(bundle: TrackBundle): TrackBundle {
  return {
    ...bundle,
    projects: bundle.projects.map((project) => ({ ...project, tags: project.tags ?? [], view_id: project.view_id ?? null })),
    habits: bundle.habits.map((habit) => ({ ...habit, tags: habit.tags ?? [], view_id: habit.view_id ?? null })),
  };
}

function isBundle(value: unknown): value is TrackBundle {
  if (!value || typeof value !== "object") return false;
  const row = value as Partial<TrackBundle>;
  return Array.isArray(row.projects) && Array.isArray(row.milestones) && Array.isArray(row.habits) && Array.isArray(row.logs);
}

export function seedTracks(today = todayTokyo()): TrackBundle {
  const at = stamp();
  const projectId = crypto.randomUUID();
  const habitStudy = crypto.randomUUID();
  const habitLift = crypto.randomUUID();
  const habitMeal = crypto.randomUUID();
  const milestoneWords = crypto.randomUUID();
  const project: LongProject = {
    id: projectId,
    title: "TOEIC 800",
    goal: "春までに 800 点。英語の学習時間を積む。",
    start_date: addDays(today, -21),
    end_date: addDays(today, 70),
    status: "active",
    target_metric: "英語",
    target_unit: "分",
    target_value: 600,
    tags: [],
    view_id: null,
    notes: null,
    source: "app",
    created_by: "app",
    created_at: at,
    updated_at: at,
  };
  const milestones: Milestone[] = [
    {
      id: milestoneWords,
      project_id: projectId,
      parent_id: null,
      title: "単語帳を一周",
      kind: "milestone",
      due_date: addDays(today, 14),
      status: "open",
      progress: 0,
      sort_order: 1,
      notes: null,
      source: "app",
      created_by: "app",
      created_at: at,
      updated_at: at,
    },
    {
      id: crypto.randomUUID(),
      project_id: projectId,
      parent_id: milestoneWords,
      title: "1章",
      kind: "subtask",
      due_date: null,
      status: "done",
      progress: 100,
      sort_order: 1,
      notes: null,
      source: "app",
      created_by: "app",
      created_at: at,
      updated_at: at,
    },
    {
      id: crypto.randomUUID(),
      project_id: projectId,
      parent_id: milestoneWords,
      title: "2章",
      kind: "subtask",
      due_date: null,
      status: "open",
      progress: 40,
      sort_order: 2,
      notes: null,
      source: "app",
      created_by: "app",
      created_at: at,
      updated_at: at,
    },
    {
      id: crypto.randomUUID(),
      project_id: projectId,
      parent_id: null,
      title: "模試を受ける",
      kind: "milestone",
      due_date: addDays(today, 7),
      status: "open",
      progress: 0,
      sort_order: 2,
      notes: null,
      source: "app",
      created_by: "app",
      created_at: at,
      updated_at: at,
    },
  ];
  const habits: HabitTask[] = [
    {
      id: habitStudy,
      title: "英語",
      preset: "study",
      weekdays: [0, 1, 2, 3, 4, 5, 6],
      project_id: projectId,
      tags: [],
      view_id: "study",
      notes: null,
      status: "active",
      source: "app",
      created_by: "app",
      created_at: at,
      updated_at: at,
    },
    {
      id: habitLift,
      title: "筋トレ",
      preset: "workout",
      weekdays: [1, 3, 5],
      project_id: null,
      tags: [],
      view_id: "workout",
      notes: null,
      status: "active",
      source: "app",
      created_by: "app",
      created_at: at,
      updated_at: at,
    },
    {
      id: habitMeal,
      title: "昼食の記録",
      preset: "meal",
      weekdays: [0, 1, 2, 3, 4, 5, 6],
      project_id: null,
      tags: [],
      view_id: null,
      notes: null,
      status: "active",
      source: "app",
      created_by: "app",
      created_at: at,
      updated_at: at,
    },
  ];
  const logs: LifeLog[] = [];
  for (let ago = 1; ago <= 6; ago += 1) {
    const day = addDays(today, -ago);
    const group = crypto.randomUUID();
    logs.push(log(habitStudy, null, day, "英語", 40, "分", ago === 1 ? "単語と長文" : "単語", group, at));
    if (ago === 2) logs.push(log(habitStudy, null, day, "振り返り", null, null, "聞き取りがまだ遅い", group, at));
  }
  logs.push(log(null, projectId, addDays(today, -3), "英語", 20, "分", "模試の復習", crypto.randomUUID(), at));
  logs.push(log(null, projectId, addDays(today, -4), "振り返り", null, null, "単語は進んだ。リスニングを増やす。", null, at));
  let liftDay = addDays(today, -1);
  for (let i = 0; i < 10 && !isScheduled([1, 3, 5], liftDay); i += 1) liftDay = addDays(liftDay, -1);
  const liftGroup = crypto.randomUUID();
  logs.push(log(habitLift, null, liftDay, "ベンチプレス", 10, "回", "セット1", liftGroup, at));
  logs.push(log(habitLift, null, liftDay, "ベンチプレス", 40, "kg", "セット1", liftGroup, at));
  logs.push(log(habitLift, null, liftDay, "ベンチプレス", 8, "回", "セット2", liftGroup, at));
  logs.push(log(habitLift, null, liftDay, "ベンチプレス", 40, "kg", "セット2", liftGroup, at));
  logs.push(log(habitMeal, null, addDays(today, -1), "カレー", 700, "kcal", "大盛り", crypto.randomUUID(), at));
  return { projects: [project], milestones, habits, logs };
}

function log(
  habitId: string | null,
  projectId: string | null,
  day: string,
  metric: string,
  value: number | null,
  unit: string | null,
  memo: string | null,
  group: string | null,
  at: string,
): LifeLog {
  return {
    id: crypto.randomUUID(),
    logged_on: day,
    habit_id: habitId,
    project_id: projectId,
    metric_name: metric,
    value,
    unit,
    memo,
    group_key: group,
    source: "app",
    created_by: "app",
    created_at: at,
    updated_at: at,
  };
}

export function loadDemoTracks(): TrackBundle {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) {
      const parsed: unknown = JSON.parse(raw);
      if (isBundle(parsed)) return normalizeBundle(parsed);
    }
  } catch {
    /* 壊れた保存は作り直す */
  }
  const fresh = seedTracks();
  localStorage.setItem(KEY, JSON.stringify(fresh));
  return fresh;
}

export function saveDemoTracks(bundle: TrackBundle): void {
  localStorage.setItem(KEY, JSON.stringify(bundle));
}

export function resetDemoTracks(): TrackBundle {
  const fresh = seedTracks();
  localStorage.setItem(KEY, JSON.stringify(fresh));
  return fresh;
}
