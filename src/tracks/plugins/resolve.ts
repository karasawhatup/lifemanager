import type { EntryDraft } from "../../../supabase/functions/_shared/mcp/tracks-logic";

/** プラグインが記録を足すとき、本体と同じ行の形だけを返す。 */
export type PluginEntries = { entries: EntryDraft[] } | { error: string };

export type PluginTarget = {
  kind: "habit" | "project";
  preset: string | null;
  tags: string[];
  viewId: string | null;
};

export type PluginRead = (id: string) => string;

/**
 * 画面用のプラグイン。表は足さない。読み書きは本体の記録 API だけ。
 * 入力とまとめは HTML の文字列で返す。本体がそれを載せる。
 */
export type RecordPlugin = {
  id: string;
  name: string;
  appliesTo: (target: PluginTarget) => boolean;
  createState: () => unknown;
  renderInput: (state: unknown) => string;
  onAction?: (action: string, dataset: Record<string, string | undefined>, state: unknown, read: PluginRead) => unknown | null;
  toEntries: (state: unknown, read: PluginRead) => PluginEntries;
  summarize?: (rows: { metric_name: string; value: number | null; unit: string | null; memo: string | null }[]) => string[] | null;
};

/** 選んだ表示が無い、登録されていない、対象外なら null。null はふつうの記録。 */
export function resolvePlugin(plugins: readonly RecordPlugin[], target: PluginTarget): RecordPlugin | null {
  if (!target.viewId) return null;
  const found = plugins.find((plugin) => plugin.id === target.viewId);
  if (!found || !found.appliesTo(target)) return null;
  return found;
}

export function availablePlugins(plugins: readonly RecordPlugin[], target: PluginTarget): RecordPlugin[] {
  return plugins.filter((plugin) => plugin.appliesTo(target));
}

export function acceptedViewId(plugins: readonly RecordPlugin[], target: PluginTarget, viewId: string): string | null {
  if (!viewId) return null;
  return availablePlugins(plugins, target).some((plugin) => plugin.id === viewId) ? viewId : null;
}

/** 新規作成時、学習は study、筋トレは workout。編集中の明示選択は呼び出し側が残す。 */
export function defaultViewIdForPreset(preset: string | null | undefined): string | null {
  if (preset === "study") return "study";
  if (preset === "workout") return "workout";
  return null;
}

export function parseTags(value: string): string[] {
  const tags: string[] = [];
  for (const part of value.split(/[,、]/)) {
    const tag = part.trim();
    if (!tag || tag.length > 20 || tags.includes(tag)) continue;
    tags.push(tag);
    if (tags.length >= 16) break;
  }
  return tags;
}

export function sameTag(tags: string[], name: string): boolean {
  return tags.some((tag) => tag === name);
}
