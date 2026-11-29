import { useEffect, useRef } from "react";
import { canUseAndroidExoPlayer, exitAndroidApp } from "./android-player";
import { navigate, useRoute } from "./router";
import { isTvMode } from "./tv-mode";
import { ui, uiStore } from "./ui";

type Direction = "up" | "down" | "left" | "right";

interface LogicalRow {
  kind: "rail" | "group";
  container?: HTMLElement;
  top: number;
  items: HTMLElement[];
}

declare global {
  interface Window {
    __zenovaTvKey?: (dir: Direction, repeatCount: number) => void;
  }
}

const rowMemory = new WeakMap<Element, HTMLElement>();
let lastContentFocus: HTMLElement | null = null;
let lastNativeDpadAt = 0;
let lastStepAt = 0;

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

function isElementRenderable(el: HTMLElement, requireOpacity: boolean): boolean {
  if (!el.isConnected) return false;
  const style = getComputedStyle(el);
  if (style.display === "none") return false;
  if (style.visibility === "hidden") return false;
  if (style.pointerEvents === "none") return false;
  if (requireOpacity && Number.parseFloat(style.opacity || "1") <= 0.05) return false;
  if (el.offsetParent === null && style.position !== "fixed") return false;
  if (el.closest('[aria-hidden="true"]')) return false;
  const rect = el.getBoundingClientRect();
  return rect.width > 0 && rect.height > 0;
}

function isVisible(el: HTMLElement): boolean {
  return isElementRenderable(el, true);
}

function getFocusableElements(scope: ParentNode): HTMLElement[] {
  return Array.from(scope.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)).filter(isVisible);
}

function focusElement(el: HTMLElement, options?: { rememberContent?: boolean }): void {
  el.focus({ preventScroll: true });

  const railEl = el.closest<HTMLElement>('[data-tv-row="rail"]');
  if (railEl) {
    rowMemory.set(railEl, el);
    const railRect = railEl.getBoundingClientRect();
    const elRect = el.getBoundingClientRect();
    const pad = Math.max(24, Math.round(railRect.width * 0.05));
    if (elRect.left < railRect.left + pad) {
      railEl.scrollLeft = Math.max(0, railEl.scrollLeft - (railRect.left + pad - elRect.left));
    } else if (elRect.right > railRect.right - pad) {
      railEl.scrollLeft += elRect.right - (railRect.right - pad);
    }
  }

  const dialog = el.closest<HTMLElement>('[role="dialog"]');
  if (options?.rememberContent && !dialog) {
    lastContentFocus = el;
  }

  const r = el.getBoundingClientRect();
  const vh = window.innerHeight;
  if (dialog) {
    if (dialog.scrollHeight > dialog.clientHeight + 2) {
      if (r.top < 40) {
        dialog.scrollTop = Math.max(0, dialog.scrollTop - (40 - r.top));
      } else if (r.bottom > vh - 40) {
        dialog.scrollTop += r.bottom - (vh - 40);
      }
    }
  } else if (options?.rememberContent && (r.top < vh * 0.16 || r.bottom > vh * 0.84)) {
    window.scrollTo({
      top: Math.max(0, window.scrollY + r.top - vh * 0.3),
      behavior: isTvMode() ? "auto" : "smooth",
    });
  }
}

