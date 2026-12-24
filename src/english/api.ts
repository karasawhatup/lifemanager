import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { postAccount } from "../account-client";
import { clearEnglishDemo, loadEnglishDemo, saveEnglishDemo, seedEnglish } from "./demo";
import { emit, state } from "./state";
import { readConfig } from "../config";
import { normalizeFeedback } from "./feedback";
import type {
  Actor,
  Assignment,
  AssignmentStatus,
  EnglishBundle,
  Essay,
  EssayStatus,
  Expression,
  PronunciationAttempt,
  PronunciationMode,
  PronunciationSource,
  Question,
  QuestionStatus,
  Resource,
  ResourceKind,
  Result,
  SpeakingFeedback,
  SpeakingLevel,
  SpeakingScenario,
  SpeakingSession,
  TranscriptLine,
  WordScore,
} from "./types";
import { isActor, isPronunciationMode, isSpeakingLevel, isSpeakingScenario } from "./types";

const TABLES = [
  "eng_expressions",
  "eng_resources",
  "eng_questions",
  "eng_essays",
  "eng_assignments",
] as const;

let supabase: SupabaseClient | null = null;
let realtimeChannel: ReturnType<SupabaseClient["channel"]> | null = null;
let authReady = false;
let reloadTimer = 0;

function bundleFromState(): EnglishBundle {
  return {
    expressions: state.expressions,
    resources: state.resources,
    questions: state.questions,
    essays: state.essays,
    assignments: state.assignments,
    speaking: state.speakingSessions,
    pronunciation: state.pronunciationAttempts,
  };
}

function applyBundle(bundle: EnglishBundle): void {
  state.expressions = bundle.expressions;
  state.resources = bundle.resources;
  state.questions = bundle.questions;
  state.essays = bundle.essays;
  state.assignments = bundle.assignments;
  state.speakingSessions = bundle.speaking;
  state.pronunciationAttempts = bundle.pronunciation;
  state.speakingSchema = true;
}

function persist(): void {
  if (state.mode === "demo") saveEnglishDemo(bundleFromState());
}

function nowIso(): string {
  return new Date().toISOString();
}

