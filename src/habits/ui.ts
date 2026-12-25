import { shortMonthDay, todayTokyo, weekdayOf } from "../time";
import {
  PRESET_LABEL,
  PRESETS,
  TIME_METRIC,
  checkInEntry,
  checkedDates,
  describeEntries,
  dueHabits,
  dailyTimeLabel,
  formatDuration,
  groupRecords,
  habitStats,
  isScheduled,
  scheduleLabel,
  timeEntry,
  type Preset,
} from "../../supabase/functions/_shared/mcp/tracks-logic";
import { blankMetricDraft, captureMetricDraft, metricDraftToEntries, renderMetricFields, type MetricDraft } from "../tracks/generic-form";
import {
  acceptedViewId,
  availablePlugins,
  defaultViewIdForPreset,
  parseTags,
  recordPlugins,
  resolvePlugin,
  type PluginTarget,
} from "../tracks/plugins/registry";
import { addDurationMinutes, checkInMinutesOffer, durationQuickAdds, splitDuration, viewIdForHabitForm } from "../priority-s";
import {
  areaField,
  cadenceChips,
  dateField,
  dialogFrame,
  esc,
  handleTracksMenuAction,
  loginView,
  meter,
  numberField,
  rememberScroll,
  restoreScroll,
  selectField,
  selectedCadence,
  selectedDays,
  setTracksMenuOpen,
  shell,
  snack,
  splash,
  textField,
  tracksMenuOpen,
  valueOf,
  weekdayChips,
} from "../tracks/kit";
import {
  addLogs,
  deleteHabit,
  deleteLogs,
  magicTracks,
  noteTracksSave,
  resetPasswordTracks,
  saveHabit,
  signInTracks,
  signOutTracks,
  signUpTracks,
  tracks,
  updatePasswordTracks,
} from "../tracks/session";
import type { HabitStatus, HabitTask, LogInput, TargetCadence } from "../tracks/types";

type Dialog =
  | null
  | { kind: "habit"; id: string | null }
  | { kind: "plugin" }
  | { kind: "metrics" }
  | { kind: "time"; date: string }
  | { kind: "delete-habit" }
  | { kind: "delete-logs"; ids: string[] };

const view: { habitId: string | null; dialog: Dialog; toast: string | null; timeOfferId: string | null } = {
  habitId: null,
  dialog: null,
  toast: null,
  timeOfferId: null,
};

let metricDraft: MetricDraft = blankMetricDraft(todayTokyo());
let pluginState: unknown = null;
let habitViewPicked = false;

export function syncHabitHash(): void {
  const matched = /^#\/h\/([0-9a-f-]{36})$/i.exec(location.hash);
  view.habitId = matched?.[1]?.toLowerCase() ?? null;
}

export function renderHabits(): void {
  const root = document.getElementById("app");
  if (!root) return;
  rememberScroll();
  root.innerHTML = tracks.booting ? splash("習慣") : page();
  restoreScroll();
  document.title = view.habitId ? "習慣の記録" : "習慣";
}

function page(): string {
  if (tracks.mode === "live" && (!tracks.email || tracks.authMode === "recover")) return loginView("習慣", "habits");
  const habit = tracks.habits.find((row) => row.id === view.habitId) ?? null;
  const body = habit ? detail(habit) : list();
  return `${shell(habit ? habit.title : "習慣", body, { app: "habits", detail: Boolean(habit), fabLabel: habit ? null : "習慣を追加" })}${dialog()}${snack(view.toast)}`;
}

function extrasBanner(): string {
  const extras = tracks.habitExtrasMissing
    ? `<p class="banner">内容と目標時間の列がまだありません。Supabase の SQL Editor で habit_schedule.sql を一度実行すると保存できます。曜日と記録はそのまま使えます。</p>`
    : "";
  const daily = tracks.habitDailyMissing
    ? `<p class="banner">1日に掛ける時間の列がまだありません。Supabase の SQL Editor で habit_daily_minutes.sql を一度実行すると保存できます。目標時間と曜日はそのまま使えます。</p>`
    : "";
  return `${extras}${daily}`;
}

