import { shortMonthDay, todayTokyo, weekdayOf } from "../time";
import {
  PRESET_LABEL,
  describeEntries,
  formatQuantity,
  groupRecords,
  projectProgress,
  reflectionEntry,
  type ProjectLike,
} from "../../supabase/functions/_shared/mcp/tracks-logic";
import { blankMetricDraft, captureMetricDraft, metricDraftToEntries, renderMetricFields, type MetricDraft } from "../tracks/generic-form";
import { acceptedViewId, availablePlugins, parseTags, recordPlugins, resolvePlugin, type PluginTarget } from "../tracks/plugins/registry";
import {
  areaField,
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
  setTracksMenuOpen,
  shell,
  snack,
  splash,
  textField,
  tracksMenuOpen,
  valueOf,
} from "../tracks/kit";
import {
  addLogs,
  deleteLogs,
  deleteMilestone,
  deleteProject,
  magicTracks,
  saveMilestone,
  saveProject,
  signInTracks,
  signOutTracks,
  signUpTracks,
  tracks,
} from "../tracks/session";
import type { LongProject, Milestone, MilestoneStatus, ProjectStatus } from "../tracks/types";

type Dialog =
  | null
  | { kind: "project"; id: string | null }
  | { kind: "milestone"; id: string | null; parentId: string | null }
  | { kind: "log" }
  | { kind: "plugin" }
  | { kind: "reflect" }
  | { kind: "delete-project" }
  | { kind: "delete-milestone"; id: string }
  | { kind: "delete-logs"; ids: string[] };

const view: { projectId: string | null; dialog: Dialog; toast: string | null } = {
  projectId: null,
  dialog: null,
  toast: null,
};

let metricDraft: MetricDraft = blankMetricDraft(todayTokyo());
let pluginState: unknown = null;

export function syncProjectHash(): void {
  const matched = /^#\/p\/([0-9a-f-]{36})$/i.exec(location.hash);
  view.projectId = matched?.[1]?.toLowerCase() ?? null;
}

export function renderProjects(): void {
  const root = document.getElementById("app");
  if (!root) return;
  rememberScroll();
  root.innerHTML = tracks.booting ? splash("長期プロジェクト") : page();
  restoreScroll();
  document.title = view.projectId ? "長期プロジェクト" : "長期プロジェクト";
}

function page(): string {
  if (tracks.mode === "live" && !tracks.email) return loginView("長期プロジェクト", "projects");
  const project = tracks.projects.find((row) => row.id === view.projectId) ?? null;
  const body = project ? detail(project) : list();
  return `${shell(project ? project.title : "長期プロジェクト", body, { app: "projects", detail: Boolean(project), fabLabel: project ? null : "プロジェクトを追加" })}${dialog()}${snack(view.toast)}`;
}

function list(): string {
  const banner = tracks.schemaMissing
    ? `<p class="banner error">${esc(tracks.loadError ?? "")}</p>`
    : tracks.mode === "demo"
      ? `<p class="banner">デモです。この端末の中だけに保存されます。</p>`
      : "";
  const active = tracks.projects.filter((row) => row.status !== "done");
  const done = tracks.projects.filter((row) => row.status === "done");
  const cards = active.map((project) => projectCard(project)).join("");
  const rest = done.length ? `<p class="kicker">終えたもの</p>${done.map((project) => projectCard(project)).join("")}` : "";
  const empty = tracks.projects.length === 0 ? `<p class="empty">資格や学期の目標を置くと、節目と記録がここに残ります。</p>` : "";
  return `${banner}${tracks.loadError && !tracks.schemaMissing ? `<p class="banner error">${esc(tracks.loadError)}</p>` : ""}
    <p class="supporting">目標、期間、節目、記録、振り返り。つながった習慣の分数なども、ここに合計されます。</p>
    ${empty}${cards}${rest}
    ${tracks.mode === "live" ? `<button type="button" class="btn" data-action="sign-out">ログアウト</button>` : ""}`;
}