function humanError(err: unknown): string {
  const raw =
    err && typeof err === "object" && "message" in err ? String((err as { message: unknown }).message) : "";
  console.error(err);
  if (/eng_resources_url/i.test(raw)) return "URLは http:// または https:// で始めてください";
  if (/eng_expressions_term|eng_expressions_meaning/i.test(raw)) return "表現と意味を入力してください";
  if (/eng_expressions_tags/i.test(raw)) return "タグは16個までです";
  if (/eng_questions_question/i.test(raw)) return "質問を入力してください";
  if (/eng_essays_original/i.test(raw)) return "英文を入力してください";
  if (/eng_essays_corrected_pair|eng_questions_answer_pair|eng_assignments_flow/i.test(raw)) {
    return "状態の組み合わせが保存できません。必須の欄が揃っているか確認してください";
  }
  if (/JWT|session/i.test(raw)) return "ログインの期限が切れました。もう一度ログインしてください";
  if (/permission denied|row-level security|42501/i.test(raw)) {
    return "保存する権限がありません。ログインしているか確認してください";
  }
  if (/Failed to fetch|NetworkError|network/i.test(raw)) return "ネットワークに接続できません";
  if (/eng_speaking_topic/i.test(raw)) return "自分で決めるときは、話題を入力してください";
  if (/eng_speaking_max_minutes|eng_speaking_duration/i.test(raw)) return "会話の時間は20分までです";
  if (/eng_pronunciation_reference/i.test(raw)) return "読み上げる文を1〜500文字で入力してください";
  if (/schema cache|does not exist|PGRST205|Could not find the table/i.test(raw)) {
    if (/eng_speaking_sessions|eng_pronunciation_attempts/i.test(raw)) {
      return "会話と発音の表がまだありません。SupabaseのSQL Editorで english_speaking_schema.sql を一度実行してください";
    }
    return "ENGLISHMANAGER の表がまだありません。SupabaseのSQL Editorで english_schema.sql を一度実行してください";
  }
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

function actorOf(value: unknown, fallback: Actor = "app"): Actor {
  const text = String(value ?? "");
  return isActor(text) ? text : fallback;
}

function agentOf(value: unknown): Actor | null {
  if (value == null || value === "") return null;
  const text = String(value);
  if (text === "tutor" || text === "writer" || text === "researcher") return text;
  return null;
}

function tagsOf(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value.map((tag) => String(tag)).filter((tag) => tag.length > 0);
}

function asExpression(row: Record<string, unknown>): Expression {
  return {
    id: String(row.id),
    term: String(row.term ?? ""),
    meaning: String(row.meaning ?? ""),
    example: row.example == null ? null : String(row.example),
    tags: tagsOf(row.tags),
    learned_on: String(row.learned_on ?? ""),
    created_by: actorOf(row.created_by),
    created_at: String(row.created_at ?? ""),
    updated_at: String(row.updated_at ?? ""),
  };
}

function asResource(row: Record<string, unknown>): Resource {
  const kind = row.kind === "article" || row.kind === "video" || row.kind === "other" ? row.kind : "other";
  return {
    id: String(row.id),
    url: String(row.url ?? ""),
    title: String(row.title ?? ""),
    kind,
    note: row.note == null ? null : String(row.note),
    recorded_on: String(row.recorded_on ?? ""),
    added_by: actorOf(row.added_by),
    created_by: actorOf(row.created_by),
    created_at: String(row.created_at ?? ""),
    updated_at: String(row.updated_at ?? ""),
  };
}

function asQuestion(row: Record<string, unknown>): Question {
  const status: QuestionStatus = row.status === "answered" ? "answered" : "open";
  return {
    id: String(row.id),
    question: String(row.question ?? ""),
    answer: row.answer == null ? null : String(row.answer),
    status,
    created_by: actorOf(row.created_by),
    answered_by: agentOf(row.answered_by),
    created_at: String(row.created_at ?? ""),
    updated_at: String(row.updated_at ?? ""),
  };
}

function asEssay(row: Record<string, unknown>): Essay {
  const status: EssayStatus = row.status === "corrected" ? "corrected" : "pending";
  return {
    id: String(row.id),
    title: String(row.title ?? ""),
    original_text: String(row.original_text ?? ""),
    corrected_text: row.corrected_text == null ? null : String(row.corrected_text),
    explanation: row.explanation == null ? null : String(row.explanation),
    status,
    created_by: actorOf(row.created_by),
    corrected_by: agentOf(row.corrected_by),
    created_at: String(row.created_at ?? ""),
    updated_at: String(row.updated_at ?? ""),
  };
}

function asAssignment(row: Record<string, unknown>): Assignment {
  const status: AssignmentStatus =
    row.status === "submitted" || row.status === "reviewed" ? row.status : "assigned";
  return {
    id: String(row.id),
    title: String(row.title ?? ""),
    instructions: String(row.instructions ?? ""),
    due_on: row.due_on == null ? null : String(row.due_on),
    answer: row.answer == null ? null : String(row.answer),
    feedback: row.feedback == null ? null : String(row.feedback),
    status,
    created_by: actorOf(row.created_by, "tutor"),
    reviewed_by: agentOf(row.reviewed_by),
    submitted_at: row.submitted_at == null ? null : String(row.submitted_at),
    created_at: String(row.created_at ?? ""),
    updated_at: String(row.updated_at ?? ""),
  };
}

async function loadLive(): Promise<Result> {
  const sb = client();
  const [expressions, resources, questions, essays, assignments] = await Promise.all([
    sb.from("eng_expressions").select("*").order("learned_on", { ascending: false }).limit(2000),
    sb.from("eng_resources").select("*").order("recorded_on", { ascending: false }).limit(2000),
    sb.from("eng_questions").select("*").order("created_at", { ascending: false }).limit(1000),
    sb.from("eng_essays").select("*").order("created_at", { ascending: false }).limit(500),
    sb.from("eng_assignments").select("*").order("created_at", { ascending: false }).limit(500),
  ]);
  const error = expressions.error || resources.error || questions.error || essays.error || assignments.error;
  if (error) return { ok: false, error: humanError(error) };
  state.expressions = ((expressions.data ?? []) as Record<string, unknown>[]).map(asExpression);
  state.resources = ((resources.data ?? []) as Record<string, unknown>[]).map(asResource);
  state.questions = ((questions.data ?? []) as Record<string, unknown>[]).map(asQuestion);
  state.essays = ((essays.data ?? []) as Record<string, unknown>[]).map(asEssay);
  state.assignments = ((assignments.data ?? []) as Record<string, unknown>[]).map(asAssignment);

  const [speaking, pronunciation] = await Promise.all([
    sb.from("eng_speaking_sessions").select("*").order("started_at", { ascending: false }).limit(200),
    sb.from("eng_pronunciation_attempts").select("*").order("created_at", { ascending: false }).limit(500),
  ]);
  const extraError = speaking.error || pronunciation.error;
  if (extraError && missingTable(extraError)) {
    state.speakingSchema = false;
    state.speakingSessions = [];
    state.pronunciationAttempts = [];
  } else if (extraError) {
    return { ok: false, error: humanError(extraError) };
  } else {
    state.speakingSchema = true;
    state.speakingSessions = ((speaking.data ?? []) as Record<string, unknown>[]).map(asSpeaking);
    state.pronunciationAttempts = ((pronunciation.data ?? []) as Record<string, unknown>[]).map(asPronunciation);
  }

  state.connected = true;
  state.loadError = null;
  await refreshAccount();
  return { ok: true };
}

function subscribeRealtime(): void {
  if (realtimeChannel) return;
  const sb = client();
  const channel = sb.channel("english-study");
  const tables: string[] = [...TABLES];
  if (state.speakingSchema) tables.push("eng_speaking_sessions", "eng_pronunciation_attempts");
  for (const table of tables) {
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
    const speakingLive =
      state.speakPhase === "connecting" || state.speakPhase === "live" || state.speakPhase === "wrapping";
    if (typing || state.dialog || speakingLive || state.pronPhase === "recording") {
      queueReload();
      return;
    }
    void reloadSilent();
  }, 280);
}

