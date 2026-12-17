import { eq, isNull, type Row, type Store } from "./db.ts";

export type UndoResult = { ok: true; summary: string } | { ok: false; error: string };

const RESTORE_TABLES = new Set([
  "schedule_blocks",
  "todos",
  "wishes",
  "wake_sleep_logs",
  "change_requests",
  "travel_times",
  "long_projects",
  "project_milestones",
  "habit_tasks",
  "life_logs",
  "eng_expressions",
  "eng_resources",
  "eng_questions",
  "eng_essays",
  "eng_assignments",
]);

type LogRow = {
  id: string;
  action: "insert" | "update" | "delete";
  table_name: string;
  row_id: string;
  before: Row | null;
  after: Row | null;
  tool: string;
};

export function asLog(row: Row | undefined): LogRow | null {
  if (!row) return null;
  const action = row.action === "insert" || row.action === "update" || row.action === "delete" ? row.action : null;
  const table = typeof row.table_name === "string" ? row.table_name : "";
  const id = typeof row.id === "string" ? row.id : "";
  const rowId = typeof row.row_id === "string" ? row.row_id : "";
  if (!action || !RESTORE_TABLES.has(table) || !id || !rowId) return null;
  return {
    id,
    action,
    table_name: table,
    row_id: rowId,
    before: row.before && typeof row.before === "object" && !Array.isArray(row.before) ? (row.before as Row) : null,
    after: row.after && typeof row.after === "object" && !Array.isArray(row.after) ? (row.after as Row) : null,
    tool: typeof row.tool === "string" ? row.tool : "mcp",
  };
}

function titleOf(row: Row | null): string {
  if (!row) return "";
  const title = row.title ?? row.metric_name ?? row.term ?? row.question ?? row.body;
  return typeof title === "string" ? title.replace(/\s+/g, " ").trim().slice(0, 80) : "";
}

function withoutIds(row: Row): Row {
  const patch: Row = {};
  for (const [key, value] of Object.entries(row)) {
    if (key === "id" || key === "owner_id") continue;
    patch[key] = value;
  }
  return patch;
}

export async function undoLastChange(db: Store, ownerId: string, now: Date): Promise<UndoResult> {
  let rows: Row[];
  try {
    rows = await db.select("mcp_change_log", {
      filters: [eq("owner_id", ownerId), isNull("undone_at")],
      order: [{ column: "n", ascending: false }],
      limit: 1,
    });
  } catch {
    return { ok: false, error: "変更の記録がまだありません。運営者が supabase/public_release.sql を SQL Editor で一度実行してください。" };
  }
  const entry = asLog(rows[0]);
  if (!entry) return { ok: false, error: "戻せる変更はまだありません。 / Nothing to undo." };

  try {
    if (entry.action === "insert") {
      const removed = await db.remove(entry.table_name, [eq("owner_id", ownerId), eq("id", entry.row_id)]);
      if (removed.length === 0) return { ok: false, error: "戻す行がすでにありません。 / That row is already gone." };
    } else if (entry.action === "delete") {
      if (!entry.before) return { ok: false, error: "消す前の内容が残っていないので戻せません。" };
      await db.insert(entry.table_name, { ...entry.before, id: entry.row_id, owner_id: ownerId });
    } else {
      if (!entry.before) return { ok: false, error: "変更前の内容が残っていないので戻せません。" };
      const updated = await db.update(entry.table_name, [eq("owner_id", ownerId), eq("id", entry.row_id)], withoutIds(entry.before));
      if (updated.length === 0) return { ok: false, error: "戻す行が見つかりません。 / That row was not found." };
    }
    await db.update("mcp_change_log", [eq("id", entry.id), eq("owner_id", ownerId)], { undone_at: now.toISOString() });
  } catch {
    return { ok: false, error: "戻せませんでした。行の形が変わっていることがあります。 / Could not undo that change." };
  }

  const label = entry.action === "insert" ? "追加" : entry.action === "delete" ? "削除" : "更新";
  const title = titleOf(entry.action === "insert" ? entry.after : entry.before);
  return {
    ok: true,
    summary: `${entry.tool} の${label}を戻しました${title ? `（${title}）` : ""}。 / Reverted the latest ${entry.action}.`,
  };
}
