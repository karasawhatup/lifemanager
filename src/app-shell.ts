/** Product name of the one LIFEMANAGER app: tab titles, splash, and login. */
export const APP_NAME = "LIFEMANAGER";

/** Visible name of the English screen inside LIFEMANAGER. Database tables and MCP tool names stay as they are. */
export const ENGLISH_APP_NAME = "ENGLISHMANAGER";

/** Script URL suffix of the old /english/-only service worker. */
export const ENGLISH_WORKER_SUFFIX = "/english/sw.js";

/** Cache names that worker used. The LIFEMANAGER worker deletes these. */
export const ENGLISH_CACHE_PREFIX = "english-study-";

export type AppPlace = "schedule" | "projects" | "habits" | "english";

export function isEnglishOnlyWorker(scriptUrl: string): boolean {
  try {
    const path = new URL(scriptUrl, "https://lifemanager.local").pathname;
    return path.endsWith(ENGLISH_WORKER_SUFFIX);
  } catch {
    return false;
  }
}

export function isEnglishStudyCache(name: string): boolean {
  return name.startsWith(ENGLISH_CACHE_PREFIX);
}

const LINKS: { id: AppPlace; label: string; root: string; child: string }[] = [
  { id: "schedule", label: "予定", root: "./", child: "../" },
  { id: "projects", label: "長期プロジェクト", root: "./projects/", child: "../projects/" },
  { id: "habits", label: "習慣", root: "./habits/", child: "../habits/" },
  { id: "english", label: ENGLISH_APP_NAME, root: "./english/", child: "../english/" },
];

/** Same-window links across the one LIFEMANAGER app. `from` is the page that renders them. */
export function appSwitch(current: AppPlace, from: "root" | "child"): string {
  const items = LINKS.map((link) => {
    const href = from === "root" ? link.root : link.child;
    const currentAttr = link.id === current ? ` aria-current="page"` : "";
    return `<a href="${href}"${currentAttr}>${link.label}</a>`;
  }).join("");
  return `<nav class="app-switch" aria-label="LIFEMANAGER">${items}</nav>`;
}