export async function reloadSilent(): Promise<void> {
  if (state.mode !== "live" || !state.email) return;
  const result = await loadLive();
  if (!result.ok) {
    state.connected = false;
    state.loadError = result.error;
  }
  emit();
}

function redirectTo(): string {
  return new URL("./", window.location.href).href;
}

function clearLiveData(): void {
  state.expressions = [];
  state.resources = [];
  state.questions = [];
  state.essays = [];
  state.assignments = [];
  state.speakingSessions = [];
  state.pronunciationAttempts = [];
  state.geminiHasKey = false;
  state.accountIsOwner = false;
  state.accountLoaded = false;
}

function missingTable(error: { message?: string; code?: string } | null): boolean {
  const raw = `${error?.message ?? ""} ${error?.code ?? ""}`;
  return /schema cache|does not exist|PGRST205|Could not find the table/i.test(raw);
}

function asScore(value: unknown): number | null {
  if (value == null || value === "") return null;
  const num = Number(value);
  if (!Number.isFinite(num)) return null;
  return Math.max(0, Math.min(100, num));
}

function asTranscript(value: unknown): TranscriptLine[] {
  if (!Array.isArray(value)) return [];
  const out: TranscriptLine[] = [];
  for (const item of value) {
    if (!item || typeof item !== "object") continue;
    const row = item as Record<string, unknown>;
    const role = row.role === "assistant" ? "assistant" : row.role === "user" ? "user" : null;
    const text = String(row.text ?? "").trim().slice(0, 2000);
    if (!role || !text) continue;
    out.push({ role, text, at: String(row.at ?? "") });
    if (out.length >= 200) break;
  }
  return out;
}

