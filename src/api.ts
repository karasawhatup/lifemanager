import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { postAccount } from "./account-client";
import { readConfig } from "./config";
import { clearDemo, loadDemo, saveDemo, seedBundle } from "./demo";
import { emptyHomeSummary, homeSummary } from "../supabase/functions/_shared/mcp/tracks-logic";
import { loadDemoTracks, resetDemoTracks, saveDemoTracks } from "./tracks/demo";
import { loadHomeSummary } from "./tracks/home";
import { insertHabit, insertProject } from "./tracks/remote";
import {
  asBotReadItem,
  isBuiltinKey,
  missingBotReadTable,
  nextSortOrder,
  seedBotReadItems,
  settingsPatchFromBuiltin,
  validateBotReadInput,
  BOT_READ_ITEM_LIMIT,
  type BotReadInput,
} from "./bot-read";
import { DEFAULT_SETTINGS } from "./defaults";
import { isCategory } from "./labels";
import { passwordResetSentNotice, passwordUpdatedNotice, titleFromLogRow, undoPreviewLine, undoPreviewNote } from "./priority-s";
import { emit, state } from "./state";
import { normalizeTime, todayTokyo } from "./time";
import type {
  BlockStatus,
  Bundle,
  Category,
  ChangeRequest,
  Result,
  ScheduleBlock,
  McpScope,
  McpToken,
  Settings,
  Todo,
  TodoRank,
  TodoStatus,
  TravelTime,
  WakeSleepLog,
  WakeSleepType,
  Wish,
} from "./types";

const TABLES = [
  "schedule_blocks",
  "todos",
  "wishes",
  "wake_sleep_logs",
  "change_requests",
  "travel_times",
  "settings",
  "bot_read_items",
] as const;

let supabase: SupabaseClient | null = null;
let realtimeChannel: ReturnType<SupabaseClient["channel"]> | null = null;
let authReady = false;
let reloadTimer = 0;

export { readConfig };

function bundleFromState(): Bundle {
  if (!state.settings) throw new Error("settings missing");
  return {
    blocks: state.blocks,
    todos: state.todos,
    wishes: state.wishes,
    logs: state.logs,
    requests: state.requests,
    travels: state.travels,
    settings: state.settings,
    botReadItems: state.botReadItems,
  };
}

function applyBundle(bundle: Bundle): void {
  state.blocks = bundle.blocks;
  state.todos = bundle.todos;
  state.wishes = bundle.wishes;
  state.logs = bundle.logs;
  state.requests = bundle.requests;
  state.travels = bundle.travels;
  state.settings = bundle.settings;
  state.botReadItems = bundle.botReadItems ?? (bundle.settings ? seedBotReadItems(bundle.settings) : []);
  state.botReadNotice = null;
}

function persist(): void {
  if (state.mode === "demo") saveDemo(bundleFromState());
}

function nowIso(): string {
  return new Date().toISOString();
}

function humanError(err: unknown): string {
  const raw =
    err && typeof err === "object" && "message" in err ? String((err as { message: unknown }).message) : "";
  console.error(err);
  if (/todos_minutes/i.test(raw)) return "所要時間は10分単位（10〜600）にしてください";
  if (/settings_|buffer_minutes|prep_minutes|day_length|laundry_interval|bot_read_items_builtin_value/i.test(raw)) {
    return "設定の数字が範囲外です";
  }
  if (/bot_read_items_title/i.test(raw)) return "名前は1〜80文字にしてください";
  if (/bot_read_items_value/i.test(raw)) return "内容は1〜500文字にしてください";
  if (/bot_read_items_unit/i.test(raw)) return "単位は20文字までです";
  if (/bot_read_items_notes/i.test(raw)) return "メモは2000文字までです";
  if (/ten_min|schedule_blocks_order/i.test(raw)) {
    return "時刻は10分単位で、終了は開始より後にしてください";
  }
  if (/travel_times_route|duplicate key/i.test(raw)) {
    return "同じ区間がすでにあります。そちらを編集してください";
  }
  if (/JWT|session/i.test(raw)) return "ログインの期限が切れました。もう一度ログインしてください";
  if (/Failed to fetch|NetworkError|network/i.test(raw)) return "ネットワークに接続できません";
  return "保存できませんでした。少し待ってからもう一度試してください";
}

function authError(raw: string): string {
  if (/invalid login/i.test(raw)) return "メールアドレスまたはパスワードが違います";
  if (/email not confirmed/i.test(raw)) return "確認メールのリンクを開いてから、もう一度ログインしてください";
  if (/already registered|already exists/i.test(raw)) return "そのメールは登録済みです。ログインしてください";
  if (/password should be at least|at least 6/i.test(raw)) return "パスワードは6文字以上にしてください";
  if (/signups not allowed/i.test(raw)) {
    return "新規登録がまだ許可されていません。運営者が Supabase の Authentication でサインアップをオンにする必要があります";
  }
  if (/rate limit/i.test(raw)) return "メールの送信が多すぎます。しばらく待ってからもう一度試してください";
  if (/user not found/i.test(raw)) return "そのメールのユーザーがありません。新規登録するか、メールアドレスを確認してください";
  return "ログインできませんでした。メールアドレスとパスワード、確認メールを確認してください";
}

function guard(): Result {
  if (state.mode === "demo" || state.email) return { ok: true };
  return { ok: false, error: "先にログインしてください" };
}

function client(): SupabaseClient {
  if (!supabase) throw new Error("supabase is not ready");
  return supabase;
}

function asBlock(row: Record<string, unknown>): ScheduleBlock {
  const category = String(row.category);
  return {
    id: String(row.id),
    date: String(row.date),
    start_time: normalizeTime(String(row.start_time)),
    end_time: normalizeTime(String(row.end_time)),
    title: String(row.title),
    category: isCategory(category) ? category : "free",
    status: row.status === "done" || row.status === "skipped" ? row.status : "planned",
    notes: row.notes == null ? null : String(row.notes),
    source: row.source === "bot" ? "bot" : "app",
    created_by: row.created_by == null ? null : String(row.created_by),
    created_at: String(row.created_at ?? ""),
    updated_at: String(row.updated_at ?? ""),
  };
}

