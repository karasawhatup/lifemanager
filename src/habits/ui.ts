import { shortMonthDay, todayTokyo, weekdayOf } from "../time";
import {
  PRESET_HINT,
  PRESET_LABEL,
  PRESETS,
  checkInEntry,
  checkedDates,
  currentStreak,
  describeEntries,
  dueHabits,
  groupRecords,
  isScheduled,
  scheduleLabel,
  studyEntries,
  workoutEntries,
  type Preset,
} from "../../supabase/functions/_shared/mcp/tracks-logic";
import {
  areaField,
  dateField,
  dialogFrame,
  esc,
  loginView,
  numberField,
  rememberScroll,
  restoreScroll,
  selectField,
  selectedDays,
  shell,
  snack,
  splash,
  textField,
  valueOf,
  weekdayChips,
} from "../tracks/kit";
import { addLogs, deleteHabit, deleteLogs, magicTracks, saveHabit, signInTracks, signOutTracks, signUpTracks, tracks } from "../tracks/session";
import type { HabitStatus, HabitTask, LogInput } from "../tracks/types";

type Dialog =
  | null
  | { kind: "habit"; id: string | null }
  | { kind: "study" }
  | { kind: "workout" }
  | { kind: "metrics" }
  | { kind: "delete-habit" }
  | { kind: "delete-logs"; ids: string[] };

type SetDraft = { reps: string; weight: string };
type ExerciseDraft = { name: string; sets: SetDraft[] };
type MetricDraft = { name: string; value: string; unit: string; memo: string };

const view: { habitId: string | null; dialog: Dialog; toast: string | null } = {
  habitId: null,
  dialog: null,
  toast: null,
};

let workoutDraft = blankWorkout();
let metricDraft = blankMetrics();

function blankWorkout(): { date: string; note: string; exercises: ExerciseDraft[] } {
  return { date: todayTokyo(), note: "", exercises: [{ name: "", sets: [{ reps: "", weight: "" }] }] };
}

function blankMetrics(): { date: string; rows: MetricDraft[] } {
  return { date: todayTokyo(), rows: [{ name: "", value: "", unit: "", memo: "" }] };
}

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
  if (tracks.mode === "live" && !tracks.email) return loginView("習慣");
  const habit = tracks.habits.find((row) => row.id === view.habitId) ?? null;
  const body = habit ? detail(habit) : list();
  return `${shell(habit ? habit.title : "習慣", body, { detail: Boolean(habit), fabLabel: habit ? null : "習慣を追加" })}${dialog()}${snack(view.toast)}`;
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
  const banner = tracks.schemaMissing
    ? `<p class="banner error">${esc(tracks.loadError ?? "")}</p>`
    : tracks.mode === "demo"
      ? `<p class="banner">デモです。この端末の中だけに保存されます。</p>`
      : "";
  const cards = ordered.map((habit) => habitCard(habit, today, uncheckedIds.has(habit.id))).join("");
  const rest = paused.length ? `<p class="kicker">休止中</p>${paused.map((habit) => habitCard(habit, today, false)).join("")}` : "";
  const empty = ordered.length + paused.length === 0 ? `<p class="empty">くり返すことを置くと、記録と連続日数がここに残ります。</p>` : "";
  return `${banner}${tracks.loadError && !tracks.schemaMissing ? `<p class="banner error">${esc(tracks.loadError)}</p>` : ""}
    <p class="supporting">学習と筋トレは専用の入力です。食事とバイト、自由な指標も、同じ「日付・指標・数値・単位・メモ」で残ります。</p>
    ${empty}${cards}${rest}
    ${tracks.mode === "live" ? `<button type="button" class="btn" data-action="sign-out">ログアウト</button>` : ""}`;
}