function projectCard(project: LongProject): string {
  const progress = progressOf(project);
  const next = tracks.milestones
    .filter((item) => item.project_id === project.id && item.status === "open" && item.due_date)
    .sort((a, b) => (a.due_date ?? "").localeCompare(b.due_date ?? ""))[0];
  const when = project.end_date ? `期限 ${shortMonthDay(project.end_date)}` : "期限なし";
  return `<button type="button" class="link-card" data-action="open" data-id="${esc(project.id)}">
    <span class="kicker">${esc(statusLabel(project.status))} · ${esc(when)}</span>
    <strong>${esc(project.title)}</strong>
    ${meter(progress.overallPercent)}
    <p class="meta">全体 ${progress.overallPercent == null ? "未設定" : `${progress.overallPercent}%`}${next ? ` · 次は ${esc(next.title)} ${esc(shortMonthDay(next.due_date ?? ""))}` : ""}</p>
  </button>`;
}

function detail(project: LongProject): string {
  const progress = progressOf(project);
  const items = tracks.milestones
    .filter((item) => item.project_id === project.id)
    .sort((a, b) => a.sort_order - b.sort_order || a.title.localeCompare(b.title, "ja"));
  const tops = items.filter((item) => !item.parent_id);
  const milestones = tops.map((item) => milestoneBlock(item, items.filter((child) => child.parent_id === item.id))).join("");
  const habits = progress.habits
    .map((habit) => {
      const preset = tracks.habits.find((row) => row.id === habit.habitId)?.preset;
      const amount = habit.targetTotal != null
        ? formatQuantity(habit.targetTotal, project.target_unit)
        : habit.totals[0]
          ? `${habit.totals[0].metric_name} ${formatQuantity(habit.totals[0].total, habit.totals[0].unit)}`
          : "まだ記録なし";
      return `<p class="line"><a href="../habits/#/h/${esc(habit.habitId)}">${esc(habit.title)}</a> · ${esc(preset ? PRESET_LABEL[preset] : "")} · ${esc(amount)}</p>`;
    })
    .join("");
  const totals = progress.totals
    .slice(0, 6)
    .map((total) => `<p class="line">${esc(total.metric_name)} ${esc(formatQuantity(total.total, total.unit))}</p>`)
    .join("");
  const logs = tracks.logs
    .filter((row) => row.project_id === project.id)
    .sort((a, b) => b.logged_on.localeCompare(a.logged_on) || a.created_at.localeCompare(b.created_at));
  const reflections = logs.filter((row) => row.metric_name === "振り返り");
  const others = logs.filter((row) => row.metric_name !== "振り返り");
  const reflectionHtml = reflections
    .slice(0, 8)
    .map(
      (row) => `<article class="card"><p class="kicker">${esc(shortMonthDay(row.logged_on))}（${esc(weekdayOf(row.logged_on))}）</p><p class="line">${esc(row.memo ?? "")}</p>
        <button type="button" class="btn error" data-action="ask-delete-logs" data-ids="${esc(row.id)}">消す</button></article>`,
    )
    .join("");
  const recordHtml = groupRecords(others)
    .slice(0, 8)
    .map((group) => {
      const plugin = resolvePlugin(recordPlugins, projectTarget(project));
      const lines = (plugin?.summarize?.(group.rows) ?? describeEntries(group.rows)).map((line) => `<p class="line">${esc(line)}</p>`).join("");
      return `<article class="card"><p class="kicker">${esc(shortMonthDay(group.date))}</p>${lines}
        <button type="button" class="btn error" data-action="ask-delete-logs" data-ids="${esc(group.rows.map((row) => row.id).join(","))}">消す</button></article>`;
    })
    .join("");
  const period = [project.start_date ? `開始 ${shortMonthDay(project.start_date)}` : "", project.end_date ? `期限 ${shortMonthDay(project.end_date)}` : ""]
    .filter(Boolean)
    .join(" · ");
  const target = project.target_metric
    ? `${project.target_metric} ${formatQuantity(progress.targetTotal ?? 0, project.target_unit)} / ${formatQuantity(project.target_value ?? 0, project.target_unit)}`
    : "目標の数値はまだありません";
  return `<p class="kicker">${esc(statusLabel(project.status))}${period ? ` · ${esc(period)}` : ""}</p>
    <p class="supporting">${esc(project.goal || "目標の文章はまだありません。")}</p>
    ${meter(progress.overallPercent)}
    <p class="meta">全体 ${progress.overallPercent == null ? "節目か目標を置くと出ます" : `${progress.overallPercent}%`}
      ${progress.milestonePercent == null ? "" : ` · 節目 ${progress.milestonePercent}%`}
      ${progress.targetPercent == null ? "" : ` · 目標 ${progress.targetPercent}%`}</p>
    <p class="meta">${esc(target)}</p>
    <div class="actions">
      ${(() => {
        const plugin = resolvePlugin(recordPlugins, projectTarget(project));
        return plugin ? `<button type="button" class="btn filled" data-action="open-plugin">${esc(plugin.name)}で記録</button><button type="button" class="btn" data-action="open-log">ふつうの記録</button>` : `<button type="button" class="btn filled" data-action="open-log">記録する</button>`;
      })()}
      <button type="button" class="btn tonal" data-action="open-reflect">振り返り</button>
      <button type="button" class="btn" data-action="add-milestone">節目を追加</button>
      <button type="button" class="btn" data-action="edit">編集</button>
      <button type="button" class="btn error" data-action="ask-delete-project">削除</button>
    </div>
    <h2 class="kicker">つながっている習慣</h2>
    ${habits || `<p class="hint">習慣の画面で、このプロジェクトを選ぶと、その記録がここに足されます。</p>`}
    ${totals ? `<h2 class="kicker">指標の合計</h2>${totals}` : ""}
    <h2 class="kicker">節目</h2>
    ${milestones || `<p class="empty">節目はまだありません。</p>`}
    <h2 class="kicker">記録</h2>
    ${recordHtml || `<p class="hint">プロジェクト自身の記録です。習慣の記録は上の合計に入っています。</p>`}
    <h2 class="kicker">振り返り</h2>
    ${reflectionHtml || `<p class="hint">区切りで、短く残せます。</p>`}
    ${project.notes ? `<p class="meta">${esc(project.notes)}</p>` : ""}`;
}

