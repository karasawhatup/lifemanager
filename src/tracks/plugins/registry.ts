import { studyPlugin } from "./study";
import { workoutPlugin } from "./workout";
import type { RecordPlugin } from "./resolve";

/**
 * プラグインの登録はここだけ。
 * 新しい画面は、この配列に1行足す。本体の画面は触らない。
 */
export const recordPlugins: readonly RecordPlugin[] = [studyPlugin, workoutPlugin];

export { acceptedViewId, availablePlugins, defaultViewIdForPreset, parseTags, resolvePlugin } from "./resolve";
export type { PluginTarget, RecordPlugin } from "./resolve";
