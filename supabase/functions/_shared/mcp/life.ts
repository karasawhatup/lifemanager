import { eq, gte, lt } from "./db.ts";
import { deleteOwned, defined, getOwned, insertOwned, listOwned, listed, ok, updateOwned } from "./query.ts";
import { undoLastChange } from "./undo.ts";
import {
  CATEGORIES,
  ToolError,
  WISH_CATEGORIES,
  clockToMinutes,
  estimatedMinutes,
  nullableDate,
  optionalBool,
  optionalDate,
  optionalEnum,
  optionalInt,
  optionalText,
  readClock,
  readEnum,
  readInt,
  readLimit,
  readText,
  readTimestamp,
  readUuid,
  requireConfirm,
  requireDate,
  tokyoDayBounds,
  type Json,
} from "./validate.ts";
import type { Tool } from "./tool.ts";

const MARK = "MCP が追加した行は source=app、created_by=mcp です。朝の組み直しでも、アプリで入れた予定と同じく残ります。 / Rows created here use source=app and created_by=mcp, so the morning planner keeps them.";

const confirm = {
  type: "boolean",
  const: true,
  description: "本当に削除するときだけ true / Must be true to delete",
};
const limitProp = { type: "integer", minimum: 1, maximum: 100, description: "最大件数。省略時は50 / Max rows, default 50" };
const idProp = { type: "string", format: "uuid", description: "対象の id / Row id" };
const dateProp = { type: "string", description: "東京の日付 YYYY-MM-DD / Tokyo calendar date" };
const notesProp = { type: "string", description: "メモ。空なら消すときは null / Notes. Pass null to clear" };

function schema(properties: Record<string, unknown>, required: string[]): Record<string, unknown> {
  return { type: "object", additionalProperties: false, properties, required };
}

function stampArgs(args: Json, now: Date): string {
  if (!Object.prototype.hasOwnProperty.call(args, "logged_at") || args.logged_at == null) return now.toISOString();
  return readTimestamp(args.logged_at, now);
}