function asWords(value: unknown): WordScore[] {
  if (!Array.isArray(value)) return [];
  const out: WordScore[] = [];
  for (const item of value) {
    if (!item || typeof item !== "object") continue;
    const row = item as Record<string, unknown>;
    const word = String(row.word ?? "").trim().slice(0, 80);
    if (!word) continue;
    const phonemes = Array.isArray(row.phonemes)
      ? row.phonemes
          .map((phoneme) => {
            if (!phoneme || typeof phoneme !== "object") return null;
            const cell = phoneme as Record<string, unknown>;
            const symbol = String(cell.phoneme ?? "").trim().slice(0, 16);
            if (!symbol) return null;
            return { phoneme: symbol, accuracy: asScore(cell.accuracy) };
          })
          .filter((phoneme): phoneme is WordScore["phonemes"][number] => phoneme != null)
          .slice(0, 24)
      : [];
    out.push({
      word,
      accuracy: asScore(row.accuracy),
      error_type: String(row.error_type ?? "None").slice(0, 40),
      phonemes,
    });
    if (out.length >= 80) break;
  }
  return out;
}

function asSpeaking(row: Record<string, unknown>): SpeakingSession {
  const scenarioText = String(row.scenario ?? "");
  const levelText = String(row.level ?? "");
  const scenario: SpeakingScenario = isSpeakingScenario(scenarioText) ? scenarioText : "free_talk";
  const level: SpeakingLevel = isSpeakingLevel(levelText) ? levelText : "b1";
  const minutes = Number(row.max_minutes);
  return {
    id: String(row.id),
    scenario,
    topic: String(row.topic ?? "").slice(0, 200),
    level,
    max_minutes: minutes === 5 || minutes === 10 || minutes === 15 || minutes === 20 ? minutes : 10,
    started_at: String(row.started_at ?? ""),
    ended_at: row.ended_at == null ? null : String(row.ended_at),
    duration_seconds: row.duration_seconds == null ? null : Number(row.duration_seconds),
    transcript: asTranscript(row.transcript),
    feedback: normalizeFeedback(row.feedback),
    model: row.model == null ? null : String(row.model),
    created_by: actorOf(row.created_by),
    created_at: String(row.created_at ?? ""),
    updated_at: String(row.updated_at ?? ""),
  };
}

function asPronunciation(row: Record<string, unknown>): PronunciationAttempt {
  const modeText = String(row.mode ?? "");
  const mode: PronunciationMode = isPronunciationMode(modeText) ? modeText : "read_aloud";
  const source: PronunciationSource = row.source === "conversation" ? "conversation" : "manual";
  return {
    id: String(row.id),
    mode,
    reference_text: row.reference_text == null ? null : String(row.reference_text),
    recognized_text: String(row.recognized_text ?? ""),
    accuracy: asScore(row.accuracy),
    fluency: asScore(row.fluency),
    completeness: asScore(row.completeness),
    prosody: asScore(row.prosody),
    pronunciation: asScore(row.pronunciation),
    words: asWords(row.words),
    focus: row.focus == null ? null : String(row.focus),
    source,
    session_id: row.session_id == null ? null : String(row.session_id),
    recorded_on: String(row.recorded_on ?? ""),
    created_by: actorOf(row.created_by),
    created_at: String(row.created_at ?? ""),
    updated_at: String(row.updated_at ?? ""),
  };
}

export async function boot(): Promise<void> {
  try {
    await bootInner();
  } catch (err) {
    console.error(err);
    state.booting = false;
    state.mode = "live";
    state.connected = false;
    state.loadError = "接続できませんでした。予定のアプリと同じ config.js を確認してください";
    emit();
  }
}

async function bootInner(): Promise<void> {
  const cfg = readConfig();
  if (!cfg.live) {
    applyBundle(loadEnglishDemo());
    state.mode = "demo";
    state.connected = true;
    state.booting = false;
    state.loadError = null;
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
      clearLiveData();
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
      if (state.email === email && state.expressions.length + state.assignments.length > 0) return;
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
    if (!result.ok) state.loadError = result.error;
    subscribeRealtime();
  }
  state.booting = false;
  emit();
}

export async function signInPassword(email: string, password: string): Promise<Result> {
  if (!supabase) return { ok: false, error: "Supabaseが未設定です" };
  const { error } = await supabase.auth.signInWithPassword({ email, password });
  if (error) return { ok: false, error: authError(error.message) };
  state.email = email;
  state.authNotice = null;
  const loaded = await loadLive();
  if (!loaded.ok) {
    state.loadError = loaded.error;
    return loaded;
  }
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
  if (!loaded.ok) {
    state.loadError = loaded.error;
    return loaded;
  }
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
  state.authNotice = "パスワード再設定のメールを送りました。届いたリンクを開いて、新しいパスワードを入れてください。";
  return { ok: true };
}

