import type { BlockStatus, Category, Settings } from "./types";

const CATEGORY_IDS: Category[] = [
  "prep",
  "class",
  "club",
  "travel",
  "meal",
  "bath",
  "laundry",
  "english",
  "moodle",
  "todo",
  "wish",
  "free",
  "buffer",
];
const DAY_MINUTES = 24 * 60;

function isCategory(value: string): value is Category {
  return (CATEGORY_IDS as string[]).includes(value);
}

function timeToMinutes(value: string): number {
  const [hours, minutes] = value.split(":").map(Number);
  return (hours ?? 0) * 60 + (minutes ?? 0);
}

function minutesToTime(total: number): string {
  const clamped = Math.max(0, Math.min(DAY_MINUTES, total));
  if (clamped === DAY_MINUTES) return "24:00";
  const hours = Math.floor(clamped / 60);
  const minutes = clamped % 60;
  return `${String(hours).padStart(2, "0")}:${String(minutes).padStart(2, "0")}`;
}

export const LAST_BLOCK_CATEGORY_KEY = "lifemanager.lastBlockCategory";

export const BLOCK_DURATION_MINUTES: Record<Category, number> = {
  prep: 40,
  class: 90,
  club: 120,
  travel: 20,
  meal: 40,
  bath: 30,
  laundry: 30,
  english: 60,
  moodle: 70,
  todo: 40,
  wish: 40,
  free: 40,
  buffer: 20,
};

export const BLOCK_PRESETS: { id: string; title: string; category: Category; minutes: number }[] = [
  { id: "english-60", title: "英語", category: "english", minutes: 60 },
  { id: "buffer-20", title: "余白", category: "buffer", minutes: 20 },
  { id: "class-90", title: "授業", category: "class", minutes: 90 },
  { id: "meal-40", title: "食事", category: "meal", minutes: 40 },
  { id: "travel-20", title: "移動", category: "travel", minutes: 20 },
  { id: "prep-40", title: "準備", category: "prep", minutes: 40 },
];

export type HomeSummaryQuery = {
  habits: string;
  logs: string;
  projects: string;
  milestones: string;
};

/** S-3: 予定ホームに必要な列だけ。全件の life_logs は取らない。 */
export const HOME_SUMMARY_QUERY: HomeSummaryQuery = {
  habits: "id,title,status,weekdays",
  logs: "habit_id,logged_on",
  projects: "id,title,status",
  milestones: "id,project_id,title,status,due_date",
};

export function nextToggleStatus(status: BlockStatus): BlockStatus {
  return status === "done" ? "planned" : "done";
}

export function defaultViewIdForPreset(preset: string | null | undefined): string | null {
  if (preset === "study") return "study";
  if (preset === "workout") return "workout";
  return null;
}

export function viewIdForHabitForm(opts: {
  creating: boolean;
  preset: string;
  existingViewId: string | null;
  selectedViewId: string | null;
  userPickedView: boolean;
}): string | null {
  if (!opts.creating) return opts.selectedViewId ?? opts.existingViewId;
  if (opts.userPickedView) return opts.selectedViewId;
  return defaultViewIdForPreset(opts.preset);
}

export function defaultBlockMinutes(category: string, settings?: Pick<Settings, "prep_minutes" | "english_minutes_per_day" | "meal_minutes" | "bath_minutes"> | null): number {
  if (category === "prep" && settings?.prep_minutes) return settings.prep_minutes;
  if (category === "english" && settings?.english_minutes_per_day) return settings.english_minutes_per_day;
  if (category === "meal" && settings?.meal_minutes) return settings.meal_minutes;
  if (category === "bath" && settings?.bath_minutes) return settings.bath_minutes;
  if (isCategory(category)) return BLOCK_DURATION_MINUTES[category];
  return 40;
}

export function endTimeForDuration(start: string, minutes: number): string {
  const startMin = timeToMinutes(start);
  const end = Math.min(DAY_MINUTES, Math.max(startMin + 10, startMin + minutes));
  return minutesToTime(end);
}

export function readLastBlockCategory(storage?: Pick<Storage, "getItem"> | null): Category {
  try {
    const raw = storage?.getItem(LAST_BLOCK_CATEGORY_KEY) ?? "";
    if (isCategory(raw)) return raw;
  } catch {
    /* 保存が読めなくても初期値で続ける */
  }
  return "class";
}

