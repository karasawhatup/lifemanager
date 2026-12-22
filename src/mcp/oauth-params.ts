export const MCP_RESOURCE = "https://oynfsgxgpsotvbqbpksl.supabase.co/functions/v1/mcp";

export const AUTHORIZE_ERRORS: Record<string, string> = {
  invalid_request: "認可リクエストの項目が足りないか、リダイレクト先が許可されていません。",
  invalid_target: "接続先の URL がこのサーバーと違います。",
  invalid_scope: "権限は読むだけか読み書きです。",
  invalid_client: "このクライアントは登録されていません。",
  invalid_credentials: "メールアドレスまたはパスワードが違います。",
  invalid_input: "入力を確認してください。",
  invalid_chosen_scope: "権限を選び直してください。",
  too_many_tokens: "設定画面で古いトークンを取り消してから、もう一度つないでください。",
};

export type AuthorizeQuery = {
  clientId: string;
  redirectUri: string;
  challenge: string;
  method: string;
  responseType: string;
  state: string;
  scope: string;
  resource: string;
  error: string;
  scopes: Array<"read" | "write">;
};

export function mcpResourceFromConfig(supabaseUrl: string): string {
  const trimmed = supabaseUrl.trim().replace(/\/$/, "");
  if (/^https:\/\/[a-z0-9]+\.supabase\.co$/i.test(trimmed)) return `${trimmed}/functions/v1/mcp`;
  return MCP_RESOURCE;
}

export function parseAuthorizeQuery(search: string): AuthorizeQuery {
  const params = new URLSearchParams(search.startsWith("?") ? search.slice(1) : search);
  const scopes = parseScopes(params.get("scope"));
  return {
    clientId: params.get("client_id") ?? "",
    redirectUri: params.get("redirect_uri") ?? "",
    challenge: params.get("code_challenge") ?? "",
    method: params.get("code_challenge_method") ?? "",
    responseType: params.get("response_type") ?? "code",
    state: params.get("state") ?? "",
    scope: scopes.join(" "),
    resource: params.get("resource") ?? "",
    error: params.get("error") ?? "",
    scopes,
  };
}

export function isRetryableAuthorizeError(code: string): boolean {
  return code === "invalid_credentials" || code === "invalid_input" || code === "invalid_chosen_scope";
}

export function authorizeQueryProblem(query: AuthorizeQuery, resource: string): string | null {
  if (query.error && !isRetryableAuthorizeError(query.error)) {
    return AUTHORIZE_ERRORS[query.error] ?? "接続できません。最初からやり直してください。";
  }
  if (
    !query.clientId ||
    !query.redirectUri ||
    !/^[A-Za-z0-9_-]{43,128}$/.test(query.challenge) ||
    query.method !== "S256" ||
    query.responseType !== "code"
  ) {
    return AUTHORIZE_ERRORS.invalid_request;
  }
  if (query.resource && query.resource.replace(/\/$/, "") !== resource.replace(/\/$/, "")) {
    return AUTHORIZE_ERRORS.invalid_target;
  }
  if (query.scopes.length === 0) return AUTHORIZE_ERRORS.invalid_scope;
  return null;
}

export function defaultTokenLabel(redirectUri: string): string {
  if (redirectUri.includes("chatgpt.com") || redirectUri.includes("openai.com")) return "ChatGPT";
  if (redirectUri.includes("claude")) return "Claude";
  if (redirectUri.includes("localhost") || redirectUri.includes("127.0.0.1")) return "ローカル";
  return "外部AI";
}

export function authorizeErrorMessage(code: string): string {
  return AUTHORIZE_ERRORS[code] ?? "接続できません。最初からやり直してください。";
}

function parseScopes(value: string | null): Array<"read" | "write"> {
  const parts = (value ?? "").split(/\s+/).filter(Boolean);
  if (parts.length === 0) return ["read", "write"];
  if (parts.some((part) => part !== "read" && part !== "write")) return [];
  return [...new Set(parts)] as Array<"read" | "write">;
}