function buildRows(root: ParentNode, excludeRoot?: Element | null): LogicalRow[] {
  const rows: LogicalRow[] = [];

  for (const rowEl of root.querySelectorAll<HTMLElement>("[data-tv-row]")) {
    if (excludeRoot?.contains(rowEl)) continue;
    if (!isVisible(rowEl)) continue;
    const items = getFocusableElements(rowEl);
    if (items.length === 0) continue;
    rows.push({
      kind: rowEl.dataset.tvRow === "rail" ? "rail" : "group",
      container: rowEl,
      top: rowEl.getBoundingClientRect().top,
      items,
    });
  }

  const ungrouped = getFocusableElements(root)
    .filter((el) => !excludeRoot?.contains(el) && !el.closest("[data-tv-row]"))
    .map((el) => ({ el, rect: el.getBoundingClientRect() }))
    .sort((a, b) => a.rect.top - b.rect.top || a.rect.left - b.rect.left);

  let clusterTop = 0;
  let cluster: Array<{ el: HTMLElement; rect: DOMRect }> = [];
  const flushCluster = () => {
    if (cluster.length === 0) return;
    cluster.sort((a, b) => a.rect.left - b.rect.left);
    rows.push({
      kind: "group",
      top: clusterTop,
      items: cluster.map((entry) => entry.el),
    });
    cluster = [];
  };

  for (const entry of ungrouped) {
    if (cluster.length === 0) {
      clusterTop = entry.rect.top;
      cluster.push(entry);
    } else if (Math.abs(entry.rect.top - clusterTop) <= 28) {
      cluster.push(entry);
    } else {
      flushCluster();
      clusterTop = entry.rect.top;
      cluster.push(entry);
    }
  }
  flushCluster();

  rows.sort((a, b) => a.top - b.top);
  return rows;
}

function findFirstPrimaryItem(rows: LogicalRow[]): HTMLElement | null {
  const nonTopbar = rows.find((row) => row.container?.dataset.tvRow !== "topbar");
  return nonTopbar?.items[0] ?? rows[0]?.items[0] ?? null;
}

function findItemInRows(
  rows: LogicalRow[],
  target: HTMLElement | null,
): { rowIdx: number; itemIdx: number } | null {
  if (!target) return null;
  for (let rowIdx = 0; rowIdx < rows.length; rowIdx++) {
    const itemIdx = rows[rowIdx].items.indexOf(target);
    if (itemIdx !== -1) {
      return { rowIdx, itemIdx };
    }
  }
  return null;
}

function pickRowEntry(targetRow: LogicalRow, active: HTMLElement): HTMLElement {
  if (targetRow.kind === "rail") {
    const remembered = targetRow.container ? rowMemory.get(targetRow.container) : undefined;
    if (remembered && targetRow.items.includes(remembered)) {
      return remembered;
    }
    return (
      targetRow.items.find((el) => el.getBoundingClientRect().left >= 0) ?? targetRow.items[0]
    );
  }

  const activeRect = active.getBoundingClientRect();
  const activeCx = activeRect.left + activeRect.width / 2;
  let best = targetRow.items[0];
  let bestDist = Infinity;
  for (const item of targetRow.items) {
    const r = item.getBoundingClientRect();
    const dist = Math.abs(r.left + r.width / 2 - activeCx);
    if (dist < bestDist) {
      bestDist = dist;
      best = item;
    }
  }
  return best;
}

function moveWithinRows(
  rows: LogicalRow[],
  pos: { rowIdx: number; itemIdx: number },
  active: HTMLElement,
  dir: Direction,
  rememberContent: boolean,
): boolean {
  const curRow = rows[pos.rowIdx];
  const options = rememberContent ? { rememberContent: true } : undefined;
  if (dir === "right") {
    if (pos.itemIdx + 1 < curRow.items.length) {
      focusElement(curRow.items[pos.itemIdx + 1], options);
    }
    return true;
  }
  if (dir === "left") {
    if (pos.itemIdx - 1 >= 0) {
      focusElement(curRow.items[pos.itemIdx - 1], options);
      return true;
    }
    return false;
  }
  const nextRowIdx = dir === "down" ? pos.rowIdx + 1 : pos.rowIdx - 1;
  if (nextRowIdx >= 0 && nextRowIdx < rows.length) {
    focusElement(pickRowEntry(rows[nextRowIdx], active), options);
  }
  return true;
}