function asTodo(row: Record<string, unknown>): Todo {
  const rank = row.rank === "A" || row.rank === "B" || row.rank === "C" ? row.rank : "C";
  return {
    id: String(row.id),
    title: String(row.title),
    rank,
    due_date: row.due_date == null ? null : String(row.due_date),
    estimated_minutes: row.estimated_minutes == null ? null : Number(row.estimated_minutes),
    status: row.status === "done" ? "done" : "open",
    notes: row.notes == null ? null : String(row.notes),
    source: row.source === "bot" ? "bot" : "app",
    created_by: row.created_by == null ? null : String(row.created_by),
    created_at: String(row.created_at ?? ""),
    updated_at: String(row.updated_at ?? ""),
  };
}

function asWish(row: Record<string, unknown>): Wish {
  return {
    id: String(row.id),
    title: String(row.title),
    category: String(row.category ?? "other"),
    notes: row.notes == null ? null : String(row.notes),
    done: Boolean(row.done),
    source: row.source === "bot" ? "bot" : "app",
    created_by: row.created_by == null ? null : String(row.created_by),
    created_at: String(row.created_at ?? ""),
    updated_at: String(row.updated_at ?? ""),
  };
}

function asLog(row: Record<string, unknown>): WakeSleepLog {
  return {
    id: String(row.id),
    type: row.type === "sleep" ? "sleep" : "wake",
    logged_at: String(row.logged_at),
    notes: row.notes == null ? null : String(row.notes),
    source: row.source === "bot" ? "bot" : "app",
    created_by: row.created_by == null ? null : String(row.created_by),
    created_at: String(row.created_at ?? ""),
    updated_at: String(row.updated_at ?? ""),
  };
}

function asRequest(row: Record<string, unknown>): ChangeRequest {
  return {
    id: String(row.id),
    body: String(row.body),
    status: row.status === "handled" ? "handled" : "open",
    bot_response: row.bot_response == null ? null : String(row.bot_response),
    source: row.source === "bot" ? "bot" : "app",
    created_by: row.created_by == null ? null : String(row.created_by),
    created_at: String(row.created_at ?? ""),
    updated_at: String(row.updated_at ?? ""),
  };
}

function asTravel(row: Record<string, unknown>): TravelTime {
  return {
    id: String(row.id),
    from_place: String(row.from_place),
    to_place: String(row.to_place),
    minutes: Number(row.minutes),
    notes: row.notes == null ? null : String(row.notes),
    source: row.source === "bot" ? "bot" : "app",
    created_by: row.created_by == null ? null : String(row.created_by),
    created_at: String(row.created_at ?? ""),
    updated_at: String(row.updated_at ?? ""),
  };
}

function asSettings(row: Record<string, unknown>): Settings {
  return {
    display_name: String(row.display_name ?? "あなた"),
    timezone: String(row.timezone ?? "Asia/Tokyo"),
    buffer_minutes_per_day: Number(row.buffer_minutes_per_day ?? 120),
    prep_minutes: Number(row.prep_minutes ?? 40),
    english_minutes_per_day: Number(row.english_minutes_per_day ?? 60),
    meal_minutes: Number(row.meal_minutes ?? 40),
    bath_minutes: Number(row.bath_minutes ?? 30),
    laundry_interval_days: Number(row.laundry_interval_days ?? 3),
    day_length_hours: Number(row.day_length_hours ?? 16),
    created_by: row.created_by == null ? null : String(row.created_by),
    created_at: String(row.created_at ?? ""),
    updated_at: String(row.updated_at ?? ""),
  };
}

async function loadLive(): Promise<Result> {
  const sb = client();
  const [blocks, todos, wishes, logs, requests, travels, settings, botItems] = await Promise.all([
    sb.from("schedule_blocks").select("*").order("date").order("start_time").limit(5000),
    sb.from("todos").select("*").order("rank").limit(1000),
    sb.from("wishes").select("*").order("created_at", { ascending: false }).limit(1000),
    sb.from("wake_sleep_logs").select("*").order("logged_at", { ascending: false }).limit(1000),
    sb.from("change_requests").select("*").order("created_at", { ascending: false }).limit(500),
    sb.from("travel_times").select("*").order("from_place").limit(500),
    sb.from("settings").select("*").maybeSingle(),
    sb.from("bot_read_items").select("*").order("sort_order").limit(200),
  ]);
  const error = blocks.error || todos.error || wishes.error || logs.error || requests.error || travels.error || settings.error;
  if (error) {
    state.loadError = humanError(error);
    return { ok: false, error: state.loadError };
  }
  state.loadError = null;

  state.blocks = ((blocks.data ?? []) as Record<string, unknown>[]).map(asBlock);
  state.todos = ((todos.data ?? []) as Record<string, unknown>[]).map(asTodo);
  state.wishes = ((wishes.data ?? []) as Record<string, unknown>[]).map(asWish);
  state.logs = ((logs.data ?? []) as Record<string, unknown>[]).map(asLog);
  state.requests = ((requests.data ?? []) as Record<string, unknown>[]).map(asRequest);
  state.travels = ((travels.data ?? []) as Record<string, unknown>[]).map(asTravel);

  if (settings.data) {
    state.settings = asSettings(settings.data as Record<string, unknown>);
    await loadBotReadItems(botItems);
  } else {
    const created = await ensureSettings();
    if (!created.ok) return created;
    const again = await sb.from("bot_read_items").select("*").order("sort_order").limit(200);
    await loadBotReadItems(again);
  }
  await loadMcpTokens();
  await loadMcpUndoPreview();
  state.connected = true;
  await refreshHomeTracks();
  return { ok: true };
}

async function refreshHomeTracks(): Promise<void> {
  try {
    state.homeTracks = await loadHomeSummary(state.mode === "live" ? supabase : null, state.mode);
  } catch (err) {
    console.error(err);
    state.homeTracks = emptyHomeSummary();
  }
}

