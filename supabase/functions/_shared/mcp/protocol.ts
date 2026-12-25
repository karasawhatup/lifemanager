import type { Store } from "./db.ts";
import type { Ctx } from "./query.ts";
import { authenticate } from "./session.ts";
import { findTool, toolFields, tools } from "./tools.ts";
import { ToolError, humanDbError, type Json } from "./validate.ts";

export const PROTOCOLS = ["2025-11-25", "2025-06-18", "2025-03-26"];

const INSTRUCTIONS = [
  "LIFEMANAGER の予定・Todo・長期プロジェクト・習慣と、ENGLISHMANAGER の英語学習記録です。トークンを作った人の行だけを読み書きします。日付と時刻は Asia/Tokyo です。",
  "予定を組む・今日のスケジュールを頼まれたら、先に get_schedule_plan を呼ぶ。習慣は daily_minutes の長さで置き、長期プロジェクトは next_milestones を優先し、既存の予定と重ねない。",
  "やることを聞かれたら list_todos。長期目標は list_long_projects。くり返す学習・筋トレ・食事・バイトは list_habits。",
  "学習・筋トレ・食事・仕事の記録を残すときは log_life_entries。期間の進捗を横断して振り返るときは list_life_entries。",
  "直前の AI の編集を戻すときは undo_last_change。読むだけのトークンでは使えません。",
  "ENGLISHMANAGER のツール（表現、教材、文法質問、英作文、課題、保存済み会話・発音）は英語学習専用です。一般の予定・Todo・習慣・長期プロジェクトには使わない。会話の生成や発音採点はしません。",
  "削除ツールは confirm が true のときだけ消します。",
  "This server reads and writes only the rows of the person who created the token. Dates use Asia/Tokyo.",
  "When asked to plan a day or week, call get_schedule_plan first. Place habit sessions using daily_minutes, and place long-project work from in_progress and unlocked milestones, into free slots without overlapping existing blocks.",
  "Use list_todos for tasks, list_long_projects for long-term goals, list_habits for repeating study/workouts/meals/work, log_life_entries to record those activities, and list_life_entries to review progress across areas.",
  "Call undo_last_change to revert the latest AI edit. Read-only tokens cannot call it.",
  "ENGLISHMANAGER tools are only for English study. Do not use them for general schedule, tasks, habits, or long projects. Do not start a speaking session or score pronunciation.",
  "Delete tools remove a row only when confirm is true.",
].join("\n");

const PROMPTS = [
  {
    name: "plan_schedule",
    title: "予定を組む",
    description: "今日や今週の予定を組む・組み直すときに使う。先に get_schedule_plan を呼ぶ案内。 / Use when asked to plan or rebuild today's or this week's schedule. Instructs the agent to call get_schedule_plan first.",
    arguments: [
      { name: "date", description: "東京の日付 YYYY-MM-DD。省略時は今日。 / Tokyo date, or today if omitted.", required: false },
      { name: "from", description: "期間の始まり。date とは同時に使わない。 / Range start. Do not combine with date.", required: false },
      { name: "to", description: "期間の終わり。最大7日。 / Range end, at most 7 days.", required: false },
    ],
  },
];

export type Outcome =
  | { kind: "empty"; status: number; headers?: Record<string, string> }
  | { kind: "json"; status: number; body: unknown; headers?: Record<string, string> };

export function wwwAuthenticate(resource: string, error?: string): string {
  const metadata = `${resource}/oauth/protected-resource`;
  const base = `Bearer realm="lifemanager", resource_metadata="${metadata}", scope="read write"`;
  return error ? `${base}, error="${error}"` : base;
}

function negotiate(version: unknown): string {
  return typeof version === "string" && PROTOCOLS.includes(version) ? version : "2025-06-18";
}

function rpcResult(id: unknown, result: unknown): Record<string, unknown> {
  return { jsonrpc: "2.0", id, result };
}

function rpcError(id: unknown, code: number, message: string): Record<string, unknown> {
  return { jsonrpc: "2.0", id: id ?? null, error: { code, message } };
}

function messageId(message: Record<string, unknown>): unknown {
  return "id" in message ? message.id : null;
}

