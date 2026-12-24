import { ENGLISH_APP_NAME, type AppPlace } from "../app-shell";
import { syncBannerMessages } from "../priority-s";
import { tracks } from "./session";

const DAYS = ["日", "月", "火", "水", "木", "金", "土"];
const ICON_MENU =
  '<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><path d="M4 8.5h16M4 15.5h11" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/></svg>';
const ICON_CLOSE =
  '<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path d="M7 7l10 10M17 7L7 17" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/></svg>';
const ICON_BACK =
  '<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><path d="M14 6 L8 12 L14 18" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>';

let menuOpen = false;

export function esc(value: string | null | undefined): string {
  return (value ?? "").replace(/[&<>"']/g, (ch) =>
    ch === "&" ? "&amp;" : ch === "<" ? "&lt;" : ch === ">" ? "&gt;" : ch === '"' ? "&quot;" : "&#39;",
  );
}

export function valueOf(id: string): string {
  const el = document.getElementById(id);
  if (el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement || el instanceof HTMLSelectElement) return el.value;
  return "";
}

export function textField(id: string, label: string, valueText: string, opts: { type?: string; maxlength?: number } = {}): string {
  const max = opts.maxlength ? ` maxlength="${opts.maxlength}"` : "";
  const type = opts.type ?? "text";
  const autocomplete = type === "email" ? "username" : type === "password" ? "current-password" : "off";
  return `<label class="field"><span>${esc(label)}</span><input id="${id}" type="${type}" value="${esc(valueText)}"${max} autocomplete="${autocomplete}" /></label>`;
}

export function areaField(id: string, label: string, valueText: string, rows = 3): string {
  return `<label class="field"><span>${esc(label)}</span><textarea id="${id}" rows="${rows}">${esc(valueText)}</textarea></label>`;
}

export function dateField(id: string, label: string, valueText: string, required = true): string {
  return `<label class="field"><span>${esc(label)}</span><input id="${id}" type="date" value="${esc(valueText)}"${required ? " required" : ""} /></label>`;
}

export function numberField(id: string, label: string, valueText: string, opts: { min?: number; max?: number; step?: string } = {}): string {
  const min = opts.min == null ? "" : ` min="${opts.min}"`;
  const max = opts.max == null ? "" : ` max="${opts.max}"`;
  const step = opts.step ? ` step="${opts.step}"` : ` step="any"`;
  return `<label class="field"><span>${esc(label)}</span><input id="${id}" type="number" inputmode="decimal" value="${esc(valueText)}"${min}${max}${step} /></label>`;
}

export function selectField(id: string, label: string, options: { value: string; label: string }[], selected: string): string {
  const items = options
    .map((option) => `<option value="${esc(option.value)}"${option.value === selected ? " selected" : ""}>${esc(option.label)}</option>`)
    .join("");
  return `<label class="field"><span>${esc(label)}</span><select id="${id}">${items}</select></label>`;
}

export function weekdayChips(selected: number[]): string {
  const every = selected.length === 7;
  return `<div class="chips" role="group" aria-label="曜日">
    <button type="button" class="chip every${every ? " on" : ""}" data-action="toggle-everyday" aria-pressed="${every ? "true" : "false"}">毎日</button>
    ${DAYS.map((label, day) => {
      const on = selected.includes(day);
      return `<button type="button" class="chip day${on ? " on" : ""}" data-action="toggle-day" data-day="${day}" aria-pressed="${on ? "true" : "false"}">${label}</button>`;
    }).join("")}
  </div>`;
}

export function cadenceChips(selected: "day" | "week"): string {
  return `<div class="chips" role="group" aria-label="かける時間の単位">
    <button type="button" class="chip cadence${selected === "day" ? " on" : ""}" data-action="set-cadence" data-cadence="day" aria-pressed="${selected === "day" ? "true" : "false"}">日ごと</button>
    <button type="button" class="chip cadence${selected === "week" ? " on" : ""}" data-action="set-cadence" data-cadence="week" aria-pressed="${selected === "week" ? "true" : "false"}">週ごと</button>
    <input type="hidden" id="habit-cadence" value="${selected}" />
  </div>`;
}

export function selectedCadence(): "day" | "week" {
  return valueOf("habit-cadence") === "week" ? "week" : "day";
}

export function selectedDays(): number[] {
  return [...document.querySelectorAll<HTMLButtonElement>(".chip.day.on")].map((btn) => Number(btn.dataset.day));
}

export function meter(percent: number | null): string {
  if (percent == null) return "";
  const width = Math.max(0, Math.min(100, percent));
  return `<div class="meter" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${width}"><span style="width:${width}%"></span></div>`;
}

export function dialogFrame(title: string, body: string): string {
  return `<div class="scrim-layer"><button type="button" class="scrim" data-action="close" aria-label="閉じる"></button><div class="dialog" role="dialog" aria-modal="true" aria-labelledby="dlg-title"><div class="handle"></div><h2 id="dlg-title">${esc(title)}</h2>${body}</div></div>`;
}

function drawer(current: AppPlace): string {
  const name = tracks.email || "あなた";
  const mode = tracks.mode === "demo" ? "デモ" : tracks.email ? "同期中" : "未ログイン";
  const items: { id: AppPlace; href: string; title: string; sub: string }[] = [
    { id: "schedule", href: "../", title: "予定", sub: "10分ごとの1日" },
    { id: "projects", href: "../projects/", title: "長期プロジェクト", sub: "目標、時間、スキルツリー" },
    { id: "habits", href: "../habits/", title: "習慣", sub: "内容、曜日、1日の時間、連続日数" },
    { id: "english", href: "../english/", title: ENGLISH_APP_NAME, sub: "会話、発音、表現、作文" },
  ];
  return `<nav class="drawer${menuOpen ? " open" : ""}" id="drawer" ${menuOpen ? "" : "inert"}>
    <div class="drawer-top">
      <div class="word">LIFEMANAGER</div>
      <button type="button" class="icon-btn" data-action="close-menu" aria-label="閉じる">${ICON_CLOSE}</button>
    </div>
    <div class="who">${esc(name)}</div>
    <div class="mode-line">${mode}</div>
    ${items
      .map(
        (item) => `<a class="nav-item${item.id === current ? " active" : ""}" href="${item.href}"${item.id === current ? ` aria-current="page"` : ""}>
          <span><strong>${item.title}</strong><small>${item.sub}</small></span>
        </a>`,
      )
      .join("")}
    <div class="drawer-foot">Asia/Tokyo</div>
  </nav>`;
}

function chrome(current: AppPlace, header: string, body: string, fab = ""): string {
  return `${menuOpen ? '<button type="button" class="backdrop" data-action="close-menu" aria-label="メニューを閉じる"></button>' : ""}${drawer(current)}<div class="shell">${header}<main class="content">${body}</main>${fab}</div>`;
}

export function tracksBanners(): string {
  return syncBannerMessages({
    demo: tracks.mode === "demo",
    online: typeof navigator === "undefined" ? true : navigator.onLine !== false,
    loadError: tracks.loadError,
    saveError: tracks.saveError,
    live: tracks.mode === "live",
    connected: tracks.connected,
    signedIn: Boolean(tracks.email),
  })
    .map((item) => `<p class="banner${item.error ? " error" : ""}">${esc(item.text)}</p>`)
    .join("");
}

export function shell(title: string, body: string, opts: { app: AppPlace; detail: boolean; fabLabel: string | null }): string {
  const lead = opts.detail
    ? `<button type="button" class="icon-btn" data-action="back" aria-label="戻る">${ICON_BACK}</button>`
    : `<button type="button" class="icon-btn" data-action="menu" aria-label="メニュー" aria-expanded="${menuOpen}" aria-controls="drawer">${ICON_MENU}</button>`;
  const trail = opts.detail
    ? `<button type="button" class="icon-btn" data-action="menu" aria-label="メニュー" aria-expanded="${menuOpen}" aria-controls="drawer">${ICON_MENU}</button>`
    : "";
  const header = `<header class="top">${lead}<div><h1>${esc(title)}</h1><p>LIFEMANAGER</p></div>${trail}</header>`;
  const fab = opts.fabLabel ? `<button type="button" class="fab" data-action="add" aria-label="${esc(opts.fabLabel)}">+</button>` : "";
  return chrome(opts.app, header, `${tracksBanners()}${body}`, fab);
}

export function loginView(appName: string, app: AppPlace): string {
  const signup = tracks.authMode === "signup";
  const reset = tracks.authMode === "reset";
  const recover = tracks.authMode === "recover";
  const header = `<header class="top">
    <button type="button" class="icon-btn" data-action="menu" aria-label="メニュー" aria-expanded="${menuOpen}" aria-controls="drawer">${ICON_MENU}</button>
    <div><h1>${esc(appName)}</h1><p>LIFEMANAGER</p></div>
  </header>`;
  const kicker = recover ? "PASSWORD" : reset ? "RESET" : signup ? "SIGN UP" : "LOGIN";
  const lead = recover
    ? "メールのリンクから戻りました。新しいパスワードを入れてください。"
    : reset
      ? "登録したメールアドレスに、再設定用のリンクを送ります。"
      : signup
        ? "メールアドレスで登録します。予定の画面と同じアカウントです。"
        : "LIFEMANAGER と同じメールアドレスとパスワードです。";
  const form = recover
    ? `<form data-form="recover">
        ${textField("auth-password", "新しいパスワード", "", { type: "password" })}
        <button class="btn filled block" type="submit">パスワードを更新する</button>
      </form>`
    : reset
      ? `<form data-form="reset">
        ${textField("auth-email", "メールアドレス", tracks.authEmail, { type: "email" })}
        <button class="btn filled block" type="submit">再設定メールを送る</button>
      </form>
      <button type="button" class="btn block" data-action="auth-mode" data-mode="login">ログインに戻る</button>`
      : `<div class="chips">
        <button type="button" class="chip${signup ? "" : " on"}" data-action="auth-mode" data-mode="login">ログイン</button>
        <button type="button" class="chip${signup ? " on" : ""}" data-action="auth-mode" data-mode="signup">新規登録</button>
      </div>
      <form data-form="login">
        ${textField("auth-email", "メールアドレス", tracks.authEmail, { type: "email" })}
        ${textField("auth-password", "パスワード", "", { type: "password" })}
        <button class="btn filled block" type="submit">${signup ? "登録する" : "ログイン"}</button>
      </form>
      ${signup ? "" : '<button type="button" class="btn block" data-action="magic">メールのリンクでログイン</button>'}
      ${signup ? "" : '<button type="button" class="btn block" data-action="auth-mode" data-mode="reset">パスワードを忘れた</button>'}`;
  const body = `${tracksBanners()}<section class="note">
      <p class="kicker">${kicker}</p>
      <p class="supporting">${lead}</p>
      ${tracks.authNotice ? `<p class="banner">${esc(tracks.authNotice)}</p>` : ""}
      ${form}
      <p class="supporting"><a href="../terms.html">利用規約</a>と<a href="../privacy.html">プライバシーポリシー</a></p>
    </section>`;
  return chrome(app, header, body);
}

export function snack(message: string | null): string {
  return message ? `<div class="snackbar" role="status">${esc(message)}</div>` : "";
}

export function splash(title: string): string {
  return `<div class="splash" role="status"><div class="splash-mark">LM</div><div class="splash-name">${esc(title)}</div></div>`;
}

export function tracksMenuOpen(): boolean {
  return menuOpen;
}

export function setTracksMenuOpen(open: boolean): void {
  menuOpen = open;
}

export function handleTracksMenuAction(action: string): boolean {
  if (action === "menu") {
    menuOpen = !menuOpen;
    return true;
  }
  if (action === "close-menu") {
    menuOpen = false;
    return true;
  }
  return false;
}

const scrollTop = { value: 0 };

export function rememberScroll(): void {
  scrollTop.value = document.querySelector("main")?.scrollTop ?? 0;
}

export function restoreScroll(): void {
  const main = document.querySelector("main");
  if (main) main.scrollTop = scrollTop.value;
}
