import { eq, type Filter, type Order, type Row, type Store } from "./db.ts";
import { ToolError } from "./validate.ts";

export type Ctx = {
  db: Store;
  ownerId: string;
  now: Date;
  tokenId?: string;
  toolName?: string;
  skipLog?: boolean;
};

const LOG_TABLES = new Set([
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

let logSeq = 0;

async function recordChange(ctx: Ctx, action: "insert" | "update" | "delete", table: string, rowId: string, before: Row | null, after: Row | null): Promise<void> {
  if (ctx.skipLog || !LOG_TABLES.has(table)) return;
  logSeq = (logSeq + 1) % 1000;
  try {
    await ctx.db.insert("mcp_change_log", {
      owner_id: ctx.ownerId,
      token_id: ctx.tokenId ?? null,
      tool: (ctx.toolName ?? "mcp").slice(0, 80),
      table_name: table,
      row_id: rowId,
      action,
      before,
      after,
      undone_at: null,
      n: ctx.now.getTime() * 1000 + logSeq,
    });
  } catch {
    // 記録表がまだ無いときも、本体の書き込みは残す。
  }
}

const CLIP_KEYS = new Set([
  "original_text",
  "corrected_text",
  "explanation",
  "question",
  "answer",
  "instructions",
  "feedback",
  "note",
  "notes",
  "content",
  "memo",
  "goal",
  "body",
  "bot_response",
  "meaning",
  "example",
  "recognized_text",
  "reference_text",
]);

export function ok(data: unknown): { text: string } {
  return { text: JSON.stringify(data, null, 2) };
}

export function clipRow(row: Row, max = 400): Row {
  const out: Row = {};
  let clipped = false;
  for (const [key, value] of Object.entries(row)) {
    if (typeof value === "string" && CLIP_KEYS.has(key) && value.length > max) {
      out[key] = `${value.slice(0, max)}…`;
      clipped = true;
    } else if (key === "transcript" || key === "words") {
      continue;
    } else {
      out[key] = value;
    }
  }
  if (clipped) out._clipped = true;
  return out;
}

export async function listOwned(
  ctx: Ctx,
  table: string,
  filters: Filter[],
  order: Order[],
  limit: number,
  extra?: { orIlike?: { columns: string[]; query: string } },
): Promise<Row[]> {
  return ctx.db.select(table, {
    filters: [eq("owner_id", ctx.ownerId), ...filters],
    order,
    limit,
    orIlike: extra?.orIlike,
  });
}

export function listed(rows: Row[], limit: number, map: (row: Row) => Row = (row) => row): { text: string } {
  const items = rows.map(map);
  const body: Record<string, unknown> = { items, count: items.length };
  if (items.length >= limit) {
    body.note = "件数の上限に達しました。条件を狭めるか limit を上げてください / Result hit the limit.";
  }
  return ok(body);
}

export async function getOwned(ctx: Ctx, table: string, id: string): Promise<Row> {
  const rows = await ctx.db.select(table, {
    filters: [eq("owner_id", ctx.ownerId), eq("id", id)],
    limit: 1,
  });
  if (rows.length === 0) throw new ToolError("見つかりません / Not found");
  return rows[0];
}

export async function insertOwned(ctx: Ctx, table: string, row: Row): Promise<Row> {
  const saved = await ctx.db.insert(table, { ...row, owner_id: ctx.ownerId });
  const id = typeof saved.id === "string" ? saved.id : "";
  if (id) await recordChange(ctx, "insert", table, id, null, saved);
  return saved;
}

export async function updateOwned(ctx: Ctx, table: string, id: string, patch: Row): Promise<Row> {
  if (Object.keys(patch).length === 0) {
    throw new ToolError("変更する項目がありません / Nothing to update");
  }
  const before = await getOwned(ctx, table, id);
  const rows = await ctx.db.update(table, [eq("owner_id", ctx.ownerId), eq("id", id)], patch);
  if (rows.length === 0) throw new ToolError("見つかりません / Not found");
  await recordChange(ctx, "update", table, id, before, rows[0]);
  return rows[0];
}

export async function deleteOwned(ctx: Ctx, table: string, id: string): Promise<Row> {
  const before = await getOwned(ctx, table, id);
  const rows = await ctx.db.remove(table, [eq("owner_id", ctx.ownerId), eq("id", id)]);
  if (rows.length === 0) throw new ToolError("見つかりません / Not found");
  await recordChange(ctx, "delete", table, id, before, null);
  return rows[0];
}

export function defined(patch: Row): Row {
  const out: Row = {};
  for (const [key, value] of Object.entries(patch)) {
    if (value !== undefined) out[key] = value;
  }
  return out;
}
