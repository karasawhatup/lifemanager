import "@fontsource/roboto/400.css";
import "@fontsource/roboto/500.css";
import "./styles.css";
import { boot, reloadSilent } from "./api";
import { state, subscribe } from "./state";
import { todayTokyo } from "../time";
import { startEnglishPwa } from "./pwa";
import { bindEnglish, render, syncScreenFromHash } from "./ui";

startEnglishPwa();
syncScreenFromHash();
subscribe(render);
bindEnglish();
render();
void boot();

window.setInterval(() => {
  const today = todayTokyo();
  if (today === state.today || state.dialog) return;
  const el = document.activeElement;
  if (el && (el.tagName === "INPUT" || el.tagName === "TEXTAREA" || el.tagName === "SELECT")) return;
  state.today = today;
  render();
}, 30000);

document.addEventListener("visibilitychange", () => {
  if (document.visibilityState !== "visible") return;
  state.today = todayTokyo();
  if (state.mode === "live") void reloadSilent();
  else render();
});
window.addEventListener("online", () => render());
window.addEventListener("offline", () => render());

