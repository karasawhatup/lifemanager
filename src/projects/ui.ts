import { shortMonthDay, todayTokyo, weekdayOf } from "../time";
import {
  PRESET_LABEL,
  TIME_METRIC,
  describeEntries,
  formatDuration,
  formatQuantity,
  groupRecords,
  layoutSkillTree,
  projectProgress,
  skillNodeState,
  reflectionEntry,
  timeEntry,
  wouldCycle,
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
  noteTracksSave,
  resetPasswordTracks,
  saveMilestone,
  saveProject,
  signInTracks,
  signOutTracks,
  signUpTracks,
  tracks,
  updatePasswordTracks,
} from "../tracks/session";
import type { LongProject, Milestone, MilestoneStatus, ProjectStatus } from "../tracks/types";
import { bindSkillTree, renderSkillTree, resetSkillCamera, skillTreeConsumedClick } from "./skill-tree";

type Dialog =
  | null
  | { kind: "project"; id: string | null }
  | { kind: "goal"; id: string }
  | { kind: "milestone"; id: string | null; parentId: string | null }
  | { kind: "link"; id: string }
  | { kind: "time" }
  | { kind: "log" }
  | { kind: "plugin" }
  | { kind: "reflect" }
  | { kind: "delete-project" }
  | { kind: "delete-milestone"; id: string }
  | { kind: "delete-logs"; ids: string[] };

const view: { projectId: string | null; selectedId: string | null; dialog: Dialog; toast: string | null } = {
  projectId: null,
  selectedId: null,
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
  bindSkillTree();
  document.title = view.projectId ? "長期プロジェクト" : "長期プロジェクト";
}

function page(): string {
  if (tracks.mode === "live" && (!tracks.email || tracks.authMode === "recover")) return loginView("長期プロジェクト", "projects");
  const project = tracks.projects.find((row) => row.id === view.projectId) ?? null;
  const body = project ? detail(project) : list();
  return `${shell(project ? project.title : "長期プロジェクト", body, { app: "projects", detail: Boolean(project), fabLabel: project ? null : "プロジェクトを追加" })}${dialog()}${snack(view.toast)}`;
}

function list(): string {
  const active = tracks.projects.filter((row) => row.status !== "done");
  const done = tracks.projects.filter((row) => row.status === "done");
  const cards = active.map((project) => projectCard(project)).join("");
  const rest = done.length ? `<p class="kicker">終えたもの</p>${done.map((project) => projectCard(project)).join("")}` : "";
  const empty = tracks.projects.length === 0 ? `<p class="empty">資格や学期の目標を置くと、目標期間、合計時間、スキルツリーがここに残ります。</p>` : "";
  return `<p class="supporting">目標と達成期間、かけた合計時間、中間目標のスキルツリー。つながった習慣の分数も合計に入ります。</p>
    ${empty}${cards}${rest}
    ${tracks.mode === "live" ? `<button type="button" class="btn" data-action="sign-out">ログアウト</button>` : ""}`;
}

function projectCard(project: LongProject): string {
  const progress = progressOf(project);
  const when = periodLabel(project);
  return `<button type="button" class="link-card" data-action="open" data-id="${esc(project.id)}">
    <span class="kicker">${esc(statusLabel(project.status))} · ${esc(when)}</span>
    <strong>${esc(project.title)}</strong>
    ${meter(progress.overallPercent)}
    <p class="meta">全体 ${progress.overallPercent == null ? "未設定" : `${progress.overallPercent}%`} · ${esc(progress.timeSpent.label)}</p>
  </button>`;
}