export async function dispatchRpc(
  message: unknown,
  opts: { db: Store; authorization: string | null; resource: string; now: Date },
): Promise<Outcome> {
  if (Array.isArray(message) || !message || typeof message !== "object") {
    return { kind: "json", status: 400, body: rpcError(null, -32600, "Invalid Request") };
  }
  const body = message as Record<string, unknown>;
  if (body.jsonrpc !== "2.0" || typeof body.method !== "string") {
    return { kind: "json", status: 400, body: rpcError(messageId(body), -32600, "Invalid Request") };
  }
  const id = messageId(body);
  const isNotification = !("id" in body);
  const auth = await authenticate(opts.db, opts.authorization, opts.resource, opts.now);
  if (!auth.ok) {
    const headers: Record<string, string> = {};
    if (auth.status === 401) headers["WWW-Authenticate"] = wwwAuthenticate(opts.resource, auth.wwwError);
    if (auth.status === 429) headers["Retry-After"] = auth.retryAfter ?? "60";
    if (isNotification) return { kind: "empty", status: auth.status, headers };
    return { kind: "json", status: auth.status, headers, body: rpcError(id, auth.status === 429 ? -32029 : -32001, auth.message) };
  }

  if (isNotification) {
    return { kind: "empty", status: 202 };
  }

  try {
    const result = await callMethod(body.method, body.params, {
      db: opts.db,
      ownerId: auth.session.ownerId,
      now: opts.now,
      scope: auth.session.scope,
      tokenId: auth.session.tokenId,
    });
    return { kind: "json", status: 200, body: rpcResult(id, result) };
  } catch (err) {
    if (err instanceof ToolError) {
      return { kind: "json", status: 200, body: rpcResult(id, { content: [{ type: "text", text: err.message }], isError: true }) };
    }
    if (err instanceof RpcError) {
      return { kind: "json", status: 200, body: rpcError(id, err.code, err.message) };
    }
    return { kind: "json", status: 200, body: rpcResult(id, { content: [{ type: "text", text: humanDbError(err) }], isError: true }) };
  }
}

class RpcError extends Error {
  code: number;
  constructor(code: number, message: string) {
    super(message);
    this.code = code;
  }
}

async function callMethod(
  method: string,
  params: unknown,
  ctx: Ctx & { scope: "read" | "write" },
): Promise<unknown> {
  if (method === "initialize") {
    const input = asObject(params);
    return {
      protocolVersion: negotiate(input.protocolVersion),
      capabilities: { tools: { listChanged: false }, prompts: { listChanged: false } },
      serverInfo: { name: "lifemanager", title: "LIFEMANAGER", version: "1.0.0" },
      instructions: INSTRUCTIONS,
    };
  }
  if (method === "ping") return {};
  if (method === "tools/list") {
    return {
      tools: tools.map((tool) => ({
        name: tool.name,
        description: tool.description,
        inputSchema: tool.inputSchema,
      })),
    };
  }
  if (method === "prompts/list") {
    return { prompts: PROMPTS };
  }
  if (method === "prompts/get") {
    const input = asObject(params);
    const name = input.name;
    if (name !== "plan_schedule") throw new RpcError(-32602, "Unknown prompt");
    const args = input.arguments && typeof input.arguments === "object" && !Array.isArray(input.arguments) ? (input.arguments as Json) : {};
    const date = typeof args.date === "string" ? args.date : "";
    const from = typeof args.from === "string" ? args.from : "";
    const to = typeof args.to === "string" ? args.to : "";
    const when = date ? `date=${date}` : from || to ? `from=${from || "today"}, to=${to || from || "today"}` : "date=today";
    return {
      description: "習慣と長期プロジェクトを見て予定を組む",
      messages: [
        {
          role: "user",
          content: {
            type: "text",
            text: `予定を組んでください。先に get_schedule_plan を ${when} で呼び、返ってきた習慣の1日に掛ける時間と、長期プロジェクトの進行中・解放の節目を、空き時間へ置いてください。既存の予定、起床就寝、移動、Todo、BOTが読む内容と重ねないでください。時刻は10分単位です。`,
          },
        },
      ],
    };
  }
  if (method === "tools/call") {
    const input = asObject(params);
    const name = input.name;
    if (typeof name !== "string") throw new RpcError(-32602, "Tool name is required");
    const tool = findTool(name);
    if (!tool) throw new RpcError(-32602, `Unknown tool: ${name}`);
    if (tool.scope === "write" && ctx.scope !== "write") {
      throw new ToolError("このトークンは読むだけです。設定画面で読み書きトークンを作ってください / This token is read-only. Create a read-write token in Settings.");
    }
    const args = input.arguments == null ? {} : input.arguments;
    if (!args || typeof args !== "object" || Array.isArray(args)) throw new RpcError(-32602, "arguments must be an object");
    const record = args as Json;
    for (const key of Object.keys(record)) {
      if (!toolFields(tool).includes(key)) {
        throw new ToolError(`未知の項目 ${key} は使えません / Unknown field ${key}`);
      }
    }
    const result = await tool.handle(record, { ...ctx, toolName: tool.name });
    if (result.text.length > 120000) {
      return {
        content: [{ type: "text", text: "結果が大きすぎます。limit を小さくするか、1件ずつ get してください / Result is too large. Lower limit or get one row." }],
        isError: true,
      };
    }
    return { content: [{ type: "text", text: result.text }] };
  }
  throw new RpcError(-32601, `Method not found: ${method}`);
}

function asObject(params: unknown): Json {
  if (!params || typeof params !== "object" || Array.isArray(params)) return {};
  return params as Json;
}