async function ensureSettings(): Promise<Result> {
  const sb = client();
  const { data: userData, error: userError } = await sb.auth.getUser();
  if (userError || !userData.user) return { ok: false, error: "ログイン情報を確認できません" };
  const at = nowIso();
  const row = {
    owner_id: userData.user.id,
    ...DEFAULT_SETTINGS,
    display_name: "あなた",
    created_by: "app",
  };
  const { data, error } = await sb.from("settings").upsert(row).select("*").single();
  if (error) return { ok: false, error: humanError(error) };
  state.settings = asSettings(data as Record<string, unknown>);
  state.settings.created_at ||= at;
  return { ok: true };
}

function subscribeRealtime(): void {
  if (realtimeChannel) return;
  const sb = client();
  const channel = sb.channel("lifemanager");
  for (const table of TABLES) {
    channel.on("postgres_changes", { event: "*", schema: "public", table }, () => queueReload());
  }
  realtimeChannel = channel;
  channel.subscribe((status) => {
    const connected = status === "SUBSCRIBED";
    if (state.connected === connected) return;
    state.connected = connected;
    if (!state.booting) emit();
  });
}

function queueReload(): void {
  window.clearTimeout(reloadTimer);
  reloadTimer = window.setTimeout(() => {
    const el = document.activeElement;
    const typing = !!el && (el.tagName === "INPUT" || el.tagName === "TEXTAREA" || el.tagName === "SELECT");
    if (typing) {
      queueReload();
      return;
    }
    void reloadSilent();
  }, 280);
}

export async function reloadSilent(): Promise<void> {
  if (state.mode !== "live" || !state.email) return;
  const result = await loadLive();
  if (!result.ok) state.connected = false;
  emit();
}

function redirectTo(): string {
  return new URL("./", window.location.href).href;
}

export async function boot(): Promise<void> {
  try {
    await bootInner();
  } catch (err) {
    console.error(err);
    state.booting = false;
    state.mode = "live";
    state.connected = false;
    state.authNotice = "接続できませんでした。デモに戻すには config.js のURLと鍵を空にして、もう一度開いてください";
    emit();
  }
}

async function bootInner(): Promise<void> {
  const cfg = readConfig();
  if (!cfg.live) {
    applyBundle(loadDemo());
    state.mode = "demo";
    state.connected = true;
    await refreshHomeTracks();
    state.booting = false;
    state.pendingAutoScroll = true;
    emit();
    return;
  }

  state.mode = "live";
  supabase = createClient(cfg.url, cfg.anonKey, {
    auth: {
      persistSession: true,
      autoRefreshToken: true,
      detectSessionInUrl: true,
    },
  });

  supabase.auth.onAuthStateChange((event, session) => {
    if (!authReady) return;
    if (event === "SIGNED_OUT") {
      state.email = null;
      state.blocks = [];
      state.todos = [];
      state.wishes = [];
      state.logs = [];
      state.requests = [];
      state.travels = [];
      state.settings = null;
      state.botReadItems = [];
      state.botReadNotice = null;
      state.editingBotRead = null;
      state.mcpTokens = [];
      state.mcpFreshToken = null;
      state.mcpNotice = null;
      state.mcpUndoPreview = null;
      state.homeTracks = emptyHomeSummary();
      emit();
      return;
    }
    if (event === "PASSWORD_RECOVERY") {
      state.email = session?.user.email ?? state.email;
      state.authMode = "recover";
      state.authNotice = "新しいパスワードを入れてください。";
      emit();
      return;
    }
    if (event === "SIGNED_IN") {
      const email = session?.user.email ?? null;
      if (state.authMode === "recover") {
        state.email = email;
        emit();
        return;
      }
      if (state.email === email && state.settings) return;
      state.email = email;
      void reloadSilent().then(() => subscribeRealtime());
    }
  });

  const { data } = await supabase.auth.getSession();
  authReady = true;
  state.email = data.session?.user.email ?? null;
  if (typeof window !== "undefined" && /type=recovery/.test(`${window.location.hash}${window.location.search}`)) {
    state.authMode = "recover";
    state.authNotice = "新しいパスワードを入れてください。";
  }
  if (data.session && state.authMode !== "recover") {
    const result = await loadLive();
    if (!result.ok) state.authNotice = result.error;
    subscribeRealtime();
  }
  state.booting = false;
  state.pendingAutoScroll = true;
  emit();
}

export async function signInPassword(email: string, password: string): Promise<Result> {
  if (!supabase) return { ok: false, error: "Supabaseが未設定です" };
  const { error } = await supabase.auth.signInWithPassword({ email, password });
  if (error) return { ok: false, error: authError(error.message) };
  state.email = email;
  state.authNotice = null;
  const loaded = await loadLive();
  if (!loaded.ok) return loaded;
  subscribeRealtime();
  return { ok: true };
}

export async function signUpPassword(email: string, password: string): Promise<Result> {
  if (!supabase) return { ok: false, error: "Supabaseが未設定です" };
  if (password.length < 6) return { ok: false, error: "パスワードは6文字以上にしてください" };
  const { data, error } = await supabase.auth.signUp({
    email,
    password,
    options: { emailRedirectTo: redirectTo() },
  });
  if (error) return { ok: false, error: authError(error.message) };
  if (data.user && Array.isArray(data.user.identities) && data.user.identities.length === 0) {
    return { ok: false, error: "そのメールは登録済みです。ログインしてください" };
  }
  if (!data.session) {
    state.email = null;
    state.authNotice = "確認メールを送りました。届いたリンクを開いてから、ログインしてください。";
    return { ok: true };
  }
  state.email = data.session.user.email ?? email;
  state.authNotice = null;
  const loaded = await loadLive();
  if (!loaded.ok) return loaded;
  subscribeRealtime();
  return { ok: true };
}

export async function signInMagic(email: string): Promise<Result> {
  if (!supabase) return { ok: false, error: "Supabaseが未設定です" };
  const { error } = await supabase.auth.signInWithOtp({
    email,
    options: { emailRedirectTo: redirectTo(), shouldCreateUser: false },
  });
  if (error) return { ok: false, error: authError(error.message) };
  return { ok: true };
}