function detail(project: LongProject): string {
  const progress = progressOf(project);
  const items = projectItems(project.id);
  const selected = items.find((item) => item.id === view.selectedId) ?? currentNode(items);
  if (selected && view.selectedId !== selected.id) view.selectedId = selected.id;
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
  const target = project.target_metric
    ? `${project.target_metric} ${formatQuantity(progress.targetTotal ?? 0, project.target_unit)} / ${formatQuantity(project.target_value ?? 0, project.target_unit)}`
    : "目標の数値はまだありません";
  return `<p class="kicker">${esc(statusLabel(project.status))}</p>
    ${goalFrame(project)}
    ${timeFrame(project, progress.timeSpent)}
    ${treeFrame(items, selected, progress.overallPercent, progress.milestonePercent)}
    <p class="meta">${esc(target)}
      ${progress.targetPercent == null ? "" : ` · 目標 ${progress.targetPercent}%`}</p>
    <div class="actions">
      ${(() => {
        const plugin = resolvePlugin(recordPlugins, projectTarget(project));
        return plugin ? `<button type="button" class="btn filled" data-action="open-plugin">${esc(plugin.name)}で記録</button><button type="button" class="btn" data-action="open-log">ふつうの記録</button>` : `<button type="button" class="btn filled" data-action="open-log">記録する</button>`;
      })()}
      <button type="button" class="btn tonal" data-action="open-reflect">振り返り</button>
      <button type="button" class="btn" data-action="edit">編集</button>
      <button type="button" class="btn error" data-action="ask-delete-project">削除</button>
    </div>
    <h2 class="kicker">つながっている習慣</h2>
    ${habits || `<p class="hint">習慣の画面で、このプロジェクトを選ぶと、その記録が合計時間と目標に足されます。</p>`}
    ${totals ? `<h2 class="kicker">指標の合計</h2>${totals}` : ""}
    <h2 class="kicker">記録</h2>
    ${recordHtml || `<p class="hint">プロジェクト自身の記録です。時間の記録は上の合計に入っています。</p>`}
    <h2 class="kicker">振り返り</h2>
    ${reflectionHtml || `<p class="hint">区切りで、短く残せます。</p>`}
    ${project.notes ? `<p class="meta">${esc(project.notes)}</p>` : ""}`;
}

function goalFrame(project: LongProject): string {
  const remain = remainingLabel(project);
  return `<section class="frame goal-frame" aria-labelledby="goal-title">
    <div class="frame-head">
      <p class="kicker" id="goal-title">目標 · 目標達成期間</p>
      <button type="button" class="btn" data-action="edit-goal">設定</button>
    </div>
    <p class="goal-text">${esc(project.goal || "目標の文章はまだありません。")}</p>
    <dl class="period-grid">
      <div><dt>開始</dt><dd>${project.start_date ? esc(project.start_date) : "未設定"}</dd></div>
      <div><dt>達成期限</dt><dd>${project.end_date ? esc(project.end_date) : "未設定"}</dd></div>
      <div><dt>期間</dt><dd>${esc(periodSpan(project))}</dd></div>
      <div><dt>残り</dt><dd>${esc(remain)}</dd></div>
    </dl>
  </section>`;
}

function timeFrame(project: LongProject, spent: ReturnType<typeof progressOf>["timeSpent"]): string {
  return `<section class="frame time-frame" aria-labelledby="time-title">
    <div class="frame-head">
      <p class="kicker" id="time-title">プロジェクトにかけた合計時間</p>
      <button type="button" class="btn filled" data-action="open-time">時間を記録</button>
    </div>
    <p class="time-total">${esc(spent.label)}</p>
    <p class="meta">このプロジェクト ${esc(formatDuration(spent.projectMinutes))} · つながった習慣 ${esc(formatDuration(spent.habitMinutes))}</p>
    <p class="hint">時間と分で記録すると、単位は分の「${esc(TIME_METRIC)}」として残ります。学習の分数なども合計に入ります。</p>
    ${project.target_metric && project.target_unit && /分|時間|min|hour/i.test(project.target_unit) ? `<p class="meta">目標の指標 ${esc(project.target_metric)} も、同じ時間の記録から進みます。</p>` : ""}
  </section>`;
}

function treeFrame(
  items: Milestone[],
  selected: Milestone | null,
  overall: number | null,
  milestone: number | null,
): string {
  const tree = layoutSkillTree(items);
  const current = tree.nodes.filter((node) => node.state === "current");
  const open = tree.nodes.filter((node) => node.state === "open");
  const reach = current[0] ?? open[0] ?? tree.nodes.find((node) => node.state === "done") ?? null;
  return `<section class="frame tree-frame" aria-labelledby="tree-title">
    <div class="frame-head">
      <p class="kicker" id="tree-title">スキルツリー · 目標達成度</p>
      <button type="button" class="btn" data-action="add-milestone">中間目標を追加</button>
    </div>
    ${meter(overall ?? milestone)}
    <p class="meta">全体 ${overall == null ? "未設定" : `${overall}%`}${milestone == null ? "" : ` · ツリー ${milestone}%`}</p>
    <p class="reach">現在の到達点 · ${reach ? `${esc(reach.title)}（${esc(stateLabel(reach.state))}）` : "まだノードがありません"}</p>
    ${renderSkillTree(items, selected?.id ?? null)}
    ${selected ? nodePanel(selected, items) : `<p class="hint">ノードを選ぶと、進行・編集・つなぎ替えができます。</p>`}
    <p class="hint">親が終わると次のノードが解放されます。深い枝は project_skill_tree.sql を実行すると保存できます。</p>
  </section>`;
}

