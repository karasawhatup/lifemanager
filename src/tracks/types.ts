import type { Preset, TargetCadence } from "../../supabase/functions/_shared/mcp/tracks-logic";

export type { Preset, TargetCadence };

export type ProjectStatus = "active" | "paused" | "done";
export type HabitStatus = "active" | "paused";
export type MilestoneKind = "milestone" | "subtask";
export type MilestoneStatus = "open" | "done";
export type TrackSource = "app" | "bot";

export type LongProject = {
  id: string;
  title: string;
  goal: string;
  start_date: string | null;
  end_date: string | null;
  status: ProjectStatus;
  target_metric: string | null;
  target_unit: string | null;
  target_value: number | null;
  tags: string[];
  view_id: string | null;
  notes: string | null;
  source: TrackSource;
  created_by: string | null;
  created_at: string;
  updated_at: string;
};

export type Milestone = {
  id: string;
  project_id: string;
  parent_id: string | null;
  title: string;
  kind: MilestoneKind;
  due_date: string | null;
  status: MilestoneStatus;
  progress: number;
  sort_order: number;
  notes: string | null;
  node_x: number | null;
  node_y: number | null;
  prereq_ids: string[];
  source: TrackSource;
  created_by: string | null;
  created_at: string;
  updated_at: string;
};

export type HabitTask = {
  id: string;
  title: string;
  preset: Preset;
  weekdays: number[];
  project_id: string | null;
  tags: string[];
  view_id: string | null;
  notes: string | null;
  content: string;
  target_minutes: number | null;
  target_cadence: TargetCadence;
  daily_minutes: number | null;
  status: HabitStatus;
  source: TrackSource;
  created_by: string | null;
  created_at: string;
  updated_at: string;
};

export type LifeLog = {
  id: string;
  logged_on: string;
  project_id: string | null;
  habit_id: string | null;
  metric_name: string;
  value: number | null;
  unit: string | null;
  memo: string | null;
  group_key: string | null;
  source: TrackSource;
  created_by: string | null;
  created_at: string;
  updated_at: string;
};

export type TrackBundle = {
  projects: LongProject[];
  milestones: Milestone[];
  habits: HabitTask[];
  logs: LifeLog[];
};

export type ProjectInput = {
  title: string;
  goal: string;
  start_date: string | null;
  end_date: string | null;
  status: ProjectStatus;
  target_metric: string | null;
  target_unit: string | null;
  target_value: number | null;
  tags: string[];
  view_id: string | null;
  notes: string | null;
};

export type MilestoneInput = {
  project_id: string;
  parent_id: string | null;
  title: string;
  kind: MilestoneKind;
  due_date: string | null;
  status: MilestoneStatus;
  progress: number;
  notes: string | null;
  prereq_ids?: string[];
  node_x?: number | null;
  node_y?: number | null;
};

export type HabitInput = {
  title: string;
  preset: Preset;
  weekdays: number[];
  project_id: string | null;
  tags: string[];
  view_id: string | null;
  notes: string | null;
  content: string;
  target_minutes: number | null;
  target_cadence: TargetCadence;
  daily_minutes: number | null;
  status: HabitStatus;
};

export type LogInput = {
  logged_on: string;
  project_id: string | null;
  habit_id: string | null;
  metric_name: string;
  value: number | null;
  unit: string | null;
  memo: string | null;
  group_key: string | null;
};
