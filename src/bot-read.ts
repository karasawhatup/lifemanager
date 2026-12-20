import type { BotReadItem, Settings } from "./types";

export const BOT_READ_ITEM_LIMIT = 40;

export type BuiltinKey =
  | "buffer_minutes_per_day"
  | "prep_minutes"
  | "english_minutes_per_day"
  | "meal_minutes"
  | "bath_minutes"
  | "laundry_interval_days"
  | "day_length_hours";

export type BuiltinBotItem = {
  key: BuiltinKey;
  title: string;
  unit: string;
  min: number;
  max: number;
  step: number;
  sort_order: number;
};

export const BUILTIN_BOT_ITEMS: BuiltinBotItem[] = [
  { key: "buffer_minutes_per_day", title: "1日の余白", unit: "分", min: 0, max: 1440, step: 10, sort_order: 10 },
  { key: "prep_minutes", title: "登校前の準備", unit: "分", min: 0, max: 600, step: 10, sort_order: 20 },
  { key: "english_minutes_per_day", title: "英語", unit: "分", min: 0, max: 600, step: 10, sort_order: 30 },
  { key: "meal_minutes", title: "食事", unit: "分", min: 0, max: 300, step: 10, sort_order: 40 },
  { key: "bath_minutes", title: "風呂", unit: "分", min: 0, max: 300, step: 10, sort_order: 50 },
  { key: "laundry_interval_days", title: "洗濯の間隔", unit: "日", min: 1, max: 30, step: 1, sort_order: 60 },
  { key: "day_length_hours", title: "起床から予定を組む時間", unit: "時間", min: 8, max: 24, step: 1, sort_order: 70 },
];

const BUILTIN_BY_KEY = new Map(BUILTIN_BOT_ITEMS.map((item) => [item.key, item]));

export function isBuiltinKey(value: string | null | undefined): value is BuiltinKey {
  return !!value && BUILTIN_BY_KEY.has(value as BuiltinKey);
}

export function builtinSpec(key: string | null | undefined): BuiltinBotItem | null {
  if (!isBuiltinKey(key)) return null;
  return BUILTIN_BY_KEY.get(key) ?? null;
}

export function builtinValue(settings: Settings, key: BuiltinKey): string {
  return String(settings[key]);
}

export function seedBotReadItems(settings: Settings, at = new Date().toISOString()): BotReadItem[] {
  return BUILTIN_BOT_ITEMS.map((spec) => ({
    id: crypto.randomUUID(),
    title: spec.title,
    value: builtinValue(settings, spec.key),
    unit: spec.unit,
    notes: null,
    builtin_key: spec.key,
    sort_order: spec.sort_order,
    source: "app",
    created_by: "app",
    created_at: at,
    updated_at: at,
  }));
}

export function asBotReadItem(row: Record<string, unknown>): BotReadItem {
  const builtin = row.builtin_key == null || row.builtin_key === "" ? null : String(row.builtin_key);
  return {
    id: String(row.id),
    title: String(row.title ?? ""),
    value: String(row.value ?? ""),
    unit: row.unit == null || row.unit === "" ? null : String(row.unit),
    notes: row.notes == null || row.notes === "" ? null : String(row.notes),
    builtin_key: isBuiltinKey(builtin) ? builtin : null,
    sort_order: Number(row.sort_order ?? 100),
    source: row.source === "bot" ? "bot" : "app",
    created_by: row.created_by == null ? null : String(row.created_by),
    created_at: String(row.created_at ?? ""),
    updated_at: String(row.updated_at ?? ""),
  };
}

export type BotReadInput = {
  title: string;
  value: string;
  unit: string | null;
  notes: string | null;
};

export function validateBotReadInput(input: BotReadInput, builtinKey: string | null): string | null {
  const title = input.title.trim();
  const value = input.value.trim();
  const unit = input.unit?.trim() ?? "";
  const notes = input.notes?.trim() ?? "";
  if (!title || title.length > 80) return "名前は1〜80文字にしてください";
  if (!value || value.length > 500) return "内容は1〜500文字にしてください";
  if (unit.length > 20) return "単位は20文字までです";
  if (notes.length > 2000) return "メモは2000文字までです";
  const spec = builtinSpec(builtinKey);
  if (spec) {
    const n = Number(value);
    if (!Number.isInteger(n) || n < spec.min || n > spec.max) {
      return `${spec.title}は${spec.min}から${spec.max}までの整数です`;
    }
  }
  return null;
}

export function settingsPatchFromBuiltin(key: BuiltinKey, value: string): Partial<Settings> {
  return { [key]: Number(value) };
}

export function formatBotReadItem(item: BotReadItem): string {
  const unit = item.unit ? item.unit : "";
  const amount = `${item.value}${unit}`;
  return item.notes ? `${amount} · ${item.notes}` : amount;
}

export function sortBotReadItems(items: BotReadItem[]): BotReadItem[] {
  return [...items].sort((a, b) => a.sort_order - b.sort_order || a.title.localeCompare(b.title, "ja"));
}

export function nextSortOrder(items: BotReadItem[]): number {
  const max = items.reduce((n, item) => Math.max(n, item.sort_order), 0);
  return max + 10;
}

export function missingBotReadTable(raw: string): boolean {
  return /bot_read_items|schema cache|does not exist|PGRST|Could not find/i.test(raw);
}
