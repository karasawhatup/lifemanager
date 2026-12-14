import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { asLog } from "../supabase/functions/_shared/mcp/undo.ts";
import {
  decideAzure,
  decideGemini,
  geminiKeyProblem,
  isOwnerAccount,
  LIMITS,
  nextCount,
  tokyoDay,
} from "../supabase/functions/_shared/policy.ts";

test("tokyo day rolls at midnight in Japan", () => {
  assert.equal(tokyoDay(new Date("2026-11-25T14:59:00.000Z")), "2026-11-25");
  assert.equal(tokyoDay(new Date("2026-11-25T15:00:00.000Z")), "2026-11-26");
});

test("owner flag is only the boolean", () => {
  assert.equal(isOwnerAccount({ lifemanager_owner: true }), true);
  assert.equal(isOwnerAccount({ lifemanager_owner: "true" }), false);
  assert.equal(isOwnerAccount(null), false);
});

test("gemini key shape is checked without echoing the value", () => {
  assert.equal(geminiKeyProblem("AIza" + "a".repeat(35)), null);
  const bad = geminiKeyProblem("eyJhbGciOiJIUzI1NiJ9.payload.sig");
  assert.match(bad ?? "", /Supabase/);
  assert.equal((bad ?? "").includes("eyJhbGciOiJIUzI1NiJ9"), false);
  assert.match(geminiKeyProblem("short") ?? "", /AIza/);
});

test("public users need their own gemini key and the owner can use the shared key", () => {
  const blocked = decideGemini({ isOwner: false, hasByok: false, byokCount: 0, sharedCount: 0 });
  assert.equal(blocked.ok, false);
  if (!blocked.ok) {
    assert.equal(blocked.status, 403);
    assert.match(blocked.error, /Gemini/);
  }
  const own = decideGemini({ isOwner: false, hasByok: true, byokCount: 0, sharedCount: 99 });
  assert.equal(own.ok, true);
  if (own.ok) assert.equal(own.source, "byok");
  const shared = decideGemini({ isOwner: true, hasByok: false, byokCount: 0, sharedCount: 0 });
  assert.equal(shared.ok, true);
  if (shared.ok) assert.equal(shared.source, "shared");
  const capped = decideGemini({ isOwner: false, hasByok: true, byokCount: LIMITS.geminiByok, sharedCount: 0 });
  assert.equal(capped.ok, false);
  if (!capped.ok) assert.equal(capped.status, 429);
});

test("azure pronunciation stays on the owner account", () => {
  const guest = decideAzure({ isOwner: false, count: 0 });
  assert.equal(guest.ok, false);
  if (!guest.ok) assert.match(guest.error, /運営者/);
  const owner = decideAzure({ isOwner: true, count: 0 });
  assert.equal(owner.ok, true);
  assert.equal(nextCount(LIMITS.azureOwner, LIMITS.azureOwner), null);
});

test("undo log ignores rows that are not a restorable write", () => {
  assert.equal(asLog(undefined), null);
  assert.equal(asLog({ action: "insert", table_name: "user_secrets", id: "a", row_id: "b" }), null);
  const entry = asLog({
    action: "update",
    table_name: "todos",
    id: "11111111-1111-1111-1111-111111111111",
    row_id: "22222222-2222-2222-2222-222222222222",
    before: { title: "前" },
    after: { title: "後" },
    tool: "update_todo",
  });
  assert.equal(entry?.table_name, "todos");
  assert.equal(entry?.before?.title, "前");
});

test("public release SQL does not embed keys", () => {
  const sql = readFileSync("supabase/public_release.sql", "utf8");
  assert.match(sql, /enable row level security/);
  assert.match(sql, /lifemanager_owner/);
  assert.doesNotMatch(sql, /AIza[0-9A-Za-z_-]{10,}/);
  assert.doesNotMatch(sql, /eyJ[A-Za-z0-9_-]{20,}\.[A-Za-z0-9_-]{10,}/);
  assert.doesNotMatch(sql, /service_role\s*=/);
});
