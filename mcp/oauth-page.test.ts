import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import {
  authorizeErrorMessage,
  authorizeQueryProblem,
  defaultTokenLabel,
  mcpResourceFromConfig,
  parseAuthorizeQuery,
} from "../src/mcp/oauth-params.ts";

const AUTHORIZE_HTML = readFileSync("mcp/authorize/index.html", "utf8");
const HELP_HTML = readFileSync("mcp/index.html", "utf8");
const AUTHORIZE_TS = readFileSync("src/mcp/authorize.ts", "utf8");
const SW = readFileSync("public/sw.js", "utf8");

test("oauth pages are Japanese GitHub Pages documents without secrets", () => {
  assert.match(AUTHORIZE_HTML, /<html lang="ja">/);
  assert.match(AUTHORIZE_HTML, /charset="UTF-8"/);
  assert.match(AUTHORIZE_HTML, /LIFEMANAGER に接続/);
  assert.match(AUTHORIZE_HTML, /name="email"/);
  assert.match(AUTHORIZE_HTML, /name="password"/);
  assert.match(AUTHORIZE_HTML, /name="chosen_scope"/);
  assert.match(AUTHORIZE_HTML, /name="label"/);
  assert.match(AUTHORIZE_HTML, /method="post"/);
  assert.doesNotMatch(AUTHORIZE_HTML, /service_role/);
  assert.doesNotMatch(AUTHORIZE_TS, /service_role/);
  assert.doesNotMatch(AUTHORIZE_HTML, /supabaseAnonKey/);
  assert.match(HELP_HTML, /LIFEMANAGER MCP/);
  assert.match(HELP_HTML, /service_role キーは使いません/);
  assert.match(HELP_HTML, /長期プロジェクト/);
  assert.match(HELP_HTML, /習慣/);
  assert.doesNotMatch(HELP_HTML, /予定と ENGLISHMANAGER/);
  assert.doesNotMatch(HELP_HTML, /noindex/);
  assert.doesNotMatch(HELP_HTML, /eyJ/);
});

test("authorize query parsing keeps oauth fields and maps Japanese errors", () => {
  const query = parseAuthorizeQuery(
    "?client_id=https://claude.ai/oauth/mcp-oauth-client-metadata&redirect_uri=https://claude.ai/api/mcp/auth_callback&code_challenge=" +
      "a".repeat(43) +
      "&code_challenge_method=S256&response_type=code&state=abc&scope=read+write&resource=https://oynfsgxgpsotvbqbpksl.supabase.co/functions/v1/mcp",
  );
  assert.equal(query.clientId, "https://claude.ai/oauth/mcp-oauth-client-metadata");
  assert.deepEqual(query.scopes, ["read", "write"]);
  assert.equal(authorizeQueryProblem(query, "https://oynfsgxgpsotvbqbpksl.supabase.co/functions/v1/mcp"), null);
  assert.equal(defaultTokenLabel(query.redirectUri), "Claude");
  const failed = parseAuthorizeQuery(
    "?error=invalid_credentials&client_id=https://claude.ai/oauth/mcp-oauth-client-metadata&redirect_uri=https://claude.ai/api/mcp/auth_callback&code_challenge=" +
      "a".repeat(43) +
      "&code_challenge_method=S256&response_type=code",
  );
  assert.equal(authorizeQueryProblem(failed, "https://oynfsgxgpsotvbqbpksl.supabase.co/functions/v1/mcp"), null);
  assert.match(authorizeErrorMessage("invalid_credentials"), /パスワード/);
  assert.match(authorizeErrorMessage("invalid_client"), /登録/);
  const blocked = parseAuthorizeQuery("?error=invalid_client");
  assert.match(authorizeQueryProblem(blocked, "https://oynfsgxgpsotvbqbpksl.supabase.co/functions/v1/mcp") ?? "", /登録/);
  assert.equal(mcpResourceFromConfig("https://oynfsgxgpsotvbqbpksl.supabase.co"), "https://oynfsgxgpsotvbqbpksl.supabase.co/functions/v1/mcp");
});

test("the service worker does not treat the oauth pages as the schedule app", () => {
  assert.match(SW, /\\\/mcp/);
  assert.match(SW, /\\\/about/);
  assert.match(AUTHORIZE_HTML, /noindex/);
  assert.doesNotMatch(AUTHORIZE_HTML, /rel="manifest"/);
});
