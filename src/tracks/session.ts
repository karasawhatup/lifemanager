import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { readConfig } from "../config";
import { wouldCycle } from "../../supabase/functions/_shared/mcp/tracks-logic";
import { checkHabit, checkLog, checkMilestone, checkProject } from "./check";
import { loadDemoTracks, saveDemoTracks } from "./demo";
import {
  fetchBundle,
  insertHabit,
  insertLogs,
  insertMilestone,
  insertProject,
  patchHabit,
  patchMilestone,
  patchProject,
  removeHabit,
  removeLogs,
  removeMilestone,
  removeMilestones,
  removeProject,
} from "./remote";
import type { HabitInput, HabitTask, LifeLog, LogInput, LongProject, Milestone, MilestoneInput, ProjectInput, TrackBundle } from "./types";

type Listener = () => void;
const listeners = new Set<Listener>();

export const tracks = {
  booting: true,
  mode: "demo" as "demo" | "live",
  email: null as string | null,
  schemaMissing: false,
  habitExtrasMissing: false,
  habitDailyMissing: false,
  loadError: null as string | null,
  saveError: null as string | null,
  connected: true,
  authNotice: null as string | null,
  authMode: "login" as "login" | "signup" | "reset" | "recover",
  authEmail: "",
  projects: [] as LongProject[],
  milestones: [] as Milestone[],
  habits: [] as HabitTask[],
  logs: [] as LifeLog[],
};

let supabase: SupabaseClient | null = null;
let authReady = false;

export function subscribeTracks(fn: Listener): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

export function emitTracks(): void {
  for (const fn of listeners) fn();
}

function bundle(): TrackBundle {
  return {
    projects: tracks.projects,
    milestones: tracks.milestones,
    habits: tracks.habits,
    logs: tracks.logs,
  };
}

function apply(next: TrackBundle): void {
  tracks.projects = next.projects;
  tracks.milestones = next.milestones;
  tracks.habits = next.habits;
  tracks.logs = next.logs;
  if (tracks.mode === "demo") saveDemoTracks(bundle());
}

function now(): string {
  return new Date().toISOString();
}

function authError(raw: string): string {
  if (/invalid login/i.test(raw)) return "メールアドレスまたはパスワードが違います";
  if (/email not confirmed/i.test(raw)) return "確認メールのリンクを開いてから、もう一度ログインしてください";
  if (/already registered|already exists/i.test(raw)) return "そのメールは登録済みです。ログインしてください";
  if (/password should be at least|at least 6/i.test(raw)) return "パスワードは6文字以上にしてください";
  if (/signups not allowed/i.test(raw)) return "新規登録がまだ許可されていません";
  if (/rate limit/i.test(raw)) return "メールの送信が多すぎます。しばらく待ってからもう一度試してください";
  return "ログインできませんでした。メールアドレスとパスワード、確認メールを確認してください";
}

function redirectTo(): string {
  return new URL("./", window.location.href).href;
}

async function loadLive(): Promise<void> {
  if (!supabase) return;
  const loaded = await fetchBundle(supabase);
  if (!loaded.ok) {
    tracks.schemaMissing = loaded.missing;
    tracks.loadError = loaded.error;
    tracks.connected = false;
    apply({ projects: [], milestones: [], habits: [], logs: [] });
    return;
  }
  tracks.schemaMissing = false;
  tracks.habitExtrasMissing = Boolean(loaded.extrasMissing);
  tracks.habitDailyMissing = Boolean(loaded.dailyMinutesMissing);
  tracks.loadError = null;
  tracks.connected = true;
  apply(loaded.data);
}