function milestoneBlock(item: Milestone, children: Milestone[]): string {
  const kids = children
    .map(
      (child) => `<div class="nested">
        <strong>${esc(child.title)}</strong>
        <p class="meta">${child.status === "done" ? "完了" : `進捗 ${child.progress}%`}${child.due_date ? ` · ${esc(shortMonthDay(child.due_date))}` : ""}</p>
        ${meter(child.status === "done" ? 100 : child.progress)}
        <div class="actions">
          <button type="button" class="btn" data-action="toggle-item" data-id="${esc(child.id)}">${child.status === "done" ? "未了に戻す" : "完了"}</button>
          <button type="button" class="btn" data-action="edit-item" data-id="${esc(child.id)}">編集</button>
          <button type="button" class="btn error" data-action="ask-delete-item" data-id="${esc(child.id)}">削除</button>
        </div>
      </div>`,
    )
    .join("");
  return `<article class="card">
    <p class="kicker">${item.due_date ? `期限 ${esc(shortMonthDay(item.due_date))}` : "期限なし"}${item.due_date && item.due_date < todayTokyo() && item.status === "open" ? " · 過ぎています" : ""}</p>
    <h3>${esc(item.title)}</h3>
    ${meter(item.status === "done" ? 100 : children.length ? Math.round(children.reduce((sum, child) => sum + (child.status === "done" ? 100 : child.progress), 0) / children.length) : item.progress)}
    <p class="meta">${item.status === "done" ? "完了" : children.length ? "サブタスクの平均" : `進捗 ${item.progress}%`}</p>
    ${
      children.length
        ? ""
        : `<div class="row-2">
      ${numberField(`progress-${item.id}`, "進捗 %", String(item.progress), { min: 0, max: 100, step: "1" })}
      <div class="actions"><button type="button" class="btn" data-action="save-progress" data-id="${esc(item.id)}">進捗を保存</button></div>
    </div>`
    }
    <div class="actions">
      <button type="button" class="btn" data-action="toggle-item" data-id="${esc(item.id)}">${item.status === "done" ? "未了に戻す" : "完了"}</button>
      <button type="button" class="btn" data-action="add-subtask" data-id="${esc(item.id)}">サブタスク</button>
      <button type="button" class="btn" data-action="edit-item" data-id="${esc(item.id)}">編集</button>
      <button type="button" class="btn error" data-action="ask-delete-item" data-id="${esc(item.id)}">削除</button>
    </div>
    ${kids}
  </article>`;
}

