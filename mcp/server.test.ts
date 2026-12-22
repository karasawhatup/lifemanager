import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import test from "node:test";
import { sha256Hex, pkceS256 } from "../supabase/functions/_shared/mcp/crypto.ts";
import { LIMITS, tokyoDay } from "../supabase/functions/_shared/policy.ts";
import { eq, type Filter, type Row, type SelectOpts, type Store } from "../supabase/functions/_shared/mcp/db.ts";
import { handleRequest, type ServerDeps } from "../supabase/functions/_shared/mcp/http.ts";
import { runStdio } from "../supabase/functions/_shared/mcp/stdio.ts";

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
      if (filter.op === "gte") return String(value ?? "") >= filter.value;
      if (filter.op === "lt") return String(value ?? "") < filter.value;
      if (filter.op === "cs") {
        const inner = filter.value.slice(1, -1);
        return Array.isArray(value) && value.map(String).includes(inner);
      }
      return false;
    });
  return {
    tables,
    async select(table, opts: SelectOpts = {}) {
      let rows = bucket(table).filter((row) => match(row, opts.filters ?? []));
      if (opts.orIlike?.query) {
        const query = opts.orIlike.query.toLowerCase();
        rows = rows.filter((row) => opts.orIlike?.columns.some((column) => String(row[column] ?? "").toLowerCase().includes(query)));
      }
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

async function seed(db: Store, token: string, scope: "read" | "write", extra: Row = {}): Promise<void> {
  await db.insert("mcp_access_tokens", {
    id: crypto.randomUUID(),
    owner_id: OWNER,
    label: "test",
    token_prefix: token.slice(0, 12),
    token_hash: await sha256Hex(token),
    scope,
    audience: null,
    issued_via: "app",
    revoked_at: null,
    last_used_at: null,
    window_started_at: null,
    window_count: 0,
    ...extra,
  });
}

function deps(db: Store, now = NOW): ServerDeps {
  return {
    env: {
      supabaseUrl: "https://oynfsgxgpsotvbqbpksl.supabase.co",
      serviceRoleKey: "test-service-role",
      anonKey: "test-anon",
    },
    db,
    now: () => now,
    verifyPassword: async (email, password) =>
      email === "xolda@example.com" && password === "secret" ? { userId: OWNER } : null,
    fetchImpl: async () => {
      throw new Error("network disabled");
    },
  };
}

function rpc(method: string, params: unknown, token?: string, id: number | string = 1): Request {
  const headers: Record<string, string> = {
    "content-type": "application/json",
    accept: "application/json, text/event-stream",
  };
  if (token) headers.authorization = `Bearer ${token}`;
  return new Request(BASE, {
    method: "POST",
    headers,
    body: JSON.stringify({ jsonrpc: "2.0", id, method, params }),
  });
}

async function call(db: Store, method: string, params: unknown, token = TOKEN) {
  const res = await handleRequest(rpc(method, params, token), deps(db));
  const body = (await res.json()) as { result?: { content?: { text: string }[]; tools?: { name: string; description: string; inputSchema: { type: string } }[]; isError?: boolean }; error?: { message: string } };
  return { status: res.status, body, headers: res.headers };
}

test("sha256 matches the known abc vector", async () => {
  assert.equal(await sha256Hex("abc"), "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");
});

test("initialize, tools/list, and tools/call", async () => {
  const db = memory();
  await seed(db, TOKEN, "write");
  const init = await call(db, "initialize", {
    protocolVersion: "2025-06-18",
    capabilities: {},
    clientInfo: { name: "test", version: "0" },
  });
  assert.equal(init.status, 200);
  assert.equal((init.body.result as { protocolVersion?: string }).protocolVersion, "2025-06-18");

  const listed = await call(db, "tools/list", {});
  const names = (listed.body.result?.tools ?? []).map((tool) => tool.name);
  for (const name of [
    "list_todos",
    "get_todo",
    "create_todo",
    "update_todo",
    "complete_todo",
    "delete_todo",
    "list_schedule_blocks",
    "get_schedule_plan",
    "create_schedule_block",
    "complete_schedule_block",
    "delete_schedule_block",
    "list_wishes",
    "create_wish",
    "complete_wish",
    "delete_wish",
    "list_wake_sleep",
    "log_wake_sleep",
    "delete_wake_sleep",
    "list_change_requests",
    "reply_change_request",
    "list_travel_times",
    "create_travel_time",
    "delete_travel_time",
    "get_settings",
    "list_long_projects",
    "get_long_project",
    "create_long_project",
    "update_long_project",
    "delete_long_project",
    "list_milestones",
    "create_milestone",
    "update_milestone",
    "delete_milestone",
    "log_project_time",
    "list_habits",
    "get_habit",
    "create_habit",
    "update_habit",
    "delete_habit",
    "log_habit_time",
    "list_life_entries",
    "log_life_entries",
    "update_life_entry",
    "delete_life_entry",
    "add_expression",
    "search_expressions",
    "log_study_resource",
    "log_grammar_question",
    "answer_grammar_question",
    "submit_composition",
    "correct_composition",
    "create_assignment",
    "list_assignments",
    "submit_assignment",
    "review_assignment",
    "study_log_summary",
    "list_speaking_sessions",
    "get_speaking_session",
    "list_pronunciation_attempts",
    "get_pronunciation_attempt",
    "undo_last_change",
  ]) {
    assert.ok(names.includes(name), name);
  }
  assert.equal(new Set(names).size, names.length);
  for (const tool of listed.body.result?.tools ?? []) {
    assert.match(tool.description, /[ぁ-んァ-ン一-龯]/u);
    assert.equal(tool.inputSchema.type, "object");
  }
  for (const name of names) {
    assert.doesNotMatch(name, /conversation|speech_token|score_pronunciation|start_speaking|delete_speaking|create_speaking/);
  }

  await db.insert("todos", {
    id: "22222222-2222-2222-2222-222222222222",
    owner_id: OWNER,
    title: "レポート",
    rank: "A",
    status: "open",
    source: "app",
    created_by: "app",
  });
  const todos = await call(db, "tools/call", { name: "list_todos", arguments: { status: "open" } });
  const payload = JSON.parse(todos.body.result?.content?.[0]?.text ?? "{}") as { count: number; items: { title: string }[] };
  assert.equal(payload.count, 1);
  assert.equal(payload.items[0]?.title, "レポート");
});

test("server source does not call speaking model endpoints", () => {
  const dir = "supabase/functions/_shared/mcp";
  const files = readdirSync(dir).filter((name) => name.endsWith(".ts"));
  const source = files.map((name) => readFileSync(`${dir}/${name}`, "utf8")).join("\n");
  assert.doesNotMatch(source, /conversation-reply|speech-token|generativelanguage|cognitive\.microsoft/);
});

test("delete requires confirm and stays inside the owner", async () => {
  const db = memory();
  await seed(db, TOKEN, "write");
  const id = "33333333-3333-3333-3333-333333333333";
  await db.insert("todos", { id, owner_id: OWNER, title: "消す", rank: "C", status: "open", source: "app", created_by: "app" });
  const blocked = await call(db, "tools/call", { name: "delete_todo", arguments: { id, confirm: false } });
  assert.equal(blocked.body.result?.isError, true);
  assert.match(blocked.body.result?.content?.[0]?.text ?? "", /confirm/);
  assert.equal((await db.select("todos")).length, 1);
  const removed = await call(db, "tools/call", { name: "delete_todo", arguments: { id, confirm: true } });
  assert.equal(removed.body.result?.isError, undefined);
  assert.equal((await db.select("todos")).length, 0);
});

test("read token cannot write and a foreign owner id is rejected", async () => {
  const db = memory();
  await seed(db, TOKEN, "read");
  const denied = await call(db, "tools/call", { name: "create_todo", arguments: { title: "だめ", rank: "A" } });
  assert.equal(denied.body.result?.isError, true);
  assert.match(denied.body.result?.content?.[0]?.text ?? "", /読むだけ/);
  assert.equal((await db.select("todos")).length, 0);

  const write = "lm_writetoken_bbbbbbbbbbbb";
  await seed(db, write, "write");
  const foreign = await call(db, "tools/call", { name: "create_todo", arguments: { title: "侵入", rank: "A", owner_id: OWNER } }, write);
  assert.equal(foreign.body.result?.isError, true);
  assert.equal((await db.select("todos")).length, 0);
  const created = await call(db, "tools/call", { name: "create_todo", arguments: { title: "買う", rank: "B", estimated_minutes: 20 } }, write);
  assert.equal(created.body.result?.isError, undefined);
  const row = (await db.select("todos"))[0];
  assert.equal(row?.owner_id, OWNER);
  assert.equal(row?.source, "app");
  assert.equal(row?.created_by, "mcp");
});

test("schedule times must be 10 minutes and wake logs cannot be in the future", async () => {
  const db = memory();
  await seed(db, TOKEN, "write");
  const bad = await call(db, "tools/call", {
    name: "create_schedule_block",
    arguments: { date: "2026-11-26", start_time: "09:05", end_time: "10:00", title: "授業", category: "class" },
  });
  assert.equal(bad.body.result?.isError, true);
  assert.equal((await db.select("schedule_blocks")).length, 0);
  const good = await call(db, "tools/call", {
    name: "create_schedule_block",
    arguments: { date: "2026-11-26", start_time: "23:00", end_time: "24:00", title: "余白", category: "buffer" },
  });
  assert.equal(good.body.result?.isError, undefined);
  const future = await call(db, "tools/call", {
    name: "log_wake_sleep",
    arguments: { type: "wake", logged_at: "2026-11-27T12:00:00+09:00" },
  });
  assert.equal(future.body.result?.isError, true);
  assert.equal((await db.select("wake_sleep_logs")).length, 0);
});

test("english writes follow the paired status rules", async () => {
  const db = memory();
  await seed(db, TOKEN, "write");
  const question = "44444444-4444-4444-4444-444444444444";
  await db.insert("eng_questions", { id: question, owner_id: OWNER, question: "to の後ろは?", status: "open", answer: null, answered_by: null, created_by: "app" });
  const answered = await call(db, "tools/call", {
    name: "answer_grammar_question",
    arguments: { id: question, answer: "前置詞なので seeing です。" },
  });
  assert.equal(answered.body.result?.isError, undefined);
  const saved = (await db.select("eng_questions", { filters: [eq("id", question)] }))[0];
  assert.equal(saved?.status, "answered");
  assert.equal(saved?.answered_by, "tutor");
  assert.equal(saved?.answer, "前置詞なので seeing です。");

  const essay = "55555555-5555-5555-5555-555555555555";
  await db.insert("eng_essays", { id: essay, owner_id: OWNER, title: "", original_text: "I goes.", status: "pending", created_by: "app" });
  const corrected = await call(db, "tools/call", {
    name: "correct_composition",
    arguments: { id: essay, corrected_text: "I went.", explanation: "過去形です。" },
  });
  assert.equal(corrected.body.result?.isError, undefined);
  const essayRow = (await db.select("eng_essays"))[0];
  assert.equal(essayRow?.status, "corrected");
  assert.equal(essayRow?.corrected_by, "writer");
  assert.equal(essayRow?.explanation, "過去形です。");

  const assignment = "66666666-6666-6666-6666-666666666666";
  await db.insert("eng_assignments", {
    id: assignment,
    owner_id: OWNER,
    title: "表現を3つ",
    instructions: "書いてください",
    status: "assigned",
    answer: null,
    feedback: null,
    reviewed_by: null,
    submitted_at: null,
    created_by: "tutor",
  });
  const submitted = await call(db, "tools/call", { name: "submit_assignment", arguments: { id: assignment, answer: "look forward to" } });
  assert.equal(submitted.body.result?.isError, undefined);
  const open = (await db.select("eng_assignments"))[0];
  assert.equal(open?.status, "submitted");
  assert.ok(open?.submitted_at);
  const reviewed = await call(db, "tools/call", { name: "review_assignment", arguments: { id: assignment, feedback: "使えます。" } });
  assert.equal(reviewed.body.result?.isError, undefined);
  assert.equal((await db.select("eng_assignments"))[0]?.status, "reviewed");
  assert.equal((await db.select("eng_assignments"))[0]?.reviewed_by, "tutor");
});

test("study summary counts a Tokyo day and does not invent speaking rows", async () => {
  const db = memory();
  await seed(db, TOKEN, "read");
  await db.insert("eng_expressions", { id: crypto.randomUUID(), owner_id: OWNER, term: "look forward to", meaning: "楽しみに待つ", learned_on: "2026-11-26", created_by: "tutor" });
  await db.insert("schedule_blocks", {
    id: crypto.randomUUID(),
    owner_id: OWNER,
    date: "2026-11-26",
    start_time: "09:00:00",
    end_time: "10:00:00",
    title: "英語",
    category: "english",
    status: "planned",
    source: "app",
  });
  await db.insert("settings", { owner_id: OWNER, english_minutes_per_day: 60, timezone: "Asia/Tokyo" });
  const summary = await call(db, "tools/call", { name: "study_log_summary", arguments: {} });
  const body = JSON.parse(summary.body.result?.content?.[0]?.text ?? "{}") as {
    date: string;
    expressions: number;
    english_schedule_minutes: number;
    english_minutes_goal: number;
    speaking_sessions: number;
  };
  assert.equal(body.date, "2026-11-26");
  assert.equal(body.expressions, 1);
  assert.equal(body.english_schedule_minutes, 60);
  assert.equal(body.english_minutes_goal, 60);
  assert.equal(body.speaking_sessions, 0);
  assert.equal((await db.select("eng_speaking_sessions")).length, 0);
});

test("missing, revoked, and supabase keys are rejected", async () => {
  const db = memory();
  await seed(db, TOKEN, "read");
  const missing = await handleRequest(rpc("tools/list", {}), deps(db));
  assert.equal(missing.status, 401);
  assert.match(missing.headers.get("WWW-Authenticate") ?? "", /resource_metadata="https:\/\/oynfsgxgpsotvbqbpksl\.supabase\.co\/functions\/v1\/mcp\/oauth\/protected-resource"/);

  await db.update("mcp_access_tokens", [eq("token_hash", await sha256Hex(TOKEN))], { revoked_at: NOW.toISOString() });
  const revoked = await call(db, "tools/list", {});
  assert.equal(revoked.status, 401);

  const jwt = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJyb2xlIjoic2VydmljZV9yb2xlIn0.signature";
  const bad = await handleRequest(rpc("tools/list", {}, jwt), deps(db));
  const body = (await bad.json()) as { error?: { message?: string } };
  assert.equal(bad.status, 401);
  assert.match(body.error?.message ?? "", /MCP トークン/);
  assert.equal((body.error?.message ?? "").includes(jwt), false);
  assert.equal((body.error?.message ?? "").includes("service_role"), false);
});

test("rate limit returns 429", async () => {
  const db = memory();
  await seed(db, TOKEN, "read", { window_count: 60, window_started_at: NOW.toISOString() });
  const limited = await call(db, "tools/list", {});
  assert.equal(limited.status, 429);
  assert.equal(limited.headers.get("Retry-After"), "60");
});

test("notifications return 202 and sse is not offered", async () => {
  const db = memory();
  await seed(db, TOKEN, "read");
  const note = await handleRequest(
    new Request(BASE, {
      method: "POST",
      headers: { authorization: `Bearer ${TOKEN}`, "content-type": "application/json", accept: "application/json, text/event-stream" },
      body: JSON.stringify({ jsonrpc: "2.0", method: "notifications/initialized" }),
    }),
    deps(db),
  );
  assert.equal(note.status, 202);
  assert.equal(await note.text(), "");
  const sse = await handleRequest(new Request(BASE, { headers: { accept: "text/event-stream" } }), deps(db));
  assert.equal(sse.status, 405);
  const help = await handleRequest(new Request(BASE, { headers: { accept: "text/html" } }), deps(db));
  assert.equal(help.status, 302);
  assert.equal(help.headers.get("Location"), "https://karasawhatup.github.io/lifemanager/mcp/");
  assert.equal((help.headers.get("content-type") ?? "").includes("text/html"), false);
  const helpJson = await handleRequest(new Request(BASE), deps(db));
  assert.equal(helpJson.status, 200);
  assert.match(helpJson.headers.get("content-type") ?? "", /application\/json/);
  const helpBody = (await helpJson.json()) as { documentation?: string };
  assert.equal(helpBody.documentation, "https://karasawhatup.github.io/lifemanager/mcp/");
});

test("oauth metadata, pkce login, and refresh", async () => {
  const db = memory();
  const server = deps(db);
  const metadata = await handleRequest(new Request(`${BASE}/.well-known/openid-configuration`), server);
  const meta = (await metadata.json()) as { authorization_endpoint: string; code_challenge_methods_supported: string[]; token_endpoint_auth_methods_supported: string[] };
  assert.equal(metadata.status, 200);
  assert.equal(meta.authorization_endpoint, `${BASE}/oauth/authorize`);
  assert.ok(meta.code_challenge_methods_supported.includes("S256"));
  assert.ok(meta.token_endpoint_auth_methods_supported.includes("none"));

  const registered = await handleRequest(
    new Request(`${BASE}/oauth/register`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ redirect_uris: ["https://chatgpt.com/connector_platform_oauth_redirect"], client_name: "ChatGPT" }),
    }),
    server,
  );
  const client = (await registered.json()) as { client_id: string };
  assert.equal(registered.status, 201);
  const verifier = "a".repeat(64);
  const challenge = await pkceS256(verifier);
  const form = new URLSearchParams({
    client_id: client.client_id,
    redirect_uri: "https://chatgpt.com/connector_platform_oauth_redirect",
    code_challenge: challenge,
    code_challenge_method: "S256",
    response_type: "code",
    state: "xyz",
    scope: "read write",
    resource: BASE,
    email: "xolda@example.com",
    password: "secret",
    label: "ChatGPT",
    chosen_scope: "write",
  });
  const authorizeGet = await handleRequest(
    new Request(
      `${BASE}/oauth/authorize?client_id=${encodeURIComponent(client.client_id)}&redirect_uri=${encodeURIComponent("https://chatgpt.com/connector_platform_oauth_redirect")}&code_challenge=${challenge}&code_challenge_method=S256&response_type=code&state=xyz&scope=read+write&resource=${encodeURIComponent(BASE)}`,
    ),
    server,
  );
  assert.equal(authorizeGet.status, 302);
  const authorizeUi = new URL(authorizeGet.headers.get("Location") ?? "");
  assert.equal(authorizeUi.origin + authorizeUi.pathname, "https://karasawhatup.github.io/lifemanager/mcp/authorize/");
  assert.equal(authorizeUi.searchParams.get("client_id"), client.client_id);
  assert.equal(authorizeUi.searchParams.get("state"), "xyz");
  assert.equal((authorizeGet.headers.get("content-type") ?? "").includes("text/html"), false);
  assert.equal((await authorizeGet.text()).includes("<form"), false);

  const login = await handleRequest(
    new Request(`${BASE}/oauth/authorize`, { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" }, body: form }),
    server,
  );
  assert.equal(login.status, 302);
  const location = new URL(login.headers.get("Location") ?? "");
  assert.equal(location.origin + location.pathname, "https://chatgpt.com/connector_platform_oauth_redirect");
  assert.equal(location.searchParams.get("state"), "xyz");
  const code = location.searchParams.get("code") ?? "";
  const exchanged = await handleRequest(
    new Request(`${BASE}/oauth/token`, {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        grant_type: "authorization_code",
        code,
        code_verifier: verifier,
        redirect_uri: "https://chatgpt.com/connector_platform_oauth_redirect",
        client_id: client.client_id,
        resource: BASE,
      }),
    }),
    server,
  );
  const tokenBody = (await exchanged.json()) as { access_token: string; refresh_token: string; token_type: string; scope: string };
  assert.equal(tokenBody.token_type, "Bearer");
  assert.equal(tokenBody.scope, "write");
  const dumped = JSON.stringify([...db.tables.values()]);
  assert.equal(dumped.includes(tokenBody.access_token), false);
  assert.equal(dumped.includes(tokenBody.refresh_token), false);
  assert.equal(dumped.includes(code), false);
  assert.equal(dumped.includes("test-service-role"), false);

  const listed = await call(db, "tools/list", {}, tokenBody.access_token);
  assert.equal(listed.status, 200);
  assert.ok((listed.body.result?.tools ?? []).length > 10);

  const refreshed = await handleRequest(
    new Request(`${BASE}/oauth/token`, {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ grant_type: "refresh_token", refresh_token: tokenBody.refresh_token, client_id: client.client_id }),
    }),
    server,
  );
  const next = (await refreshed.json()) as { access_token: string };
  assert.equal(refreshed.status, 200);
  const oldCall = await call(db, "tools/list", {}, tokenBody.access_token);
  assert.equal(oldCall.status, 401);
  const newCall = await call(db, "tools/list", {}, next.access_token);
  assert.equal(newCall.status, 200);
});