export async function requestPasswordReset(email: string): Promise<Result> {
  if (!supabase) return { ok: false, error: "Supabaseが未設定です" };
  const trimmed = email.trim();
  if (!trimmed) return { ok: false, error: "先にメールアドレスを入れてください" };
  const { error } = await supabase.auth.resetPasswordForEmail(trimmed, { redirectTo: redirectTo() });
  if (error) return { ok: false, error: authError(error.message) };
  state.authNotice = passwordResetSentNotice();
  return { ok: true };
}

export async function updateRecoveredPassword(password: string): Promise<Result> {
  if (!supabase) return { ok: false, error: "Supabaseが未設定です" };
  if (password.length < 6) return { ok: false, error: "パスワードは6文字以上にしてください" };
  const { error } = await supabase.auth.updateUser({ password });
  if (error) return { ok: false, error: authError(error.message) };
  state.authMode = "login";
  state.authNotice = passwordUpdatedNotice();
  const loaded = await loadLive();
  if (!loaded.ok) return loaded;
  subscribeRealtime();
  return { ok: true };
}

export async function undoLastAiChange(): Promise<Result & { summary?: string }> {
  if (!supabase) return { ok: false, error: "Supabaseが未設定です" };
  const cfg = readConfig();
  const result = await postAccount(supabase, cfg.url, cfg.anonKey, { action: "undo" });
  if (!result.ok) return result;
  const summary = typeof result.data.summary === "string" ? result.data.summary : "直前の変更を戻しました";
  await loadLive();
  return { ok: true, summary };
}

async function loadMcpUndoPreview(): Promise<void> {
  if (state.mode !== "live" || !supabase) {
    state.mcpUndoPreview = null;
    return;
  }
  try {
    const { data, error } = await client()
      .from("mcp_change_log")
      .select("tool,table_name,action,before,after,n")
      .is("undone_at", null)
      .order("n", { ascending: false })
      .limit(20);
    if (error) {
      state.mcpUndoPreview = { line: "変更の記録をまだ読めません。", note: undoPreviewNote(0), count: 0 };
      return;
    }
    const rows = (data ?? []) as Record<string, unknown>[];
    const latest = rows[0];
    const rawAction = latest?.action;
    const action = rawAction === "insert" || rawAction === "delete" || rawAction === "update" ? rawAction : null;
    const entry =
      latest && action
        ? {
            tool: typeof latest.tool === "string" ? latest.tool : "mcp",
            action: action as "insert" | "update" | "delete",
            table_name: typeof latest.table_name === "string" ? latest.table_name : "",
            title: titleFromLogRow(latest),
          }
        : null;
    state.mcpUndoPreview = {
      line: undoPreviewLine(entry),
      note: undoPreviewNote(rows.length),
      count: rows.length,
    };
  } catch {
    state.mcpUndoPreview = { line: "変更の記録をまだ読めません。", note: undoPreviewNote(0), count: 0 };
  }
}

export async function signOut(): Promise<void> {
  await supabase?.auth.signOut();
  state.email = null;
  state.authNotice = null;
  state.botReadItems = [];
  state.botReadNotice = null;
  state.editingBotRead = null;
  state.mcpTokens = [];
  state.mcpFreshToken = null;
  state.mcpNotice = null;
  state.mcpUndoPreview = null;
  state.homeTracks = emptyHomeSummary();
}

export function resetDemoData(): void {
  clearDemo();
  applyBundle(seedBundle());
  saveDemo(bundleFromState());
  const fresh = resetDemoTracks();
  state.homeTracks = homeSummary(fresh.projects, fresh.milestones, fresh.habits, fresh.logs, todayTokyo());
}

type BlockInput = {
  date: string;
  start_time: string;
  end_time: string;
  title: string;
  category: Category;
  notes: string | null;
};

export async function createBlock(input: BlockInput): Promise<Result> {
  const gated = guard();
  if (!gated.ok) return gated;
  if (state.mode === "demo") {
    const at = nowIso();
    state.blocks.push({
      id: crypto.randomUUID(),
      ...input,
      status: "planned",
      source: "app",
      created_by: "app",
      created_at: at,
      updated_at: at,
    });
    persist();
    return { ok: true };
  }
  const { data, error } = await client()
    .from("schedule_blocks")
    .insert({ ...input, status: "planned", source: "app", created_by: "app" })
    .select("*")
    .single();
  if (error) return { ok: false, error: humanError(error) };
  state.blocks.push(asBlock(data as Record<string, unknown>));
  return { ok: true };
}

export async function updateBlock(id: string, input: BlockInput): Promise<Result> {
  const gated = guard();
  if (!gated.ok) return gated;
  const current = state.blocks.find((b) => b.id === id);
  if (!current) return { ok: false, error: "予定が見つかりません" };
  if (state.mode === "demo") {
    Object.assign(current, input, { updated_at: nowIso() });
    persist();
    return { ok: true };
  }
  const { data, error } = await client().from("schedule_blocks").update(input).eq("id", id).select("*").single();
  if (error) return { ok: false, error: humanError(error) };
  Object.assign(current, asBlock(data as Record<string, unknown>));
  return { ok: true };
}

export async function setBlockStatus(id: string, status: BlockStatus): Promise<Result> {
  const gated = guard();
  if (!gated.ok) return gated;
  const current = state.blocks.find((b) => b.id === id);
  if (!current) return { ok: false, error: "予定が見つかりません" };
  if (state.mode === "demo") {
    current.status = status;
    current.updated_at = nowIso();
    persist();
    return { ok: true };
  }
  const { data, error } = await client()
    .from("schedule_blocks")
    .update({ status })
    .eq("id", id)
    .select("*")
    .single();
  if (error) return { ok: false, error: humanError(error) };
  Object.assign(current, asBlock(data as Record<string, unknown>));
  return { ok: true };
}

export async function deleteBlock(id: string): Promise<Result> {
  const gated = guard();
  if (!gated.ok) return gated;
  if (state.mode === "demo") {
    state.blocks = state.blocks.filter((b) => b.id !== id);
    persist();
    return { ok: true };
  }
  const { error } = await client().from("schedule_blocks").delete().eq("id", id);
  if (error) return { ok: false, error: humanError(error) };
  state.blocks = state.blocks.filter((b) => b.id !== id);
  return { ok: true };
}