function progressOf(project: LongProject) {
  const asProject: ProjectLike = project;
  return projectProgress({
    project: asProject,
    milestones: tracks.milestones,
    habits: tracks.habits,
    logs: tracks.logs,
  });
}

function statusLabel(status: ProjectStatus): string {
  if (status === "paused") return "休止";
  if (status === "done") return "終了";
  return "進行中";
}

function dialog(): string {
  const dialogState = view.dialog;
  if (!dialogState) return "";
  if (dialogState.kind === "project") return projectDialog(dialogState.id);
  if (dialogState.kind === "milestone") return milestoneDialog(dialogState);
  if (dialogState.kind === "log") return logDialog();
  if (dialogState.kind === "plugin") return pluginDialog();
  if (dialogState.kind === "reflect") return reflectDialog();
  if (dialogState.kind === "delete-project") {
    return dialogFrame("プロジェクトを消しますか", `<p class="supporting">節目と、このプロジェクト自身の記録も消えます。つながった習慣と、その記録は残ります。</p><div class="actions"><button type="button" class="btn" data-action="close">やめる</button><button type="button" class="btn error" data-action="delete-project">消す</button></div>`);
  }
  if (dialogState.kind === "delete-milestone") {
    return dialogFrame("節目を消しますか", `<p class="supporting">サブタスクも消えます。</p><div class="actions"><button type="button" class="btn" data-action="close">やめる</button><button type="button" class="btn error" data-action="delete-milestone">消す</button></div>`);
  }
  return dialogFrame("記録を消しますか", `<div class="actions"><button type="button" class="btn" data-action="close">やめる</button><button type="button" class="btn error" data-action="delete-logs">消す</button></div>`);
}

function projectDialog(id: string | null): string {
  const project = tracks.projects.find((row) => row.id === id);
  return dialogFrame(project ? "プロジェクトを編集" : "プロジェクトを追加", `<form data-form="project">
    ${textField("project-title", "名前", project?.title ?? "")}
    ${areaField("project-goal", "目標", project?.goal ?? "", 3)}
    ${dateField("project-start", "開始", project?.start_date ?? "", false)}
    ${dateField("project-end", "期限", project?.end_date ?? "", false)}
    ${textField("project-metric", "合計する指標名", project?.target_metric ?? "")}
    <div class="row-2">
      ${numberField("project-target", "目標の数値", project?.target_value == null ? "" : String(project.target_value), { min: 0 })}
      ${textField("project-unit", "単位", project?.target_unit ?? "")}
    </div>
    <p class="hint">指標名を習慣の記録と揃えると、例えば「英語」と「分」で学習時間が足されます。空なら目標の数値は使いません。</p>
    ${textField("project-tags", "タグ", (project?.tags ?? []).join("、"))}
    ${selectField("project-view", "記録の画面", viewChoices(project ?? { tags: [], view_id: null }), project?.view_id ?? "")}
    <p class="hint">タグに合うプラグインだけが選べます。ふつうの記録はいつでも使えます。</p>
    ${selectField("project-status", "状態", [{ value: "active", label: "進行中" }, { value: "paused", label: "休止" }, { value: "done", label: "終了" }], project?.status ?? "active")}
    ${areaField("project-notes", "メモ", project?.notes ?? "", 2)}
    <button class="btn filled block" type="submit">保存</button>
  </form>`);
}

