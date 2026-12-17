import { nextCount } from "./policy.ts";

export class ServerDataError extends Error {
  kind: "missing" | "unavailable";
  constructor(kind: "missing" | "unavailable") {
    super(kind);
    this.kind = kind;
  }
}

type Creds = { url: string; key: string };

function creds(): Creds {
  const url = (Deno.env.get("SUPABASE_URL") ?? "").replace(/\/$/, "");
  const key = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
  if (!url || !key) throw new ServerDataError("unavailable");
  return { url, key };
}

function ownerFilter(ownerId: string): string {
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(ownerId)) {
    throw new ServerDataError("unavailable");
  }
  return encodeURIComponent(ownerId);
}

async function rest(path: string, method: string, body?: unknown, merge = false): Promise<Response> {
  const { url, key } = creds();
  const prefer = method === "GET" ? "return=representation" : merge ? "resolution=merge-duplicates,return=minimal" : "return=minimal";
  return fetch(`${url}/rest/v1/${path}`, {
    method,
    headers: {
      apikey: key,
      Authorization: `Bearer ${key}`,
      Accept: "application/json",
      "Content-Type": "application/json",
      Prefer: prefer,
    },
    body: body == null ? undefined : JSON.stringify(body),
  });
}

function missingTable(status: number, body: string): boolean {
  return status === 404 || /PGRST205|schema cache|does not exist|Could not find the table/i.test(body);
}

async function readJson(res: Response): Promise<{ ok: true; text: string } | { ok: false; missing: boolean }> {
  const text = await res.text();
  if (missingTable(res.status, text)) return { ok: false, missing: true };
  if (!res.ok) return { ok: false, missing: false };
  return { ok: true, text };
}

export async function readGeminiKey(ownerId: string): Promise<string | null> {
  const res = await rest(`user_secrets?owner_id=eq.${ownerFilter(ownerId)}&select=gemini_api_key`, "GET");
  const body = await readJson(res);
  if (!body.ok) throw new ServerDataError(body.missing ? "missing" : "unavailable");
  let rows: unknown;
  try {
    rows = JSON.parse(body.text);
  } catch {
    throw new ServerDataError("unavailable");
  }
  if (!Array.isArray(rows) || !rows[0] || typeof rows[0] !== "object") return null;
  const key = (rows[0] as { gemini_api_key?: unknown }).gemini_api_key;
  return typeof key === "string" && key.trim() ? key.trim() : null;
}

export async function saveGeminiKey(ownerId: string, key: string): Promise<void> {
  const res = await rest(
    "user_secrets?on_conflict=owner_id",
    "POST",
    {
      owner_id: ownerId,
      gemini_api_key: key,
      updated_at: new Date().toISOString(),
    },
    true,
  );
  if (res.ok) {
    await res.text();
    return;
  }
  const text = await res.text();
  throw new ServerDataError(missingTable(res.status, text) ? "missing" : "unavailable");
}

export async function clearGeminiKey(ownerId: string): Promise<void> {
  const res = await rest(`user_secrets?owner_id=eq.${ownerFilter(ownerId)}`, "PATCH", {
    gemini_api_key: null,
    updated_at: new Date().toISOString(),
  });
  const text = await res.text();
  if (res.ok || res.status === 404) return;
  throw new ServerDataError(missingTable(res.status, text) ? "missing" : "unavailable");
}

export async function readDaily(ownerId: string, bucket: string, day: string): Promise<number> {
  const res = await rest(
    `api_usage?owner_id=eq.${ownerFilter(ownerId)}&bucket=eq.${encodeURIComponent(bucket)}&day=eq.${encodeURIComponent(day)}&select=count`,
    "GET",
  );
  const body = await readJson(res);
  if (!body.ok) throw new ServerDataError(body.missing ? "missing" : "unavailable");
  let rows: unknown;
  try {
    rows = JSON.parse(body.text);
  } catch {
    throw new ServerDataError("unavailable");
  }
  if (!Array.isArray(rows) || !rows[0] || typeof rows[0] !== "object") return 0;
  const count = Number((rows[0] as { count?: unknown }).count ?? 0);
  return Number.isFinite(count) && count > 0 ? Math.floor(count) : 0;
}

export async function writeDaily(ownerId: string, bucket: string, day: string, count: number): Promise<void> {
  const res = await rest(
    "api_usage?on_conflict=owner_id,bucket,day",
    "POST",
    {
      owner_id: ownerId,
      bucket,
      day,
      count,
      updated_at: new Date().toISOString(),
    },
    true,
  );
  const text = await res.text();
  if (!res.ok) throw new ServerDataError(missingTable(res.status, text) ? "missing" : "unavailable");
}

export async function consumeDaily(ownerId: string, bucket: string, day: string, limit: number): Promise<boolean> {
  const current = await readDaily(ownerId, bucket, day);
  const next = nextCount(current, limit);
  if (next == null) return false;
  await writeDaily(ownerId, bucket, day, next);
  return true;
}