function habitCard(habit: HabitTask, today: string, unchecked: boolean): string {
  const dates = checkedDates(tracks.logs, habit.id);
  const streak = currentStreak(habit.weekdays, dates, today);
  const project = tracks.projects.find((row) => row.id === habit.project_id);
  const state = habit.status === "paused" ? "休止" : unchecked ? "今日はまだ" : dates.has(today) ? "今日は記録済み" : scheduleLabel(habit.weekdays);
  return `<button type="button" class="link-card" data-action="open" data-id="${esc(habit.id)}">
    <span class="kicker">${esc(PRESET_LABEL[habit.preset])} · ${esc(state)}</span>
    <strong>${esc(habit.title)}</strong>
    <p class="meta">${esc(scheduleLabel(habit.weekdays))} · 連続 ${streak} 日${project ? ` · ${esc(project.title)}` : ""}</p>
  </button>`;
}

function detail(habit: HabitTask): string {
  const today = todayTokyo();
  const dates = checkedDates(tracks.logs, habit.id);
  const streak = currentStreak(habit.weekdays, dates, today);
  const project = tracks.projects.find((row) => row.id === habit.project_id);
  const checked = dates.has(today);
  const scheduled = isScheduled(habit.weekdays, today);
  const logs = tracks.logs
    .filter((row) => row.habit_id === habit.id)
    .sort((a, b) => b.logged_on.localeCompare(a.logged_on) || a.created_at.localeCompare(b.created_at));
  const groups = groupRecords(logs).slice(0, 12);
  const history = groups
    .map((group) => {
      const lines = describeEntries(group.rows).map((line) => `<p class="line">${esc(line)}</p>`).join("");
      return `<article class="card"><p class="kicker">${esc(group.date === today ? "今日" : `${shortMonthDay(group.date)}（${weekdayOf(group.date)}）`)}</p>${lines}
        <button type="button" class="btn error" data-action="ask-delete-logs" data-ids="${esc(group.rows.map((row) => row.id).join(","))}">この記録を消す</button></article>`;
    })
    .join("");
  const recordButtons =
    habit.preset === "study"
      ? `<button type="button" class="btn filled" data-action="open-study">学習を記録</button><button type="button" class="btn" data-action="open-metrics">別の指標</button>`
      : habit.preset === "workout"
        ? `<button type="button" class="btn filled" data-action="open-workout">筋トレを記録</button><button type="button" class="btn" data-action="open-metrics">別の指標</button>`
        : `<button type="button" class="btn filled" data-action="open-metrics">記録する</button>`;
  return `<p class="kicker">${esc(PRESET_LABEL[habit.preset])} · ${esc(scheduleLabel(habit.weekdays))}</p>
    <p class="supporting">連続 ${streak} 日。${project ? `長期プロジェクト「${esc(project.title)}」に数えます。` : "長期プロジェクトには、まだつながっていません。"}</p>
    <div class="actions">
      ${scheduled && !checked && habit.status === "active" ? `<button type="button" class="btn tonal" data-action="check-in">今日できた</button>` : ""}
      ${checked ? `<span class="meta">今日は記録済み</span>` : ""}
      ${recordButtons}
      <button type="button" class="btn" data-action="edit">編集</button>
      <button type="button" class="btn error" data-action="ask-delete-habit">削除</button>
    </div>
    ${habit.notes ? `<p class="meta">${esc(habit.notes)}</p>` : ""}
    <h2 class="kicker">記録</h2>
    ${history || `<p class="empty">まだ記録がありません。</p>`}
    ${project ? `<p class="hint"><a href="../projects/#/p/${esc(project.id)}">プロジェクトを開く</a></p>` : ""}`;
}

function dialog(): string {
  const dialogState = view.dialog;
  if (!dialogState) return "";
  if (dialogState.kind === "habit") return habitDialog(dialogState.id);
  if (dialogState.kind === "study") return studyDialog();
  if (dialogState.kind === "workout") return workoutDialog();
  if (dialogState.kind === "metrics") return metricsDialog();
  if (dialogState.kind === "delete-habit") {
    return dialogFrame("習慣を消しますか", `<p class="supporting">記録も消えます。予定の表には残りません。</p><div class="actions"><button type="button" class="btn" data-action="close">やめる</button><button type="button" class="btn error" data-action="delete-habit">消す</button></div>`);
  }
  return dialogFrame("記録を消しますか", `<p class="supporting">このまとまりの行を消します。</p><div class="actions"><button type="button" class="btn" data-action="close">やめる</button><button type="button" class="btn error" data-action="delete-logs">消す</button></div>`);
}