function list(): string {
  const today = todayTokyo();
  const { due, unchecked } = dueHabits(tracks.habits, tracks.logs, today);
  const uncheckedIds = new Set(unchecked.map((habit) => habit.id));
  const dueIds = new Set(due.map((habit) => habit.id));
  const active = tracks.habits.filter((habit) => habit.status === "active");
  const paused = tracks.habits.filter((habit) => habit.status === "paused");
  const ordered = [
    ...active.filter((habit) => uncheckedIds.has(habit.id)),
    ...active.filter((habit) => dueIds.has(habit.id) && !uncheckedIds.has(habit.id)),
    ...active.filter((habit) => !dueIds.has(habit.id)),
  ];
  const grouped = groupHabitLogs();
  const cards = ordered.map((habit) => habitCard(habit, today, uncheckedIds.has(habit.id), grouped.get(habit.id) ?? [])).join("");
  const rest = paused.length ? `<p class="kicker">休止中</p>${paused.map((habit) => habitCard(habit, today, false, grouped.get(habit.id) ?? [])).join("")}` : "";
  const empty = ordered.length + paused.length === 0 ? `<p class="empty">くり返すことを置くと、内容、曜日、目標時間、1日に掛ける時間、連続日数がここに残ります。</p>` : "";
  return `${extrasBanner()}
    <p class="supporting">習慣ごとに、内容、日ごとまたは週ごとの時間、1日に掛ける時間、行う曜日を置きます。記録は日付と時間で残り、連続日数と合計時間に入ります。</p>
    ${empty}${cards}${rest}
    ${tracks.mode === "live" ? `<button type="button" class="btn" data-action="sign-out">ログアウト</button>` : ""}`;
}

function groupHabitLogs(): Map<string, typeof tracks.logs> {
  const grouped = new Map<string, typeof tracks.logs>();
  for (const log of tracks.logs) {
    if (!log.habit_id) continue;
    const list = grouped.get(log.habit_id);
    if (list) list.push(log);
    else grouped.set(log.habit_id, [log]);
  }
  return grouped;
}

function todayLoggedMinutes(habit: HabitTask, today: string, logs: typeof tracks.logs = tracks.logs): number {
  return habitStats(habit, logs, today).dateLogs.find((row) => row.date === today)?.minutes ?? 0;
}

function timeOfferHtml(habit: HabitTask, today: string, logs: typeof tracks.logs = tracks.logs): string {
  if (view.timeOfferId !== habit.id) return "";
  const minutes = checkInMinutesOffer({ dailyMinutes: habit.daily_minutes, alreadyLoggedMinutes: todayLoggedMinutes(habit, today, logs) });
  if (minutes == null) return "";
  return `<div class="time-offer">
    <p class="meta">目標の時間バーに入れるなら、${minutes}分も記録できます。</p>
    <button type="button" class="btn filled" data-action="log-daily" data-id="${esc(habit.id)}" data-minutes="${minutes}">${minutes}分を記録する</button>
    <button type="button" class="btn" data-action="dismiss-time-offer">あとで</button>
  </div>`;
}

function habitCard(habit: HabitTask, today: string, unchecked: boolean, logs: typeof tracks.logs): string {
  const stats = habitStats(habit, logs, today);
  const dates = checkedDates(logs, habit.id);
  const project = tracks.projects.find((row) => row.id === habit.project_id);
  const state = habit.status === "paused" ? "休止" : unchecked ? "今日はまだ" : dates.has(today) ? "今日は記録済み" : scheduleLabel(habit.weekdays);
  const canCheck = habit.status === "active" && unchecked;
  return `<article class="habit-card">
    <button type="button" class="link-card" data-action="open" data-id="${esc(habit.id)}">
      <span class="kicker">${esc(PRESET_LABEL[habit.preset])} · ${esc(state)}</span>
      <strong>${esc(habit.title)}</strong>
      ${habit.content ? `<p class="meta">${esc(habit.content)}</p>` : ""}
      <p class="meta">${esc(stats.schedule)} · ${esc(stats.targetLabel)} · ${esc(dailyTimeLabel(habit))} · 連続 ${stats.streak} 日 · ${esc(stats.totalTime.label)}${project ? ` · ${esc(project.title)}` : ""}</p>
    </button>
    ${canCheck ? `<button type="button" class="btn filled habit-check" data-action="check-in" data-id="${esc(habit.id)}">今日できた</button>` : ""}
    ${timeOfferHtml(habit, today, logs)}
  </article>`;
}