export async function updateRecoveredPassword(password: string): Promise<Result> {
  if (!supabase) return { ok: false, error: "Supabaseが未設定です" };
  if (password.length < 6) return { ok: false, error: "パスワードは6文字以上にしてください" };
  const { error } = await supabase.auth.updateUser({ password });
  if (error) return { ok: false, error: authError(error.message) };
  state.authMode = "login";
  state.authNotice = "パスワードを更新しました。新しいパスワードで使えます。";
  const loaded = await loadLive();
  if (!loaded.ok) {
    state.loadError = loaded.error;
    return loaded;
  }
  subscribeRealtime();
  return { ok: true };
}

export async function refreshAccount(): Promise<void> {
  if (!supabase || state.mode !== "live" || !state.email) return;
  const cfg = readConfig();
  const result = await postAccount(supabase, cfg.url, cfg.anonKey, { action: "status" });
  if (!result.ok) return;
  state.accountLoaded = true;
  state.geminiHasKey = result.data.has_gemini_key === true;
  state.accountIsOwner = result.data.is_owner === true;
}

export async function saveGeminiKey(key: string): Promise<Result> {
  if (!supabase) return { ok: false, error: "Supabaseが未設定です" };
  const cfg = readConfig();
  const result = await postAccount(supabase, cfg.url, cfg.anonKey, { action: "save_gemini", gemini_api_key: key.trim() });
  if (!result.ok) return result;
  state.geminiHasKey = true;
  return { ok: true };
}

export async function clearGeminiKey(): Promise<Result> {
  if (!supabase) return { ok: false, error: "Supabaseが未設定です" };
  const cfg = readConfig();
  const result = await postAccount(supabase, cfg.url, cfg.anonKey, { action: "clear_gemini" });
  if (!result.ok) return result;
  state.geminiHasKey = false;
  return { ok: true };
}

export async function signOut(): Promise<void> {
  if (realtimeChannel && supabase) {
    await supabase.removeChannel(realtimeChannel);
    realtimeChannel = null;
  }
  await supabase?.auth.signOut();
  state.email = null;
  state.authNotice = null;
  clearLiveData();
}

export function resetEnglishDemo(): void {
  clearEnglishDemo();
  applyBundle(seedEnglish());
  saveEnglishDemo(bundleFromState());
}

export type ExpressionInput = {
  term: string;
  meaning: string;
  example: string | null;
  tags: string[];
  learned_on: string;
};

export async function saveExpression(id: string | null, input: ExpressionInput): Promise<Result> {
  const gated = guard();
  if (!gated.ok) return gated;
  if (state.mode === "demo") {
    const stamp = nowIso();
    if (id) {
      const current = state.expressions.find((row) => row.id === id);
      if (!current) return { ok: false, error: "表現が見つかりません" };
      Object.assign(current, input, { updated_at: stamp });
    } else {
      state.expressions.unshift({
        id: crypto.randomUUID(),
        ...input,
        created_by: "app",
        created_at: stamp,
        updated_at: stamp,
      });
    }
    persist();
    return { ok: true };
  }
  if (id) {
    const { data, error } = await client().from("eng_expressions").update(input).eq("id", id).select("*").single();
    if (error) return { ok: false, error: humanError(error) };
    const current = state.expressions.find((row) => row.id === id);
    if (current) Object.assign(current, asExpression(data as Record<string, unknown>));
    return { ok: true };
  }
  const { data, error } = await client()
    .from("eng_expressions")
    .insert({ ...input, created_by: "app" })
    .select("*")
    .single();
  if (error) return { ok: false, error: humanError(error) };
  state.expressions.unshift(asExpression(data as Record<string, unknown>));
  return { ok: true };
}

export type ResourceInput = {
  url: string;
  title: string;
  kind: ResourceKind;
  note: string | null;
  recorded_on: string;
};

