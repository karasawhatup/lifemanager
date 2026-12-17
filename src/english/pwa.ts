import { isEnglishOnlyWorker, isEnglishStudyCache } from "../app-shell";
import { emit } from "./state";

const CLEANED_KEY = "lifemanager.english.sw-cleaned";

function isIos(): boolean {
  const ua = navigator.userAgent;
  if (/iPad|iPhone|iPod/.test(ua)) return true;
  return navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1;
}

function isStandalone(): boolean {
  if (window.matchMedia("(display-mode: standalone)").matches) return true;
  if (window.matchMedia("(display-mode: fullscreen)").matches) return true;
  const nav = navigator as Navigator & { standalone?: boolean };
  return nav.standalone === true;
}

function speechRecognitionMissing(): boolean {
  const host = window as Window & { SpeechRecognition?: unknown; webkitSpeechRecognition?: unknown };
  return !(host.SpeechRecognition ?? host.webkitSpeechRecognition);
}

export function iosStandaloneRecognitionNote(): string | null {
  if (!isIos() || !isStandalone() || !speechRecognitionMissing()) return null;
  return "ホーム画面の LIFEMANAGER では、声の認識（Web Speech API）が使えません。英語を打って送ってください。発音の録音はマイクを許可すれば使えます。声で話すときは Safari で開いてください。";
}

export function iosStandaloneMicNote(): string | null {
  if (!isIos() || !isStandalone()) return null;
  return "ホーム画面の LIFEMANAGER では、マイクの許可が Safari とは別に聞かれます。許可すれば発音の録音は使えます。";
}

function alreadyCleaned(): boolean {
  try {
    return sessionStorage.getItem(CLEANED_KEY) === "1";
  } catch {
    return false;
  }
}

function markCleaned(): boolean {
  try {
    sessionStorage.setItem(CLEANED_KEY, "1");
    return sessionStorage.getItem(CLEANED_KEY) === "1";
  } catch {
    return false;
  }
}

/** Drop a previously registered /english/ worker and its caches. */
export async function retireEnglishWorker(): Promise<void> {
  if (!("serviceWorker" in navigator)) return;
  const regs = await navigator.serviceWorker.getRegistrations();
  await Promise.all(
    regs.map(async (reg) => {
      const script = reg.active?.scriptURL || reg.waiting?.scriptURL || reg.installing?.scriptURL || "";
      if (isEnglishOnlyWorker(script)) await reg.unregister();
    }),
  );
  if (!("caches" in window)) return;
  const keys = await caches.keys();
  await Promise.all(keys.filter(isEnglishStudyCache).map((key) => caches.delete(key)));
}

async function joinLifeManager(): Promise<void> {
  const controlledByEnglish = isEnglishOnlyWorker(navigator.serviceWorker.controller?.scriptURL ?? "");
  await retireEnglishWorker();
  if (import.meta.env.PROD) {
    await navigator.serviceWorker.register("../sw.js").catch(() => undefined);
  }
  if (!controlledByEnglish || alreadyCleaned() || !markCleaned()) return;
  window.location.reload();
}

export function startEnglishPwa(): void {
  window.addEventListener("online", () => emit());
  window.addEventListener("offline", () => emit());
  if (!("serviceWorker" in navigator)) return;
  window.addEventListener("load", () => {
    void joinLifeManager();
  });
}