function detail(habit: HabitTask): string {
  const today = todayTokyo();
  const habitLogRows = groupHabitLogs().get(habit.id) ?? [];
  const stats = habitStats(habit, habitLogRows, today);
  const dates = checkedDates(habitLogRows, habit.id);
  const project = tracks.projects.find((row) => row.id === habit.project_id);
  const checked = dates.has(today);
  const scheduled = isScheduled(habit.weekdays, today);
  const logs = [...habitLogRows].sort((a, b) => b.logged_on.localeCompare(a.logged_on) || a.created_at.localeCompare(b.created_at));
  const plugin = resolvePlugin(recordPlugins, habitTarget(habit));
  const groups = groupRecords(logs).slice(0, 12);
  const history = groups
    .map((group) => {
      const lines = (plugin?.summarize?.(group.rows) ?? describeEntries(group.rows)).map((line) => `<p class="line">${esc(line)}</p>`).join("");
      return `<article class="card"><p class="kicker">${esc(group.date === today ? "今日" : `${shortMonthDay(group.date)}（${weekdayOf(group.date)}）`)}</p>${lines}
        <button type="button" class="btn error" data-action="ask-delete-logs" data-ids="${esc(group.rows.map((row) => row.id).join(","))}">この記録を消す</button></article>`;
    })
    .join("");
  const dateLogs = stats.dateLogs
    .slice(0, 21)
    .map((row) => {
      const ids = logs.filter((log) => log.logged_on === row.date).map((log) => log.id);
      return `<div class="day-log">
        <div>
          <p class="kicker">${esc(row.date === today ? "今日" : `${shortMonthDay(row.date)}（${weekdayOf(row.date)}）`)}</p>
          <strong>${esc(row.label)}</strong>
        </div>
        <div class="actions">
          <button type="button" class="btn" data-action="open-time" data-date="${esc(row.date)}">時間を足す</button>
          ${ids.length ? `<button type="button" class="btn error" data-action="ask-delete-logs" data-ids="${esc(ids.join(","))}">消す</button>` : ""}
        </div>
      </div>`;
    })
    .join("");
  const recordButtons = `${plugin ? `<button type="button" class="btn filled" data-action="open-plugin">${esc(plugin.name)}で記録</button>` : ""}
      <button type="button" class="btn${plugin ? "" : " filled"}" data-action="open-metrics">${plugin ? "ふつうの記録" : "記録する"}</button>`;
  const periodName = stats.cadence === "week" ? "今週" : "今日";
  return `${extrasBanner()}
    <p class="kicker">${esc(PRESET_LABEL[habit.preset])} · ${esc(stats.schedule)}</p>
    ${contentFrame(habit)}
    ${scheduleFrame(habit, stats)}
    ${statsFrame(stats, periodName)}
    ${timeHistoryFrame(dateLogs)}
    <p class="supporting">${project ? `長期プロジェクト「${esc(project.title)}」に数えます。` : "長期プロジェクトには、まだつながっていません。"}</p>
    <div class="actions">
      ${scheduled && !checked && habit.status === "active" ? `<button type="button" class="btn tonal" data-action="check-in" data-id="${esc(habit.id)}">今日できた</button>` : ""}
      ${checked ? `<span class="meta">今日は記録済み</span>` : ""}
    ${timeOfferHtml(habit, today)}
      ${recordButtons}
      <button type="button" class="btn" data-action="edit">編集</button>
      <button type="button" class="btn error" data-action="ask-delete-habit">削除</button>
    </div>
    ${habit.notes ? `<p class="meta">${esc(habit.notes)}</p>` : ""}
    <h2 class="kicker">記録</h2>
    ${history || `<p class="empty">まだ記録がありません。</p>`}
    ${project ? `<p class="hint"><a href="../projects/#/p/${esc(project.id)}">プロジェクトを開く</a></p>` : ""}`;
}

function contentFrame(habit: HabitTask): string {
  return `<section class="frame" aria-labelledby="habit-content-title">
    <div class="frame-head">
      <p class="kicker" id="habit-content-title">習慣の内容</p>
      <button type="button" class="btn" data-action="edit">設定</button>
    </div>
    <p class="goal-text">${esc(habit.content || "内容はまだありません。")}</p>
  </section>`;
}

function scheduleFrame(habit: HabitTask, stats: ReturnType<typeof habitStats>): string {
  return `<section class="frame" aria-labelledby="habit-plan-title">
    <div class="frame-head">
      <p class="kicker" id="habit-plan-title">かける時間 · 行う曜日</p>
      <button type="button" class="btn" data-action="edit">設定</button>
    </div>
    <dl class="period-grid">
      <div><dt>目標</dt><dd>${esc(stats.targetLabel)}</dd></div>
      <div><dt>単位</dt><dd>${stats.cadence === "week" ? "週ごと" : "日ごと"}</dd></div>
      <div><dt>1日に掛ける時間</dt><dd>${esc(dailyTimeLabel(habit))}</dd></div>
      <div><dt>曜日</dt><dd>${esc(stats.everyDay ? "毎日" : stats.schedule)}</dd></div>
    </dl>
  </section>`;
}

function statsFrame(stats: ReturnType<typeof habitStats>, periodName: string): string {
  return `<section class="frame" aria-labelledby="habit-stats-title">
    <div class="frame-head">
      <p class="kicker" id="habit-stats-title">連続日数 · 合計時間</p>
      <button type="button" class="btn filled" data-action="open-time">時間を記録</button>
    </div>
    <dl class="stat-grid">
      <div><dt>連続日数</dt><dd>${stats.streak} 日</dd></div>
      <div><dt>合計時間</dt><dd>${esc(stats.totalTime.label)}</dd></div>
    </dl>
    <p class="time-total">${esc(stats.totalTime.label)}</p>
    ${meter(stats.targetPercent)}
    <p class="meta">${esc(periodName)} ${esc(stats.periodLabel)}${stats.targetMinutes == null ? "" : ` / ${esc(formatDuration(stats.targetMinutes))}`}${stats.targetPercent == null ? "" : ` · ${stats.targetPercent}%`}</p>
    <p class="hint">連続日数は、東京の日付で、予定のある日に記録がある日を数えます。今日がまだなら、昨日までの連続を残します。時間は分・時間の記録から合計します。</p>
  </section>`;
}