test("evil client metadata is not fetched", async () => {
  const db = memory();
  let called = false;
  const server = deps(db);
  server.fetchImpl = async () => {
    called = true;
    throw new Error("should not fetch");
  };
  const res = await handleRequest(
    new Request(`${BASE}/oauth/authorize?client_id=https://evil.example/client.json&redirect_uri=https://evil.example/callback&code_challenge=${"a".repeat(43)}&code_challenge_method=S256&response_type=code`),
    server,
  );
  assert.equal(res.status, 302);
  const location = new URL(res.headers.get("Location") ?? "");
  assert.equal(location.origin + location.pathname, "https://karasawhatup.github.io/lifemanager/mcp/authorize/");
  assert.equal(location.searchParams.get("error"), "invalid_request");
  assert.equal(called, false);
  assert.equal((await res.text()).includes("<html"), false);
});

test("oauth authorize errors stay off supabase html", async () => {
  const db = memory();
  const server = deps(db);
  const registered = await handleRequest(
    new Request(`${BASE}/oauth/register`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ redirect_uris: ["https://chatgpt.com/connector_platform_oauth_redirect"], client_name: "ChatGPT" }),
    }),
    server,
  );
  const client = (await registered.json()) as { client_id: string };
  const challenge = "a".repeat(43);
  const badPassword = new URLSearchParams({
    client_id: client.client_id,
    redirect_uri: "https://chatgpt.com/connector_platform_oauth_redirect",
    code_challenge: challenge,
    code_challenge_method: "S256",
    response_type: "code",
    state: "xyz",
    scope: "read write",
    resource: BASE,
    email: "xolda@example.com",
    password: "wrong",
    label: "ChatGPT",
    chosen_scope: "read",
  });
  const denied = await handleRequest(
    new Request(`${BASE}/oauth/authorize`, {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded", accept: "text/html" },
      body: badPassword,
    }),
    server,
  );
  assert.equal(denied.status, 302);
  const deniedUi = new URL(denied.headers.get("Location") ?? "");
  assert.equal(deniedUi.origin + deniedUi.pathname, "https://karasawhatup.github.io/lifemanager/mcp/authorize/");
  assert.equal(deniedUi.searchParams.get("error"), "invalid_credentials");
  assert.equal(deniedUi.searchParams.get("password"), null);
  assert.equal((denied.headers.get("content-type") ?? "").includes("text/html"), false);

  const jsonDenied = await handleRequest(
    new Request(`${BASE}/oauth/authorize`, {
      method: "POST",
      headers: { "content-type": "application/json", accept: "application/json" },
      body: JSON.stringify({
        client_id: client.client_id,
        redirect_uri: "https://chatgpt.com/connector_platform_oauth_redirect",
        code_challenge: challenge,
        code_challenge_method: "S256",
        response_type: "code",
        state: "xyz",
        scope: "read write",
        resource: BASE,
        email: "xolda@example.com",
        password: "wrong",
        label: "ChatGPT",
        chosen_scope: "read",
      }),
    }),
    server,
  );
  assert.equal(jsonDenied.status, 401);
  const jsonBody = (await jsonDenied.json()) as { error?: string; error_description?: string };
  assert.equal(jsonBody.error, "invalid_credentials");
  assert.match(jsonBody.error_description ?? "", /パスワード/);

  const missing = await handleRequest(new Request(`${BASE}/oauth/authorize`), server);
  assert.equal(missing.status, 302);
  assert.equal(new URL(missing.headers.get("Location") ?? "").searchParams.get("error"), "invalid_request");
});