export const lifeTools: Tool[] = [
  {
    name: "list_todos",
    description: "タスク管理の入口。やることを確認したい、緊急な用事は何か、と聞かれたら呼ぶ。rank の A が最も緊急。長期目標は list_long_projects、習慣は list_habits。 / Entry point for tasks. Call when asked what to do or what is urgent. Rank A is most urgent. Use list_long_projects for long-term goals and list_habits for repeating habits.",
    scope: "read",
    inputSchema: schema(
      {
        status: { type: "string", enum: ["open", "done"], description: "open か done / Filter by status" },
        rank: { type: "string", enum: ["A", "B", "C"], description: "A が最も緊急 / Rank filter" },
        due_date: dateProp,
        limit: limitProp,
      },
      [],
    ),
    async handle(args, ctx) {
      const filters = [];
      const status = optionalEnum(args, "status", ["open", "done"] as const);
      const rank = optionalEnum(args, "rank", ["A", "B", "C"] as const);
      const due = optionalDate(args, "due_date");
      if (status) filters.push(eq("status", status));
      if (rank) filters.push(eq("rank", rank));
      if (due) filters.push(eq("due_date", due));
      const limit = readLimit(args);
      const rows = await listOwned(ctx, "todos", filters, [{ column: "rank", ascending: true }, { column: "due_date", ascending: true }], limit);
      return listed(rows, limit);
    },
  },
  {
    name: "get_todo",
    description: "Todo を1件読む。id が分かっているとき。一覧は list_todos。 / Get one todo by id. Use list_todos to find ids.",
    scope: "read",
    inputSchema: schema({ id: idProp }, ["id"]),
    async handle(args, ctx) {
      return ok(await getOwned(ctx, "todos", readUuid(args)));
    },
  },
  {
    name: "create_todo",
    description: `新しいタスクを追加したいときに呼ぶ。所要時間は10分単位。予定の時間枠に置くときは create_schedule_block。${MARK} / Call when the user wants to add a task. Estimated minutes are multiples of 10. Use create_schedule_block to place it on the day's timeline.`,
    scope: "write",
    inputSchema: schema(
      {
        title: { type: "string", description: "1〜500文字 / Title" },
        rank: { type: "string", enum: ["A", "B", "C"], description: "A が最も緊急 / Rank" },
        due_date: { ...dateProp, type: ["string", "null"] },
        estimated_minutes: { type: ["integer", "null"], description: "10〜600の10の倍数、または null / Minutes" },
        notes: notesProp,
      },
      ["title", "rank"],
    ),
    async handle(args, ctx) {
      const row = await insertOwned(ctx, "todos", {
        title: readText(args, "title", 1, 500),
        rank: readEnum(args, "rank", ["A", "B", "C"] as const),
        due_date: nullableDate(args, "due_date") ?? null,
        estimated_minutes: estimatedMinutes(optionalInt(args, "estimated_minutes", 10, 600) ?? null),
        notes: optionalText(args, "notes", 4000) ?? null,
        status: "open",
        source: "app",
        created_by: "mcp",
      });
      return ok(row);
    },
  },
  {
    name: "update_todo",
    description: "既存の Todo の題名・優先度・期限・所要時間を直したいときに呼ぶ。渡した項目だけ変わる。完了だけなら complete_todo。 / Call to edit an existing todo's title, rank, due date, or minutes. Only sent fields change. Use complete_todo to mark it done.",
    scope: "write",
    inputSchema: schema(
      {
        id: idProp,
        title: { type: "string" },
        rank: { type: "string", enum: ["A", "B", "C"] },
        due_date: { type: ["string", "null"] },
        estimated_minutes: { type: ["integer", "null"] },
        notes: { type: ["string", "null"] },
        status: { type: "string", enum: ["open", "done"] },
      },
      ["id"],
    ),
    async handle(args, ctx) {
      const minutes = optionalInt(args, "estimated_minutes", 10, 600);
      const row = await updateOwned(ctx, "todos", readUuid(args), defined({
        title: has(args, "title") ? readText(args, "title", 1, 500) : undefined,
        rank: optionalEnum(args, "rank", ["A", "B", "C"] as const),
        due_date: nullableDate(args, "due_date"),
        estimated_minutes: minutes === undefined ? undefined : estimatedMinutes(minutes),
        notes: optionalText(args, "notes", 4000),
        status: optionalEnum(args, "status", ["open", "done"] as const),
      }));
      return ok(row);
    },
  },
  {
    name: "complete_todo",
    description: "タスクが終わった、済んだ、と報告されたときに呼ぶ。予定ブロックの完了は complete_schedule_block。 / Call when the user says a task is finished. Use complete_schedule_block for a schedule block.",
    scope: "write",
    inputSchema: schema({ id: idProp }, ["id"]),
    async handle(args, ctx) {
      return ok(await updateOwned(ctx, "todos", readUuid(args), { status: "done" }));
    },
  },
  {
    name: "delete_todo",
    description: "Todo を消したいときに呼ぶ。confirm が true のときだけ消える。直前の削除を戻すなら undo_last_change。 / Call to delete a todo. confirm must be true. Use undo_last_change to revert the latest delete.",
    scope: "write",
    inputSchema: schema({ id: idProp, confirm }, ["id", "confirm"]),
    async handle(args, ctx) {
      requireConfirm(args);
      return ok(await deleteOwned(ctx, "todos", readUuid(args)));
    },
  },
  {
    name: "list_schedule_blocks",
    description: "ある日の予定一覧を見たいときに呼ぶ。日付は東京のカレンダー日。予定を組む・空き時間を探すときは先に get_schedule_plan。 / Call to list one Tokyo day's schedule blocks. To plan the day or find free slots, call get_schedule_plan first.",
    scope: "read",
    inputSchema: schema({ date: dateProp, limit: limitProp }, ["date"]),
    async handle(args, ctx) {
      const limit = readLimit(args);
      const rows = await listOwned(
        ctx,
        "schedule_blocks",
        [eq("date", requireDate(args, "date"))],
        [{ column: "start_time", ascending: true }],
        limit,
      );
      return listed(rows, limit);
    },
  },
  {
    name: "get_schedule_block",
    description: "予定を1件読む。id が分かっているとき。その日の一覧は list_schedule_blocks。 / Get one schedule block by id. Use list_schedule_blocks for a day's list.",
    scope: "read",
    inputSchema: schema({ id: idProp }, ["id"]),
    async handle(args, ctx) {
      return ok(await getOwned(ctx, "schedule_blocks", readUuid(args)));
    },
  },
  {
    name: "create_schedule_block",
    description: `予定を時間枠に入れたいときに呼ぶ。開始と終了は10分単位。終了だけ 24:00 を使える。一日全体を組む前に get_schedule_plan で空きを確認する。${MARK} / Call to add a timed schedule block. Times are 10-minute steps. Only the end may be 24:00. Check free slots with get_schedule_plan before filling a whole day.`,
    scope: "write",
    inputSchema: schema(
      {
        date: dateProp,
        start_time: { type: "string", description: "09:00 の形。10分単位 / Start, 10-minute step" },
        end_time: { type: "string", description: "開始より後。終わりだけ 24:00 可 / End after start" },
        title: { type: "string" },
        category: { type: "string", enum: [...CATEGORIES] },
        notes: notesProp,
        status: { type: "string", enum: ["planned", "done", "skipped"] },
      },
      ["date", "start_time", "end_time", "title", "category"],
    ),
    async handle(args, ctx) {
      const times = blockTimes(args);
      const row = await insertOwned(ctx, "schedule_blocks", {
        date: requireDate(args, "date"),
        ...times,
        title: readText(args, "title", 1, 500),
        category: readEnum(args, "category", CATEGORIES),
        notes: optionalText(args, "notes", 4000) ?? null,
        status: optionalEnum(args, "status", ["planned", "done", "skipped"] as const) ?? "planned",
        source: "app",
        created_by: "mcp",
      });
      return ok(row);
    },
  },
  {
    name: "update_schedule_block",
    description: "既存の予定の時刻・題名・カテゴリを動かしたいときに呼ぶ。時刻を変えるときは開始と終了を両方送る。 / Call to move or edit an existing schedule block. Send both start and end times when changing either.",
    scope: "write",
    inputSchema: schema(
      {
        id: idProp,
        date: dateProp,
        start_time: { type: "string" },
        end_time: { type: "string" },
        title: { type: "string" },
        category: { type: "string", enum: [...CATEGORIES] },
        notes: { type: ["string", "null"] },
        status: { type: "string", enum: ["planned", "done", "skipped"] },
      },
      ["id"],
    ),
    async handle(args, ctx) {
      const times = has(args, "start_time") || has(args, "end_time") ? blockTimes(args) : {};
      const row = await updateOwned(ctx, "schedule_blocks", readUuid(args), defined({
        date: optionalDate(args, "date"),
        ...times,
        title: has(args, "title") ? readText(args, "title", 1, 500) : undefined,
        category: optionalEnum(args, "category", CATEGORIES),
        notes: optionalText(args, "notes", 4000),
        status: optionalEnum(args, "status", ["planned", "done", "skipped"] as const),
      }));
      return ok(row);
    },
  },
  {
    name: "complete_schedule_block",
    description: "その予定ができた、と報告されたときに呼ぶ。Todo の完了は complete_todo。 / Call when the user says a scheduled block is done. Use complete_todo for a task.",
    scope: "write",
    inputSchema: schema({ id: idProp }, ["id"]),
    async handle(args, ctx) {
      return ok(await updateOwned(ctx, "schedule_blocks", readUuid(args), { status: "done" }));
    },
  },
  {
    name: "delete_schedule_block",
    description: "予定を1件消したいときに呼ぶ。confirm が true のときだけ消える。その日の予定をまとめては消さない。 / Call to delete one schedule block. confirm must be true. This does not clear the whole day.",
    scope: "write",
    inputSchema: schema({ id: idProp, confirm }, ["id", "confirm"]),
    async handle(args, ctx) {
      requireConfirm(args);
      return ok(await deleteOwned(ctx, "schedule_blocks", readUuid(args)));
    },
  },
  {
    name: "list_wishes",
    description: "小さなやりたいこと（旧 wishes）を読む。日常の習慣は list_habits、長期目標は list_long_projects。画面からは外したが表は残っている。 / List leftover wish items. Use list_habits for daily habits and list_long_projects for long-term goals. The wishes table remains after the UI moved on.",
    scope: "read",
    inputSchema: schema(
      {
        done: { type: "boolean", description: "true は済ませたもの / Filter by done" },
        category: { type: "string", enum: [...WISH_CATEGORIES] },
        limit: limitProp,
      },
      [],
    ),
    async handle(args, ctx) {
      const filters = [];
      const done = optionalBool(args, "done");
      const category = optionalEnum(args, "category", WISH_CATEGORIES);
      if (done != null) filters.push(eq("done", String(done)));
      if (category) filters.push(eq("category", category));
      const limit = readLimit(args);
      const rows = await listOwned(ctx, "wishes", filters, [{ column: "created_at", ascending: false }], limit);
      return listed(rows, limit);
    },
  },
  {
    name: "get_wish",
    description: "小さなやりたいことを1件読む。習慣や長期プロジェクトではない。 / Get one leftover wish. This is not a habit or a long project.",
    scope: "read",
    inputSchema: schema({ id: idProp }, ["id"]),
    async handle(args, ctx) {
      return ok(await getOwned(ctx, "wishes", readUuid(args)));
    },
  },
  {
    name: "create_wish",
    description: `小さなやりたいことを追加する。くり返す学習・筋トレは create_habit、長期目標は create_long_project。${MARK} / Create a leftover wish. Use create_habit for repeating study or workouts, and create_long_project for a long-term goal.`,
    scope: "write",
    inputSchema: schema(
      {
        title: { type: "string" },
        category: { type: "string", enum: [...WISH_CATEGORIES] },
        notes: notesProp,
      },
      ["title"],
    ),
    async handle(args, ctx) {
      const row = await insertOwned(ctx, "wishes", {
        title: readText(args, "title", 1, 500),
        category: optionalEnum(args, "category", WISH_CATEGORIES) ?? "other",
        notes: optionalText(args, "notes", 4000) ?? null,
        done: false,
        source: "app",
        created_by: "mcp",
      });
      return ok(row);
    },
  },
  {
    name: "update_wish",
    description: "小さなやりたいことを更新する。習慣や長期プロジェクトの更新ではない。 / Update a leftover wish. This does not update a habit or a long project.",
    scope: "write",
    inputSchema: schema(
      {
        id: idProp,
        title: { type: "string" },
        category: { type: "string", enum: [...WISH_CATEGORIES] },
        notes: { type: ["string", "null"] },
        done: { type: "boolean" },
      },
      ["id"],
    ),
    async handle(args, ctx) {
      const row = await updateOwned(ctx, "wishes", readUuid(args), defined({
        title: has(args, "title") ? readText(args, "title", 1, 500) : undefined,
        category: optionalEnum(args, "category", WISH_CATEGORIES),
        notes: optionalText(args, "notes", 4000),
        done: optionalBool(args, "done"),
      }));
      return ok(row);
    },
  },
  {
    name: "complete_wish",
    description: "小さなやりたいことを済ませたことにする。Todo の完了は complete_todo。 / Mark a leftover wish done. Use complete_todo for a task.",
    scope: "write",
    inputSchema: schema({ id: idProp }, ["id"]),
    async handle(args, ctx) {
      return ok(await updateOwned(ctx, "wishes", readUuid(args), { done: true }));
    },
  },
  {
    name: "delete_wish",
    description: "小さなやりたいことを削除する。confirm が true のときだけ消える。 / Delete a leftover wish only when confirm is true.",
    scope: "write",
    inputSchema: schema({ id: idProp, confirm }, ["id", "confirm"]),
    async handle(args, ctx) {
      requireConfirm(args);
      return ok(await deleteOwned(ctx, "wishes", readUuid(args)));
    },
  },
  {
    name: "list_wake_sleep",
    description: "何時に起きた・寝たかを確認したいときに呼ぶ。date を付けるとその東京の日だけ。予定全体は get_schedule_plan。 / Call to check wake and sleep times. Pass date for one Tokyo day. Use get_schedule_plan for the full day plan.",
    scope: "read",
    inputSchema: schema({ date: dateProp, limit: limitProp }, []),
    async handle(args, ctx) {
      const filters = [];
      const date = optionalDate(args, "date");
      if (date) {
        const bounds = tokyoDayBounds(date);
        filters.push(gte("logged_at", bounds.start), lt("logged_at", bounds.end));
      }
      const limit = readLimit(args);
      const rows = await listOwned(ctx, "wake_sleep_logs", filters, [{ column: "logged_at", ascending: false }], limit);
      return listed(rows, limit);
    },
  },
  {
    name: "get_wake_sleep",
    description: "起床または就寝の記録を1件読む。一覧は list_wake_sleep。 / Get one wake or sleep log. Use list_wake_sleep for the list.",
    scope: "read",
    inputSchema: schema({ id: idProp }, ["id"]),
    async handle(args, ctx) {
      return ok(await getOwned(ctx, "wake_sleep_logs", readUuid(args)));
    },
  },
  {
    name: "log_wake_sleep",
    description: `起きた、寝た、と報告されたときに呼ぶ。logged_at を省略すると今。タイムゾーンが無ければ東京。未来は記録できない。${MARK} / Call when the user says they woke up or went to sleep. Omit logged_at for now. A missing offset means Tokyo. Future times are rejected.`,
    scope: "write",
    inputSchema: schema(
      {
        type: { type: "string", enum: ["wake", "sleep"] },
        logged_at: { type: "string", description: "2026-11-26T07:10:00+09:00 / Timestamp" },
        notes: notesProp,
      },
      ["type"],
    ),
    async handle(args, ctx) {
      const row = await insertOwned(ctx, "wake_sleep_logs", {
        type: readEnum(args, "type", ["wake", "sleep"] as const),
        logged_at: stampArgs(args, ctx.now),
        notes: optionalText(args, "notes", 2000) ?? null,
        source: "app",
        created_by: "mcp",
      });
      return ok(row);
    },
  },
  {
    name: "update_wake_sleep",
    description: "起床または就寝の時刻を直したいときに呼ぶ。 / Call to correct a wake or sleep time.",
    scope: "write",
    inputSchema: schema(
      {
        id: idProp,
        type: { type: "string", enum: ["wake", "sleep"] },
        logged_at: { type: "string" },
        notes: { type: ["string", "null"] },
      },
      ["id"],
    ),
    async handle(args, ctx) {
      const row = await updateOwned(ctx, "wake_sleep_logs", readUuid(args), defined({
        type: optionalEnum(args, "type", ["wake", "sleep"] as const),
        logged_at: has(args, "logged_at") ? readTimestamp(args.logged_at, ctx.now) : undefined,
        notes: optionalText(args, "notes", 2000),
      }));
      return ok(row);
    },
  },
  {
    name: "delete_wake_sleep",
    description: "誤った起床・就寝の記録を消したいときに呼ぶ。confirm が true のときだけ消える。 / Call to delete a mistaken wake or sleep log. confirm must be true.",
    scope: "write",
    inputSchema: schema({ id: idProp, confirm }, ["id", "confirm"]),
    async handle(args, ctx) {
      requireConfirm(args);
      return ok(await deleteOwned(ctx, "wake_sleep_logs", readUuid(args)));
    },
  },
  {
    name: "list_change_requests",
    description: "予定を変えてほしい、という本人の要望を読む。省略すると未対応だけ。返事は reply_change_request。予定そのものは get_schedule_plan。 / List the owner's schedule-change requests. Defaults to open. Reply with reply_change_request. Use get_schedule_plan for the schedule itself.",
    scope: "read",
    inputSchema: schema(
      {
        status: { type: "string", enum: ["open", "handled", "all"] },
        limit: limitProp,
      },
      [],
    ),
    async handle(args, ctx) {
      const status = optionalEnum(args, "status", ["open", "handled", "all"] as const) ?? "open";
      const filters = status === "all" ? [] : [eq("status", status)];
      const limit = readLimit(args);
      const rows = await listOwned(ctx, "change_requests", filters, [{ column: "created_at", ascending: true }], limit);
      return listed(rows, limit);
    },
  },
  {
    name: "get_change_request",
    description: "予定変更の要望を1件読む。一覧は list_change_requests。 / Get one schedule-change request. Use list_change_requests for the list.",
    scope: "read",
    inputSchema: schema({ id: idProp }, ["id"]),
    async handle(args, ctx) {
      return ok(await getOwned(ctx, "change_requests", readUuid(args)));
    },
  },
  {
    name: "reply_change_request",
    description: "予定を直したあと、未対応の変更要望に返事を書いて handled にする。対応済みには上書きしない。予定の書き換え自体は update_schedule_block など。 / After adjusting the schedule, reply to an open change request and mark it handled. Does not overwrite a handled request. Edit blocks with update_schedule_block.",
    scope: "write",
    inputSchema: schema(
      {
        id: idProp,
        response: { type: "string", description: "本人に見せる返事。1〜4000文字 / Reply shown to the owner" },
      },
      ["id", "response"],
    ),
    async handle(args, ctx) {
      const id = readUuid(args);
      const current = await getOwned(ctx, "change_requests", id);
      if (current.status === "handled") throw new ToolError("すでに対応済みです / Already handled");
      const row = await updateOwned(ctx, "change_requests", id, {
        status: "handled",
        bot_response: readText(args, "response", 1, 4000),
      });
      return ok(row);
    },
  },
  {
    name: "list_travel_times",
    description: "場所から場所へ何分かかるかを確認したいときに呼ぶ。予定を組むときは get_schedule_plan にも含まれる。 / Call to check travel minutes between places. get_schedule_plan also includes these when planning a day.",
    scope: "read",
    inputSchema: schema({ limit: limitProp }, []),
    async handle(args, ctx) {
      const limit = readLimit(args);
      const rows = await listOwned(
        ctx,
        "travel_times",
        [],
        [{ column: "from_place", ascending: true }, { column: "to_place", ascending: true }],
        limit,
      );
      return listed(rows, limit);
    },
  },
  {
    name: "get_travel_time",
    description: "移動時間を1件読む。一覧は list_travel_times。 / Get one travel time. Use list_travel_times for the list.",
    scope: "read",
    inputSchema: schema({ id: idProp }, ["id"]),
    async handle(args, ctx) {
      return ok(await getOwned(ctx, "travel_times", readUuid(args)));
    },
  },
  {
    name: "create_travel_time",
    description: `新しい区間の移動分数を登録したいときに呼ぶ。同じ区間があるときは update_travel_time。${MARK} / Call to add travel minutes for a new route. If the route exists, use update_travel_time.`,
    scope: "write",
    inputSchema: schema(
      {
        from_place: { type: "string", description: "出発。1〜80文字 / Origin" },
        to_place: { type: "string", description: "到着。出発と同じは不可 / Destination" },
        minutes: { type: "integer", minimum: 1, maximum: 1440 },
        notes: notesProp,
      },
      ["from_place", "to_place", "minutes"],
    ),
    async handle(args, ctx) {
      const places = travelPlaces(args);
      try {
        const row = await insertOwned(ctx, "travel_times", {
          ...places,
          minutes: readInt(args, "minutes", 1, 1440),
          notes: optionalText(args, "notes", 2000) ?? null,
          source: "app",
          created_by: "mcp",
        });
        return ok(row);
      } catch (err) {
        const message = err instanceof Error ? err.message : "";
        if (/travel_times_route|duplicate key/i.test(message)) {
          throw new ToolError("同じ区間がすでにあります。update_travel_time を使ってください / That route already exists. Use update_travel_time.");
        }
        throw err;
      }
    },
  },
  {
    name: "update_travel_time",
    description: "既存の区間の移動分数を直したいときに呼ぶ。 / Call to correct travel minutes for an existing route.",
    scope: "write",
    inputSchema: schema(
      {
        id: idProp,
        from_place: { type: "string" },
        to_place: { type: "string" },
        minutes: { type: "integer", minimum: 1, maximum: 1440 },
        notes: { type: ["string", "null"] },
      },
      ["id"],
    ),
    async handle(args, ctx) {
      const from = has(args, "from_place") ? readText(args, "from_place", 1, 80) : undefined;
      const to = has(args, "to_place") ? readText(args, "to_place", 1, 80) : undefined;
      if (from != null && to != null && from === to) {
        throw new ToolError("出発と到着が同じです / Origin and destination are the same");
      }
      const row = await updateOwned(ctx, "travel_times", readUuid(args), defined({
        from_place: from,
        to_place: to,
        minutes: has(args, "minutes") ? readInt(args, "minutes", 1, 1440) : undefined,
        notes: optionalText(args, "notes", 2000),
      }));
      return ok(row);
    },
  },
  {
    name: "delete_travel_time",
    description: "不要になった区間の移動時間を消したいときに呼ぶ。confirm が true のときだけ消える。 / Call to delete a travel-time route that is no longer needed. confirm must be true.",
    scope: "write",
    inputSchema: schema({ id: idProp, confirm }, ["id", "confirm"]),
    async handle(args, ctx) {
      requireConfirm(args);
      return ok(await deleteOwned(ctx, "travel_times", readUuid(args)));
    },
  },
  {
    name: "get_settings",
    description: "余白・準備・食事など、予定の組み方の設定だけを見たいときに呼ぶ。習慣と長期プロジェクトまで含めて予定を組むときは get_schedule_plan。このツールでは変更できない。タイムゾーンは Asia/Tokyo。 / Call to read scheduling settings such as buffer, prep, and meals. To plan a day with habits and long projects, use get_schedule_plan. This tool does not change settings. Timezone is Asia/Tokyo.",
    scope: "read",
    inputSchema: schema({}, []),
    async handle(_args, ctx) {
      const rows = await listOwned(ctx, "settings", [], [], 1);
      let botReadItems: Record<string, unknown>[] = [];
      try {
        botReadItems = await listOwned(ctx, "bot_read_items", [], [{ column: "sort_order", ascending: true }], 40);
      } catch {
        botReadItems = [];
      }
      return ok({ settings: rows[0] ?? null, bot_read_items: botReadItems, timezone: "Asia/Tokyo" });
    },
  },
  {
    name: "undo_last_change",
    description: "取り消しの入口。さっきの変更を戻して、今の AI の編集を取り消して、と頼まれたら呼ぶ。直前の MCP 書き込みを1件だけ戻す。読むだけのトークンでは使えない。 / Entry point for undo. Call when asked to revert the last AI edit. Reverts only the latest MCP write. Read-only tokens cannot call this.",
    scope: "write",
    inputSchema: schema({}, []),
    async handle(_args, ctx) {
      const result = await undoLastChange(ctx.db, ctx.ownerId, ctx.now);
      if (!result.ok) throw new ToolError(result.error);
      return ok({ undone: true, summary: result.summary });
    },
  },
];

function has(args: Json, key: string): boolean {
  return Object.prototype.hasOwnProperty.call(args, key);
}

function blockTimes(args: Json): { start_time: string; end_time: string } {
  const start = readClock(args.start_time, false);
  const end = readClock(args.end_time, true);
  if (clockToMinutes(end) <= clockToMinutes(start)) {
    throw new ToolError("終了は開始より後にしてください / End must be after start");
  }
  return { start_time: start, end_time: end };
}

function travelPlaces(args: Json): { from_place: string; to_place: string } {
  const from = readText(args, "from_place", 1, 80);
  const to = readText(args, "to_place", 1, 80);
  if (from === to) throw new ToolError("出発と到着が同じです / Origin and destination are the same");
  return { from_place: from, to_place: to };
}
