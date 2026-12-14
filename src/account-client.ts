import type { SupabaseClient } from "@supabase/supabase-js";

export type AccountResult = { ok: true; data: Record<string, unknown> } | { ok: false; error: string };

export async function postAccount(
  supabase: SupabaseClient,
  url: string,
  anonKey: string,
  body: Record<string, unknown>,
): Promise<AccountResult> {
  const { data } = await supabase.auth.getSession();
  const token = data.session?.access_token;
  if (!token) return { ok: false, error: "先にログインしてください" };
  let response: Response;
  try {
    response = await fetch(`${url.replace(/\/$/, "")}/functions/v1/account`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        apikey: anonKey,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(body),
    });
  } catch {
    return { ok: false, error: "ネットワークに接続できません" };
  }
  let payload: Record<string, unknown> = {};
  try {
    const parsed: unknown = await response.json();
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) payload = parsed as Record<string, unknown>;
  } catch {
    payload = {};
  }
  delete payload.gemini_api_key;
  if (!response.ok) {
    const message = typeof payload.error === "string" ? payload.error : "";
    if (response.status === 401) return { ok: false, error: "ログインの期限が切れました。もう一度ログインしてください" };
    if (response.status === 404) {
      return { ok: false, error: "アカウント用の関数がまだありません。README の実験公開の手順で Deploy speaking functions を実行してください。" };
    }
    return { ok: false, error: message || "サーバーに接続できませんでした" };
  }
  return { ok: true, data: payload };
}
