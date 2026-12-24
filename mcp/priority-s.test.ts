import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import {
  BLOCK_PRESETS,
  HOME_SUMMARY_QUERY,
  checkInMinutesOffer,
  defaultBlockMinutes,
  defaultViewIdForPreset,
  durationQuickAdds,
  endTimeForDuration,
  isRecoveryRedirect,
  nextToggleStatus,
  passwordResetSentNotice,
  readLastBlockCategory,
  remainingHabitsLabel,
  addDurationMinutes,
  splitDuration,
  syncBannerMessages,
  titleFromLogRow,
  undoPreviewLine,
  undoPreviewNote,
  viewIdForHabitForm,
  writeLastBlockCategory,
} from "../src/priority-s.ts";
import { defaultViewIdForPreset as resolveDefaultView } from "../src/tracks/plugins/resolve.ts";
import { homeSummary } from "../supabase/functions/_shared/mcp/tracks-logic.ts";

test("S-1 toggles a block between done and planned", () => {
  assert.equal(nextToggleStatus("planned"), "done");
  assert.equal(nextToggleStatus("done"), "planned");
  assert.equal(nextToggleStatus("skipped"), "done");
  const ui = readFileSync("src/ui.ts", "utf8");
  assert.match(ui, /data-action="toggle-block"/);
  assert.match(ui, /keepSheet/);
  assert.match(ui, /captureBlockDraft/);
  assert.doesNotMatch(ui, /予定をタップでチェック/);
});

test("S-2 and S-7 offer one-tap check-in and duration shortcuts", () => {
  assert.deepEqual(durationQuickAdds(null), [15, 30]);
  assert.deepEqual(durationQuickAdds(60), [15, 30, 60]);
  assert.deepEqual(durationQuickAdds(30), [15, 30]);
  assert.equal(checkInMinutesOffer({ dailyMinutes: 60, alreadyLoggedMinutes: 0 }), 60);
  assert.equal(checkInMinutesOffer({ dailyMinutes: 60, alreadyLoggedMinutes: 20 }), null);
  assert.equal(checkInMinutesOffer({ dailyMinutes: null, alreadyLoggedMinutes: 0 }), null);
  assert.deepEqual(splitDuration(60), { hours: 1, minutes: 0 });
  assert.deepEqual(addDurationMinutes(0, 15, 30), { hours: 0, minutes: 45 });
  assert.deepEqual(addDurationMinutes(0, 45, 30), { hours: 1, minutes: 15 });
  const habits = readFileSync("src/habits/ui.ts", "utf8");
  assert.match(habits, /今日できた/);
  assert.match(habits, /data-action="check-in"/);
  assert.match(habits, /quick-duration/);
  assert.match(habits, /log-daily/);
});

