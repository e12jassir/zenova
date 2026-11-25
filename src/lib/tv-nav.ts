import { useEffect, useRef } from "react";
import { canUseAndroidExoPlayer, exitAndroidApp } from "./android-player";
import { navigate, useRoute } from "./router";
import { ui, uiStore } from "./ui";

type Direction = "up" | "down" | "left" | "right";

const TV_NAV_KEY_CODES = new Set([19, 20, 21, 22, 23, 37, 38, 39, 40]);

const FOCUSABLE_SELECTOR = [
  'a[href]:not([tabindex="-1"])',
  'button:not(:disabled):not([tabindex="-1"])',
  'input:not(:disabled):not([tabindex="-1"])',
  'select:not(:disabled):not([tabindex="-1"])',
  'textarea:not(:disabled):not([tabindex="-1"])',
  '[tabindex]:not([tabindex="-1"])',
].join(",");

function getDirection(e: KeyboardEvent): Direction | null {
  const kc = e.keyCode || e.which;
  if (e.key === "ArrowUp" || kc === 38 || kc === 19) return "up";
  if (e.key === "ArrowDown" || kc === 40 || kc === 20) return "down";
  if (e.key === "ArrowLeft" || kc === 37 || kc === 21) return "left";
  if (e.key === "ArrowRight" || kc === 39 || kc === 22) return "right";
  return null;
}

function isTvNavKey(e: KeyboardEvent): boolean {
  if (
    e.key === "ArrowUp" ||
    e.key === "ArrowDown" ||
    e.key === "ArrowLeft" ||
    e.key === "ArrowRight"
  ) {
    return true;
  }
  const kc = e.keyCode || e.which;
  return TV_NAV_KEY_CODES.has(kc);
}

function isBackKey(e: KeyboardEvent): boolean {
  const kc = e.keyCode || e.which;
  if (e.key === "Escape" || e.key === "GoBack" || e.key === "BrowserBack") return true;
  // Samsung Tizen (10009) & LG webOS (461) remote Back buttons
  if (kc === 10009 || kc === 461) return true;
  if (e.key === "Backspace") {
    const active = document.activeElement;
    if (!active?.closest('input, textarea, select, [contenteditable="true"]')) {
      return true;
    }
  }
  return false;
}

function isVisible(el: HTMLElement): boolean {
  const style = getComputedStyle(el);
  if (el.offsetParent === null && style.position !== "fixed") return false;
  if (style.visibility === "hidden" || style.pointerEvents === "none") return false;
  if (Number.parseFloat(style.opacity || "1") <= 0.05) return false;
  if (el.closest('[aria-hidden="true"]')) return false;
  const rect = el.getBoundingClientRect();
  return rect.width > 0 && rect.height > 0;
}

function isInsideFixedChrome(el: HTMLElement, scope: ParentNode): boolean {
  let node: HTMLElement | null = el;
  while (node && node !== document.body && node !== scope) {
    const pos = getComputedStyle(node).position;
    if (pos === "fixed" && node.getAttribute("role") !== "dialog") {
      return true;
    }
    node = node.parentElement;
  }
  return false;
}

function getActiveScope(): ParentNode {
  const dialogs = Array.from(document.querySelectorAll<HTMLElement>('[role="dialog"]')).filter(isVisible);
  if (dialogs.length > 0) return dialogs[dialogs.length - 1];
  return document;
}

function getFocusableElements(scope: ParentNode): HTMLElement[] {
  return Array.from(scope.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)).filter(isVisible);
}