export async function logMark(type: WakeSleepType, loggedAt: string): Promise<Result> {
  const gated = guard();
  if (!gated.ok) return gated;
  if (state.mode === "demo") {
    const at = nowIso();
    state.logs.push({
      id: crypto.randomUUID(),
      type,
      logged_at: loggedAt,
      notes: null,
      source: "app",
      created_by: "app",
      created_at: at,
      updated_at: at,
    });
    persist();
    return { ok: true };
  }
  const { data, error } = await client()
    .from("wake_sleep_logs")
    .insert({ type, logged_at: loggedAt, source: "app", created_by: "app" })
    .select("*")
    .single();
  if (error) return { ok: false, error: humanError(error) };
  state.logs.push(asLog(data as Record<string, unknown>));
  return { ok: true };
}

export async function deleteLog(id: string): Promise<Result> {
  const gated = guard();
  if (!gated.ok) return gated;
  if (state.mode === "demo") {
    state.logs = state.logs.filter((l) => l.id !== id);
    persist();
    return { ok: true };
  }
  const { error } = await client().from("wake_sleep_logs").delete().eq("id", id);
  if (error) return { ok: false, error: humanError(error) };
  state.logs = state.logs.filter((l) => l.id !== id);
  return { ok: true };
}

export async function createRequest(body: string): Promise<Result> {
  const gated = guard();
  if (!gated.ok) return gated;
  if (state.mode === "demo") {
    const at = nowIso();
    state.requests.unshift({
      id: crypto.randomUUID(),
      body,
      status: "open",
      bot_response: null,
      source: "app",
      created_by: "app",
      created_at: at,
      updated_at: at,
    });
    persist();
    return { ok: true };
  }
  const { data, error } = await client()
    .from("change_requests")
    .insert({ body, status: "open", source: "app", created_by: "app" })
    .select("*")
    .single();
  if (error) return { ok: false, error: humanError(error) };
  state.requests.unshift(asRequest(data as Record<string, unknown>));
  return { ok: true };
}

type WishInput = { title: string; category: string; notes: string | null };

export async function saveWish(id: string | null, input: WishInput): Promise<Result> {
  const gated = guard();
  if (!gated.ok) return gated;
  if (state.mode === "demo") {
    const at = nowIso();
    if (id) {
      const current = state.wishes.find((w) => w.id === id);
      if (!current) return { ok: false, error: "見つかりません" };
      Object.assign(current, input, { updated_at: at });
    } else {
      state.wishes.unshift({
        id: crypto.randomUUID(),
        ...input,
        done: false,
        source: "app",
        created_by: "app",
        created_at: at,
        updated_at: at,
      });
    }
    persist();
    return { ok: true };
  }
  if (id) {
    const { data, error } = await client().from("wishes").update(input).eq("id", id).select("*").single();
    if (error) return { ok: false, error: humanError(error) };
    const current = state.wishes.find((w) => w.id === id);
    if (current) Object.assign(current, asWish(data as Record<string, unknown>));
    return { ok: true };
  }
  const { data, error } = await client()
    .from("wishes")
    .insert({ ...input, done: false, source: "app", created_by: "app" })
    .select("*")
    .single();
  if (error) return { ok: false, error: humanError(error) };
  state.wishes.unshift(asWish(data as Record<string, unknown>));
  return { ok: true };
}

export async function convertWish(id: string, kind: "habit" | "project"): Promise<Result> {
  const wish = state.wishes.find((row) => row.id === id && !row.done);
  if (!wish) return { ok: false, error: "そのやりたいことは見つかりません" };
  const title = wish.title.trim().slice(0, 120);
  const notes = wish.notes ? wish.notes.slice(0, 4000) : null;
  const goal = (wish.notes ?? "").slice(0, 2000);
  const at = nowIso();
  if (state.mode === "demo") {
    const bundle = loadDemoTracks();
    if (kind === "habit") {
      bundle.habits.unshift({
        id: crypto.randomUUID(),
        title,
        preset: "custom",
        weekdays: [0, 1, 2, 3, 4, 5, 6],
        project_id: null,
        tags: [],
        view_id: null,
        notes,
        content: (wish.notes ?? "").slice(0, 2000),
        target_minutes: null,
        target_cadence: "day",
        daily_minutes: null,
        status: "active",
        source: "app",
        created_by: "app",
        created_at: at,
        updated_at: at,
      });
    } else {
      bundle.projects.unshift({
        id: crypto.randomUUID(),
        title,
        goal,
        start_date: null,
        end_date: null,
        status: "active",
        target_metric: null,
        target_unit: null,
        target_value: null,
        tags: [],
        view_id: null,
        notes: null,
        source: "app",
        created_by: "app",
        created_at: at,
        updated_at: at,
      });
    }
    saveDemoTracks(bundle);
  } else {
    if (!supabase) return { ok: false, error: "先にログインしてください" };
    const saved =
      kind === "habit"
        ? await insertHabit(supabase, {
            title,
            preset: "custom",
            weekdays: [0, 1, 2, 3, 4, 5, 6],
            project_id: null,
            tags: [],
            view_id: null,
            notes,
            content: (wish.notes ?? "").slice(0, 2000),
            target_minutes: null,
            target_cadence: "day",
            daily_minutes: null,
            status: "active",
          })
        : await insertProject(supabase, {
            title,
            goal,
            start_date: null,
            end_date: null,
            status: "active",
            target_metric: null,
            target_unit: null,
            target_value: null,
            tags: [],
            view_id: null,
            notes: null,
          });
    if (!saved.ok) return { ok: false, error: saved.error };
  }
  const done = await setWishDone(id, true);
  if (!done.ok) return done;
  await refreshHomeTracks();
  return { ok: true };
}