export async function saveResource(id: string | null, input: ResourceInput): Promise<Result> {
  const gated = guard();
  if (!gated.ok) return gated;
  if (state.mode === "demo") {
    const stamp = nowIso();
    if (id) {
      const current = state.resources.find((row) => row.id === id);
      if (!current) return { ok: false, error: "教材が見つかりません" };
      Object.assign(current, input, { updated_at: stamp });
    } else {
      state.resources.unshift({
        id: crypto.randomUUID(),
        ...input,
        added_by: "app",
        created_by: "app",
        created_at: stamp,
        updated_at: stamp,
      });
    }
    persist();
    return { ok: true };
  }
  if (id) {
    const { data, error } = await client().from("eng_resources").update(input).eq("id", id).select("*").single();
    if (error) return { ok: false, error: humanError(error) };
    const current = state.resources.find((row) => row.id === id);
    if (current) Object.assign(current, asResource(data as Record<string, unknown>));
    return { ok: true };
  }
  const { data, error } = await client()
    .from("eng_resources")
    .insert({ ...input, added_by: "app", created_by: "app" })
    .select("*")
    .single();
  if (error) return { ok: false, error: humanError(error) };
  state.resources.unshift(asResource(data as Record<string, unknown>));
  return { ok: true };
}

export async function saveQuestion(id: string | null, question: string): Promise<Result> {
  const gated = guard();
  if (!gated.ok) return gated;
  if (id) {
    const current = state.questions.find((row) => row.id === id);
    if (!current) return { ok: false, error: "質問が見つかりません" };
    if (current.status !== "open") return { ok: false, error: "回答済みの質問は編集できません" };
  }
  if (state.mode === "demo") {
    const stamp = nowIso();
    if (id) {
      const current = state.questions.find((row) => row.id === id);
      if (!current) return { ok: false, error: "質問が見つかりません" };
      current.question = question;
      current.updated_at = stamp;
    } else {
      state.questions.unshift({
        id: crypto.randomUUID(),
        question,
        answer: null,
        status: "open",
        created_by: "app",
        answered_by: null,
        created_at: stamp,
        updated_at: stamp,
      });
    }
    persist();
    return { ok: true };
  }
  if (id) {
    const { data, error } = await client().from("eng_questions").update({ question }).eq("id", id).select("*").single();
    if (error) return { ok: false, error: humanError(error) };
    const current = state.questions.find((row) => row.id === id);
    if (current) Object.assign(current, asQuestion(data as Record<string, unknown>));
    return { ok: true };
  }
  const { data, error } = await client()
    .from("eng_questions")
    .insert({ question, status: "open", created_by: "app" })
    .select("*")
    .single();
  if (error) return { ok: false, error: humanError(error) };
  state.questions.unshift(asQuestion(data as Record<string, unknown>));
  return { ok: true };
}

export type EssayInput = { title: string; original_text: string };

export async function saveEssay(id: string | null, input: EssayInput): Promise<Result> {
  const gated = guard();
  if (!gated.ok) return gated;
  if (id) {
    const current = state.essays.find((row) => row.id === id);
    if (!current) return { ok: false, error: "作文が見つかりません" };
    if (current.status !== "pending") return { ok: false, error: "添削済みの作文は編集できません" };
  }
  if (state.mode === "demo") {
    const stamp = nowIso();
    if (id) {
      const current = state.essays.find((row) => row.id === id);
      if (!current) return { ok: false, error: "作文が見つかりません" };
      Object.assign(current, input, { updated_at: stamp });
    } else {
      state.essays.unshift({
        id: crypto.randomUUID(),
        ...input,
        corrected_text: null,
        explanation: null,
        status: "pending",
        created_by: "app",
        corrected_by: null,
        created_at: stamp,
        updated_at: stamp,
      });
    }
    persist();
    return { ok: true };
  }
  if (id) {
    const { data, error } = await client().from("eng_essays").update(input).eq("id", id).select("*").single();
    if (error) return { ok: false, error: humanError(error) };
    const current = state.essays.find((row) => row.id === id);
    if (current) Object.assign(current, asEssay(data as Record<string, unknown>));
    return { ok: true };
  }
  const { data, error } = await client()
    .from("eng_essays")
    .insert({ ...input, status: "pending", created_by: "app" })
    .select("*")
    .single();
  if (error) return { ok: false, error: humanError(error) };
  state.essays.unshift(asEssay(data as Record<string, unknown>));
  return { ok: true };
}