function stepDirection(dir: Direction, isRepeat: boolean): void {
  document.documentElement.dataset.tvNav = "true";
  if (uiStore.get().player) return;

  const now = Date.now();
  if (isRepeat && now - lastStepAt < 90) return;
  lastStepAt = now;

  const active = document.activeElement instanceof HTMLElement ? document.activeElement : null;
  if (active?.closest("input, textarea, select") && (dir === "left" || dir === "right")) {
    return;
  }

  // Zone 1: Active modal/dialog (traps navigation, never escapes to sidebar)
  const dialogs = Array.from(document.querySelectorAll<HTMLElement>('[role="dialog"]')).filter(
    isVisible,
  );
  if (dialogs.length > 0) {
    const dialog = dialogs[dialogs.length - 1];
    const rows = buildRows(dialog);
    if (rows.length === 0) return;

    const pos = active && dialog.contains(active) ? findItemInRows(rows, active) : null;
    if (!pos || !active) {
      focusElement(rows[0].items[0]);
      return;
    }

    moveWithinRows(rows, pos, active, dir, false);
    return;
  }

  // Zone 2: Sidebar
  const sidebar = document.querySelector<HTMLElement>("[data-tv-sidebar]");
  if (sidebar && isVisible(sidebar) && active && sidebar.contains(active)) {
    if (dir === "left") return;
    if (dir === "right") {
      if (lastContentFocus && isVisible(lastContentFocus) && !sidebar.contains(lastContentFocus)) {
        focusElement(lastContentFocus, { rememberContent: true });
      } else {
        const contentRows = buildRows(document, sidebar);
        const first = contentRows[0]?.items[0];
        if (first) {
          focusElement(first, { rememberContent: true });
        }
      }
      return;
    }

    const sideItems = getFocusableElements(sidebar);
    const idx = sideItems.indexOf(active);
    if (idx === -1) {
      if (sideItems[0]) focusElement(sideItems[0]);
      return;
    }
    const nextIdx = dir === "down" ? idx + 1 : idx - 1;
    if (nextIdx >= 0 && nextIdx < sideItems.length) {
      focusElement(sideItems[nextIdx]);
    }
    return;
  }

  // Zone 3: Content Rows
  const rows = buildRows(document, sidebar);
  if (rows.length === 0) return;

  const pos = findItemInRows(rows, active);
  if (!pos || !active) {
    if (lastContentFocus && findItemInRows(rows, lastContentFocus)) {
      focusElement(lastContentFocus, { rememberContent: true });
      return;
    }
    const primary = findFirstPrimaryItem(rows);
    if (primary) {
      focusElement(primary, { rememberContent: true });
    }
    return;
  }

  if (!moveWithinRows(rows, pos, active, dir, true) && sidebar && isVisible(sidebar)) {
    lastContentFocus = active;
    const currentNav = sidebar.querySelector<HTMLElement>('[aria-current="page"]');
    const target =
      (currentNav && isVisible(currentNav) ? currentNav : null) ??
      getFocusableElements(sidebar)[0];
    if (target) {
      focusElement(target);
    }
  }
}

/**
 * Global 10-foot Smart TV / D-pad spatial navigation and Back-button handler.
 * Yields to the video player when active and scopes focus inside open modals.
 */