function timeHistoryFrame(dateLogs: string): string {
  return `<section class="frame" aria-labelledby="habit-history-title">
    <div class="frame-head">
      <p class="kicker" id="habit-history-title">何日に何時間行ったか</p>
      <button type="button" class="btn" data-action="open-time">日付を選んで記録</button>
    </div>
    ${dateLogs || `<p class="empty">まだ日付ごとの記録がありません。</p>`}
    <p class="hint">時間と分で残すと、単位は分の「${esc(TIME_METRIC)}」になります。学習の分数なども、その日の時間に入ります。</p>
  </section>`;
}

function dialog(): string {
  const dialogState = view.dialog;
  if (!dialogState) return "";
  if (dialogState.kind === "habit") return habitDialog(dialogState.id);
  if (dialogState.kind === "plugin") return pluginDialog();
  if (dialogState.kind === "metrics") return metricsDialog();
  if (dialogState.kind === "time") return timeDialog(dialogState.date);
  if (dialogState.kind === "delete-habit") {
    return dialogFrame("習慣を消しますか", `<p class="supporting">記録も消えます。予定の表には残りません。</p><div class="actions"><button type="button" class="btn" data-action="close">やめる</button><button type="button" class="btn error" data-action="delete-habit">消す</button></div>`);
  }
  return dialogFrame("記録を消しますか", `<p class="supporting">このまとまりの行を消します。</p><div class="actions"><button type="button" class="btn" data-action="close">やめる</button><button type="button" class="btn error" data-action="delete-logs">消す</button></div>`);
}

function habitDialog(id: string | null): string {
  const habit = tracks.habits.find((row) => row.id === id);
  const projects = [{ value: "", label: "つながない" }, ...tracks.projects.map((row) => ({ value: row.id, label: row.title }))];
  const presets = PRESETS.map((preset) => ({ value: preset, label: PRESET_LABEL[preset] }));
  const creating = !habit;
  const preset = habit?.preset ?? "custom";
  const chosenView = viewIdForHabitForm({
    creating,
    preset,
    existingViewId: habit?.view_id ?? null,
    selectedViewId: habit?.view_id ?? null,
    userPickedView: false,
  });
  const target = habitTarget(habit ?? { preset, tags: [], view_id: chosenView });
  const views = [{ value: "", label: "ふつうの記録" }, ...availablePlugins(recordPlugins, target).map((plugin) => ({ value: plugin.id, label: plugin.name }))];
  const selectedView = chosenView && views.some((item) => item.value === chosenView) ? chosenView : "";
  const minutes = habit?.target_minutes ?? 0;
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  const daily = habit?.daily_minutes ?? 0;
  const dailyHours = Math.floor(daily / 60);
  const dailyRest = daily % 60;
  const cadence: TargetCadence = habit?.target_cadence === "week" ? "week" : "day";
  return dialogFrame(habit ? "習慣を編集" : "習慣を追加", `<form data-form="habit">
    ${textField("habit-title", "名前", habit?.title ?? "")}
    ${areaField("habit-content", "習慣の内容", habit?.content ?? "", 3)}
    ${selectField("habit-preset", "種類", presets, habit?.preset ?? "custom")}
    ${textField("habit-tags", "タグ", (habit?.tags ?? []).join("、"))}
    ${selectField("habit-view", "記録の画面", views, selectedView)}
    <p class="hint">種類とタグは、どのプラグインを出せるかの印です。ふつうの記録はいつでも使えます。プラグインが無いときは、ふつうの記録だけです。</p>
    <p class="hint">かける時間</p>
    ${cadenceChips(cadence)}
    <div class="row-2">
      ${numberField("habit-hours", "時間", String(hours), { min: 0, max: 168, step: "1" })}
      ${numberField("habit-minutes", "分", String(rest), { min: 0, max: 59, step: "1" })}
    </div>
    <p class="hint">0時間0分なら、目標時間は置きません。日ごとは24時間まで、週ごとは168時間までです。</p>
    <p class="hint">1日に掛ける時間</p>
    <div class="row-2">
      ${numberField("habit-daily-hours", "時間", String(dailyHours), { min: 0, max: 24, step: "1" })}
      ${numberField("habit-daily-minutes", "分", String(dailyRest), { min: 0, max: 59, step: "1" })}
    </div>
    <p class="hint" id="habit-daily-hint">${esc(dailyHint(cadence))}</p>
    <p class="hint">行う曜日。毎日か、月〜日を選びます。</p>
    ${weekdayChips(habit?.weekdays ?? [0, 1, 2, 3, 4, 5, 6])}
    ${selectField("habit-project", "長期プロジェクト", projects, habit?.project_id ?? "")}
    ${selectField("habit-status", "状態", [{ value: "active", label: "続ける" }, { value: "paused", label: "休止" }], habit?.status ?? "active")}
    ${areaField("habit-notes", "メモ", habit?.notes ?? "", 2)}
    <button class="btn filled block" type="submit">保存</button>
  </form>`);
}

