import type { SupabaseClient } from "@supabase/supabase-js";
import { emptyHomeSummary, homeSummary, type HabitLike, type HomeSummary, type LogLike, type MilestoneLike, type ProjectLike } from "../../supabase/functions/_shared/mcp/tracks-logic";
import { HOME_SUMMARY_QUERY } from "../priority-s";
import { loadDemoTracks } from "./demo";
import { isMissingTable } from "./remote";
import { todayTokyo } from "../time";

export type { HomeSummary };

function asHabit(row: Record<string, unknown>): HabitLike {
  const weekdays = Array.isArray(row.weekdays) ? row.weekdays.map((day) => Number(day)).filter((day) => Number.isInteger(day)) : [];
  return {
    id: String(row.id ?? ""),
    title: String(row.title ?? ""),
    status: String(row.status ?? "active"),
    weekdays,
    project_id: null,
  };
}

function asLog(row: Record<string, unknown>): LogLike {
  return {
    logged_on: String(row.logged_on ?? "").slice(0, 10),
    habit_id: row.habit_id == null ? null : String(row.habit_id),
    project_id: null,
    metric_name: "",
    value: null,
    unit: null,
  };
}

function asProject(row: Record<string, unknown>): ProjectLike {
  return {
    id: String(row.id ?? ""),
    title: String(row.title ?? ""),
    status: String(row.status ?? "active"),
    target_metric: null,
    target_unit: null,
    target_value: null,
  };
}

function asMilestone(row: Record<string, unknown>): MilestoneLike {
  return {
    id: String(row.id ?? `${row.project_id ?? ""}:${row.title ?? ""}`),
    project_id: String(row.project_id ?? ""),
    parent_id: null,
    title: String(row.title ?? ""),
    status: String(row.status ?? "open"),
    progress: 0,
    due_date: row.due_date == null ? null : String(row.due_date).slice(0, 10),
  };
}

/** 予定ホームの習慣・節目サマリ専用。習慣画面の全記録は取らない。 */
export async function loadHomeSummary(client: SupabaseClient | null, mode: "demo" | "live"): Promise<HomeSummary> {
  const today = todayTokyo();
  if (mode === "demo") {
    const bundle = loadDemoTracks();
    return homeSummary(bundle.projects, bundle.milestones, bundle.habits, bundle.logs, today);
  }
  if (!client) return emptyHomeSummary();
  const [habits, logs, projects, milestones] = await Promise.all([
    client.from("habit_tasks").select(HOME_SUMMARY_QUERY.habits).limit(200),
    client.from("life_logs").select(HOME_SUMMARY_QUERY.logs).eq("logged_on", today).not("habit_id", "is", null).limit(500),
    client.from("long_projects").select(HOME_SUMMARY_QUERY.projects).limit(200),
    client.from("project_milestones").select(HOME_SUMMARY_QUERY.milestones).eq("status", "open").not("due_date", "is", null).limit(500),
  ]);
  const error = habits.error || logs.error || projects.error || milestones.error;
  if (error) {
    const raw = error.message ?? "";
    return { ...emptyHomeSummary(), missing: isMissingTable(raw) };
  }
  return homeSummary(
    ((projects.data ?? []) as unknown as Record<string, unknown>[]).map(asProject),
    ((milestones.data ?? []) as unknown as Record<string, unknown>[]).map(asMilestone),
    ((habits.data ?? []) as unknown as Record<string, unknown>[]).map(asHabit),
    ((logs.data ?? []) as unknown as Record<string, unknown>[]).map(asLog),
    today,
  );
}
