import { useEffect, useSyncExternalStore } from "react";

const listeners = new Set<() => void>();

function getDocVisible(): boolean {
  if (typeof document === "undefined") return true;
  return document.visibilityState !== "hidden";
}

function subscribe(fn: () => void): () => void {
  listeners.add(fn);
  if (typeof document !== "undefined") {
    const onVis = () => {
      document.documentElement.dataset.docHidden =
        document.visibilityState === "hidden" ? "true" : "false";
      listeners.forEach((l) => l());
    };
    document.addEventListener("visibilitychange", onVis);
    return () => {
      listeners.delete(fn);
      document.removeEventListener("visibilitychange", onVis);
    };
  }
  return () => {
    listeners.delete(fn);
  };
}

export function useDocumentVisible(): boolean {
  return useSyncExternalStore(subscribe, getDocVisible, () => true);
}

export function useDeviceSync(reduceMotion: boolean) {
  useEffect(() => {
    const root = document.documentElement;
    root.dataset.reduceMotion = reduceMotion ? "true" : "false";
    const syncVis = () => {
      root.dataset.docHidden = document.visibilityState === "hidden" ? "true" : "false";
    };
    syncVis();
    document.addEventListener("visibilitychange", syncVis);
    return () => {
      document.removeEventListener("visibilitychange", syncVis);
    };
  }, [reduceMotion]);
}