test("stdio speaks the same tools", async () => {
  const db = memory();
  await seed(db, TOKEN, "read");
  let out = "";
  await runStdio(
    {
      lines: (async function* () {
        yield JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list" });
      })(),
      write: (chunk) => {
        out += chunk;
      },
      error: () => undefined,
      env: { supabaseUrl: "https://oynfsgxgpsotvbqbpksl.supabase.co", serviceRoleKey: "local-only", accessToken: TOKEN },
    },
    { db, now: () => NOW },
  );
  const body = JSON.parse(out) as { result: { tools: { name: string }[] } };
  assert.ok(body.result.tools.some((tool) => tool.name === "get_settings"));
});

test("oversized body is rejected", async () => {
  const db = memory();
  const res = await handleRequest(
    new Request(BASE, { method: "POST", headers: { "content-length": "300000", "content-type": "application/json" }, body: "{}" }),
    deps(db),
  );
  assert.equal(res.status, 413);
});

test("write can be undone and a read token cannot undo", async () => {
  const db = memory();
  await seed(db, TOKEN, "write");
  const created = await call(db, "tools/call", { name: "create_todo", arguments: { title: "戻す", rank: "C" } });
  assert.equal(created.body.result?.isError, undefined);
  const undone = await call(db, "tools/call", { name: "undo_last_change", arguments: {} });
  assert.equal(undone.body.result?.isError, undefined);
  assert.match(undone.body.result?.content?.[0]?.text ?? "", /戻しました/);
  assert.equal((await db.select("todos")).length, 0);
  const again = await call(db, "tools/call", { name: "undo_last_change", arguments: {} });
  assert.equal(again.body.result?.isError, true);

  const readDb = memory();
  await seed(readDb, TOKEN, "read");
  const denied = await call(readDb, "tools/call", { name: "undo_last_change", arguments: {} });
  assert.equal(denied.body.result?.isError, true);
  assert.match(denied.body.result?.content?.[0]?.text ?? "", /読むだけ/);
});

