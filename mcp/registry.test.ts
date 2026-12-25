import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { englishTools } from "../supabase/functions/_shared/mcp/english.ts";
import { tools } from "../supabase/functions/_shared/mcp/tools.ts";

const SERVER = JSON.parse(readFileSync("server.json", "utf8")) as {
  $schema?: string;
  name?: string;
  title?: string;
  description?: string;
  version?: string;
  websiteUrl?: string;
  remotes?: { type?: string; url?: string; headers?: { name?: string; isRequired?: boolean; isSecret?: boolean }[] }[];
  packages?: unknown;
};

const CORE: Record<string, RegExp[]> = {
  get_schedule_plan: [/予定/, /plan/i, /get_schedule_plan|最初|first/i],
  list_todos: [/タスク|Todo/, /task/i],
  list_habits: [/習慣/, /habit/i],
  list_long_projects: [/長期/, /long-term|long project/i],
  list_life_entries: [/振り返|進捗/, /progress|review/i],
  log_life_entries: [/記録/, /log/i, /勉強|学習|study/i],
  undo_last_change: [/戻/, /undo|revert/i],
};

test("server.json matches the official remote MCP registry shape", () => {
  assert.equal(SERVER.$schema, "https://static.modelcontextprotocol.io/schemas/2025-12-11/server.schema.json");
  assert.equal(SERVER.name, "io.github.karasawhatup/lifemanager");
  assert.equal(SERVER.title, "LIFEMANAGER");
  assert.equal(SERVER.version, "1.0.0");
  assert.equal(typeof SERVER.description, "string");
  assert.ok((SERVER.description ?? "").length >= 1 && (SERVER.description ?? "").length <= 100);
  assert.equal(SERVER.websiteUrl, "https://karasawhatup.github.io/lifemanager/mcp/");
  assert.equal(SERVER.packages, undefined);
  assert.equal(SERVER.remotes?.[0]?.type, "streamable-http");
  assert.equal(SERVER.remotes?.[0]?.url, "https://oynfsgxgpsotvbqbpksl.supabase.co/functions/v1/mcp");
  const auth = SERVER.remotes?.[0]?.headers?.find((header) => header.name === "Authorization");
  assert.equal(auth?.isRequired, false);
  assert.equal(auth?.isSecret, true);
});

test("MCP tool descriptions tell agents when to call core and ENGLISHMANAGER tools", () => {
  assert.equal(tools.length, 80);
  const byName = new Map(tools.map((tool) => [tool.name, tool.description]));
  for (const [name, patterns] of Object.entries(CORE)) {
    const description = byName.get(name) ?? "";
    for (const pattern of patterns) assert.match(description, pattern, `${name} ${pattern}`);
  }
  for (const tool of englishTools) {
    assert.match(tool.description, /ENGLISHMANAGER/, tool.name);
    assert.match(tool.description, /[ぁ-んァ-ン一-龯]/u, tool.name);
    assert.match(tool.description, /[A-Za-z]/, tool.name);
  }
  assert.match(byName.get("list_assignments") ?? "", /Todo|todo|list_todos/);
  assert.match(byName.get("study_log_summary") ?? "", /list_life_entries/);
  assert.match(byName.get("search_expressions") ?? "", /list_habits/);
});

test("registry listing notes stay in Japanese and include paste-ready copy", () => {
  const doc = readFileSync("docs/mcp-registry.md", "utf8");
  assert.match(doc, /io\.github\.karasawhatup\/lifemanager/);
  assert.match(doc, /mcp-publisher login github/);
  assert.match(doc, /mcp-publisher publish/);
  assert.match(doc, /Plan schedules, tasks, long-term projects, and daily habits with AI\./);
  assert.match(doc, /Smithery/);
  assert.match(doc, /Deploy MCP function/);
});