export async function bootTracks(): Promise<void> {
  const cfg = readConfig();
  if (!cfg.live) {
    apply(loadDemoTracks());
    tracks.mode = "demo";
    tracks.connected = true;
    tracks.booting = false;
    emitTracks();
    return;
  }
  tracks.mode = "live";
  supabase = createClient(cfg.url, cfg.anonKey, {
    auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true },
  });
  supabase.auth.onAuthStateChange((event, session) => {
    if (!authReady) return;
    if (event === "SIGNED_OUT") {
      tracks.email = null;
      apply({ projects: [], milestones: [], habits: [], logs: [] });
      emitTracks();
      return;
    }
    if (event === "PASSWORD_RECOVERY") {
      tracks.email = session?.user.email ?? tracks.email;
      tracks.authMode = "recover";
      tracks.authNotice = "新しいパスワードを入れてください。";
      emitTracks();
      return;
    }
    if (event === "SIGNED_IN") {
      if (tracks.authMode === "recover") {
        tracks.email = session?.user.email ?? tracks.email;
        emitTracks();
        return;
      }
      tracks.email = session?.user.email ?? null;
      void loadLive().then(() => emitTracks());
    }
  });
  const { data } = await supabase.auth.getSession();
  authReady = true;
  tracks.email = data.session?.user.email ?? null;
  if (typeof window !== "undefined" && /type=recovery/.test(`${window.location.hash}${window.location.search}`)) {
    tracks.authMode = "recover";
    tracks.authNotice = "新しいパスワードを入れてください。";
  } else if (data.session) {
    await loadLive();
  }
  tracks.booting = false;
  emitTracks();
}

export async function reloadTracks(): Promise<void> {
  if (tracks.mode !== "live" || !tracks.email) return;
  await loadLive();
  emitTracks();
}

export async function signInTracks(email: string, password: string): Promise<string | null> {
  if (!supabase) return "Supabaseが未設定です";
  const { error } = await supabase.auth.signInWithPassword({ email, password });
  if (error) return authError(error.message);
  tracks.email = email;
  tracks.authNotice = null;
  await loadLive();
  return null;
}

export async function signUpTracks(email: string, password: string): Promise<string | null> {
  if (!supabase) return "Supabaseが未設定です";
  if (password.length < 6) return "パスワードは6文字以上にしてください";
  const { data, error } = await supabase.auth.signUp({ email, password, options: { emailRedirectTo: redirectTo() } });
  if (error) return authError(error.message);
  if (data.user && Array.isArray(data.user.identities) && data.user.identities.length === 0) {
    return "そのメールは登録済みです。ログインしてください";
  }
  tracks.email = data.session?.user.email ?? null;
  if (!data.session) return "確認メールのリンクを開いてから、ログインしてください";
  await loadLive();
  return null;
}

export async function magicTracks(email: string): Promise<string | null> {
  if (!supabase) return "Supabaseが未設定です";
  const { error } = await supabase.auth.signInWithOtp({ email, options: { emailRedirectTo: redirectTo() } });
  if (error) return authError(error.message);
  return null;
}

export async function resetPasswordTracks(email: string): Promise<string | null> {
  if (!supabase) return "Supabaseが未設定です";
  const trimmed = email.trim();
  if (!trimmed) return "メールアドレスを入れてください";
  const { error } = await supabase.auth.resetPasswordForEmail(trimmed, { redirectTo: redirectTo() });
  if (error) return authError(error.message);
  return null;
}

export async function updatePasswordTracks(password: string): Promise<string | null> {
  if (!supabase) return "Supabaseが未設定です";
  if (password.length < 6) return "パスワードは6文字以上にしてください";
  const { error } = await supabase.auth.updateUser({ password });
  if (error) return authError(error.message);
  tracks.authMode = "login";
  tracks.authNotice = "パスワードを更新しました。新しいパスワードで使えます。";
  await loadLive();
  return null;
}

export function noteTracksSave(error: string | null): void {
  tracks.saveError = error;
}

export async function signOutTracks(): Promise<void> {
  await supabase?.auth.signOut();
  tracks.email = null;
  tracks.authNotice = null;
  apply({ projects: [], milestones: [], habits: [], logs: [] });
}

function client(): SupabaseClient {
  if (!supabase) throw new Error("supabase is not ready");
  return supabase;
}

function loggedIn(): string | null {
  if (tracks.mode === "demo" || tracks.email) return null;
  return "先にログインしてください";
}

