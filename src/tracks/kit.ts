import { appSwitch, type AppPlace } from "../app-shell";
import { tracks } from "./session";

const DAYS = ["日", "月", "火", "水", "木", "金", "土"];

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
  return `<label class="text-field"><input id="${id}" type="${type}" value="${esc(valueText)}" placeholder=" "${max} autocomplete="off" /><span>${esc(label)}</span></label>`;
}

export function areaField(id: string, label: string, valueText: string, rows = 3): string {
  return `<label class="text-field"><textarea id="${id}" rows="${rows}" placeholder=" ">${esc(valueText)}</textarea><span>${esc(label)}</span></label>`;
}

export function dateField(id: string, label: string, valueText: string, required = true): string {
  return `<label class="date-field"><span>${esc(label)}</span><input id="${id}" type="date" value="${esc(valueText)}"${required ? " required" : ""} /></label>`;
}

export function numberField(id: string, label: string, valueText: string, opts: { min?: number; max?: number; step?: string } = {}): string {
  const min = opts.min == null ? "" : ` min="${opts.min}"`;
  const max = opts.max == null ? "" : ` max="${opts.max}"`;
  const step = opts.step ? ` step="${opts.step}"` : ` step="any"`;
  return `<label class="plain-field"><span>${esc(label)}</span><input id="${id}" type="number" inputmode="decimal" value="${esc(valueText)}"${min}${max}${step} /></label>`;
}

export function selectField(id: string, label: string, options: { value: string; label: string }[], selected: string): string {
  const items = options
    .map((option) => `<option value="${esc(option.value)}"${option.value === selected ? " selected" : ""}>${esc(option.label)}</option>`)
    .join("");
  return `<label class="plain-field"><span>${esc(label)}</span><select id="${id}">${items}</select></label>`;
}

export function weekdayChips(selected: number[]): string {
  return `<div class="chips" role="group" aria-label="曜日">${DAYS.map((label, day) => {
    const on = selected.includes(day);
    return `<button type="button" class="chip day${on ? " on" : ""}" data-action="toggle-day" data-day="${day}" aria-pressed="${on ? "true" : "false"}">${label}</button>`;
  }).join("")}</div>`;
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
  return `<div class="scrim-layer"><button type="button" class="scrim" data-action="close" aria-label="閉じる"></button><div class="dialog" role="dialog" aria-modal="true" aria-labelledby="dlg-title"><h2 id="dlg-title">${esc(title)}</h2>${body}</div></div>`;
}

export function shell(title: string, body: string, opts: { app: AppPlace; detail: boolean; fabLabel: string | null }): string {
  const back = opts.detail
    ? `<button type="button" class="bar-link" data-action="back">戻る</button>`
    : `<a class="bar-link" href="../">予定</a>`;
  const fab = opts.fabLabel ? `<button type="button" class="fab" data-action="add" aria-label="${esc(opts.fabLabel)}">+</button>` : "";
  return `<div class="shell"><header class="top-app-bar">${back}<h1>${esc(title)}</h1></header>${appSwitch(opts.app, "child")}<main class="content">${body}</main>${fab}</div>`;
}

export function loginView(appName: string, app: AppPlace): string {
  const signup = tracks.authMode === "signup";
  return `<div class="login">${appSwitch(app, "child")}
    <a class="bar-link" href="../">予定に戻る</a>
    <div class="login-card">
      <h1>${esc(appName)}</h1>
      <p class="supporting">${signup ? "メールアドレスで登録します。予定の画面と同じアカウントです。" : "LIFEMANAGER と同じメールアドレスとパスワードです。"}</p>
      ${tracks.authNotice ? `<p class="banner">${esc(tracks.authNotice)}</p>` : ""}
      <div class="chips">
        <button type="button" class="chip${signup ? "" : " on"}" data-action="auth-mode" data-mode="login">ログイン</button>
        <button type="button" class="chip${signup ? " on" : ""}" data-action="auth-mode" data-mode="signup">新規登録</button>
      </div>
      <form data-form="login">
        ${textField("auth-email", "メールアドレス", tracks.authEmail, { type: "email" })}
        ${textField("auth-password", "パスワード", "", { type: "password" })}
        <button class="btn filled block" type="submit">${signup ? "登録する" : "ログイン"}</button>
      </form>
      ${signup ? "" : '<button type="button" class="btn block" data-action="magic">メールのリンクでログイン</button>'}
      <p class="supporting"><a href="../terms.html">利用規約</a>と<a href="../privacy.html">プライバシーポリシー</a></p>
    </div>
  </div>`;
}

export function snack(message: string | null): string {
  return message ? `<div class="snackbar" role="status">${esc(message)}</div>` : "";
}

export function splash(title: string): string {
  return `<div class="splash" role="status"><p>${esc(title)}</p></div>`;
}

const scrollTop = { value: 0 };

export function rememberScroll(): void {
  scrollTop.value = document.querySelector("main")?.scrollTop ?? 0;
}

export function restoreScroll(): void {
  const main = document.querySelector("main");
  if (main) main.scrollTop = scrollTop.value;
}