test("shared life logs cross habits and projects, and undo one row", async () => {
  const db = memory();
  await seed(db, TOKEN, "write");
  const project = await call(db, "tools/call", {
    name: "create_long_project",
    arguments: { title: "TOEIC", goal: "800", target_metric: "英語", target_unit: "分", target_value: 600 },
  });
  assert.equal(project.body.result?.isError, undefined);
  const projectId = (JSON.parse(project.body.result?.content?.[0]?.text ?? "{}") as { id: string }).id;
  const study = await call(db, "tools/call", {
    name: "create_habit",
    arguments: { title: "英語", preset: "study", project_id: projectId, weekdays: [0, 1, 2, 3, 4, 5, 6] },
  });
  const studyId = (JSON.parse(study.body.result?.content?.[0]?.text ?? "{}") as { id: string }).id;
  const lift = await call(db, "tools/call", {
    name: "create_habit",
    arguments: { title: "筋トレ", preset: "workout", weekdays: [1, 3, 5] },
  });
  const liftId = (JSON.parse(lift.body.result?.content?.[0]?.text ?? "{}") as { id: string }).id;
  const logged = await call(db, "tools/call", {
    name: "log_life_entries",
    arguments: {
      entries: [
        { date: "2026-11-20", habit_id: studyId, metric_name: "英語", value: 40, unit: "分", memo: "単語" },
        { date: "2026-11-20", habit_id: liftId, metric_name: "ベンチプレス", value: 10, unit: "回", memo: "セット1" },
        { date: "2026-11-20", habit_id: liftId, metric_name: "ベンチプレス", value: 40, unit: "kg", memo: "セット1" },
        { date: "2026-11-21", project_id: projectId, metric_name: "英語", value: 20, unit: "分", memo: "復習" },
      ],
    },
  });
  assert.equal(logged.body.result?.isError, undefined);
  const listed = await call(db, "tools/call", {
    name: "list_life_entries",
    arguments: { from: "2026-11-20", to: "2026-11-21" },
  });
  const page = JSON.parse(listed.body.result?.content?.[0]?.text ?? "{}") as {
    count: number;
    items: { date: string; metric_name: string; value: number | null; unit: string | null; memo: string | null; preset: string | null }[];
  };
  assert.equal(page.count, 4);
  assert.deepEqual(
    page.items.map((item) => item.metric_name),
    ["英語", "ベンチプレス", "ベンチプレス", "英語"],
  );
  for (const item of page.items) {
    assert.equal(typeof item.date, "string");
    assert.ok("value" in item && "unit" in item && "memo" in item);
  }
  assert.equal(page.items[0]?.preset, "study");
  assert.equal(page.items[1]?.preset, "workout");
  const detail = await call(db, "tools/call", { name: "get_long_project", arguments: { id: projectId } });
  const progress = JSON.parse(detail.body.result?.content?.[0]?.text ?? "{}") as {
    progress: { targetTotal: number; habits: { title: string; targetTotal: number }[] };
  };
  assert.equal(progress.progress.targetTotal, 60);
  assert.equal(progress.progress.habits.find((habit) => habit.title === "英語")?.targetTotal, 40);

  const undone = await call(db, "tools/call", { name: "undo_last_change", arguments: {} });
  assert.match(undone.body.result?.content?.[0]?.text ?? "", /戻しました/);
  assert.equal((await db.select("life_logs")).length, 3);

  const readDb = memory();
  await seed(readDb, TOKEN, "read");
  const denied = await call(readDb, "tools/call", {
    name: "log_life_entries",
    arguments: { entries: [{ date: "2026-11-20", habit_id: studyId, metric_name: "英語", value: 10, unit: "分" }] },
  });
  assert.equal(denied.body.result?.isError, true);
  assert.match(denied.body.result?.content?.[0]?.text ?? "", /読むだけ/);
  assert.equal((await readDb.select("life_logs")).length, 0);

  const blocked = await call(db, "tools/call", {
    name: "delete_life_entry",
    arguments: { id: (await db.select("life_logs"))[0]?.id, confirm: false },
  });
  assert.equal(blocked.body.result?.isError, true);
});