export async function setWishDone(id: string, done: boolean): Promise<Result> {
  const gated = guard();
  if (!gated.ok) return gated;
  const current = state.wishes.find((w) => w.id === id);
  if (!current) return { ok: false, error: "見つかりません" };
  if (state.mode === "demo") {
    current.done = done;
    current.updated_at = nowIso();
    persist();
    return { ok: true };
  }
  const { data, error } = await client().from("wishes").update({ done }).eq("id", id).select("*").single();
  if (error) return { ok: false, error: humanError(error) };
  Object.assign(current, asWish(data as Record<string, unknown>));
  return { ok: true };
}

export async function deleteWish(id: string): Promise<Result> {
  const gated = guard();
  if (!gated.ok) return gated;
  if (state.mode === "demo") {
    state.wishes = state.wishes.filter((w) => w.id !== id);
    persist();
    return { ok: true };
  }
  const { error } = await client().from("wishes").delete().eq("id", id);
  if (error) return { ok: false, error: humanError(error) };
  state.wishes = state.wishes.filter((w) => w.id !== id);
  return { ok: true };
}

type TodoInput = {
  title: string;
  rank: TodoRank;
  due_date: string | null;
  estimated_minutes: number | null;
  notes: string | null;
};

export async function saveTodo(id: string | null, input: TodoInput): Promise<Result> {
  const gated = guard();
  if (!gated.ok) return gated;
  if (state.mode === "demo") {
    const at = nowIso();
    if (id) {
      const current = state.todos.find((t) => t.id === id);
      if (!current) return { ok: false, error: "見つかりません" };
      Object.assign(current, input, { updated_at: at });
    } else {
      state.todos.unshift({
        id: crypto.randomUUID(),
        ...input,
        status: "open",
        source: "app",
        created_by: "app",
        created_at: at,
        updated_at: at,
      });
    }
    persist();
    return { ok: true };
  }
  if (id) {
    const { data, error } = await client().from("todos").update(input).eq("id", id).select("*").single();
    if (error) return { ok: false, error: humanError(error) };
    const current = state.todos.find((t) => t.id === id);
    if (current) Object.assign(current, asTodo(data as Record<string, unknown>));
    return { ok: true };
  }
  const { data, error } = await client()
    .from("todos")
    .insert({ ...input, status: "open", source: "app", created_by: "app" })
    .select("*")
    .single();
  if (error) return { ok: false, error: humanError(error) };
  state.todos.unshift(asTodo(data as Record<string, unknown>));
  return { ok: true };
}

export async function setTodoStatus(id: string, status: TodoStatus): Promise<Result> {
  const gated = guard();
  if (!gated.ok) return gated;
  const current = state.todos.find((t) => t.id === id);
  if (!current) return { ok: false, error: "見つかりません" };
  if (state.mode === "demo") {
    current.status = status;
    current.updated_at = nowIso();
    persist();
    return { ok: true };
  }
  const { data, error } = await client().from("todos").update({ status }).eq("id", id).select("*").single();
  if (error) return { ok: false, error: humanError(error) };
  Object.assign(current, asTodo(data as Record<string, unknown>));
  return { ok: true };
}

export async function deleteTodo(id: string): Promise<Result> {
  const gated = guard();
  if (!gated.ok) return gated;
  if (state.mode === "demo") {
    state.todos = state.todos.filter((t) => t.id !== id);
    persist();
    return { ok: true };
  }
  const { error } = await client().from("todos").delete().eq("id", id);
  if (error) return { ok: false, error: humanError(error) };
  state.todos = state.todos.filter((t) => t.id !== id);
  return { ok: true };
}

type TravelInput = { from_place: string; to_place: string; minutes: number; notes: string | null };

export async function saveTravel(id: string | null, input: TravelInput): Promise<Result> {
  const gated = guard();
  if (!gated.ok) return gated;
  const dup = state.travels.find(
    (t) => t.id !== id && t.from_place === input.from_place && t.to_place === input.to_place,
  );
  if (dup) return { ok: false, error: "同じ区間がすでにあります。そちらを編集してください" };
  if (state.mode === "demo") {
    const at = nowIso();
    if (id) {
      const current = state.travels.find((t) => t.id === id);
      if (!current) return { ok: false, error: "見つかりません" };
      Object.assign(current, input, { updated_at: at });
    } else {
      state.travels.push({
        id: crypto.randomUUID(),
        ...input,
        source: "app",
        created_by: "app",
        created_at: at,
        updated_at: at,
      });
    }
    persist();
    return { ok: true };
  }
  if (id) {
    const { data, error } = await client().from("travel_times").update(input).eq("id", id).select("*").single();
    if (error) return { ok: false, error: humanError(error) };
    const current = state.travels.find((t) => t.id === id);
    if (current) Object.assign(current, asTravel(data as Record<string, unknown>));
    return { ok: true };
  }
  const { data, error } = await client()
    .from("travel_times")
    .insert({ ...input, source: "app", created_by: "app" })
    .select("*")
    .single();
  if (error) return { ok: false, error: humanError(error) };
  state.travels.push(asTravel(data as Record<string, unknown>));
  return { ok: true };
}

export async function deleteTravel(id: string): Promise<Result> {
  const gated = guard();
  if (!gated.ok) return gated;
  if (state.mode === "demo") {
    state.travels = state.travels.filter((t) => t.id !== id);
    persist();
    return { ok: true };
  }
  const { error } = await client().from("travel_times").delete().eq("id", id);
  if (error) return { ok: false, error: humanError(error) };
  state.travels = state.travels.filter((t) => t.id !== id);
  return { ok: true };
}

export async function saveSettings(input: Omit<Settings, "created_at" | "updated_at" | "created_by">): Promise<Result> {
  const gated = guard();
  if (!gated.ok) return gated;
  if (state.mode === "demo") {
    const at = nowIso();
    state.settings = {
      ...input,
      created_by: state.settings?.created_by ?? "app",
      created_at: state.settings?.created_at ?? at,
      updated_at: at,
    };
    syncDemoBuiltinValues();
    persist();
    return { ok: true };
  }
  const sb = client();
  const { data: userData, error: userError } = await sb.auth.getUser();
  if (userError || !userData.user) return { ok: false, error: "ログイン情報を確認できません" };
  const { data, error } = await sb
    .from("settings")
    .upsert({ owner_id: userData.user.id, ...input, created_by: "app" })
    .select("*")
    .single();
  if (error) return { ok: false, error: humanError(error) };
  state.settings = asSettings(data as Record<string, unknown>);
  syncDemoBuiltinValues();
  return { ok: true };
}