export async function saveProject(id: string | null, input: ProjectInput): Promise<string | null> {
  const gate = loggedIn();
  if (gate) return gate;
  let next: ProjectInput;
  try {
    next = checkProject(input);
  } catch (err) {
    return err instanceof Error ? err.message : "入力を確認してください";
  }
  if (id && tracks.projects.some((row) => row.id === id) === false) return "見つかりません";
  if (tracks.mode === "demo") {
    const at = now();
    if (id) {
      tracks.projects = tracks.projects.map((row) => (row.id === id ? { ...row, ...next, updated_at: at } : row));
    } else {
      tracks.projects.unshift({ id: crypto.randomUUID(), ...next, source: "app", created_by: "app", created_at: at, updated_at: at });
    }
    saveDemoTracks(bundle());
    return null;
  }
  const saved = id ? await patchProject(client(), id, next) : await insertProject(client(), next);
  if (!saved.ok) {
    tracks.schemaMissing = saved.missing;
    return saved.error;
  }
  if (id) tracks.projects = tracks.projects.map((row) => (row.id === id ? saved.data : row));
  else tracks.projects.unshift(saved.data);
  return null;
}

export async function deleteProject(id: string): Promise<string | null> {
  const gate = loggedIn();
  if (gate) return gate;
  if (tracks.mode !== "demo") {
    const removed = await removeProject(client(), id);
    if (!removed.ok) return removed.error;
  }
  tracks.projects = tracks.projects.filter((row) => row.id !== id);
  tracks.milestones = tracks.milestones.filter((row) => row.project_id !== id);
  tracks.logs = tracks.logs.filter((row) => row.project_id !== id);
  tracks.habits = tracks.habits.map((row) => (row.project_id === id ? { ...row, project_id: null } : row));
  if (tracks.mode === "demo") saveDemoTracks(bundle());
  return null;
}

export async function saveMilestone(id: string | null, input: MilestoneInput): Promise<string | null> {
  const gate = loggedIn();
  if (gate) return gate;
  let next: MilestoneInput;
  try {
    next = checkMilestone(input);
  } catch (err) {
    return err instanceof Error ? err.message : "入力を確認してください";
  }
  const project = tracks.projects.find((row) => row.id === next.project_id);
  if (!project) return "プロジェクトが見つかりません";
  if (next.parent_id) {
    const parent = tracks.milestones.find((row) => row.id === next.parent_id);
    if (!parent || parent.project_id !== next.project_id) return "親の節目が見つかりません";
    if (id && wouldCycle(tracks.milestones, id, next.parent_id)) return "輪になるつなぎ方はできません";
  }
  for (const pre of next.prereq_ids ?? []) {
    const need = tracks.milestones.find((row) => row.id === pre);
    if (!need || need.project_id !== next.project_id) return "前提の節目が見つかりません";
    if (id && pre === id) return "自分自身は前提にできません";
  }
  if (tracks.mode === "demo") {
    const at = now();
    if (id) tracks.milestones = tracks.milestones.map((row) => (row.id === id ? { ...row, ...next, updated_at: at } : row));
    else {
      const sort = tracks.milestones.filter((row) => row.project_id === next.project_id).length + 1;
      tracks.milestones.push({
        id: crypto.randomUUID(),
        ...next,
        sort_order: sort,
        node_x: next.node_x ?? null,
        node_y: next.node_y ?? null,
        prereq_ids: next.prereq_ids ?? [],
        source: "app",
        created_by: "app",
        created_at: at,
        updated_at: at,
      });
    }
    saveDemoTracks(bundle());
    return null;
  }
  if (id) {
    const saved = await patchMilestone(client(), id, {
      title: next.title,
      due_date: next.due_date,
      status: next.status,
      progress: next.progress,
      notes: next.notes,
      parent_id: next.parent_id,
      kind: next.kind,
      prereq_ids: next.prereq_ids ?? [],
      node_x: next.node_x ?? null,
      node_y: next.node_y ?? null,
    });
    if (!saved.ok) return saved.error;
    tracks.milestones = tracks.milestones.map((row) => (row.id === id ? saved.data : row));
    return null;
  }
  const sort = tracks.milestones.filter((row) => row.project_id === next.project_id).length + 1;
  const saved = await insertMilestone(client(), { ...next, sort_order: sort });
  if (!saved.ok) return saved.error;
  tracks.milestones.push(saved.data);
  return null;
}