export async function submitAssignment(id: string, answer: string): Promise<Result> {
  const gated = guard();
  if (!gated.ok) return gated;
  const current = state.assignments.find((row) => row.id === id);
  if (!current) return { ok: false, error: "課題が見つかりません" };
  if (current.status === "reviewed") return { ok: false, error: "レビュー済みの課題は変更できません" };
  const submitted_at = current.submitted_at ?? nowIso();
  const next: Pick<Assignment, "answer" | "status" | "submitted_at"> = {
    answer,
    status: "submitted",
    submitted_at,
  };
  if (state.mode === "demo") {
    Object.assign(current, next, { updated_at: nowIso() });
    persist();
    return { ok: true };
  }
  const { data, error } = await client().from("eng_assignments").update(next).eq("id", id).select("*").single();
  if (error) return { ok: false, error: humanError(error) };
  Object.assign(current, asAssignment(data as Record<string, unknown>));
  return { ok: true };
}

export async function deleteEnglish(
  target: "expression" | "resource" | "question" | "essay" | "assignment" | "speaking" | "pronunciation",
  id: string,
): Promise<Result> {
  const gated = guard();
  if (!gated.ok) return gated;
  const table =
    target === "expression"
      ? "eng_expressions"
      : target === "resource"
        ? "eng_resources"
        : target === "question"
          ? "eng_questions"
          : target === "essay"
            ? "eng_essays"
            : target === "speaking"
              ? "eng_speaking_sessions"
              : target === "pronunciation"
                ? "eng_pronunciation_attempts"
                : "eng_assignments";
  if (state.mode === "demo") {
    if (target === "expression") state.expressions = state.expressions.filter((row) => row.id !== id);
    if (target === "resource") state.resources = state.resources.filter((row) => row.id !== id);
    if (target === "question") state.questions = state.questions.filter((row) => row.id !== id);
    if (target === "essay") state.essays = state.essays.filter((row) => row.id !== id);
    if (target === "assignment") state.assignments = state.assignments.filter((row) => row.id !== id);
    if (target === "speaking") state.speakingSessions = state.speakingSessions.filter((row) => row.id !== id);
    if (target === "pronunciation") state.pronunciationAttempts = state.pronunciationAttempts.filter((row) => row.id !== id);
    persist();
    return { ok: true };
  }
  const { error } = await client().from(table).delete().eq("id", id);
  if (error) return { ok: false, error: humanError(error) };
  if (target === "expression") state.expressions = state.expressions.filter((row) => row.id !== id);
  if (target === "resource") state.resources = state.resources.filter((row) => row.id !== id);
  if (target === "question") state.questions = state.questions.filter((row) => row.id !== id);
  if (target === "essay") state.essays = state.essays.filter((row) => row.id !== id);
  if (target === "assignment") state.assignments = state.assignments.filter((row) => row.id !== id);
  if (target === "speaking") state.speakingSessions = state.speakingSessions.filter((row) => row.id !== id);
  if (target === "pronunciation") state.pronunciationAttempts = state.pronunciationAttempts.filter((row) => row.id !== id);
  return { ok: true };
}

function isUuid(value: string | null): value is string {
  return !!value && /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
}

export type SpeakingInput = {
  scenario: SpeakingScenario;
  topic: string;
  level: SpeakingLevel;
  max_minutes: number;
  started_at: string;
  ended_at: string | null;
  duration_seconds: number | null;
  transcript: TranscriptLine[];
  feedback: SpeakingFeedback | null;
  model: string | null;
};