function botReadError(err: unknown): string {
  const raw = err && typeof err === "object" && "message" in err ? String((err as { message: unknown }).message) : "";
  if (missingBotReadTable(raw)) {
    return "BOTが読む項目の表がまだありません。supabase/bot_read_items.sql を一度実行してください";
  }
  return humanError(err);
}

function syncDemoBuiltinValues(): void {
  if (!state.settings) return;
  const settings = state.settings;
  state.botReadItems = state.botReadItems.map((item) => {
    if (!isBuiltinKey(item.builtin_key)) return item;
    return { ...item, value: String(settings[item.builtin_key]) };
  });
}

async function loadBotReadItems(result: { data: unknown; error: { message: string } | null }): Promise<void> {
  if (result.error) {
    const raw = result.error.message ?? "";
    state.botReadItems = state.settings ? seedBotReadItems(state.settings) : [];
    state.botReadNotice = missingBotReadTable(raw)
      ? "項目の追加と削除は、supabase/bot_read_items.sql を一度実行すると使えます。いまはこれまでの数字だけ変えられます。"
      : botReadError(result.error);
    return;
  }
  state.botReadItems = ((result.data ?? []) as Record<string, unknown>[]).map(asBotReadItem);
  state.botReadNotice = null;
}

export async function restoreBuiltinBotReadItems(): Promise<Result> {
  const gated = guard();
  if (!gated.ok) return gated;
  if (!state.settings) return { ok: false, error: "設定がありません" };
  const missing = seedBotReadItems(state.settings).filter(
    (item) => !state.botReadItems.some((row) => row.builtin_key === item.builtin_key),
  );
  if (missing.length === 0) return { ok: true };
  if (state.botReadItems.length + missing.length > BOT_READ_ITEM_LIMIT) {
    return { ok: false, error: `項目は${BOT_READ_ITEM_LIMIT}件までです` };
  }
  if (state.mode === "demo") {
    state.botReadItems = [...state.botReadItems, ...missing];
    persist();
    return { ok: true };
  }
  const sb = client();
  const { data: userData, error: userError } = await sb.auth.getUser();
  if (userError || !userData.user) return { ok: false, error: "ログイン情報を確認できません" };
  const { data, error } = await sb
    .from("bot_read_items")
    .insert(
      missing.map((item) => ({
        owner_id: userData.user.id,
        title: item.title,
        value: item.value,
        unit: item.unit,
        notes: item.notes,
        builtin_key: item.builtin_key,
        sort_order: item.sort_order,
        source: "app",
        created_by: "app",
      })),
    )
    .select("*");
  if (error) return { ok: false, error: botReadError(error) };
  state.botReadItems = [...state.botReadItems, ...((data ?? []) as Record<string, unknown>[]).map(asBotReadItem)];
  return { ok: true };
}

export async function saveBotReadItem(id: string | null, input: BotReadInput): Promise<Result> {
  const gated = guard();
  if (!gated.ok) return gated;
  const current = id ? state.botReadItems.find((item) => item.id === id) : null;
  if (id && !current) return { ok: false, error: "その項目は見つかりません" };
  const builtinKey = current?.builtin_key ?? null;
  const problem = validateBotReadInput(input, builtinKey);
  if (problem) return { ok: false, error: problem };
  if (!id && state.botReadItems.length >= BOT_READ_ITEM_LIMIT) {
    return { ok: false, error: `項目は${BOT_READ_ITEM_LIMIT}件までです` };
  }
  const title = input.title.trim();
  const value = input.value.trim();
  const unit = input.unit?.trim() ? input.unit.trim() : null;
  const notes = input.notes?.trim() ? input.notes.trim() : null;
  if (state.mode === "demo") {
    const at = nowIso();
    if (current) {
      Object.assign(current, { title, value, unit, notes, updated_at: at });
    } else {
      state.botReadItems.push({
        id: crypto.randomUUID(),
        title,
        value,
        unit,
        notes,
        builtin_key: null,
        sort_order: nextSortOrder(state.botReadItems),
        source: "app",
        created_by: "app",
        created_at: at,
        updated_at: at,
      });
    }
    if (isBuiltinKey(builtinKey) && state.settings) {
      state.settings = { ...state.settings, ...settingsPatchFromBuiltin(builtinKey, value), updated_at: at };
    }
    persist();
    return { ok: true };
  }
  if (state.botReadNotice && missingBotReadTable(state.botReadNotice)) {
    return { ok: false, error: "BOTが読む項目の表がまだありません。supabase/bot_read_items.sql を一度実行してください" };
  }
  const sb = client();
  if (current) {
    const { data, error } = await sb
      .from("bot_read_items")
      .update({ title, value, unit, notes, source: "app", created_by: "app" })
      .eq("id", current.id)
      .select("*")
      .single();
    if (error) return { ok: false, error: botReadError(error) };
    const saved = asBotReadItem(data as Record<string, unknown>);
    state.botReadItems = state.botReadItems.map((item) => (item.id === saved.id ? saved : item));
  } else {
    const { data: userData, error: userError } = await sb.auth.getUser();
    if (userError || !userData.user) return { ok: false, error: "ログイン情報を確認できません" };
    const { data, error } = await sb
      .from("bot_read_items")
      .insert({
        owner_id: userData.user.id,
        title,
        value,
        unit,
        notes,
        builtin_key: null,
        sort_order: nextSortOrder(state.botReadItems),
        source: "app",
        created_by: "app",
      })
      .select("*")
      .single();
    if (error) return { ok: false, error: botReadError(error) };
    state.botReadItems.push(asBotReadItem(data as Record<string, unknown>));
  }
  if (isBuiltinKey(builtinKey) && state.settings) {
    const patched = await saveSettings({
      display_name: state.settings.display_name,
      timezone: "Asia/Tokyo",
      buffer_minutes_per_day: state.settings.buffer_minutes_per_day,
      prep_minutes: state.settings.prep_minutes,
      english_minutes_per_day: state.settings.english_minutes_per_day,
      meal_minutes: state.settings.meal_minutes,
      bath_minutes: state.settings.bath_minutes,
      laundry_interval_days: state.settings.laundry_interval_days,
      day_length_hours: state.settings.day_length_hours,
      ...settingsPatchFromBuiltin(builtinKey, value),
    });
    if (!patched.ok) return patched;
  }
  return { ok: true };
}