function nodePanel(item: Milestone, items: Milestone[]): string {
  const state = skillNodeState(item, items);
  const parent = items.find((row) => row.id === item.parent_id);
  return `<article class="node-panel ${state}">
    <p class="kicker">${esc(stateLabel(state))}${item.due_date ? ` · 期限 ${esc(shortMonthDay(item.due_date))}` : ""}</p>
    <h3>${esc(item.title)}</h3>
    ${meter(item.status === "done" ? 100 : item.progress)}
    <p class="meta">進捗 ${item.status === "done" ? 100 : item.progress}%${parent ? ` · 親 ${esc(parent.title)}` : " · 根"}</p>
    ${
      state === "locked"
        ? `<p class="hint">前提のノードを完了すると解放されます。</p>`
        : `<div class="row-2">
      ${numberField(`progress-${item.id}`, "進捗 %", String(item.progress), { min: 0, max: 100, step: "1" })}
      <div class="actions"><button type="button" class="btn" data-action="save-progress" data-id="${esc(item.id)}">進捗を保存</button></div>
    </div>`
    }
    <div class="actions">
      ${state === "locked" ? "" : `<button type="button" class="btn filled" data-action="advance-item" data-id="${esc(item.id)}">${item.status === "done" ? "未了に戻す" : "進める"}</button>`}
      <button type="button" class="btn" data-action="toggle-item" data-id="${esc(item.id)}">${item.status === "done" ? "未了に戻す" : "完了"}</button>
      <button type="button" class="btn" data-action="add-subtask" data-id="${esc(item.id)}">枝を足す</button>
      <button type="button" class="btn" data-action="link-item" data-id="${esc(item.id)}">つなぐ</button>
      <button type="button" class="btn" data-action="edit-item" data-id="${esc(item.id)}">編集</button>
      <button type="button" class="btn error" data-action="ask-delete-item" data-id="${esc(item.id)}">削除</button>
    </div>
  </article>`;
}

function projectItems(projectId: string): Milestone[] {
  return tracks.milestones
    .filter((item) => item.project_id === projectId)
    .sort((a, b) => a.sort_order - b.sort_order || a.title.localeCompare(b.title, "ja"));
}