function pluginDialog(): string {
  const habit = currentHabit();
  const plugin = habit ? resolvePlugin(recordPlugins, habitTarget(habit)) : null;
  if (!plugin) return "";
  return dialogFrame(plugin.name, `<form data-form="plugin">
    ${plugin.renderInput(pluginState)}
    <button class="btn filled block" type="submit">記録する</button>
  </form>`);
}

function metricsDialog(): string {
  return dialogFrame("記録する", `<form data-form="metrics">
    ${renderMetricFields(metricDraft)}
    <button class="btn filled block" type="submit">記録する</button>
  </form>`);
}

function timeDialog(date: string): string {
  const habit = currentHabit();
  const chips = durationQuickAdds(habit?.daily_minutes)
    .map((minutes) => `<button type="button" class="chip" data-action="quick-duration" data-minutes="${minutes}">+${minutes}分</button>`)
    .join("");
  return dialogFrame("時間を記録", `<form data-form="time">
    ${dateField("time-date", "日付", date || todayTokyo())}
    <div class="chips" role="group" aria-label="時間の近道">${chips}</div>
    <div class="row-2">
      ${numberField("time-hours", "時間", "0", { min: 0, max: 24, step: "1" })}
      ${numberField("time-minutes", "分", "0", { min: 0, max: 59, step: "1" })}
    </div>
    ${textField("time-memo", "メモ", "")}
    <p class="hint">1時間30分なら、時間に1、分に30。合計は分で保存され、連続日数と合計時間がすぐ変わります。</p>
    <button class="btn filled block" type="submit">記録する</button>
  </form>`);
}

function dailyHint(cadence: TargetCadence): string {
  if (cadence === "week") {
    return "選んだ曜日に、予定へ置く長さです。週の目標（例: 週300分）とは別に置けます。0時間0分なら、残りの週目標を残りの曜日で割った目安を使います。";
  }
  return "0時間0分なら、日ごとの目標と同じ長さを使います。予定に置く長さが目標と違うときだけ入れてください。";
}

function habitTarget(habit: { preset: string; tags: string[]; view_id: string | null }): PluginTarget {
  return { kind: "habit", preset: habit.preset, tags: habit.tags, viewId: habit.view_id };
}

function fillViewSelect(id: string, target: PluginTarget, preferred: string | null = null): void {
  const select = document.getElementById(id);
  if (!(select instanceof HTMLSelectElement)) return;
  const current = preferred ?? select.value;
  const choices = [{ value: "", label: "ふつうの記録" }, ...availablePlugins(recordPlugins, target).map((plugin) => ({ value: plugin.id, label: plugin.name }))];
  select.replaceChildren(
    ...choices.map((choice) => {
      const option = document.createElement("option");
      option.value = choice.value;
      option.textContent = choice.label;
      return option;
    }),
  );
  select.value = choices.some((choice) => choice.value === current) ? current : "";
}

function currentHabit(): HabitTask | null {
  return tracks.habits.find((row) => row.id === view.habitId) ?? null;
}

function markDays(days: number[]): void {
  for (const btn of document.querySelectorAll<HTMLButtonElement>(".chip.day")) {
    const on = days.includes(Number(btn.dataset.day));
    btn.classList.toggle("on", on);
    btn.setAttribute("aria-pressed", on ? "true" : "false");
  }
  const every = document.querySelector<HTMLButtonElement>(".chip.every");
  if (every) {
    const on = days.length === 7;
    every.classList.toggle("on", on);
    every.setAttribute("aria-pressed", on ? "true" : "false");
  }
}

async function onSubmit(kind: string): Promise<void> {
  if (kind === "login") return submitLogin();
  if (kind === "reset") return submitReset();
  if (kind === "recover") return submitRecover();
  if (kind === "habit") return submitHabit();
  if (kind === "plugin") return submitPlugin();
  if (kind === "metrics") return submitMetrics();
  if (kind === "time") return submitTime();
}