test("habit tools keep content, weekdays, target time, streak, and date logs", async () => {
  const db = memory();
  await seed(db, TOKEN, "write");
  const created = await call(db, "tools/call", {
    name: "create_habit",
    arguments: {
      title: "英語",
      content: "単語と長文",
      every_day: true,
      target_cadence: "day",
      target_hours: 1,
      target_minutes: 0,
    },
  });
  assert.equal(created.body.result?.isError, undefined);
  const habit = JSON.parse(created.body.result?.content?.[0]?.text ?? "{}") as {
    id: string;
    content: string;
    every_day: boolean;
    schedule: string;
    target_minutes: number;
    target_cadence: string;
  };
  assert.equal(habit.content, "単語と長文");
  assert.equal(habit.every_day, true);
  assert.equal(habit.schedule, "毎日");
  assert.equal(habit.target_minutes, 60);
  assert.equal(habit.target_cadence, "day");
  const timed = await call(db, "tools/call", {
    name: "log_habit_time",
    arguments: { habit_id: habit.id, date: "2026-11-25", hours: 0, minutes: 40, memo: "単語" },
  });
  assert.equal(timed.body.result?.isError, undefined);
  const detail = await call(db, "tools/call", { name: "get_habit", arguments: { id: habit.id } });
  const view = JSON.parse(detail.body.result?.content?.[0]?.text ?? "{}") as {
    content: string;
    streak: number;
    total_time: { minutes: number; label: string };
    date_logs: { date: string; minutes: number; label: string }[];
    target: { minutes: number; cadence: string };
  };
  assert.equal(view.content, "単語と長文");
  assert.equal(view.total_time.minutes, 40);
  assert.equal(view.total_time.label, "40分");
  assert.equal(view.date_logs[0]?.date, "2026-11-25");
  assert.equal(view.date_logs[0]?.minutes, 40);
  assert.equal(view.target.minutes, 60);
  assert.equal(view.streak, 1);
  const updated = await call(db, "tools/call", {
    name: "update_habit",
    arguments: { id: habit.id, weekdays: [1, 3, 5], target_cadence: "week", target_minutes: 90, content: "長文を増やす" },
  });
  const next = JSON.parse(updated.body.result?.content?.[0]?.text ?? "{}") as { schedule: string; target_cadence: string; content: string; every_day: boolean };
  assert.equal(next.schedule, "月・水・金");
  assert.equal(next.every_day, false);
  assert.equal(next.target_cadence, "week");
  assert.equal(next.content, "長文を増やす");
});