export async function deleteMilestone(id: string): Promise<string | null> {
  const gate = loggedIn();
  if (gate) return gate;
  const ids = new Set<string>([id]);
  let grew = true;
  while (grew) {
    grew = false;
    for (const row of tracks.milestones) {
      if (row.parent_id && ids.has(row.parent_id) && !ids.has(row.id)) {
        ids.add(row.id);
        grew = true;
      }
    }
  }
  if (tracks.mode !== "demo") {
    const children = [...ids].filter((item) => item !== id);
    if (children.length) {
      const removedChildren = await removeMilestones(client(), children);
      if (!removedChildren.ok) return removedChildren.error;
    }
    const removed = await removeMilestone(client(), id);
    if (!removed.ok) return removed.error;
  }
  tracks.milestones = tracks.milestones.filter((row) => !ids.has(row.id));
  if (tracks.mode === "demo") saveDemoTracks(bundle());
  return null;
}

export async function saveHabit(id: string | null, input: HabitInput): Promise<string | null> {
  const gate = loggedIn();
  if (gate) return gate;
  let next: HabitInput;
  try {
    next = checkHabit(input);
  } catch (err) {
    return err instanceof Error ? err.message : "入力を確認してください";
  }
  if (next.project_id && !tracks.projects.some((row) => row.id === next.project_id)) return "プロジェクトが見つかりません";
  if (tracks.mode === "demo") {
    const at = now();
    if (id) tracks.habits = tracks.habits.map((row) => (row.id === id ? { ...row, ...next, updated_at: at } : row));
    else tracks.habits.unshift({ id: crypto.randomUUID(), ...next, source: "app", created_by: "app", created_at: at, updated_at: at });
    saveDemoTracks(bundle());
    return null;
  }
  const saved = id ? await patchHabit(client(), id, next) : await insertHabit(client(), next);
  if (!saved.ok) {
    tracks.schemaMissing = saved.missing;
    return saved.error;
  }
  if (id) tracks.habits = tracks.habits.map((row) => (row.id === id ? saved.data : row));
  else tracks.habits.unshift(saved.data);
  return null;
}

export async function deleteHabit(id: string): Promise<string | null> {
  const gate = loggedIn();
  if (gate) return gate;
  const logIds = tracks.logs.filter((row) => row.habit_id === id).map((row) => row.id);
  if (tracks.mode !== "demo") {
    if (logIds.length) {
      const removedLogs = await removeLogs(client(), logIds);
      if (!removedLogs.ok) return removedLogs.error;
    }
    const removed = await removeHabit(client(), id);
    if (!removed.ok) return removed.error;
  }
  tracks.habits = tracks.habits.filter((row) => row.id !== id);
  tracks.logs = tracks.logs.filter((row) => row.habit_id !== id);
  if (tracks.mode === "demo") saveDemoTracks(bundle());
  return null;
}

export async function addLogs(rows: LogInput[]): Promise<string | null> {
  const gate = loggedIn();
  if (gate) return gate;
  if (rows.length < 1) return "記録する内容を入れてください";
  let next: LogInput[];
  try {
    next = rows.map((row) => checkLog(row));
  } catch (err) {
    return err instanceof Error ? err.message : "入力を確認してください";
  }
  if (tracks.mode === "demo") {
    const at = now();
    const created = next.map((row) => ({
      id: crypto.randomUUID(),
      ...row,
      source: "app" as const,
      created_by: "app",
      created_at: at,
      updated_at: at,
    }));
    tracks.logs = [...created, ...tracks.logs];
    saveDemoTracks(bundle());
    return null;
  }
  const saved = await insertLogs(client(), next);
  if (!saved.ok) {
    tracks.schemaMissing = saved.missing;
    return saved.error;
  }
  tracks.logs = [...saved.data, ...tracks.logs];
  return null;
}

export async function deleteLogs(ids: string[]): Promise<string | null> {
  const gate = loggedIn();
  if (gate) return gate;
  if (ids.length < 1) return null;
  if (tracks.mode !== "demo") {
    const removed = await removeLogs(client(), ids);
    if (!removed.ok) return removed.error;
  }
  const drop = new Set(ids);
  tracks.logs = tracks.logs.filter((row) => !drop.has(row.id));
  if (tracks.mode === "demo") saveDemoTracks(bundle());
  return null;
}