async function submitLogin(): Promise<void> {
  const email = valueOf("auth-email").trim();
  const password = valueOf("auth-password");
  tracks.authEmail = email;
  if (!email || !password) return toast("メールとパスワードを入れてください");
  const error = tracks.authMode === "signup" ? await signUpTracks(email, password) : await signInTracks(email, password);
  if (error && !tracks.email) {
    tracks.authNotice = error;
    renderHabits();
    return;
  }
  tracks.authNotice = error;
  renderHabits();
  if (!error) toast(tracks.authMode === "signup" ? "登録しました" : "ログインしました");
}

async function submitReset(): Promise<void> {
  const email = valueOf("auth-email").trim();
  tracks.authEmail = email;
  const error = await resetPasswordTracks(email);
  tracks.authNotice = error ?? "パスワード再設定のメールを送りました。届いたリンクを開いて、新しいパスワードを入れてください。";
  renderHabits();
}

async function submitRecover(): Promise<void> {
  const error = await updatePasswordTracks(valueOf("auth-password"));
  if (error) {
    tracks.authNotice = error;
    renderHabits();
    return;
  }
  renderHabits();
  toast("パスワードを更新しました");
}

async function submitHabit(): Promise<void> {
  const dialogState = view.dialog;
  const id = dialogState && dialogState.kind === "habit" ? dialogState.id : null;
  const preset = valueOf("habit-preset");
  const status = valueOf("habit-status");
  if (!isPreset(preset) || (status !== "active" && status !== "paused")) return toast("種類を選び直してください");
  const hours = Number(valueOf("habit-hours") || "0");
  const minutes = Number(valueOf("habit-minutes") || "0");
  if (!Number.isFinite(hours) || !Number.isFinite(minutes) || hours < 0 || minutes < 0) return toast("目標の時間を確認してください");
  if (minutes > 59) return toast("分は0から59です");
  const dailyHours = Number(valueOf("habit-daily-hours") || "0");
  const dailyMinutes = Number(valueOf("habit-daily-minutes") || "0");
  if (!Number.isFinite(dailyHours) || !Number.isFinite(dailyMinutes) || dailyHours < 0 || dailyMinutes < 0) {
    return toast("1日に掛ける時間を確認してください");
  }
  if (dailyMinutes > 59) return toast("分は0から59です");
  const tags = parseTags(valueOf("habit-tags"));
  const target = { kind: "habit" as const, preset, tags, viewId: null };
  const chosenView = viewIdForHabitForm({
    creating: !id,
    preset,
    existingViewId: id ? (tracks.habits.find((row) => row.id === id)?.view_id ?? null) : null,
    selectedViewId: valueOf("habit-view") || null,
    userPickedView: habitViewPicked,
  });
  const total = Math.round(hours) * 60 + Math.round(minutes);
  const dailyTotal = Math.round(dailyHours) * 60 + Math.round(dailyMinutes);
  const error = await saveHabit(id, {
    title: valueOf("habit-title"),
    preset,
    weekdays: selectedDays(),
    project_id: valueOf("habit-project") || null,
    tags,
    view_id: acceptedViewId(recordPlugins, target, chosenView ?? ""),
    notes: valueOf("habit-notes").trim() || null,
    content: valueOf("habit-content"),
    target_minutes: total > 0 ? total : null,
    target_cadence: selectedCadence(),
    daily_minutes: dailyTotal > 0 ? dailyTotal : null,
    status: status as HabitStatus,
  });
  if (error) {
    noteTracksSave(error);
    renderHabits();
    return toast(error);
  }
  noteTracksSave(null);
  view.dialog = null;
  habitViewPicked = false;
  if (!id) {
    const created = tracks.habits[0];
    if (created) {
      location.hash = `#/h/${created.id}`;
      return;
    }
  }
  renderHabits();
  toast("保存しました");
}

async function submitPlugin(): Promise<void> {
  const habit = currentHabit();
  const plugin = habit ? resolvePlugin(recordPlugins, habitTarget(habit)) : null;
  if (!habit || !plugin) return;
  const result = plugin.toEntries(pluginState, valueOf);
  if ("error" in result) return toast(result.error);
  const error = await addLogs(result.entries.map((row) => attach(habit.id, row)));
  if (error) return toast(error);
  view.dialog = null;
  pluginState = null;
  renderHabits();
  toast("記録しました");
}

async function submitMetrics(): Promise<void> {
  const habit = currentHabit();
  if (!habit) return;
  metricDraft = captureMetricDraft(metricDraft, valueOf);
  const result = metricDraftToEntries(metricDraft);
  if ("error" in result) return toast(result.error);
  const error = await addLogs(result.entries.map((row) => attach(habit.id, row)));
  if (error) return toast(error);
  view.dialog = null;
  metricDraft = blankMetricDraft(todayTokyo());
  renderHabits();
  toast("記録しました");
}