function findNextElement(
  current: HTMLElement,
  candidates: HTMLElement[],
  dir: Direction,
  constrainToViewportX = false,
): HTMLElement | null {
  const cur = current.getBoundingClientRect();
  const cx = cur.left + cur.width / 2;
  const cy = cur.top + cur.height / 2;
  const vw = window.innerWidth;

  let best: HTMLElement | null = null;
  let bestScore = Infinity;

  for (const el of candidates) {
    if (el === current) continue;
    const r = el.getBoundingClientRect();
    const ex = r.left + r.width / 2;
    const ey = r.top + r.height / 2;
    const dx = ex - cx;
    const dy = ey - cy;

    let primary = 0;
    let secondary = 0;

    if (dir === "right") {
      if (dx <= 4) continue;
      const vOverlap = Math.min(cur.bottom, r.bottom) - Math.max(cur.top, r.top);
      const maxH = Math.max(cur.height, r.height);
      if (vOverlap <= 0 && Math.abs(dy) > maxH * 0.65) continue;
      primary = dx;
      secondary = Math.abs(dy);
    } else if (dir === "left") {
      if (dx >= -4) continue;
      const vOverlap = Math.min(cur.bottom, r.bottom) - Math.max(cur.top, r.top);
      const maxH = Math.max(cur.height, r.height);
      if (vOverlap <= 0 && Math.abs(dy) > maxH * 0.65) continue;
      primary = -dx;
      secondary = Math.abs(dy);
    } else if (dir === "down") {
      const tolerance = Math.min(cur.height, r.height) * 0.35;
      if (r.top < cur.bottom - tolerance || dy <= 16) continue;
      if (constrainToViewportX && (ex < 0 || ex > vw)) continue;
      primary = dy;
      secondary = Math.abs(dx);
    } else if (dir === "up") {
      const tolerance = Math.min(cur.height, r.height) * 0.35;
      if (r.bottom > cur.top + tolerance || dy >= -16) continue;
      if (constrainToViewportX && (ex < 0 || ex > vw)) continue;
      primary = -dy;
      secondary = Math.abs(dx);
    }

    const weight = dir === "up" || dir === "down" ? 2.8 : 2.5;
    const score = primary + secondary * weight;
    if (score < bestScore) {
      bestScore = score;
      best = el;
    }
  }

  return best;
}

/**
 * Global 10-foot Smart TV / D-pad spatial navigation and Back-button handler.
 * Yields to the video player when active and scopes focus inside open modals.
 */
