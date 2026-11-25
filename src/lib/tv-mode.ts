import { useSyncExternalStore } from "react";
import { isAndroidTv } from "./android-player";

const TV_UA_RE =
  /ZenovaTV\/1\.0|Android[^\n]*\bTV\b|BRAVIA|AFT[A-Z0-9]+|MIBOX|MiTV|Chromecast|GoogleTV/i;

const listeners = new Set<() => void>();
let initialized = false;
let resizeBound = false;

export function isTvMode(): boolean {
  return typeof document !== "undefined" && document.documentElement.dataset.tv === "true";
}

function getSnapshot(): boolean {
  return isTvMode();
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function notify() {
  listeners.forEach((fn) => fn());
}

function syncTvViewportFallback(): void {
  if (typeof window === "undefined" || typeof document === "undefined") return;
  if (!isTvMode()) return;

  const root = document.documentElement;
  if (window.innerWidth < 1600) {
    root.dataset.tvCompact = "true";
    const scaled = Math.max(8, Math.round((window.innerWidth / 1920) * 18 * 10) / 10);
    root.style.fontSize = `${scaled}px`;
  } else {
    delete root.dataset.tvCompact;
    root.style.fontSize = "18px";
  }
}

export function applyTvModeAttributes(): void {
  if (typeof document === "undefined") return;
  const root = document.documentElement;
  const changed = root.dataset.tv !== "true";

  root.dataset.tv = "true";
  root.dataset.tvNav = "true";

  const meta = document.querySelector<HTMLMetaElement>('meta[name="viewport"]');
  if (meta) {
    meta.content = "width=1920";
  }

  syncTvViewportFallback();

  if (!resizeBound && typeof window !== "undefined") {
    resizeBound = true;
    window.addEventListener("resize", syncTvViewportFallback);
  }

  if (changed) {
    notify();
  }
}

export function initTvMode(): void {
  if (initialized) return;
  initialized = true;

  if (typeof navigator !== "undefined" && TV_UA_RE.test(navigator.userAgent)) {
    applyTvModeAttributes();
  }

  void isAndroidTv().then((tv) => {
    if (tv && !isTvMode()) {
      applyTvModeAttributes();
    }
  });
}

export function useTvMode(): boolean {
  return useSyncExternalStore(subscribe, getSnapshot, () => false);
}
