import type { EntryDraft } from "../../supabase/functions/_shared/mcp/tracks-logic";
import { dateField, numberField, textField } from "./kit";

export type MetricRow = { name: string; value: string; unit: string; memo: string };
export type MetricDraft = { date: string; rows: MetricRow[] };

export function blankMetricDraft(date: string): MetricDraft {
  return { date, rows: [{ name: "", value: "", unit: "", memo: "" }] };
}

export function renderMetricFields(draft: MetricDraft): string {
  const rows = draft.rows
    .map(
      (row, index) => `<div class="set-card">
        ${textField(`metric-${index}-name`, "指標の名前", row.name)}
        <div class="row-2">
          ${numberField(`metric-${index}-value`, "数値", row.value, { min: 0, max: 100000000 })}
          ${textField(`metric-${index}-unit`, "単位", row.unit)}
        </div>
        ${textField(`metric-${index}-memo`, "メモ", row.memo)}
      </div>`,
    )
    .join("");
  return `${dateField("metric-date", "日付", draft.date)}
    ${rows}
    <button type="button" class="btn" data-action="add-metric">指標を追加</button>
    <p class="hint">日付、指標の名前、数値、単位、メモです。どの種類でも、この形で残ります。</p>`;
}

export function captureMetricDraft(draft: MetricDraft, read: (id: string) => string): MetricDraft {
  return {
    date: read("metric-date") || draft.date,
    rows: draft.rows.map((_row, index) => ({
      name: read(`metric-${index}-name`),
      value: read(`metric-${index}-value`),
      unit: read(`metric-${index}-unit`),
      memo: read(`metric-${index}-memo`),
    })),
  };
}

export function metricDraftToEntries(draft: MetricDraft): { entries: EntryDraft[] } | { error: string } {
  const group = crypto.randomUUID();
  const entries: EntryDraft[] = [];
  for (const row of draft.rows) {
    const name = row.name.trim();
    if (!name && !row.value.trim() && !row.memo.trim()) continue;
    if (!name) return { error: "指標の名前を入れてください" };
    const value = row.value.trim() === "" ? null : Number(row.value);
    if (value != null && !Number.isFinite(value)) return { error: "数値を確認してください" };
    entries.push({
      logged_on: draft.date,
      metric_name: name,
      value,
      unit: row.unit.trim() || null,
      memo: row.memo.trim() || null,
      group_key: group,
    });
  }
  if (entries.length === 0) return { error: "記録する内容を入れてください" };
  return { entries };
}