function currentNode(items: Milestone[]): Milestone | null {
  return items.find((item) => skillNodeState(item, items) === "current")
    ?? items.find((item) => skillNodeState(item, items) === "open")
    ?? items[0]
    ?? null;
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

function stateLabel(state: string): string {
  if (state === "done") return "完了";
  if (state === "current") return "進行中";
  if (state === "locked") return "未解放";
  return "解放";
}

function periodLabel(project: LongProject): string {
  if (project.start_date && project.end_date) return `${shortMonthDay(project.start_date)}–${shortMonthDay(project.end_date)}`;
  if (project.end_date) return `期限 ${shortMonthDay(project.end_date)}`;
  if (project.start_date) return `開始 ${shortMonthDay(project.start_date)}`;
  return "期間未設定";
}

function periodSpan(project: LongProject): string {
  if (!project.start_date || !project.end_date) return "未設定";
  const days = dayDiff(project.start_date, project.end_date) + 1;
  return `${days}日`;
}

function remainingLabel(project: LongProject): string {
  if (!project.end_date) return "期限なし";
  const left = dayDiff(todayTokyo(), project.end_date);
  if (left > 0) return `あと${left}日`;
  if (left === 0) return "今日が期限";
  return `${Math.abs(left)}日過ぎています`;
}

function dayDiff(from: string, to: string): number {
  const a = Date.parse(`${from}T00:00:00Z`);
  const b = Date.parse(`${to}T00:00:00Z`);
  return Math.round((b - a) / 86_400_000);
}

function dialog(): string {
  const dialogState = view.dialog;
  if (!dialogState) return "";
  if (dialogState.kind === "project") return projectDialog(dialogState.id);
  if (dialogState.kind === "goal") return goalDialog(dialogState.id);
  if (dialogState.kind === "milestone") return milestoneDialog(dialogState);
  if (dialogState.kind === "link") return linkDialog(dialogState.id);
  if (dialogState.kind === "time") return timeDialog();
  if (dialogState.kind === "log") return logDialog();
  if (dialogState.kind === "plugin") return pluginDialog();
  if (dialogState.kind === "reflect") return reflectDialog();
  if (dialogState.kind === "delete-project") {
    return dialogFrame("プロジェクトを消しますか", `<p class="supporting">節目と、このプロジェクト自身の記録も消えます。つながった習慣と、その記録は残ります。</p><div class="actions"><button type="button" class="btn" data-action="close">やめる</button><button type="button" class="btn error" data-action="delete-project">消す</button></div>`);
  }
  if (dialogState.kind === "delete-milestone") {
    return dialogFrame("ノードを消しますか", `<p class="supporting">つながった枝も消えます。</p><div class="actions"><button type="button" class="btn" data-action="close">やめる</button><button type="button" class="btn error" data-action="delete-milestone">消す</button></div>`);
  }
  return dialogFrame("記録を消しますか", `<div class="actions"><button type="button" class="btn" data-action="close">やめる</button><button type="button" class="btn error" data-action="delete-logs">消す</button></div>`);
}

function projectDialog(id: string | null): string {
  const project = tracks.projects.find((row) => row.id === id);
  return dialogFrame(project ? "プロジェクトを編集" : "プロジェクトを追加", `<form data-form="project">
    ${textField("project-title", "名前", project?.title ?? "")}
    ${areaField("project-goal", "目標", project?.goal ?? "", 3)}
    ${dateField("project-start", "開始", project?.start_date ?? "", false)}
    ${dateField("project-end", "達成期限", project?.end_date ?? "", false)}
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

function goalDialog(id: string): string {
  const project = tracks.projects.find((row) => row.id === id);
  if (!project) return "";
  return dialogFrame("目標と達成期間", `<form data-form="goal">
    ${areaField("project-goal", "目標", project.goal, 3)}
    ${dateField("project-start", "開始", project.start_date ?? "", false)}
    ${dateField("project-end", "達成期限", project.end_date ?? "", false)}
    <button class="btn filled block" type="submit">保存</button>
  </form>`);
}

function milestoneDialog(dialogState: { id: string | null; parentId: string | null }): string {
  const item = tracks.milestones.find((row) => row.id === dialogState.id);
  const parent = dialogState.parentId ?? item?.parent_id ?? null;
  const project = currentProject();
  const parents = project
    ? [{ value: "", label: "根（親なし）" }, ...projectItems(project.id).filter((row) => row.id !== item?.id).map((row) => ({ value: row.id, label: row.title }))]
    : [{ value: "", label: "根（親なし）" }];
  return dialogFrame(item ? "ノードを編集" : parent ? "枝を追加" : "中間目標", `<form data-form="milestone">
    ${textField("item-title", "名前", item?.title ?? "")}
    ${selectField("item-parent", "親ノード", parents, parent ?? "")}
    ${dateField("item-due", "期限", item?.due_date ?? "", false)}
    ${numberField("item-progress", "進捗 %", String(item?.progress ?? 0), { min: 0, max: 100, step: "1" })}
    ${areaField("item-notes", "メモ", item?.notes ?? "", 2)}
    <button class="btn filled block" type="submit">保存</button>
  </form>`);
}

function linkDialog(id: string): string {
  const item = tracks.milestones.find((row) => row.id === id);
  const project = currentProject();
  if (!item || !project) return "";
  const parents = [{ value: "", label: "根（親なし）" }, ...projectItems(project.id).filter((row) => row.id !== item.id).map((row) => ({ value: row.id, label: row.title }))];
  const others = projectItems(project.id).filter((row) => row.id !== item.id);
  const checks = others
    .map((row) => {
      const on = item.prereq_ids.includes(row.id);
      return `<label class="check-line"><input type="checkbox" name="prereq" value="${esc(row.id)}"${on ? " checked" : ""} /> ${esc(row.title)}</label>`;
    })
    .join("");
  return dialogFrame("つなぐ", `<form data-form="link">
    ${selectField("item-parent", "親ノード", parents, item.parent_id ?? "")}
    <p class="hint">親以外の前提。すべて完了するまで、このノードは未解放です。</p>
    <div class="check-list">${checks || `<p class="hint">ほかのノードはまだありません。</p>`}</div>
    <button class="btn filled block" type="submit">つなぐ</button>
  </form>`);
}

function timeDialog(): string {
  return dialogFrame("時間を記録", `<form data-form="time">
    ${dateField("time-date", "日付", todayTokyo())}
    <div class="row-2">
      ${numberField("time-hours", "時間", "0", { min: 0, max: 24, step: "1" })}
      ${numberField("time-minutes", "分", "0", { min: 0, max: 59, step: "1" })}
    </div>
    ${textField("time-memo", "メモ", "")}
    <p class="hint">1時間30分なら、時間に1、分に30。合計は分で保存され、上の合計時間がすぐ変わります。</p>
    <button class="btn filled block" type="submit">記録する</button>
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
  if (kind === "reset") return submitReset();
  if (kind === "recover") return submitRecover();
  if (kind === "project") return submitProject();
  if (kind === "goal") return submitGoal();
  if (kind === "milestone") return submitMilestone();
  if (kind === "link") return submitLink();
  if (kind === "time") return submitTime();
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

async function submitReset(): Promise<void> {
  const email = valueOf("auth-email").trim();
  tracks.authEmail = email;
  const error = await resetPasswordTracks(email);
  tracks.authNotice = error ?? "パスワード再設定のメールを送りました。届いたリンクを開いて、新しいパスワードを入れてください。";
  renderProjects();
}

async function submitRecover(): Promise<void> {
  const error = await updatePasswordTracks(valueOf("auth-password"));
  if (error) {
    tracks.authNotice = error;
    renderProjects();
    return;
  }
  renderProjects();
  toast("パスワードを更新しました");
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
  if (error) {
    noteTracksSave(error);
    renderProjects();
    return toast(error);
  }
  noteTracksSave(null);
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

async function submitGoal(): Promise<void> {
  const project = currentProject();
  if (!project) return;
  const error = await saveProject(project.id, {
    title: project.title,
    goal: valueOf("project-goal").trim(),
    start_date: valueOf("project-start") || null,
    end_date: valueOf("project-end") || null,
    status: project.status,
    target_metric: project.target_metric,
    target_unit: project.target_unit,
    target_value: project.target_value,
    tags: project.tags,
    view_id: project.view_id,
    notes: project.notes,
  });
  if (error) return toast(error);
  view.dialog = null;
  renderProjects();
  toast("目標と期間を保存しました");
}

async function submitMilestone(): Promise<void> {
  const project = currentProject();
  const dialogState = view.dialog;
  if (!project || !dialogState || dialogState.kind !== "milestone") return;
  const progress = Number(valueOf("item-progress") || "0");
  const parentId = valueOf("item-parent") || null;
  if (dialogState.id && wouldCycle(tracks.milestones, dialogState.id, parentId)) return toast("輪になるつなぎ方はできません");
  const current = tracks.milestones.find((row) => row.id === dialogState.id);
  const error = await saveMilestone(dialogState.id, {
    project_id: project.id,
    parent_id: parentId,
    title: valueOf("item-title"),
    kind: parentId ? "subtask" : "milestone",
    due_date: valueOf("item-due") || null,
    status: progress >= 100 ? "done" : "open",
    progress,
    notes: valueOf("item-notes").trim() || null,
    prereq_ids: current?.prereq_ids ?? [],
  });
  if (error) return toast(error);
  view.dialog = null;
  renderProjects();
  toast("保存しました");
}

async function submitLink(): Promise<void> {
  const dialogState = view.dialog;
  if (!dialogState || dialogState.kind !== "link") return;
  const item = tracks.milestones.find((row) => row.id === dialogState.id);
  if (!item) return;
  const parentId = valueOf("item-parent") || null;
  if (wouldCycle(tracks.milestones, item.id, parentId)) return toast("輪になるつなぎ方はできません");
  const prereq = [...document.querySelectorAll<HTMLInputElement>('input[name="prereq"]:checked')].map((el) => el.value);
  const error = await saveMilestone(item.id, {
    ...item,
    parent_id: parentId,
    kind: parentId ? "subtask" : "milestone",
    prereq_ids: prereq,
  });
  if (error) return toast(error);
  view.dialog = null;
  renderProjects();
  toast("つなぎました");
}

async function submitTime(): Promise<void> {
  const project = currentProject();
  if (!project) return;
  const hours = Number(valueOf("time-hours") || "0");
  const minutes = Number(valueOf("time-minutes") || "0");
  if (!Number.isFinite(hours) || !Number.isFinite(minutes) || hours < 0 || minutes < 0) return toast("時間と分を確認してください");
  if (hours === 0 && minutes === 0) return toast("時間か分を入れてください");
  if (minutes > 59) return toast("分は0から59です");
  const draft = timeEntry(valueOf("time-date") || todayTokyo(), hours, minutes, valueOf("time-memo"), crypto.randomUUID());
  const error = await addLogs([{ ...draft, project_id: project.id, habit_id: null }]);
  if (error) return toast(error);
  view.dialog = null;
  renderProjects();
  toast("時間を記録しました");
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
    if (skillTreeConsumedClick()) return;
    const el = target.closest("[data-action]");
    if (!(el instanceof Element)) return;
    void onAction(el.getAttribute("data-action") ?? "", el);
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
    view.selectedId = null;
    setTracksMenuOpen(false);
    resetSkillCamera();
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

async function onAction(action: string, el: Element): Promise<void> {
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
    location.hash = `#/p/${el.getAttribute("data-id") ?? ""}`;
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
  if (action === "edit-goal") {
    if (!view.projectId) return;
    view.dialog = { kind: "goal", id: view.projectId };
    renderProjects();
    return;
  }
  if (action === "select-node") {
    view.selectedId = el.getAttribute("data-id");
    renderProjects();
    return;
  }
  if (action === "add-milestone") {
    view.dialog = { kind: "milestone", id: null, parentId: null };
    renderProjects();
    return;
  }
  if (action === "add-subtask") {
    view.dialog = { kind: "milestone", id: null, parentId: el.getAttribute("data-id") };
    renderProjects();
    return;
  }
  if (action === "edit-item") {
    const item = tracks.milestones.find((row) => row.id === el.getAttribute("data-id"));
    if (!item) return;
    view.dialog = { kind: "milestone", id: item.id, parentId: item.parent_id };
    renderProjects();
    return;
  }
  if (action === "link-item") {
    view.dialog = { kind: "link", id: el.getAttribute("data-id") ?? "" };
    renderProjects();
    return;
  }
  if (action === "open-time") {
    view.dialog = { kind: "time" };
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
    const data = el instanceof HTMLElement || el instanceof SVGElement ? { ...el.dataset } : {};
    const next = plugin?.onAction?.(action, data, pluginState, valueOf);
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
    const item = tracks.milestones.find((row) => row.id === el.getAttribute("data-id"));
    if (!item) return;
    const items = projectItems(item.project_id);
    if (skillNodeState(item, items) === "locked") return toast("前提のノードを完了すると解放されます");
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
  if (action === "advance-item" || action === "toggle-item") {
    const item = tracks.milestones.find((row) => row.id === el.getAttribute("data-id"));
    if (!item) return;
    const items = projectItems(item.project_id);
    if (item.status !== "done" && skillNodeState(item, items) === "locked") return toast("前提のノードを完了すると解放されます");
    if (action === "advance-item" && item.status !== "done") {
      const next = Math.min(100, item.progress + 20);
      const error = await saveMilestone(item.id, {
        ...item,
        progress: next,
        status: next >= 100 ? "done" : "open",
      });
      if (error) return toast(error);
      renderProjects();
      toast(next >= 100 ? "完了しました" : "進めました");
      return;
    }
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
    view.dialog = { kind: "delete-milestone", id: el.getAttribute("data-id") ?? "" };
    renderProjects();
    return;
  }
  if (action === "ask-delete-logs") {
    view.dialog = { kind: "delete-logs", ids: (el.getAttribute("data-ids") ?? "").split(",").filter(Boolean) };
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
    view.selectedId = null;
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
    const mode = el.getAttribute("data-mode");
    tracks.authMode = mode === "signup" || mode === "reset" || mode === "recover" ? mode : "login";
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
