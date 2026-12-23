import {
  addDays,
  isScheduled,
} from "../../supabase/functions/_shared/mcp/tracks-logic";
import { todayTokyo } from "../time";
import type { HabitTask, LifeLog, LongProject, Milestone, TrackBundle } from "./types";

const KEY = "lifemanager.tracks.v3";

function stamp(iso = new Date().toISOString()): string {
  return iso;
}

function normalizeBundle(bundle: TrackBundle): TrackBundle {
  return {
    ...bundle,
    projects: bundle.projects.map((project) => ({ ...project, tags: project.tags ?? [], view_id: project.view_id ?? null })),
    milestones: bundle.milestones.map((item) => ({
      ...item,
      node_x: item.node_x ?? null,
      node_y: item.node_y ?? null,
      prereq_ids: item.prereq_ids ?? [],
    })),
    habits: bundle.habits.map((habit) => ({
      ...habit,
      tags: habit.tags ?? [],
      view_id: habit.view_id ?? null,
      content: habit.content ?? "",
      target_minutes: habit.target_minutes ?? null,
      target_cadence: habit.target_cadence === "week" ? "week" : "day",
      daily_minutes: habit.daily_minutes ?? null,
    })),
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
  const milestoneBase = crypto.randomUUID();
  const milestoneWords = crypto.randomUUID();
  const milestoneGrammar = crypto.randomUUID();
  const milestoneExam = crypto.randomUUID();
  const milestoneFinal = crypto.randomUUID();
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
  const node = (
    id: string,
    parent: string | null,
    title: string,
    status: "open" | "done",
    progress: number,
    sort: number,
    due: string | null,
  ): Milestone => ({
    id,
    project_id: projectId,
    parent_id: parent,
    title,
    kind: parent ? "subtask" : "milestone",
    due_date: due,
    status,
    progress,
    sort_order: sort,
    notes: null,
    node_x: null,
    node_y: null,
    prereq_ids: [],
    source: "app",
    created_by: "app",
    created_at: at,
    updated_at: at,
  });
  const milestones: Milestone[] = [
    node(milestoneBase, null, "基礎を固める", "done", 100, 1, addDays(today, -2)),
    node(milestoneWords, milestoneBase, "単語帳を一周", "open", 40, 2, addDays(today, 14)),
    node(crypto.randomUUID(), milestoneWords, "1章", "done", 100, 3, null),
    node(crypto.randomUUID(), milestoneWords, "2章", "open", 0, 4, null),
    node(milestoneGrammar, milestoneBase, "文法の型", "open", 0, 5, addDays(today, 21)),
    node(milestoneExam, null, "模試を受ける", "open", 0, 6, addDays(today, 7)),
    node(milestoneFinal, milestoneExam, "本番", "open", 0, 7, addDays(today, 70)),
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
      content: "単語と長文を毎日やる。聞き取りも少し入れる。",
      target_minutes: 60,
      target_cadence: "day",
      daily_minutes: 60,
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
      content: "ベンチプレスを中心に、上半身を鍛える。",
      target_minutes: 90,
      target_cadence: "week",
      daily_minutes: 30,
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
      content: "昼に食べたものを残す。",
      target_minutes: null,
      target_cadence: "day",
      daily_minutes: null,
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
    if (ago === 1) logs.push(log(habitStudy, null, day, "作業時間", 20, "分", "聞き取り", crypto.randomUUID(), at));
    if (ago === 2) logs.push(log(habitStudy, null, day, "振り返り", null, null, "聞き取りがまだ遅い", group, at));
  }
  logs.push(log(null, projectId, addDays(today, -3), "英語", 20, "分", "模試の復習", crypto.randomUUID(), at));
  logs.push(log(null, projectId, addDays(today, -2), "作業時間", 90, "分", "単語と文法", crypto.randomUUID(), at));
  logs.push(log(null, projectId, addDays(today, -4), "振り返り", null, null, "単語は進んだ。リスニングを増やす。", null, at));
  let liftDay = addDays(today, -1);
  for (let i = 0; i < 10 && !isScheduled([1, 3, 5], liftDay); i += 1) liftDay = addDays(liftDay, -1);
  const liftGroup = crypto.randomUUID();
  logs.push(log(habitLift, null, liftDay, "ベンチプレス", 10, "回", "セット1", liftGroup, at));
  logs.push(log(habitLift, null, liftDay, "ベンチプレス", 40, "kg", "セット1", liftGroup, at));
  logs.push(log(habitLift, null, liftDay, "ベンチプレス", 8, "回", "セット2", liftGroup, at));
  logs.push(log(habitLift, null, liftDay, "ベンチプレス", 40, "kg", "セット2", liftGroup, at));
  logs.push(log(habitLift, null, liftDay, "作業時間", 45, "分", "上半身", crypto.randomUUID(), at));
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