export function useTvNavigation() {
  const route = useRoute();
  const lastBackAtRef = useRef(0);
  const lastNavAtRef = useRef(0);

  useEffect(() => {
    const onPointerOrTouch = () => {
      delete document.documentElement.dataset.tvNav;
    };

    const handleAndroidBack = () => {
      const state = uiStore.get();
      if (state.player) {
        ui.closePlayer();
        return;
      }
      if (state.pinRequest) {
        ui.resolvePin(false);
        return;
      }
      if (state.accountModal) {
        ui.closeAccountModal();
        return;
      }
      if (state.profileEditor) {
        ui.closeProfileEditor();
        return;
      }
      if (state.details) {
        ui.closeDetails();
        return;
      }
      if (route.name !== "home") {
        navigate({ name: "home" });
        return;
      }

      const now = Date.now();
      if (now - lastBackAtRef.current < 2000) {
        lastBackAtRef.current = 0;
        if (canUseAndroidExoPlayer()) {
          void exitAndroidApp();
        }
      } else {
        lastBackAtRef.current = now;
        ui.toast("Presiona Atrás otra vez para salir");
      }
    };

    const onKeyDown = (e: KeyboardEvent) => {
      if (isTvNavKey(e)) {
        document.documentElement.dataset.tvNav = "true";
      }

      const state = uiStore.get();
      if (state.player) return;

      if (isBackKey(e)) {
        if (state.pinRequest) {
          e.preventDefault();
          ui.resolvePin(false);
          return;
        }
        if (state.accountModal) {
          e.preventDefault();
          ui.closeAccountModal();
          return;
        }
        if (state.profileEditor) {
          e.preventDefault();
          ui.closeProfileEditor();
          return;
        }
        if (state.details) {
          e.preventDefault();
          ui.closeDetails();
          return;
        }
        if (route.name !== "home") {
          e.preventDefault();
          navigate({ name: "home" });
          return;
        }
        return;
      }

      const kc = e.keyCode || e.which;
      if (kc === 23 && e.key !== "Enter") {
        const activeEl = document.activeElement;
        if (
          activeEl instanceof HTMLElement &&
          !activeEl.closest('input, textarea, select, [contenteditable="true"]')
        ) {
          e.preventDefault();
          activeEl.click();
          return;
        }
      }

      const dir = getDirection(e);
      if (!dir) return;

      const active = document.activeElement as HTMLElement | null;
      if (active?.closest("input, textarea, select") && (dir === "left" || dir === "right")) {
        return;
      }

      const scope = getActiveScope();
      const candidates = getFocusableElements(scope);
      if (candidates.length === 0) return;

      e.preventDefault();

      const now = Date.now();
      if (e.repeat && now - lastNavAtRef.current < 75) {
        return;
      }
      const prevNavAt = lastNavAtRef.current;
      lastNavAtRef.current = now;
      const isRapid = e.repeat || now - prevNavAt < 180;

      if (!active || !candidates.includes(active)) {
        candidates[0].focus({ preventScroll: true });
        candidates[0].scrollIntoView({ block: "nearest", inline: "nearest", behavior: "auto" });
        return;
      }

      const fixedCandidates: HTMLElement[] = [];
      const contentCandidates: HTMLElement[] = [];
      for (const candidate of candidates) {
        if (isInsideFixedChrome(candidate, scope)) {
          fixedCandidates.push(candidate);
        } else {
          contentCandidates.push(candidate);
        }
      }

      const activeInFixed = isInsideFixedChrome(active, scope);
      const activeRail = active.closest(".rail-track");
      const cur = active.getBoundingClientRect();
      let next: HTMLElement | null = null;

      if (!activeInFixed) {
        if (dir === "down") {
          next = findNextElement(active, contentCandidates, "down", true)
            ?? findNextElement(active, contentCandidates, "down", false);
        } else if (dir === "up") {
          next = findNextElement(active, contentCandidates, "up", true)
            ?? findNextElement(active, contentCandidates, "up", false);
          if (!next) {
            const topChrome = fixedCandidates.filter(
              (c) => c.getBoundingClientRect().bottom <= cur.top + 8,
            );
            next = findNextElement(active, topChrome, "up", false);
          }
        } else if (dir === "right") {
          const pool = activeRail
            ? contentCandidates.filter((c) => activeRail.contains(c))
            : contentCandidates;
          next = findNextElement(active, pool, "right", false);
        } else if (dir === "left") {
          const railPool = activeRail
            ? contentCandidates.filter((c) => activeRail.contains(c))
            : contentCandidates;
          next = findNextElement(active, railPool, "left", false);
          if (!next && activeRail) {
            next = findNextElement(active, contentCandidates, "left", false);
          }
          if (!next) {
            const leftChrome = fixedCandidates.filter(
              (c) => c.getBoundingClientRect().right <= cur.left + 8,
            );
            next = findNextElement(active, leftChrome, "left", false);
          }
        }
      } else {
        const isSidebarItem = cur.left < 160 && Boolean(active.closest("aside, nav"));
        if (dir === "up" || dir === "down") {
          if (isSidebarItem) {
            const cx = cur.left + cur.width / 2;
            const colChrome = fixedCandidates.filter((c) => {
              const r = c.getBoundingClientRect();
              return Math.abs(r.left + r.width / 2 - cx) < 120;
            });
            next = findNextElement(active, colChrome, dir, false);
          } else if (dir === "down") {
            const belowContent = contentCandidates.filter(
              (c) => c.getBoundingClientRect().top >= cur.bottom - 12,
            );
            next = findNextElement(active, belowContent, "down", true)
              ?? findNextElement(active, contentCandidates, "down", false);
          } else {
            next = findNextElement(active, fixedCandidates, "up", false);
          }
        } else if (dir === "right" && isSidebarItem) {
          const vh = window.innerHeight;
          const visibleRight = contentCandidates.filter((c) => {
            const r = c.getBoundingClientRect();
            return r.left >= cur.right - 4 && r.top >= 0 && r.top < vh;
          });
          next = findNextElement(active, visibleRight, "right", false)
            ?? findNextElement(active, contentCandidates, "right", false);
        } else {
          next = findNextElement(active, fixedCandidates, dir, false);
          if (!next && dir === "right") {
            next = findNextElement(active, contentCandidates, "right", false);
          }
        }
      }

      if (next) {
        next.focus({ preventScroll: true });
        if (dir === "left" || dir === "right") {
          next.scrollIntoView({
            block: "nearest",
            inline: "center",
            behavior: isRapid ? "auto" : "smooth",
          });
        } else {
          const r = next.getBoundingClientRect();
          if (r.top < 96 || r.bottom > window.innerHeight - 64) {
            next.scrollIntoView({
              block: isRapid ? "nearest" : "center",
              inline: "nearest",
              behavior: isRapid ? "auto" : "smooth",
            });
          }
        }
      }
    };

    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("pointerdown", onPointerOrTouch, { passive: true });
    window.addEventListener("touchstart", onPointerOrTouch, { passive: true });
    window.addEventListener("zenova:android-back", handleAndroidBack);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("pointerdown", onPointerOrTouch);
      window.removeEventListener("touchstart", onPointerOrTouch);
      window.removeEventListener("zenova:android-back", handleAndroidBack);
    };
  }, [route.name]);
}
