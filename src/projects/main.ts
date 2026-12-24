import "@fontsource/outfit/400.css";
import "@fontsource/outfit/500.css";
import "../tracks/styles.css";
import { bootTracks, reloadTracks, subscribeTracks, tracks } from "../tracks/session";
import { bindProjects, renderProjects, syncProjectHash } from "./ui";

syncProjectHash();
subscribeTracks(renderProjects);
bindProjects();
renderProjects();
void bootTracks();

document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "visible" && tracks.mode === "live") void reloadTracks();
});
window.addEventListener("online", () => renderProjects());
window.addEventListener("offline", () => renderProjects());

if (import.meta.env.PROD && "serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    void navigator.serviceWorker.register("../sw.js").catch(() => undefined);
  });
}