test("S-3 home summary uses remaining habits and the nearest milestone", () => {
  const today = "2026-12-24";
  const summary = homeSummary(
    [{ id: "p1", title: "TOEIC 800", status: "active", target_metric: null, target_unit: null, target_value: null }],
    [{ id: "m1", project_id: "p1", parent_id: null, title: "模試を受ける", status: "open", progress: 0, due_date: "2026-12-31" }],
    [{ id: "h1", title: "英語", status: "active", weekdays: [0, 1, 2, 3, 4, 5, 6], project_id: "p1" }],
    [],
    today,
  );
  assert.equal(summary.unchecked.length, 1);
  assert.equal(summary.nearest?.itemTitle, "模試を受ける");
  assert.equal(remainingHabitsLabel(summary.unchecked.length), "今日まだの習慣 1 件");
  assert.equal(HOME_SUMMARY_QUERY.logs.includes("logged_on"), true);
  assert.equal(HOME_SUMMARY_QUERY.habits.includes("weekdays"), true);
  assert.doesNotMatch(HOME_SUMMARY_QUERY.logs, /\*/);
  const ui = readFileSync("src/ui.ts", "utf8");
  const home = readFileSync("src/tracks/home.ts", "utf8");
  const api = readFileSync("src/api.ts", "utf8");
  assert.match(ui, /homeSummaryHtml/);
  assert.match(ui, /\.\/habits\/#\/h\//);
  assert.match(ui, /\.\/projects\/#\/p\//);
  assert.match(home, /HOME_SUMMARY_QUERY/);
  assert.match(home, /logged_on/);
  assert.match(api, /refreshHomeTracks/);
  assert.doesNotMatch(home, /limit\(4000\)/);
});

test("S-4 signed-out schedule screens use the shared login gate", () => {
  const ui = readFileSync("src/ui.ts", "utf8");
  assert.match(ui, /function signedOut/);
  assert.match(ui, /function loginGate/);
  assert.match(ui, /signedOut\(\) \? loginGate\(\)/);
  assert.match(ui, /パスワードを忘れた/);
});

test("S-5 banners cover offline, paused sync, and save failures", () => {
  const offline = syncBannerMessages({
    demo: false,
    online: false,
    loadError: null,
    saveError: null,
    live: true,
    connected: true,
    signedIn: true,
  });
  assert.equal(offline.some((item) => item.text.includes("オフライン")), true);
  const paused = syncBannerMessages({
    demo: false,
    online: true,
    loadError: null,
    saveError: "保存できませんでした。少し待ってからもう一度試してください",
    live: true,
    connected: false,
    signedIn: true,
  });
  assert.equal(paused.some((item) => item.text.includes("同期が止まっています")), true);
  assert.equal(paused.some((item) => item.error && item.text.includes("保存できませんでした")), true);
  assert.match(readFileSync("src/ui.ts", "utf8"), /function banners/);
  assert.match(readFileSync("src/tracks/kit.ts", "utf8"), /tracksBanners/);
});

test("S-6 defaults study and workout plugins only when creating", () => {
  assert.equal(defaultViewIdForPreset("study"), "study");
  assert.equal(defaultViewIdForPreset("workout"), "workout");
  assert.equal(defaultViewIdForPreset("meal"), null);
  assert.equal(resolveDefaultView("study"), "study");
  assert.equal(
    viewIdForHabitForm({ creating: true, preset: "study", existingViewId: null, selectedViewId: null, userPickedView: false }),
    "study",
  );
  assert.equal(
    viewIdForHabitForm({ creating: false, preset: "study", existingViewId: "workout", selectedViewId: "workout", userPickedView: true }),
    "workout",
  );
  assert.equal(
    viewIdForHabitForm({ creating: true, preset: "workout", existingViewId: null, selectedViewId: "", userPickedView: true }),
    "",
  );
  assert.match(readFileSync("src/habits/ui.ts", "utf8"), /defaultViewIdForPreset/);
});

test("S-8 previews only the latest undo row", () => {
  assert.equal(undoPreviewLine(null), "戻せる変更はまだありません。");
  assert.equal(
    undoPreviewLine({ tool: "create_schedule_block", action: "insert", table_name: "schedule_blocks", title: "英語" }),
    "直前の変更: create_schedule_block の追加（英語）",
  );
  assert.equal(undoPreviewNote(0), "戻せる AI の変更はまだありません。");
  assert.equal(undoPreviewNote(1), "戻すのは、この1件だけです。");
  assert.match(undoPreviewNote(3), /最新の1件だけ/);
  assert.equal(titleFromLogRow({ action: "insert", after: { title: "英語" } }), "英語");
  assert.match(readFileSync("src/ui.ts", "utf8"), /mcpUndoPreview/);
  assert.match(readFileSync("src/api.ts", "utf8"), /mcp_change_log/);
});

test("S-9 remembers category defaults and quick presets", () => {
  assert.equal(defaultBlockMinutes("english"), 60);
  assert.equal(defaultBlockMinutes("buffer"), 20);
  assert.equal(defaultBlockMinutes("english", { prep_minutes: 40, english_minutes_per_day: 50, meal_minutes: 40, bath_minutes: 30 }), 50);
  assert.equal(endTimeForDuration("13:10", 60), "14:10");
  assert.equal(BLOCK_PRESETS.some((preset) => preset.title === "英語" && preset.minutes === 60), true);
  assert.equal(BLOCK_PRESETS.some((preset) => preset.title === "余白" && preset.minutes === 20), true);
  const store = new Map<string, string>();
  const storage = {
    getItem: (key: string) => store.get(key) ?? null,
    setItem: (key: string, value: string) => {
      store.set(key, value);
    },
  };
  assert.equal(readLastBlockCategory(storage), "class");
  writeLastBlockCategory("english", storage);
  assert.equal(readLastBlockCategory(storage), "english");
  const ui = readFileSync("src/ui.ts", "utf8");
  assert.match(ui, /block-preset/);
  assert.match(ui, /readLastBlockCategory/);
});

test("S-10 password reset is on every login screen", () => {
  assert.match(passwordResetSentNotice(), /パスワード再設定のメール/);
  assert.equal(isRecoveryRedirect("https://example.test/habits/#access_token=abc&type=recovery"), true);
  assert.equal(isRecoveryRedirect("https://example.test/?type=recovery"), true);
  assert.equal(isRecoveryRedirect("https://example.test/"), false);
  for (const file of ["src/ui.ts", "src/tracks/kit.ts", "src/english/ui.ts"]) {
    const text = readFileSync(file, "utf8");
    assert.match(text, /パスワードを忘れた/);
    assert.match(text, /data-form="reset"|data-form="recover"/);
  }
  assert.match(readFileSync("src/api.ts", "utf8"), /resetPasswordForEmail/);
  assert.match(readFileSync("src/tracks/session.ts", "utf8"), /resetPasswordForEmail/);
  assert.match(readFileSync("src/english/api.ts", "utf8"), /resetPasswordForEmail/);
});
