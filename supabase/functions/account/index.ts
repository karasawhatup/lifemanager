import { isResponse, json, preflight, requireUser } from "../_shared/auth.ts";
import { createRestStore, type Env } from "../_shared/mcp/db.ts";
import { undoLastChange } from "../_shared/mcp/undo.ts";
import { geminiKeyProblem, isOwnerAccount, LIMITS, MIGRATION_HINT, tokyoDay } from "../_shared/policy.ts";
import {
  clearGeminiKey,
  readDaily,
  readGeminiKey,
  saveGeminiKey,
  ServerDataError,
} from "../_shared/server-db.ts";

function serverEnv(): Env | null {
  const supabaseUrl = Deno.env.get("SUPABASE_URL") ?? "";
  const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY") ?? "";
  if (!supabaseUrl || !serviceRoleKey) return null;
  return { supabaseUrl, serviceRoleKey, anonKey };
}

async function used(ownerId: string, bucket: string): Promise<number> {
  try {
    return await readDaily(ownerId, bucket, tokyoDay(new Date()));
  } catch (err) {
    if (err instanceof ServerDataError && err.kind === "missing") return 0;
    throw err;
  }
}

async function statusOf(ownerId: string, appMetadata: unknown): Promise<Record<string, unknown>> {
  let hasKey = false;
  let secretsReady = true;
  try {
    hasKey = (await readGeminiKey(ownerId)) != null;
  } catch (err) {
    if (err instanceof ServerDataError && err.kind === "missing") secretsReady = false;
    else throw err;
  }
  return {
    has_gemini_key: hasKey,
    is_owner: isOwnerAccount(appMetadata),
    secrets_ready: secretsReady,
    limits: {
      gemini_byok: LIMITS.geminiByok,
      gemini_shared: LIMITS.geminiShared,
      azure: LIMITS.azureOwner,
    },
    used: {
      gemini_byok: await used(ownerId, "gemini_byok"),
      gemini_shared: await used(ownerId, "gemini_shared"),
      azure: await used(ownerId, "azure"),
    },
  };
}

Deno.serve(async (req) => {
  const early = preflight(req);
  if (early) return early;
  if (req.method !== "POST") return json({ error: "POST だけ受け付けます" }, 405);

  const user = await requireUser(req);
  if (isResponse(user)) return user;

  let body: Record<string, unknown> = {};
  try {
    const text = await req.text();
    if (text.length > 8000) return json({ error: "リクエストが長すぎます" }, 400);
    if (text.trim()) {
      const parsed: unknown = JSON.parse(text);
      if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return json({ error: "JSON の形が違います" }, 400);
      body = parsed as Record<string, unknown>;
    }
  } catch {
    return json({ error: "JSON を読めませんでした" }, 400);
  }

  const action = typeof body.action === "string" ? body.action : "status";
  try {
    if (action === "status") return json(await statusOf(user.id, user.appMetadata));
    if (action === "save_gemini") {
      const raw = typeof body.gemini_api_key === "string" ? body.gemini_api_key : "";
      const problem = geminiKeyProblem(raw);
      if (problem) return json({ error: problem }, 400);
      await saveGeminiKey(user.id, raw.trim());
      return json({ has_gemini_key: true });
    }
    if (action === "clear_gemini") {
      await clearGeminiKey(user.id);
      return json({ has_gemini_key: false });
    }
    if (action === "undo") {
      const env = serverEnv();
      if (!env) return json({ error: "サーバーのデータベース接続がありません。Edge Function を再デプロイしてください。" }, 500);
      const result = await undoLastChange(createRestStore(env), user.id, new Date());
      if (!result.ok) return json({ error: result.error }, 409);
      return json({ undone: true, summary: result.summary });
    }
    return json({ error: "action が違います" }, 400);
  } catch (err) {
    if (err instanceof ServerDataError && err.kind === "missing") return json({ error: MIGRATION_HINT }, 503);
    console.error("account", err instanceof Error ? err.name : "error");
    return json({ error: "処理できませんでした" }, 500);
  }
});
