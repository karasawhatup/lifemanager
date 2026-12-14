import { eq, type Store } from "./mcp/db.ts";
import { nextCount } from "./policy.ts";

export async function takeDaily(
  db: Store,
  ownerId: string,
  bucket: string,
  day: string,
  limit: number,
): Promise<"ok" | "limited"> {
  const filters = [eq("owner_id", ownerId), eq("bucket", bucket), eq("day", day)];
  const rows = await db.select("api_usage", { filters, limit: 1 });
  const current = rows[0] ? Number(rows[0].count ?? 0) : 0;
  const next = nextCount(current, limit);
  if (next == null) return "limited";
  if (!rows[0]) {
    await db.insert("api_usage", { owner_id: ownerId, bucket, day, count: next });
    return "ok";
  }
  await db.update("api_usage", filters, { count: next });
  return "ok";
}
