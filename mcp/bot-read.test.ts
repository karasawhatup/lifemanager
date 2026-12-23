import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import {
  BUILTIN_BOT_ITEMS,
  formatBotReadItem,
  seedBotReadItems,
  validateBotReadInput,
} from "../src/bot-read.ts";
import { DEFAULT_SETTINGS } from "../src/defaults.ts";
import { sha256Hex } from "../supabase/functions/_shared/mcp/crypto.ts";
import { eq, type Filter, type Row, type SelectOpts, type Store } from "../supabase/functions/_shared/mcp/db.ts";
import { handleRequest, type ServerDeps } from "../supabase/functions/_shared/mcp/http.ts";

const OWNER = "11111111-1111-1111-1111-111111111111";
const TOKEN = "lm_testtoken_aaaaaaaaaaaa";
const NOW = new Date("2026-11-26T01:00:00.000Z");
const BASE = "https://oynfsgxgpsotvbqbpksl.supabase.co/functions/v1/mcp";

function memory(): Store & { tables: Map<string, Row[]> } {
  const tables = new Map<string, Row[]>();
  const bucket = (table: string) => {
    const found = tables.get(table);
    if (found) return found;
    const created: Row[] = [];
    tables.set(table, created);
    return created;
  };
  const match = (row: Row, filters: Filter[]) =>
    filters.every((filter) => {
      const value = row[filter.column];
      if (filter.op === "is") return filter.value === "null" ? value == null : String(value) === filter.value;
      if (filter.op === "eq") return String(value) === filter.value;
      return false;
    });
  return {
    tables,
    async select(table, opts: SelectOpts = {}) {
      let rows = bucket(table).filter((row) => match(row, opts.filters ?? []));
      if (opts.order?.length) {
        rows = [...rows].sort((a, b) => {
          for (const order of opts.order ?? []) {
            const left = String(a[order.column] ?? "");
            const right = String(b[order.column] ?? "");
            if (left === right) continue;
            const cmp = left < right ? -1 : 1;
            return order.ascending ? cmp : -cmp;
          }
          return 0;
        });
      }
      if (opts.limit) rows = rows.slice(0, opts.limit);
      return rows.map((row) => structuredClone(row));
    },
    async insert(table, row) {
      const copy = structuredClone(row);
      if (!copy.id) copy.id = crypto.randomUUID();
      bucket(table).push(copy);
      return structuredClone(copy);
    },
    async update(table, filters, patch) {
      const found = bucket(table).filter((row) => match(row, filters));
      for (const row of found) Object.assign(row, structuredClone(patch));
      return found.map((row) => structuredClone(row));
    },
    async remove(table, filters) {
      const all = bucket(table);
      const found = all.filter((row) => match(row, filters));
      tables.set(
        table,
        all.filter((row) => !match(row, filters)),
      );
      return found.map((row) => structuredClone(row));
    },
  };
}

test("seeded bot-read items keep the seven scheduling numbers", () => {
  const items = seedBotReadItems({
    ...DEFAULT_SETTINGS,
    created_by: "app",
    created_at: "2026-12-20T00:00:00.000Z",
    updated_at: "2026-12-20T00:00:00.000Z",
  });
  assert.equal(items.length, 7);
  assert.deepEqual(
    items.map((item) => item.builtin_key),
    BUILTIN_BOT_ITEMS.map((item) => item.key),
  );
  assert.equal(items[0]?.title, "1日の余白");
  assert.equal(items[0]?.value, "120");
  assert.equal(formatBotReadItem(items[0]!), "120分");
});

test("bot-read SQL adds planning guidance without overwriting saved rows", () => {
  const sql = readFileSync("supabase/bot_read_items.sql", "utf8");
  assert.match(sql, /予定の組み方/);
  assert.match(sql, /get_schedule_plan/);
  assert.match(sql, /where not exists/);
  assert.doesNotMatch(sql, /service_role\s*=/);
});

test("builtin bot-read values stay inside the old ranges", () => {
  assert.equal(validateBotReadInput({ title: "英語", value: "90", unit: "分", notes: null }, "english_minutes_per_day"), null);
  assert.match(
    validateBotReadInput({ title: "英語", value: "900", unit: "分", notes: null }, "english_minutes_per_day") ?? "",
    /0から600/,
  );
  assert.equal(validateBotReadInput({ title: "朝の支度", value: "歯みがき", unit: null, notes: "家を出る前" }, null), null);
  assert.match(validateBotReadInput({ title: "", value: "1", unit: null, notes: null }, null) ?? "", /名前/);
});

test("get_settings returns the bot-read items configured for that owner", async () => {
  const db = memory();
  await db.insert("mcp_access_tokens", {
    id: crypto.randomUUID(),
    owner_id: OWNER,
    label: "test",
    token_prefix: TOKEN.slice(0, 12),
    token_hash: await sha256Hex(TOKEN),
    scope: "read",
    audience: null,
    issued_via: "app",
    revoked_at: null,
    last_used_at: null,
    window_started_at: null,
    window_count: 0,
  });
  await db.insert("settings", {
    owner_id: OWNER,
    display_name: "あなた",
    timezone: "Asia/Tokyo",
    buffer_minutes_per_day: 120,
    english_minutes_per_day: 60,
  });
  await db.insert("bot_read_items", {
    id: crypto.randomUUID(),
    owner_id: OWNER,
    title: "英語",
    value: "60",
    unit: "分",
    builtin_key: "english_minutes_per_day",
    sort_order: 30,
  });
  await db.insert("bot_read_items", {
    id: crypto.randomUUID(),
    owner_id: OWNER,
    title: "朝の支度",
    value: "歯みがき",
    unit: null,
    builtin_key: null,
    sort_order: 80,
  });
  await db.insert("bot_read_items", {
    id: crypto.randomUUID(),
    owner_id: "22222222-2222-2222-2222-222222222222",
    title: "他人の項目",
    value: "見えない",
    sort_order: 10,
  });

  const deps: ServerDeps = {
    env: {
      supabaseUrl: "https://oynfsgxgpsotvbqbpksl.supabase.co",
      serviceRoleKey: "test-service-role",
      anonKey: "test-anon",
    },
    db,
    now: () => NOW,
    verifyPassword: async () => null,
    fetchImpl: async () => {
      throw new Error("network disabled");
    },
  };
  const res = await handleRequest(
    new Request(BASE, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        accept: "application/json, text/event-stream",
        authorization: `Bearer ${TOKEN}`,
      },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "get_settings", arguments: {} } }),
    }),
    deps,
  );
  const body = (await res.json()) as { result?: { content?: { text: string }[]; isError?: boolean } };
  assert.equal(body.result?.isError, undefined);
  const parsed = JSON.parse(body.result?.content?.[0]?.text ?? "{}") as {
    settings: { english_minutes_per_day: number };
    bot_read_items: { title: string; value: string }[];
  };
  assert.equal(parsed.settings.english_minutes_per_day, 60);
  assert.deepEqual(
    parsed.bot_read_items.map((item) => item.title),
    ["英語", "朝の支度"],
  );
  assert.equal(
    parsed.bot_read_items.some((item) => item.title === "他人の項目"),
    false,
  );
  assert.equal((await db.select("bot_read_items", { filters: [eq("owner_id", OWNER)] })).length, 2);
});