function milestoneDialog(dialogState: { id: string | null; parentId: string | null }): string {
  const item = tracks.milestones.find((row) => row.id === dialogState.id);
  const parent = dialogState.parentId ?? item?.parent_id ?? null;
  return dialogFrame(parent ? "サブタスク" : "節目", `<form data-form="milestone">
    ${textField("item-title", "名前", item?.title ?? "")}
    ${dateField("item-due", "期限", item?.due_date ?? "", false)}
    ${numberField("item-progress", "進捗 %", String(item?.progress ?? 0), { min: 0, max: 100, step: "1" })}
    ${areaField("item-notes", "メモ", item?.notes ?? "", 2)}
    <button class="btn filled block" type="submit">保存</button>
  </form>`);
}

function logDialog(): string {
  return dialogFrame("記録する", `<form data-form="log">
    ${renderMetricFields(metricDraft)}
    <button class="btn filled block" type="submit">記録する</button>
  </form>`);
}

function pluginDialog(): string {
  const project = currentProject();
  const plugin = project ? resolvePlugin(recordPlugins, projectTarget(project)) : null;
  if (!plugin) return "";
  return dialogFrame(plugin.name, `<form data-form="plugin">${plugin.renderInput(pluginState)}<button class="btn filled block" type="submit">記録する</button></form>`);
}

function projectTarget(project: { tags: string[]; view_id: string | null }): PluginTarget {
  return { kind: "project", preset: null, tags: project.tags, viewId: project.view_id };
}

function viewChoices(project: { tags: string[]; view_id: string | null }): { value: string; label: string }[] {
  const target = projectTarget(project);
  return [{ value: "", label: "ふつうの記録" }, ...availablePlugins(recordPlugins, target).map((plugin) => ({ value: plugin.id, label: plugin.name }))];
}

function reflectDialog(): string {
  return dialogFrame("振り返り", `<form data-form="reflect">
    ${dateField("reflect-date", "日付", todayTokyo())}
    ${areaField("reflect-body", "振り返り", "", 4)}
    <button class="btn filled block" type="submit">残す</button>
  </form>`);
}


function currentProject(): LongProject | null {
  return tracks.projects.find((row) => row.id === view.projectId) ?? null;
}

async function onSubmit(kind: string): Promise<void> {
  if (kind === "login") return submitLogin();
  if (kind === "project") return submitProject();
  if (kind === "milestone") return submitMilestone();
  if (kind === "log") return submitLog();
  if (kind === "plugin") return submitPlugin();
  if (kind === "reflect") return submitReflect();
}

async function submitLogin(): Promise<void> {
  const email = valueOf("auth-email").trim();
  const password = valueOf("auth-password");
  tracks.authEmail = email;
  if (!email || !password) return toast("メールとパスワードを入れてください");
  const error = tracks.authMode === "signup" ? await signUpTracks(email, password) : await signInTracks(email, password);
  tracks.authNotice = error;
  renderProjects();
  if (!error) toast(tracks.authMode === "signup" ? "登録しました" : "ログインしました");
}

async function submitProject(): Promise<void> {
  const dialogState = view.dialog;
  const id = dialogState && dialogState.kind === "project" ? dialogState.id : null;
  const status = valueOf("project-status");
  if (status !== "active" && status !== "paused" && status !== "done") return toast("状態を選び直してください");
  const rawTarget = valueOf("project-target").trim();
  const metric = valueOf("project-metric").trim();
  const error = await saveProject(id, {
    title: valueOf("project-title"),
    goal: valueOf("project-goal").trim(),
    start_date: valueOf("project-start") || null,
    end_date: valueOf("project-end") || null,
    status,
    target_metric: metric || null,
    target_unit: valueOf("project-unit").trim() || null,
    target_value: rawTarget === "" ? null : Number(rawTarget),
    tags: parseTags(valueOf("project-tags")),
    view_id: acceptedViewId(recordPlugins, { kind: "project", preset: null, tags: parseTags(valueOf("project-tags")), viewId: null }, valueOf("project-view")),
    notes: valueOf("project-notes").trim() || null,
  });
  if (error) return toast(error);
  view.dialog = null;
  if (!id) {
    const created = tracks.projects[0];
    if (created) {
      location.hash = `#/p/${created.id}`;
      return;
    }
  }
  renderProjects();
  toast("保存しました");
}