function habitDialog(id: string | null): string {
  const habit = tracks.habits.find((row) => row.id === id);
  const projects = [{ value: "", label: "つながない" }, ...tracks.projects.map((row) => ({ value: row.id, label: row.title }))];
  const presets = PRESETS.map((preset) => ({ value: preset, label: PRESET_LABEL[preset] }));
  return dialogFrame(habit ? "習慣を編集" : "習慣を追加", `<form data-form="habit">
    ${textField("habit-title", "名前", habit?.title ?? "")}
    ${selectField("habit-preset", "種類", presets, habit?.preset ?? "custom")}
    <p class="hint">種類は入力欄の初期値です。記録そのものは、指標・数値・単位・メモの同じ形です。</p>
    <p class="hint">くり返す曜日</p>
    ${weekdayChips(habit?.weekdays ?? [0, 1, 2, 3, 4, 5, 6])}
    ${selectField("habit-project", "長期プロジェクト", projects, habit?.project_id ?? "")}
    ${selectField("habit-status", "状態", [{ value: "active", label: "続ける" }, { value: "paused", label: "休止" }], habit?.status ?? "active")}
    ${areaField("habit-notes", "メモ", habit?.notes ?? "", 2)}
    <button class="btn filled block" type="submit">保存</button>
  </form>`);
}

function studyDialog(): string {
  return dialogFrame("学習を記録", `<form data-form="study">
    ${dateField("study-date", "日付", todayTokyo())}
    ${textField("study-subject", "科目", "")}
    ${numberField("study-minutes", "分数", "", { min: 1, max: 1000, step: "1" })}
    ${areaField("study-what", "やったこと", "", 2)}
    ${areaField("study-reflection", "振り返り", "", 2)}
    <button class="btn filled block" type="submit">記録する</button>
  </form>`);
}

function workoutDialog(): string {
  const exercises = workoutDraft.exercises
    .map((exercise, index) => {
      const sets = exercise.sets
        .map(
          (set, setIndex) => `<div class="row-2">
            ${numberField(`ex-${index}-set-${setIndex}-reps`, `セット${setIndex + 1} 回数`, set.reps, { min: 1, max: 999, step: "1" })}
            ${numberField(`ex-${index}-set-${setIndex}-weight`, "重量 kg", set.weight, { min: 0, max: 500, step: "0.5" })}
          </div>`,
        )
        .join("");
      return `<div class="set-card">
        ${textField(`ex-${index}-name`, "種目", exercise.name)}
        ${sets}
        <button type="button" class="btn" data-action="add-set" data-index="${index}">セットを追加</button>
      </div>`;
    })
    .join("");
  return dialogFrame("筋トレを記録", `<form data-form="workout">
    ${dateField("workout-date", "日付", workoutDraft.date)}
    ${exercises}
    <button type="button" class="btn" data-action="add-exercise">種目を追加</button>
    ${areaField("workout-note", "メモ", workoutDraft.note, 2)}
    <p class="hint">1セットが、回数と重量の2行になります。種目名が指標です。</p>
    <button class="btn filled block" type="submit">記録する</button>
  </form>`);
}

function metricsDialog(): string {
  const habit = tracks.habits.find((row) => row.id === view.habitId);
  const hint = PRESET_HINT[habit?.preset ?? "custom"];
  const rows = metricDraft.rows
    .map(
      (row, index) => `<div class="set-card">
        ${textField(`metric-${index}-name`, hint.metric, row.name)}
        <div class="row-2">
          ${numberField(`metric-${index}-value`, "数値", row.value, { min: 0, max: 100000000 })}
          ${textField(`metric-${index}-unit`, "単位", row.unit || (index === 0 ? hint.unit : ""))}
        </div>
        ${textField(`metric-${index}-memo`, hint.memo, row.memo)}
      </div>`,
    )
    .join("");
  return dialogFrame("記録する", `<form data-form="metrics">
    ${dateField("metric-date", "日付", metricDraft.date)}
    ${rows}
    <button type="button" class="btn" data-action="add-metric">指標を追加</button>
    <p class="hint">食事なら食べたものと kcal、バイトなら内容と分。空の単位は、その種類の単位を使います。</p>
    <button class="btn filled block" type="submit">記録する</button>
  </form>`);
}