export async function deleteBotReadItem(id: string): Promise<Result> {
  const gated = guard();
  if (!gated.ok) return gated;
  if (state.mode === "demo") {
    state.botReadItems = state.botReadItems.filter((item) => item.id !== id);
    persist();
    return { ok: true };
  }
  const { error } = await client().from("bot_read_items").delete().eq("id", id);
  if (error) return { ok: false, error: botReadError(error) };
  state.botReadItems = state.botReadItems.filter((item) => item.id !== id);
  return { ok: true };
}

const MCP_TOKEN_COLUMNS = "id, label, token_prefix, scope, issued_via, revoked_at, last_used_at, created_at";

function mcpTokenError(err: unknown): string {
  const raw = err && typeof err === "object" && "message" in err ? String((err as { message: unknown }).message) : "";
  console.error(err);
  if (/schema cache|does not exist|mcp_access_tokens|PGRST|Could not find/i.test(raw)) {
    return "AI接続の表がまだありません。supabase/mcp_tokens.sql を一度実行してください";
  }
  if (/mcp_access_tokens_label/i.test(raw)) return "名前は1〜80文字にしてください";
  if (/JWT|session/i.test(raw)) return "ログインの期限が切れました。もう一度ログインしてください";
  return "トークンを保存できませんでした。少し待ってからもう一度試してください";
}

function asMcpToken(row: Record<string, unknown>): McpToken {
  return {
    id: String(row.id),
    label: String(row.label ?? ""),
    token_prefix: String(row.token_prefix ?? ""),
    scope: row.scope === "write" ? "write" : "read",
    issued_via: row.issued_via === "oauth" ? "oauth" : "app",
    revoked_at: row.revoked_at == null ? null : String(row.revoked_at),
    last_used_at: row.last_used_at == null ? null : String(row.last_used_at),
    created_at: String(row.created_at ?? ""),
  };
}

async function sha256Hex(value: string): Promise<string> {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return [...new Uint8Array(buf)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

function base64Url(bytes: Uint8Array): string {
  let bin = "";
  for (const byte of bytes) bin += String.fromCharCode(byte);
  return btoa(bin).replaceAll("+", "-").replaceAll("/", "_").replaceAll("=", "");
}

function newAccessToken(): string {
  for (;;) {
    const bytes = new Uint8Array(32);
    crypto.getRandomValues(bytes);
    const token = `lm_${base64Url(bytes)}`;
    if (!token.startsWith("lmrt_") && !token.startsWith("lmoc_") && !token.startsWith("lmc_")) return token;
  }
}

async function loadMcpTokens(): Promise<void> {
  try {
    const { data, error } = await client()
      .from("mcp_access_tokens")
      .select(MCP_TOKEN_COLUMNS)
      .order("created_at", { ascending: false })
      .limit(40);
    if (error) {
      state.mcpNotice = mcpTokenError(error);
      state.mcpTokens = [];
      return;
    }
    state.mcpNotice = null;
    state.mcpTokens = ((data ?? []) as Record<string, unknown>[]).map(asMcpToken);
  } catch (err) {
    state.mcpNotice = mcpTokenError(err);
    state.mcpTokens = [];
  }
}

export async function createMcpToken(label: string, scope: McpScope): Promise<Result> {
  const gated = guard();
  if (!gated.ok) return gated;
  if (state.mode !== "live") return { ok: false, error: "デモモードではトークンを作れません。ログインしてください" };
  const name = label.trim();
  if (name.length < 1 || name.length > 80) return { ok: false, error: "名前は1〜80文字にしてください" };
  if (scope !== "read" && scope !== "write") return { ok: false, error: "権限を選び直してください" };
  const active = state.mcpTokens.filter((token) => !token.revoked_at).length;
  if (active >= 20) return { ok: false, error: "トークンは20個までです。古いものを取り消してください" };
  const { data: userData, error: userError } = await client().auth.getUser();
  if (userError || !userData.user) return { ok: false, error: "ログイン情報を確認できません" };
  const token = newAccessToken();
  const { data, error } = await client()
    .from("mcp_access_tokens")
    .insert({
      owner_id: userData.user.id,
      label: name,
      token_prefix: token.slice(0, 12),
      token_hash: await sha256Hex(token),
      scope,
    })
    .select(MCP_TOKEN_COLUMNS)
    .single();
  if (error) return { ok: false, error: mcpTokenError(error) };
  const saved = asMcpToken(data as Record<string, unknown>);
  state.mcpTokens = [saved, ...state.mcpTokens.filter((item) => item.id !== saved.id)];
  state.mcpFreshToken = token;
  state.mcpNotice = null;
  return { ok: true };
}

export function dismissMcpToken(): void {
  state.mcpFreshToken = null;
}

export async function revokeMcpToken(id: string): Promise<Result> {
  const gated = guard();
  if (!gated.ok) return gated;
  if (state.mode !== "live") return { ok: false, error: "デモモードでは取り消せません" };
  const { data, error } = await client()
    .from("mcp_access_tokens")
    .update({ revoked_at: nowIso() })
    .eq("id", id)
    .is("revoked_at", null)
    .select(MCP_TOKEN_COLUMNS)
    .maybeSingle();
  if (error) return { ok: false, error: mcpTokenError(error) };
  if (!data) return { ok: false, error: "そのトークンはすでに取り消されています" };
  const saved = asMcpToken(data as Record<string, unknown>);
  state.mcpTokens = state.mcpTokens.map((token) => (token.id === saved.id ? saved : token));
  return { ok: true };
}
