/** Daily quotas and BYOK rules. No secrets and no Deno APIs, so tests can import this file. */

export const LIMITS = {
  geminiShared: 40,
  geminiByok: 80,
  azureOwner: 20,
  mcpDaily: 300,
} as const;

export const MIGRATION_HINT =
  "運営者が Supabase の SQL Editor で supabase/public_release.sql を一度実行すると使えるようになります。";

export function tokyoDay(now: Date): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Tokyo",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);
}

export function isOwnerAccount(appMetadata: unknown): boolean {
  if (!appMetadata || typeof appMetadata !== "object") return false;
  return (appMetadata as { lifemanager_owner?: unknown }).lifemanager_owner === true;
}

/** Returns a message for the user, or null when the key shape is acceptable. Never echoes the key. */
export function geminiKeyProblem(value: string): string | null {
  const key = value.trim();
  if (!key) return "キーを入力してください。";
  if (key.length > 200) return "キーが長すぎます。";
  if (/\s/.test(key)) return "キーに空白や改行は入れられません。";
  if (key.startsWith("eyJ") || key.startsWith("sb_")) {
    return "それは Supabase の鍵です。Gemini のキーは Google AI Studio で作り、AIza で始まります。";
  }
  if (!/^AIza[0-9A-Za-z_-]{30,}$/.test(key)) {
    return "Google AI Studio のキーは AIza で始まります。その形式のキーを貼ってください。";
  }
  return null;
}

export function nextCount(current: number, limit: number): number | null {
  const count = Number.isFinite(current) && current > 0 ? Math.floor(current) : 0;
  if (count >= limit) return null;
  return count + 1;
}

export type GeminiDecision =
  | { ok: true; source: "byok" | "shared"; bucket: "gemini_byok" | "gemini_shared"; limit: number }
  | { ok: false; status: 403 | 429; error: string };

export function decideGemini(input: {
  isOwner: boolean;
  hasByok: boolean;
  byokCount: number;
  sharedCount: number;
}): GeminiDecision {
  if (input.hasByok) {
    if (nextCount(input.byokCount, LIMITS.geminiByok) == null) {
      return {
        ok: false,
        status: 429,
        error: `今日の会話は ${LIMITS.geminiByok} 回までです。日本時間の日付が変わると戻ります。これはこのアプリ側の回数で、Google 側の無料枠とは別です。`,
      };
    }
    return { ok: true, source: "byok", bucket: "gemini_byok", limit: LIMITS.geminiByok };
  }
  if (input.isOwner) {
    if (nextCount(input.sharedCount, LIMITS.geminiShared) == null) {
      return {
        ok: false,
        status: 429,
        error: `共有の Gemini キーは今日 ${LIMITS.geminiShared} 回までです。日本時間の日付が変わると戻ります。続けるには、ENGLISHMANAGER のメニュー「Gemini のキー」に自分のキーを保存してください。`,
      };
    }
    return { ok: true, source: "shared", bucket: "gemini_shared", limit: LIMITS.geminiShared };
  }
  return {
    ok: false,
    status: 403,
    error:
      "会話を使うには、自分の Gemini API キーが必要です。ENGLISHMANAGER のメニュー「Gemini のキー」を開き、Google AI Studio で作った無料のキーを保存してください。保存したキーは、あなたの会話だけに使い、画面には二度と出しません。",
  };
}

export type AzureDecision = { ok: true; limit: number } | { ok: false; status: 403 | 429; error: string };

export function decideAzure(input: { isOwner: boolean; count: number }): AzureDecision {
  if (!input.isOwner) {
    return {
      ok: false,
      status: 403,
      error:
        "発音の採点は、共有の Azure 無料枠を守るため、運営者のアカウントだけが使えます。有料の契約には切り替えません。会話は、自分の Gemini キーを保存すれば使えます。",
    };
  }
  if (nextCount(input.count, LIMITS.azureOwner) == null) {
    return {
      ok: false,
      status: 429,
      error: `発音の採点は今日 ${LIMITS.azureOwner} 回までです。日本時間の日付が変わると戻ります。`,
    };
  }
  return { ok: true, limit: LIMITS.azureOwner };
}

export function mcpDailyMessage(): string {
  return `今日の MCP は ${LIMITS.mcpDaily} 回までです。日本時間の日付が変わると戻ります。読むだけのトークンも、読み書きのトークンも、同じ一日の回数です。 / Daily MCP limit reached. It resets at midnight in Asia/Tokyo.`;
}