async function submitTime(): Promise<void> {
  const habit = currentHabit();
  if (!habit) return;
  const hours = Number(valueOf("time-hours") || "0");
  const minutes = Number(valueOf("time-minutes") || "0");
  if (!Number.isFinite(hours) || !Number.isFinite(minutes) || hours < 0 || minutes < 0) return toast("時間と分を確認してください");
  if (hours === 0 && minutes === 0) return toast("時間か分を入れてください");
  if (minutes > 59) return toast("分は0から59です");
  const draft = timeEntry(valueOf("time-date") || todayTokyo(), hours, minutes, valueOf("time-memo"), crypto.randomUUID());
  const error = await addLogs([attach(habit.id, draft)]);
  if (error) return toast(error);
  view.dialog = null;
  renderHabits();
  toast("時間を記録しました");
}

function attach(habitId: string, row: { logged_on: string; metric_name: string; value: number | null; unit: string | null; memo: string | null; group_key: string | null }): LogInput {
  return { ...row, habit_id: habitId, project_id: null };
}

function isPreset(value: string): value is Preset {
  return (PRESETS as readonly string[]).includes(value);
}

function toast(message: string): void {
  view.toast = message;
  renderHabits();
  window.setTimeout(() => {
    if (view.toast !== message) return;
    view.toast = null;
    document.querySelector(".snackbar")?.remove();
  }, 2400);
}

export function bindHabits(): void {
  document.addEventListener("click", (event) => {
    const target = event.target;
    if (!(target instanceof Element)) return;
    const el = target.closest<HTMLElement>("[data-action]");
    if (!el) return;
    void onAction(el.dataset.action ?? "", el);
  });
  document.addEventListener("change", (event) => {
    const target = event.target;
    if (!(target instanceof HTMLSelectElement)) return;
    if (target.id === "habit-view") {
      habitViewPicked = true;
      return;
    }
    if (target.id !== "habit-preset") return;
    const creating = view.dialog?.kind === "habit" && view.dialog.id == null;
    fillViewSelect(
      "habit-view",
      { kind: "habit", preset: target.value, tags: parseTags(valueOf("habit-tags")), viewId: null },
      creating && !habitViewPicked ? defaultViewIdForPreset(target.value) : null,
    );
  });
  document.addEventListener("submit", (event) => {
    const form = event.target;
    if (!(form instanceof HTMLFormElement)) return;
    event.preventDefault();
    void onSubmit(form.dataset.form ?? "");
  });
  window.addEventListener("hashchange", () => {
    syncHabitHash();
    view.dialog = null;
    setTracksMenuOpen(false);
    renderHabits();
  });
  document.addEventListener("keydown", (event) => {
    if (event.key !== "Escape") return;
    if (view.dialog) {
      view.dialog = null;
      renderHabits();
      return;
    }
    if (tracksMenuOpen()) {
      setTracksMenuOpen(false);
      renderHabits();
    }
  });
}