function captureWorkout(): void {
  workoutDraft = {
    date: valueOf("workout-date") || workoutDraft.date,
    note: valueOf("workout-note"),
    exercises: workoutDraft.exercises.map((exercise, index) => ({
      name: valueOf(`ex-${index}-name`),
      sets: exercise.sets.map((set, setIndex) => ({
        reps: valueOf(`ex-${index}-set-${setIndex}-reps`) || set.reps,
        weight: valueOf(`ex-${index}-set-${setIndex}-weight`),
      })),
    })),
  };
}

function captureMetrics(): void {
  metricDraft = {
    date: valueOf("metric-date") || metricDraft.date,
    rows: metricDraft.rows.map((_row, index) => ({
      name: valueOf(`metric-${index}-name`),
      value: valueOf(`metric-${index}-value`),
      unit: valueOf(`metric-${index}-unit`),
      memo: valueOf(`metric-${index}-memo`),
    })),
  };
}

function currentHabit(): HabitTask | null {
  return tracks.habits.find((row) => row.id === view.habitId) ?? null;
}

async function onSubmit(kind: string): Promise<void> {
  if (kind === "login") return submitLogin();
  if (kind === "habit") return submitHabit();
  if (kind === "study") return submitStudy();
  if (kind === "workout") return submitWorkout();
  if (kind === "metrics") return submitMetrics();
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

async function submitHabit(): Promise<void> {
  const dialogState = view.dialog;
  const id = dialogState && dialogState.kind === "habit" ? dialogState.id : null;
  const preset = valueOf("habit-preset");
  const status = valueOf("habit-status");
  if (!isPreset(preset) || (status !== "active" && status !== "paused")) return toast("種類を選び直してください");
  const error = await saveHabit(id, {
    title: valueOf("habit-title"),
    preset,
    weekdays: selectedDays(),
    project_id: valueOf("habit-project") || null,
    notes: valueOf("habit-notes").trim() || null,
    status: status as HabitStatus,
  });
  if (error) return toast(error);
  view.dialog = null;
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

async function submitStudy(): Promise<void> {
  const habit = currentHabit();
  if (!habit) return;
  const minutes = Number(valueOf("study-minutes"));
  if (!Number.isFinite(minutes) || minutes <= 0 || minutes > 1000) return toast("分数を入れてください");
  const group = crypto.randomUUID();
  const drafts = studyEntries({
    date: valueOf("study-date"),
    subject: valueOf("study-subject"),
    minutes,
    what: valueOf("study-what"),
    reflection: valueOf("study-reflection"),
    groupKey: group,
  });
  const error = await addLogs(drafts.map((row) => attach(habit.id, row)));
  if (error) return toast(error);
  view.dialog = null;
  renderHabits();
  toast("記録しました");
}

async function submitWorkout(): Promise<void> {
  const habit = currentHabit();
  if (!habit) return;
  captureWorkout();
  const exercises = workoutDraft.exercises.map((exercise) => ({
    name: exercise.name,
    sets: exercise.sets
      .filter((set) => set.reps.trim() !== "")
      .map((set) => ({ reps: Number(set.reps), weight: set.weight.trim() === "" ? null : Number(set.weight) })),
  }));
  for (const exercise of exercises) {
    if (!exercise.name.trim()) continue;
    for (const set of exercise.sets) {
      if (!Number.isInteger(set.reps) || set.reps < 1) return toast("回数は1以上の整数にしてください");
      if (set.weight != null && (!Number.isFinite(set.weight) || set.weight < 0)) return toast("重量を確認してください");
    }
  }
  const drafts = workoutEntries({ date: workoutDraft.date, note: workoutDraft.note, groupKey: crypto.randomUUID(), exercises });
  if (drafts.length === 0) return toast("種目と回数を入れてください");
  const error = await addLogs(drafts.map((row) => attach(habit.id, row)));
  if (error) return toast(error);
  view.dialog = null;
  workoutDraft = blankWorkout();
  renderHabits();
  toast("記録しました");
}

async function submitMetrics(): Promise<void> {
  const habit = currentHabit();
  if (!habit) return;
  captureMetrics();
  const hint = PRESET_HINT[habit.preset];
  const group = crypto.randomUUID();
  const rows: LogInput[] = [];
  for (const row of metricDraft.rows) {
    const name = row.name.trim();
    if (!name && !row.value.trim() && !row.memo.trim()) continue;
    if (!name) return toast("指標の名前を入れてください");
    const value = row.value.trim() === "" ? null : Number(row.value);
    if (value != null && !Number.isFinite(value)) return toast("数値を確認してください");
    const unit = row.unit.trim() || (value != null && (habit.preset === "meal" || habit.preset === "work") ? hint.unit : "");
    rows.push({
      logged_on: metricDraft.date,
      habit_id: habit.id,
      project_id: null,
      metric_name: name,
      value,
      unit: unit || null,
      memo: row.memo.trim() || null,
      group_key: group,
    });
  }
  if (rows.length === 0) return toast("記録する内容を入れてください");
  const error = await addLogs(rows);
  if (error) return toast(error);
  view.dialog = null;
  metricDraft = blankMetrics();
  renderHabits();
  toast("記録しました");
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
  document.addEventListener("submit", (event) => {
    const form = event.target;
    if (!(form instanceof HTMLFormElement)) return;
    event.preventDefault();
    void onSubmit(form.dataset.form ?? "");
  });
  window.addEventListener("hashchange", () => {
    syncHabitHash();
    view.dialog = null;
    renderHabits();
  });
}

async function onAction(action: string, el: HTMLElement): Promise<void> {
  if (action === "toggle-day") {
    el.classList.toggle("on");
    el.setAttribute("aria-pressed", el.classList.contains("on") ? "true" : "false");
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
    view.dialog = { kind: "habit", id: null };
    renderHabits();
    return;
  }
  if (action === "edit") {
    if (!view.habitId) return;
    view.dialog = { kind: "habit", id: view.habitId };
    renderHabits();
    return;
  }
  if (action === "open-study") {
    view.dialog = { kind: "study" };
    renderHabits();
    return;
  }
  if (action === "open-workout") {
    workoutDraft = blankWorkout();
    view.dialog = { kind: "workout" };
    renderHabits();
    return;
  }
  if (action === "open-metrics") {
    const habit = currentHabit();
    metricDraft = blankMetrics();
    if (habit) metricDraft.rows[0] = { name: "", value: "", unit: PRESET_HINT[habit.preset].unit, memo: "" };
    view.dialog = { kind: "metrics" };
    renderHabits();
    return;
  }
  if (action === "add-set") {
    captureWorkout();
    const index = Number(el.dataset.index ?? "0");
    workoutDraft.exercises[index]?.sets.push({ reps: "", weight: "" });
    renderHabits();
    return;
  }
  if (action === "add-exercise") {
    captureWorkout();
    workoutDraft.exercises.push({ name: "", sets: [{ reps: "", weight: "" }] });
    renderHabits();
    return;
  }
  if (action === "add-metric") {
    captureMetrics();
    metricDraft.rows.push({ name: "", value: "", unit: "", memo: "" });
    renderHabits();
    return;
  }
  if (action === "check-in") {
    const habit = currentHabit();
    if (!habit) return;
    const error = await addLogs([attach(habit.id, checkInEntry(todayTokyo()))]);
    if (error) return toast(error);
    renderHabits();
    toast("今日できた、にしました");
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
    tracks.authMode = el.dataset.mode === "signup" ? "signup" : "login";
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
