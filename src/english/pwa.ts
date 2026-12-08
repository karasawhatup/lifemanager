import { emit, state, subscribe } from "./state";
import { showToast } from "./toast";

type BeforeInstallPromptEvent = Event & {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
};

export type InstallOffer = "prompt" | "ios-safari" | "ios-other" | "none";

let deferred: BeforeInstallPromptEvent | null = null;
let installed = false;
let waiting: ServiceWorker | null = null;
let toldAboutUpdate = false;
let pendingReload = false;
let refreshing = false;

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

export function installOffer(): InstallOffer {
  if (installed || isStandalone()) return "none";
  if (deferred) return "prompt";
  if (!isIos()) return "none";
  if (/CriOS|FxiOS|EdgiOS|OPiOS/.test(navigator.userAgent)) return "ios-other";
  return "ios-safari";
}

export function installHint(): string {
  if (installOffer() === "ios-other") {
    return "ホーム画面に追加するには、Safari でこのページを開いてください。共有ボタンから「ホーム画面に追加」を選びます。名前は「英語学習」です。";
  }
  return "共有ボタンを押し、「ホーム画面に追加」を選んでください。名前は「英語学習」です。開くと全画面で、英語学習から始まります。";
}

export function iosStandaloneRecognitionNote(): string | null {
  if (!isIos() || !isStandalone() || !speechRecognitionMissing()) return null;
  return "ホーム画面から開いた iPhone では、声の認識（Web Speech API）が使えません。英語を打って送ってください。発音の録音はマイクを許可すれば使えます。声で話すときは Safari で開いてください。";
}

export function iosStandaloneMicNote(): string | null {
  if (!isIos() || !isStandalone()) return null;
  return "ホーム画面のアプリでは、マイクの許可が Safari とは別に聞かれます。許可すれば発音の録音は使えます。";
}

export async function requestInstall(): Promise<void> {
  const promptEvent = deferred;
  if (promptEvent) {
    deferred = null;
    try {
      await promptEvent.prompt();
      const choice = await promptEvent.userChoice;
      if (choice.outcome === "accepted") installed = true;
    } catch {
      /* ブラウザが断ったときは、メニューからの追加に任せる */
    }
    emit();
    return;
  }
  const offer = installOffer();
  if (offer === "ios-safari" || offer === "ios-other") showToast(installHint());
}

function studyBusy(): boolean {
  const speaking = state.speakPhase === "connecting" || state.speakPhase === "live" || state.speakPhase === "wrapping";
  if (speaking || state.pronPhase === "recording" || state.dialog) return true;
  const el = document.activeElement;
  return !!el && (el.tagName === "INPUT" || el.tagName === "TEXTAREA" || el.tagName === "SELECT");
}

function reloadOnce(): void {
  if (refreshing) return;
  refreshing = true;
  window.location.reload();
}

function tryActivateWaiting(): void {
  if (!waiting) return;
  if (studyBusy()) {
    if (!toldAboutUpdate) {
      toldAboutUpdate = true;
      showToast("新しい版があります。入力が終わったら更新します");
    }
    return;
  }
  const worker = waiting;
  waiting = null;
  try {
    worker.postMessage({ type: "SKIP_WAITING" });
  } catch {
    /* すでに入れ替わっている */
  }
}

function flushReload(): void {
  if (!pendingReload || studyBusy()) return;
  pendingReload = false;
  reloadOnce();
}

function watchRegistration(reg: ServiceWorkerRegistration): void {
  const track = (worker: ServiceWorker | null) => {
    if (!worker) return;
    worker.addEventListener("statechange", () => {
      if (worker.state === "installed" && navigator.serviceWorker.controller) {
        waiting = worker;
        tryActivateWaiting();
      }
    });
  };
  if (reg.waiting && navigator.serviceWorker.controller) {
    waiting = reg.waiting;
    tryActivateWaiting();
  }
  reg.addEventListener("updatefound", () => track(reg.installing));
  track(reg.installing);
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState !== "visible") return;
    void reg.update().catch(() => undefined);
    tryActivateWaiting();
  });
}

function listenForControllerChange(): void {
  let sawController = Boolean(navigator.serviceWorker.controller);
  navigator.serviceWorker.addEventListener("controllerchange", () => {
    const first = !sawController;
    sawController = true;
    if (first) return;
    if (studyBusy()) {
      pendingReload = true;
      return;
    }
    reloadOnce();
  });
}

function listenForInstall(): void {
  window.addEventListener("beforeinstallprompt", ((event: Event) => {
    event.preventDefault();
    deferred = event as BeforeInstallPromptEvent;
    emit();
  }) as EventListener);
  window.addEventListener("appinstalled", () => {
    deferred = null;
    installed = true;
    emit();
  });
  window.matchMedia("(display-mode: standalone)").addEventListener("change", () => emit());
}

export function startEnglishPwa(): void {
  listenForInstall();
  window.addEventListener("online", () => emit());
  window.addEventListener("offline", () => emit());
  if (!import.meta.env.PROD || !("serviceWorker" in navigator)) return;
  listenForControllerChange();
  subscribe(() => {
    tryActivateWaiting();
    flushReload();
  });
  window.addEventListener("load", () => {
    void navigator.serviceWorker
      .register("./sw.js", { scope: "./", updateViaCache: "none" })
      .then(watchRegistration)
      .catch(() => undefined);
  });
}