async function onAction(action: string, el: HTMLElement): Promise<void> {
  if (handleTracksMenuAction(action)) {
    if (action === "menu") view.dialog = null;
    renderHabits();
    return;
  }
  if (action === "toggle-day") {
    el.classList.toggle("on");
    el.setAttribute("aria-pressed", el.classList.contains("on") ? "true" : "false");
    markDays(selectedDays());
    return;
  }
  if (action === "toggle-everyday") {
    markDays([0, 1, 2, 3, 4, 5, 6]);
    return;
  }
  if (action === "set-cadence") {
    const cadence = el.dataset.cadence === "week" ? "week" : "day";
    const hidden = document.getElementById("habit-cadence");
    if (hidden instanceof HTMLInputElement) hidden.value = cadence;
    for (const btn of document.querySelectorAll<HTMLButtonElement>(".chip.cadence")) {
      const on = btn.dataset.cadence === cadence;
      btn.classList.toggle("on", on);
      btn.setAttribute("aria-pressed", on ? "true" : "false");
    }
    const hint = document.getElementById("habit-daily-hint");
    if (hint) hint.textContent = dailyHint(cadence);
    return;
  }
  if (action === "close") {
    view.dialog = null;
    renderHabits();
    return;
  }
  if (action === "back") {
    location.hash = "#/";
    return;
  }
  if (action === "open") {
    location.hash = `#/h/${el.dataset.id ?? ""}`;
    return;
  }
  if (action === "add") {
    habitViewPicked = false;
    view.dialog = { kind: "habit", id: null };
    renderHabits();
    return;
  }
  if (action === "edit") {
    if (!view.habitId) return;
    habitViewPicked = true;
    view.dialog = { kind: "habit", id: view.habitId };
    renderHabits();
    return;
  }
  if (action === "open-plugin") {
    const habit = currentHabit();
    const plugin = habit ? resolvePlugin(recordPlugins, habitTarget(habit)) : null;
    if (!plugin) return;
    pluginState = plugin.createState();
    view.dialog = { kind: "plugin" };
    renderHabits();
    return;
  }
  if (action === "open-metrics") {
    metricDraft = blankMetricDraft(todayTokyo());
    view.dialog = { kind: "metrics" };
    renderHabits();
    return;
  }
  if (action === "open-time") {
    view.dialog = { kind: "time", date: el.dataset.date || todayTokyo() };
    renderHabits();
    return;
  }
  if (view.dialog?.kind === "plugin") {
    const habit = currentHabit();
    const plugin = habit ? resolvePlugin(recordPlugins, habitTarget(habit)) : null;
    const next = plugin?.onAction?.(action, el.dataset, pluginState, valueOf);
    if (next != null) {
      pluginState = next;
      renderHabits();
      return;
    }
  }
  if (action === "add-metric") {
    metricDraft = captureMetricDraft(metricDraft, valueOf);
    metricDraft.rows.push({ name: "", value: "", unit: "", memo: "" });
    renderHabits();
    return;
  }
  if (action === "check-in") {
    const habit = tracks.habits.find((row) => row.id === (el.dataset.id || view.habitId)) ?? currentHabit();
    if (!habit) return;
    const error = await addLogs([attach(habit.id, checkInEntry(todayTokyo()))]);
    if (error) {
      noteTracksSave(error);
      renderHabits();
      return toast(error);
    }
    noteTracksSave(null);
    const offer = checkInMinutesOffer({
      dailyMinutes: habit.daily_minutes,
      alreadyLoggedMinutes: todayLoggedMinutes(habit, todayTokyo()),
    });
    view.timeOfferId = offer != null ? habit.id : null;
    renderHabits();
    toast("今日できた、にしました");
    return;
  }
  if (action === "log-daily") {
    const habit = tracks.habits.find((row) => row.id === (el.dataset.id ?? ""));
    const minutes = Number(el.dataset.minutes ?? "0");
    if (!habit || !Number.isFinite(minutes) || minutes <= 0) return;
    const split = splitDuration(minutes);
    const error = await addLogs([attach(habit.id, timeEntry(todayTokyo(), split.hours, split.minutes, "", crypto.randomUUID()))]);
    if (error) {
      noteTracksSave(error);
      renderHabits();
      return toast(error);
    }
    noteTracksSave(null);
    view.timeOfferId = null;
    renderHabits();
    toast(`${minutes}分を記録しました`);
    return;
  }
  if (action === "dismiss-time-offer") {
    view.timeOfferId = null;
    renderHabits();
    return;
  }
  if (action === "quick-duration") {
    const hours = document.getElementById("time-hours");
    const mins = document.getElementById("time-minutes");
    const next = addDurationMinutes(
      hours instanceof HTMLInputElement ? Number(hours.value || "0") : 0,
      mins instanceof HTMLInputElement ? Number(mins.value || "0") : 0,
      Number(el.dataset.minutes ?? "0"),
    );
    if (hours instanceof HTMLInputElement) hours.value = String(next.hours);
    if (mins instanceof HTMLInputElement) mins.value = String(next.minutes);
    return;
  }
  if (action === "ask-delete-habit") {
    view.dialog = { kind: "delete-habit" };
    renderHabits();
    return;
  }
  if (action === "ask-delete-logs") {
    view.dialog = { kind: "delete-logs", ids: (el.dataset.ids ?? "").split(",").filter(Boolean) };
    renderHabits();
    return;
  }
  if (action === "delete-habit") {
    if (!view.habitId) return;
    const error = await deleteHabit(view.habitId);
    if (error) return toast(error);
    view.dialog = null;
    location.hash = "#/";
    toast("消しました");
    return;
  }
  if (action === "delete-logs") {
    const dialogState = view.dialog;
    if (!dialogState || dialogState.kind !== "delete-logs") return;
    const error = await deleteLogs(dialogState.ids);
    if (error) return toast(error);
    view.dialog = null;
    renderHabits();
    toast("消しました");
    return;
  }
  if (action === "auth-mode") {
    const mode = el.dataset.mode;
    tracks.authMode = mode === "signup" || mode === "reset" || mode === "recover" ? mode : "login";
    tracks.authNotice = null;
    renderHabits();
    return;
  }
  if (action === "magic") {
    const email = valueOf("auth-email").trim();
    tracks.authEmail = email;
    if (!email) return toast("メールアドレスを入れてください");
    const error = await magicTracks(email);
    tracks.authNotice = error ?? "ログイン用のメールを送りました";
    renderHabits();
    return;
  }
  if (action === "sign-out") {
    await signOutTracks();
    renderHabits();
  }
}