export async function saveSpeakingSession(input: SpeakingInput): Promise<{ ok: true; id: string } | { ok: false; error: string }> {
  const gated = guard();
  if (!gated.ok) return gated;
  const row = {
    ...input,
    topic: input.topic.slice(0, 200),
    duration_seconds: input.duration_seconds == null ? null : Math.max(0, Math.min(2400, Math.round(input.duration_seconds))),
    transcript: input.transcript.slice(0, 200),
    created_by: "app" as const,
  };
  if (state.mode === "demo") {
    const stamp = nowIso();
    const saved: SpeakingSession = { id: crypto.randomUUID(), ...row, created_at: stamp, updated_at: stamp };
    state.speakingSessions.unshift(saved);
    persist();
    return { ok: true, id: saved.id };
  }
  if (!state.speakingSchema) {
    return { ok: false, error: "会話の表がまだありません。english_speaking_schema.sql を一度実行してください" };
  }
  const { data, error } = await client().from("eng_speaking_sessions").insert(row).select("*").single();
  if (error) return { ok: false, error: humanError(error) };
  const saved = asSpeaking(data as Record<string, unknown>);
  state.speakingSessions.unshift(saved);
  return { ok: true, id: saved.id };
}

export type PronunciationInput = {
  mode: PronunciationMode;
  reference_text: string | null;
  recognized_text: string;
  accuracy: number | null;
  fluency: number | null;
  completeness: number | null;
  prosody: number | null;
  pronunciation: number | null;
  words: WordScore[];
  focus: string | null;
  source: PronunciationSource;
  session_id: string | null;
  recorded_on: string;
};

export async function savePronunciation(input: PronunciationInput): Promise<{ ok: true; id: string } | { ok: false; error: string }> {
  const gated = guard();
  if (!gated.ok) return gated;
  const row = {
    ...input,
    session_id: isUuid(input.session_id) ? input.session_id : null,
    recognized_text: input.recognized_text.slice(0, 2000),
    reference_text: input.reference_text ? input.reference_text.slice(0, 500) : null,
    words: input.words.slice(0, 80),
    created_by: "app" as const,
  };
  if (state.mode === "demo") {
    const stamp = nowIso();
    const saved: PronunciationAttempt = { id: crypto.randomUUID(), ...row, created_at: stamp, updated_at: stamp };
    state.pronunciationAttempts.unshift(saved);
    persist();
    return { ok: true, id: saved.id };
  }
  if (!state.speakingSchema) {
    return { ok: false, error: "発音の表がまだありません。english_speaking_schema.sql を一度実行してください" };
  }
  const { data, error } = await client().from("eng_pronunciation_attempts").insert(row).select("*").single();
  if (error) return { ok: false, error: humanError(error) };
  const saved = asPronunciation(data as Record<string, unknown>);
  state.pronunciationAttempts.unshift(saved);
  return { ok: true, id: saved.id };
}

export async function invokeFunction(
  name: "conversation-reply" | "speech-token",
  body: unknown,
): Promise<{ ok: true; data: Record<string, unknown> } | { ok: false; error: string; status: number }> {
  if (!supabase || state.mode !== "live") return { ok: false, error: "デモモードです", status: 0 };
  const { data } = await supabase.auth.getSession();
  const token = data.session?.access_token;
  if (!token) return { ok: false, error: "先にログインしてください", status: 401 };
  const cfg = readConfig();
  let response: Response;
  try {
    response = await fetch(`${cfg.url.replace(/\/$/, "")}/functions/v1/${name}`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        apikey: cfg.anonKey,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(body ?? {}),
    });
  } catch {
    return { ok: false, error: "ネットワークに接続できません", status: 0 };
  }
  let payload: Record<string, unknown> = {};
  try {
    const parsed: unknown = await response.json();
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) payload = parsed as Record<string, unknown>;
  } catch {
    payload = {};
  }
  if (!response.ok) {
    const message = typeof payload.error === "string" ? payload.error : "";
    if (response.status === 401) return { ok: false, error: "ログインの期限が切れました。もう一度ログインしてください", status: 401 };
    if (response.status === 404) {
      return {
        ok: false,
        error: "スピーキング用の関数がまだデプロイされていません。docs/english.md の手順で GitHub Actions を実行してください。",
        status: 404,
      };
    }
    return { ok: false, error: message || "サーバーに接続できませんでした", status: response.status };
  }
  return { ok: true, data: payload };
}