async function submitMilestone(): Promise<void> {
  const project = currentProject();
  const dialogState = view.dialog;
  if (!project || !dialogState || dialogState.kind !== "milestone") return;
  const progress = Number(valueOf("item-progress") || "0");
  const parentId = dialogState.parentId;
  const error = await saveMilestone(dialogState.id, {
    project_id: project.id,
    parent_id: parentId,
    title: valueOf("item-title"),
    kind: parentId ? "subtask" : "milestone",
    due_date: valueOf("item-due") || null,
    status: progress >= 100 ? "done" : "open",
    progress,
    notes: valueOf("item-notes").trim() || null,
  });
  if (error) return toast(error);
  view.dialog = null;
  renderProjects();
  toast("保存しました");
}

async function submitLog(): Promise<void> {
  const project = currentProject();
  if (!project) return;
  metricDraft = captureMetricDraft(metricDraft, valueOf);
  const result = metricDraftToEntries(metricDraft);
  if ("error" in result) return toast(result.error);
  const error = await addLogs(result.entries.map((row) => ({ ...row, project_id: project.id, habit_id: null })));
  if (error) return toast(error);
  view.dialog = null;
  metricDraft = blankMetricDraft(todayTokyo());
  renderProjects();
  toast("記録しました");
}

async function submitPlugin(): Promise<void> {
  const project = currentProject();
  const plugin = project ? resolvePlugin(recordPlugins, projectTarget(project)) : null;
  if (!project || !plugin) return;
  const result = plugin.toEntries(pluginState, valueOf);
  if ("error" in result) return toast(result.error);
  const error = await addLogs(result.entries.map((row) => ({ ...row, project_id: project.id, habit_id: null })));
  if (error) return toast(error);
  view.dialog = null;
  pluginState = null;
  renderProjects();
  toast("記録しました");
}

async function submitReflect(): Promise<void> {
  const project = currentProject();
  if (!project) return;
  const body = valueOf("reflect-body").trim();
  if (!body) return toast("振り返りを書いてください");
  const draft = reflectionEntry(valueOf("reflect-date"), body, crypto.randomUUID());
  const error = await addLogs([{ ...draft, project_id: project.id, habit_id: null }]);
  if (error) return toast(error);
  view.dialog = null;
  renderProjects();
  toast("残しました");
}

function toast(message: string): void {
  view.toast = message;
  renderProjects();
  window.setTimeout(() => {
    if (view.toast !== message) return;
    view.toast = null;
    document.querySelector(".snackbar")?.remove();
  }, 2400);
}

export function bindProjects(): void {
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
    syncProjectHash();
    view.dialog = null;
    setTracksMenuOpen(false);
    renderProjects();
  });
  document.addEventListener("keydown", (event) => {
    if (event.key !== "Escape") return;
    if (view.dialog) {
      view.dialog = null;
      renderProjects();
      return;
    }
    if (tracksMenuOpen()) {
      setTracksMenuOpen(false);
      renderProjects();
    }
  });
}