test("habit tools keep daily minutes and get_schedule_plan gathers habits and projects", async () => {
  const db = memory();
  await seed(db, TOKEN, "write");
  await db.insert("settings", {
    owner_id: OWNER,
    display_name: "テスト",
    timezone: "Asia/Tokyo",
    buffer_minutes_per_day: 120,
    prep_minutes: 40,
    english_minutes_per_day: 60,
    meal_minutes: 40,
    bath_minutes: 30,
    laundry_interval_days: 3,
    day_length_hours: 16,
  });
  await db.insert("bot_read_items", {
    owner_id: OWNER,
    title: "予定の組み方",
    value: "習慣と長期プロジェクトを空き時間へ置く",
    unit: null,
    notes: null,
    builtin_key: null,
    sort_order: 80,
  });
  const project = await call(db, "tools/call", {
    name: "create_long_project",
    arguments: { title: "TOEIC", goal: "800点", end_date: "2027-03-01" },
  });
  const projectId = (JSON.parse(project.body.result?.content?.[0]?.text ?? "{}") as { id: string }).id;
  const root = await call(db, "tools/call", {
    name: "create_milestone",
    arguments: { project_id: projectId, title: "基礎", progress: 100 },
  });
  const rootId = (JSON.parse(root.body.result?.content?.[0]?.text ?? "{}") as { id: string }).id;
  await call(db, "tools/call", { name: "update_milestone", arguments: { id: rootId, status: "done" } });
  await call(db, "tools/call", {
    name: "create_milestone",
    arguments: { project_id: projectId, parent_id: rootId, title: "単語帳", progress: 40 },
  });
  const created = await call(db, "tools/call", {
    name: "create_habit",
    arguments: {
      title: "英語",
      content: "単語と長文",
      every_day: true,
      target_cadence: "week",
      target_minutes: 300,
      daily_hours: 1,
      daily_minutes: 0,
      project_id: projectId,
    },
  });
  assert.equal(created.body.result?.isError, undefined);
  const habit = JSON.parse(created.body.result?.content?.[0]?.text ?? "{}") as {
    id: string;
    daily_minutes: number;
    daily_label: string;
    target_minutes: number;
  };
  assert.equal(habit.daily_minutes, 60);
  assert.equal(habit.target_minutes, 300);
  assert.match(habit.daily_label, /1日 1時間/);
  await call(db, "tools/call", {
    name: "log_habit_time",
    arguments: { habit_id: habit.id, date: "2026-11-26", hours: 0, minutes: 20 },
  });
  await db.insert("schedule_blocks", {
    owner_id: OWNER,
    date: "2026-11-26",
    start_time: "09:00:00",
    end_time: "10:30:00",
    title: "授業",
    category: "class",
    status: "planned",
  });
  await db.insert("todos", {
    owner_id: OWNER,
    title: "課題",
    rank: "A",
    status: "open",
  });
  const plan = await call(db, "tools/call", { name: "get_schedule_plan", arguments: { date: "2026-11-26" } });
  assert.equal(plan.body.result?.isError, undefined);
  const view = JSON.parse(plan.body.result?.content?.[0]?.text ?? "{}") as {
    days: {
      date: string;
      habits: { title: string; daily_minutes: number; remaining_session_minutes: number; linked_project: { title: string } | null }[];
      schedule_blocks: { title: string }[];
      free_slots: { start: string; end: string }[];
    }[];
    long_projects: { title: string; goal: string; target_date: string; next_milestones: { title: string; planning_state: string }[] }[];
    todos: { title: string }[];
    bot_read_items: { title: string }[];
  };
  assert.equal(view.days[0]?.date, "2026-11-26");
  assert.equal(view.days[0]?.habits[0]?.title, "英語");
  assert.equal(view.days[0]?.habits[0]?.daily_minutes, 60);
  assert.equal(view.days[0]?.habits[0]?.remaining_session_minutes, 40);
  assert.equal(view.days[0]?.habits[0]?.linked_project?.title, "TOEIC");
  assert.equal(view.days[0]?.schedule_blocks[0]?.title, "授業");
  assert.ok((view.days[0]?.free_slots.length ?? 0) > 0);
  assert.equal(view.long_projects[0]?.title, "TOEIC");
  assert.equal(view.long_projects[0]?.goal, "800点");
  assert.equal(view.long_projects[0]?.target_date, "2027-03-01");
  assert.equal(view.long_projects[0]?.next_milestones[0]?.title, "単語帳");
  assert.equal(view.long_projects[0]?.next_milestones[0]?.planning_state, "in_progress");
  assert.equal(view.todos[0]?.title, "課題");
  assert.equal(view.bot_read_items.some((item) => item.title === "予定の組み方"), true);

  const prompts = await call(db, "prompts/list", {});
  assert.equal((prompts.body.result as { prompts?: { name: string }[] }).prompts?.[0]?.name, "plan_schedule");
  const prompt = await call(db, "prompts/get", { name: "plan_schedule", arguments: { date: "2026-11-26" } });
  assert.match(JSON.stringify(prompt.body.result), /get_schedule_plan/);
});