export function writeLastBlockCategory(category: string, storage?: Pick<Storage, "setItem"> | null): void {
  if (!isCategory(category) || !storage) return;
  try {
    storage.setItem(LAST_BLOCK_CATEGORY_KEY, category);
  } catch {
    /* 保存できなくても作成は続ける */
  }
}

export function durationQuickAdds(dailyMinutes: number | null | undefined): number[] {
  const values = [15, 30];
  if (dailyMinutes != null && dailyMinutes > 0 && !values.includes(dailyMinutes)) values.push(dailyMinutes);
  return values;
}

export function checkInMinutesOffer(opts: {
  dailyMinutes: number | null | undefined;
  alreadyLoggedMinutes: number;
}): number | null {
  const daily = opts.dailyMinutes;
  if (daily == null || daily <= 0) return null;
  if (opts.alreadyLoggedMinutes > 0) return null;
  return daily;
}

export function splitDuration(total: number): { hours: number; minutes: number } {
  const safe = Math.max(0, Math.round(total));
  return { hours: Math.floor(safe / 60), minutes: safe % 60 };
}

export function addDurationMinutes(hours: number, minutes: number, extra: number): { hours: number; minutes: number } {
  const current = Math.max(0, Math.round(hours) || 0) * 60 + Math.max(0, Math.round(minutes) || 0);
  return splitDuration(Math.min(24 * 60, current + Math.max(0, Math.round(extra) || 0)));
}

export type UndoLogPreview = {
  tool: string;
  action: "insert" | "update" | "delete";
  table_name: string;
  title: string;
};

export function undoActionLabel(action: UndoLogPreview["action"]): string {
  if (action === "insert") return "追加";
  if (action === "delete") return "削除";
  return "更新";
}

export function undoPreviewLine(entry: UndoLogPreview | null): string {
  if (!entry) return "戻せる変更はまだありません。";
  const title = entry.title.trim();
  return `直前の変更: ${entry.tool} の${undoActionLabel(entry.action)}${title ? `（${title}）` : ""}`;
}

export function undoPreviewNote(count: number): string {
  if (count <= 0) return "戻せる AI の変更はまだありません。";
  if (count === 1) return "戻すのは、この1件だけです。";
  return `変更の記録が ${count} 件あります。戻すのは最新の1件だけです。`;
}

export function titleFromLogRow(row: { before?: unknown; after?: unknown; action?: unknown }): string {
  const source = row.action === "insert" ? row.after : row.before;
  if (!source || typeof source !== "object" || Array.isArray(source)) return "";
  const record = source as Record<string, unknown>;
  const title = record.title ?? record.metric_name ?? record.term ?? record.question ?? record.body;
  return typeof title === "string" ? title.replace(/\s+/g, " ").trim().slice(0, 80) : "";
}

export type BannerInput = {
  demo: boolean;
  online: boolean;
  loadError: string | null;
  saveError: string | null;
  live: boolean;
  connected: boolean;
  signedIn: boolean;
};

export function syncBannerMessages(input: BannerInput): { text: string; error: boolean }[] {
  const parts: { text: string; error: boolean }[] = [];
  if (input.demo) {
    parts.push({ text: "デモです。この端末の中だけに保存されます。", error: false });
  }
  if (!input.online) {
    parts.push({
      text: input.demo
        ? "オフラインです。デモの記録はこの端末に残ります。"
        : "オフラインです。保存と同期にはネットが必要です。つながったら、もう一度開いてください。",
      error: false,
    });
  } else if (input.loadError) {
    parts.push({ text: input.loadError, error: true });
  } else if (input.live && input.signedIn && !input.connected) {
    parts.push({ text: "同期が止まっています。「読み直す」を押してください。", error: true });
  }
  if (input.saveError) parts.push({ text: input.saveError, error: true });
  return parts;
}

export function passwordResetSentNotice(): string {
  return "パスワード再設定のメールを送りました。届いたリンクを開いて、新しいパスワードを入れてください。";
}

export function passwordUpdatedNotice(): string {
  return "パスワードを更新しました。新しいパスワードで使えます。";
}

export function isRecoveryRedirect(href: string): boolean {
  try {
    const url = new URL(href);
    const hash = new URLSearchParams(url.hash.replace(/^#/, ""));
    const query = url.searchParams;
    return hash.get("type") === "recovery" || query.get("type") === "recovery";
  } catch {
    return /(?:\?|&|#|&)type=recovery(?:&|$)/.test(href);
  }
}

export function remainingHabitsLabel(count: number): string {
  return `今日まだの習慣 ${count} 件`;
}