async function onAction(action: string, el: HTMLElement): Promise<void> {
  if (handleTracksMenuAction(action)) {
    if (action === "menu") view.dialog = null;
    renderProjects();
    return;
  }
  if (action === "close") {
    view.dialog = null;
    renderProjects();
    return;
  }
  if (action === "back") {
    location.hash = "#/";
    return;
  }
  if (action === "open") {
    location.hash = `#/p/${el.dataset.id ?? ""}`;
    return;
  }
  if (action === "add") {
    view.dialog = { kind: "project", id: null };
    renderProjects();
    return;
  }
  if (action === "edit") {
    if (!view.projectId) return;
    view.dialog = { kind: "project", id: view.projectId };
    renderProjects();
    return;
  }
  if (action === "add-milestone") {
    view.dialog = { kind: "milestone", id: null, parentId: null };
    renderProjects();
    return;
  }
  if (action === "add-subtask") {
    view.dialog = { kind: "milestone", id: null, parentId: el.dataset.id ?? null };
    renderProjects();
    return;
  }
  if (action === "edit-item") {
    const item = tracks.milestones.find((row) => row.id === el.dataset.id);
    if (!item) return;
    view.dialog = { kind: "milestone", id: item.id, parentId: item.parent_id };
    renderProjects();
    return;
  }
  if (action === "open-log") {
    metricDraft = blankMetricDraft(todayTokyo());
    view.dialog = { kind: "log" };
    renderProjects();
    return;
  }
  if (action === "open-plugin") {
    const project = currentProject();
    const plugin = project ? resolvePlugin(recordPlugins, projectTarget(project)) : null;
    if (!plugin) return;
    pluginState = plugin.createState();
    view.dialog = { kind: "plugin" };
    renderProjects();
    return;
  }
  if (view.dialog?.kind === "plugin") {
    const project = currentProject();
    const plugin = project ? resolvePlugin(recordPlugins, projectTarget(project)) : null;
    const next = plugin?.onAction?.(action, el.dataset, pluginState, valueOf);
    if (next != null) {
      pluginState = next;
      renderProjects();
      return;
    }
  }
  if (action === "open-reflect") {
    view.dialog = { kind: "reflect" };
    renderProjects();
    return;
  }
  if (action === "add-metric") {
    metricDraft = captureMetricDraft(metricDraft, valueOf);
    metricDraft.rows.push({ name: "", value: "", unit: "", memo: "" });
    renderProjects();
    return;
  }
  if (action === "save-progress") {
    const item = tracks.milestones.find((row) => row.id === el.dataset.id);
    if (!item) return;
    const progress = Number(valueOf(`progress-${item.id}`));
    if (!Number.isFinite(progress)) return toast("進捗は0から100です");
    const error = await saveMilestone(item.id, {
      ...item,
      progress,
      status: progress >= 100 ? "done" : item.status === "done" ? "open" : item.status,
    });
    if (error) return toast(error);
    renderProjects();
    toast("進捗を保存しました");
    return;
  }
  if (action === "toggle-item") {
    const item = tracks.milestones.find((row) => row.id === el.dataset.id);
    if (!item) return;
    const status: MilestoneStatus = item.status === "done" ? "open" : "done";
    const error = await saveMilestone(item.id, {
      ...item,
      status,
      progress: status === "done" ? 100 : 0,
    });
    if (error) return toast(error);
    renderProjects();
    return;
  }
  if (action === "ask-delete-project") {
    view.dialog = { kind: "delete-project" };
    renderProjects();
    return;
  }
  if (action === "ask-delete-item") {
    view.dialog = { kind: "delete-milestone", id: el.dataset.id ?? "" };
    renderProjects();
    return;
  }
  if (action === "ask-delete-logs") {
    view.dialog = { kind: "delete-logs", ids: (el.dataset.ids ?? "").split(",").filter(Boolean) };
    renderProjects();
    return;
  }
  if (action === "delete-project") {
    if (!view.projectId) return;
    const error = await deleteProject(view.projectId);
    if (error) return toast(error);
    view.dialog = null;
    location.hash = "#/";
    toast("消しました");
    return;
  }
  if (action === "delete-milestone") {
    const dialogState = view.dialog;
    if (!dialogState || dialogState.kind !== "delete-milestone") return;
    const error = await deleteMilestone(dialogState.id);
    if (error) return toast(error);
    view.dialog = null;
    renderProjects();
    toast("消しました");
    return;
  }
  if (action === "delete-logs") {
    const dialogState = view.dialog;
    if (!dialogState || dialogState.kind !== "delete-logs") return;
    const error = await deleteLogs(dialogState.ids);
    if (error) return toast(error);
    view.dialog = null;
    renderProjects();
    toast("消しました");
    return;
  }
  if (action === "auth-mode") {
    tracks.authMode = el.dataset.mode === "signup" ? "signup" : "login";
    tracks.authNotice = null;
    renderProjects();
    return;
  }
  if (action === "magic") {
    const email = valueOf("auth-email").trim();
    tracks.authEmail = email;
    if (!email) return toast("メールアドレスを入れてください");
    const error = await magicTracks(email);
    tracks.authNotice = error ?? "ログイン用のメールを送りました";
    renderProjects();
    return;
  }
  if (action === "sign-out") {
    await signOutTracks();
    renderProjects();
  }
}