export function useTvNavigation() {
  const route = useRoute();
  const routeNameRef = useRef(route.name);
  routeNameRef.current = route.name;

  const lastBackAtRef = useRef(0);
  const modalOpenRef = useRef(false);
  const playerOpenRef = useRef(false);

  useEffect(() => {
    window.__zenovaTvKey = (dir, repeatCount) => {
      lastNativeDpadAt = Date.now();
      stepDirection(dir, repeatCount > 0);
    };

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
      if (state.guideOpen) {
        ui.closeGuide();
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
      if (routeNameRef.current !== "home") {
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
        if (state.guideOpen) {
          e.preventDefault();
          ui.closeGuide();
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
        if (routeNameRef.current !== "home") {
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

      if (Date.now() - lastNativeDpadAt < 400) {
        e.preventDefault();
        return;
      }

      const active = document.activeElement instanceof HTMLElement ? document.activeElement : null;
      if (active?.closest("input, textarea, select") && (dir === "left" || dir === "right")) {
        return;
      }

      e.preventDefault();
      stepDirection(dir, e.repeat);
    };

    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("pointerdown", onPointerOrTouch, { passive: true });
    window.addEventListener("touchstart", onPointerOrTouch, { passive: true });
    window.addEventListener("zenova:android-back", handleAndroidBack);
    return () => {
      delete window.__zenovaTvKey;
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("pointerdown", onPointerOrTouch);
      window.removeEventListener("touchstart", onPointerOrTouch);
      window.removeEventListener("zenova:android-back", handleAndroidBack);
    };
  }, []);

  useEffect(() => {
    let raf = 0;

    const isTvActive = () =>
      isTvMode() || document.documentElement.dataset.tvNav === "true";

    const focusDialogCta = () => {
      const dialogs = Array.from(document.querySelectorAll<HTMLElement>('[role="dialog"]')).filter(
        (d) => {
          const st = getComputedStyle(d);
          return d.isConnected && st.display !== "none" && st.visibility !== "hidden";
        },
      );
      const dialog = dialogs[dialogs.length - 1];
      if (!dialog) return;

      const active = document.activeElement;
      if (active instanceof HTMLElement && dialog.contains(active) && isVisible(active)) {
        return;
      }

      const focusables = Array.from(dialog.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)).filter(
        (el) => isElementRenderable(el, false),
      );

      const firstCta =
        focusables.find((el) => el.getAttribute("aria-label") !== "Cerrar") ?? focusables[0];
      if (firstCta) {
        focusElement(firstCta);
      }
    };

    const focusPrimaryContent = () => {
      const sidebar = document.querySelector<HTMLElement>("[data-tv-sidebar]");
      const rows = buildRows(document, sidebar);
      const first = findFirstPrimaryItem(rows);
      if (first) {
        focusElement(first, { rememberContent: true });
      }
    };

    const restoreContentFocus = () => {
      const sidebar = document.querySelector<HTMLElement>("[data-tv-sidebar]");
      if (
        lastContentFocus &&
        isVisible(lastContentFocus) &&
        (!sidebar || !sidebar.contains(lastContentFocus))
      ) {
        focusElement(lastContentFocus, { rememberContent: true });
        return;
      }
      focusPrimaryContent();
    };

    const schedule = (fn: () => void) => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => {
        if (isTvActive()) fn();
      });
    };

    const syncFromUi = () => {
      const s = uiStore.get();
      const hasModal = Boolean(
        s.details || s.pinRequest || s.guideOpen || s.accountModal || s.profileEditor,
      );
      const hasPlayer = Boolean(s.player);

      const modalOpened = hasModal && !modalOpenRef.current;
      const modalClosed = !hasModal && modalOpenRef.current;
      const playerClosed = !hasPlayer && playerOpenRef.current;

      modalOpenRef.current = hasModal;
      playerOpenRef.current = hasPlayer;

      if (hasPlayer) return;

      if (modalOpened || (playerClosed && hasModal)) {
        schedule(focusDialogCta);
      } else if (modalClosed || playerClosed) {
        schedule(restoreContentFocus);
      }
    };

    const initial = uiStore.get();
    const hasModal = Boolean(
      initial.details ||
        initial.pinRequest ||
        initial.guideOpen ||
        initial.accountModal ||
        initial.profileEditor,
    );
    const hasPlayer = Boolean(initial.player);
    modalOpenRef.current = hasModal;
    playerOpenRef.current = hasPlayer;

    if (!hasPlayer) {
      if (hasModal) {
        schedule(focusDialogCta);
      } else {
        schedule(() => {
          const active = document.activeElement;
          if (
            !active ||
            active === document.body ||
            !(active instanceof HTMLElement) ||
            !isVisible(active)
          ) {
            focusPrimaryContent();
          }
        });
      }
    }

    const unsubscribe = uiStore.subscribe(syncFromUi);
    return () => {
      cancelAnimationFrame(raf);
      unsubscribe();
    };
  }, [route.name]);
}