test("habit writes fall back when daily_minutes is missing", async () => {
  const db = memory();
  await seed(db, TOKEN, "write");
  const originalInsert = db.insert.bind(db);
  const originalUpdate = db.update.bind(db);
  db.insert = async (table, row) => {
    if (table === "habit_tasks" && "daily_minutes" in row) {
      throw new Error("Could not find the 'daily_minutes' column of 'habit_tasks' in the schema cache");
    }
    return originalInsert(table, row);
  };
  db.update = async (table, filters, patch) => {
    if (table === "habit_tasks" && "daily_minutes" in patch) {
      throw new Error("Could not find the 'daily_minutes' column of 'habit_tasks' in the schema cache");
    }
    return originalUpdate(table, filters, patch);
  };
  const created = await call(db, "tools/call", {
    name: "create_habit",
    arguments: { title: "英語", every_day: true, target_cadence: "day", target_minutes: 60, daily_minutes: 45 },
  });
  assert.equal(created.body.result?.isError, undefined);
  const habit = JSON.parse(created.body.result?.content?.[0]?.text ?? "{}") as { id: string; daily_minutes: number | null; target_minutes: number };
  assert.equal(habit.target_minutes, 60);
  const stored = (await db.select("habit_tasks"))[0];
  assert.equal("daily_minutes" in (stored ?? {}), false);
  const updated = await call(db, "tools/call", {
    name: "update_habit",
    arguments: { id: habit.id, daily_minutes: 30, content: "長文" },
  });
  assert.equal(updated.body.result?.isError, undefined);
  const plan = await call(db, "tools/call", { name: "get_schedule_plan", arguments: { date: "2026-11-26" } });
  assert.equal(plan.body.result?.isError, undefined);
  const view = JSON.parse(plan.body.result?.content?.[0]?.text ?? "{}") as {
    days: { habits: { daily_minutes: number | null; daily_minutes_source: string }[] }[];
  };
  assert.equal(view.days[0]?.habits[0]?.daily_minutes, 60);
  assert.equal(view.days[0]?.habits[0]?.daily_minutes_source, "daily_target");
});

test("daily MCP limit returns 429", async () => {
  const db = memory();
  await seed(db, TOKEN, "read");
  await db.insert("api_usage", { owner_id: OWNER, bucket: "mcp", day: tokyoDay(NOW), count: LIMITS.mcpDaily });
  const limited = await call(db, "tools/call", { name: "list_todos", arguments: {} });
  assert.equal(limited.status, 429);
  assert.equal(limited.headers.get("Retry-After"), "3600");
  const message = JSON.stringify(limited.body);
  assert.match(message, /300/);
  assert.equal(message.includes("test-service-role"), false);
});
