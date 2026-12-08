import { AnimatePresence, motion } from "motion/react";
import { Download, Loader2, X } from "lucide-react";
import { useEffect, useState } from "react";
import { isNativeApp } from "../lib/api";
import {
  checkForAppUpdate,
  dismissUpdateTag,
  isUpdateDismissed,
  triggerUpdateDownload,
  type AvailableAppUpdate,
} from "../lib/app-updater";
import { useUi } from "../lib/ui";

type BannerStatus = "idle" | "downloading" | "error";

function formatSizeMb(bytes: number): string | null {
  if (!Number.isFinite(bytes) || bytes <= 0) return null;
  return `${Math.max(1, Math.round(bytes / (1024 * 1024)))} MB`;
}

export function UpdateBanner() {
  const playerOpen = useUi((s) => Boolean(s.player));
  const [update, setUpdate] = useState<AvailableAppUpdate | null>(null);
  const [status, setStatus] = useState<BannerStatus>("idle");
  const [progress, setProgress] = useState<number>(0);

  useEffect(() => {
    if (!isNativeApp()) return;

    let cancelled = false;
    const timer = window.setTimeout(() => {
      void checkForAppUpdate().then((found) => {
        if (cancelled || !found) return;
        if (isUpdateDismissed(found.tagName)) return;
        setUpdate(found);
      });
    }, 1500);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, []);

  if (!isNativeApp()) return null;

  const visible = Boolean(update) && !playerOpen;
  const isDownloading = status === "downloading";
  const sizeLabel = update ? formatSizeMb(update.assetSizeBytes) : null;
  const determinate = progress >= 0;
  const displayPercent = determinate ? Math.min(100, Math.max(0, Math.round(progress))) : null;

  const handleDismiss = () => {
    if (!update || isDownloading) return;
    dismissUpdateTag(update.tagName);
    setUpdate(null);
  };

  const handleInstall = async () => {
    if (!update || isDownloading) return;
    setStatus("downloading");
    setProgress(0);
    try {
      await triggerUpdateDownload(update.downloadUrl, (evt) => {
        setProgress(evt.percent);
      });
      setStatus("idle");
    } catch {
      setStatus("error");
    }
  };

  return (
    <AnimatePresence>
      {visible && update && (
        <motion.aside
          key={update.tagName}
          role="region"
          aria-label="Actualización disponible"
          initial={{ opacity: 0, y: 14, scale: 0.96 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: 10, scale: 0.97 }}
          transition={{ duration: 0.2, ease: [0.23, 1, 0.32, 1] }}
          className="fixed right-4 bottom-[calc(5.6rem+var(--safe-bottom))] left-4 z-[95] rounded-2xl border border-white/20 bg-raised/95 p-3.5 shadow-2xl shadow-black/70 backdrop-blur-xl sm:right-5 sm:left-auto sm:w-[340px] md:right-6 md:bottom-6"
        >
          <div className="flex items-start gap-3">
            <div className="flex size-9 shrink-0 items-center justify-center rounded-xl border border-white/20 bg-white/[0.08] text-fg/70">
              {isDownloading ? (
                <Loader2 className="size-4 animate-spin" aria-hidden="true" />
              ) : (
                <Download className="size-4" aria-hidden="true" />
              )}
            </div>

            <div className="min-w-0 flex-1">
              <div className="flex items-center justify-between gap-2">
                <p className="truncate text-sm font-semibold text-fg">
                  Actualización disponible
                </p>
                <span className="numeric shrink-0 rounded-md border border-white/20 bg-white/[0.08] px-1.5 py-0.5 text-[11px] font-semibold text-fg/70">
                  {update.tagName}
                </span>
              </div>

              <p aria-live="polite" className="mt-0.5 text-xs text-muted">
                {isDownloading
                  ? displayPercent !== null
                    ? `Descargando paquete... ${displayPercent}%`
                    : "Descargando paquete..."
                  : status === "error"
                    ? "No se pudo descargar. Intenta de nuevo."
                    : sizeLabel
                      ? `Nueva versión lista para instalar · ${sizeLabel}`
                      : "Nueva versión lista para instalar"}
              </p>
            </div>

            {!isDownloading && (
              <button
                type="button"
                onClick={handleDismiss}
                aria-label="Cerrar aviso de actualización"
                className="-mr-1 -mt-1 flex size-7 shrink-0 items-center justify-center rounded-lg text-dim transition-[transform,color,background-color] duration-150 ease-[cubic-bezier(0.23,1,0.32,1)] hover:bg-surface-hi hover:text-fg active:scale-[0.97]"
              >
                <X className="size-3.5" aria-hidden="true" />
              </button>
            )}
          </div>

          {isDownloading && (
            <div
              role="progressbar"
              aria-label="Progreso de descarga"
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={displayPercent ?? undefined}
              className="mt-3 h-1.5 w-full overflow-hidden rounded-full bg-fg/10"
            >
              <div
                className="h-full w-full origin-left rounded-full bg-accent transition-transform duration-150 ease-[cubic-bezier(0.23,1,0.32,1)]"
                style={{
                  transform: `scaleX(${
                    displayPercent !== null ? Math.max(0.05, displayPercent / 100) : 0.35
                  })`,
                }}
              />
            </div>
          )}

          <div className="mt-3 flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={handleDismiss}
              disabled={isDownloading}
              className="rounded-xl border border-line-hi bg-surface/80 px-3 py-1.5 text-xs font-semibold text-muted transition-[transform,color,background-color,opacity] duration-150 ease-[cubic-bezier(0.23,1,0.32,1)] hover:bg-surface-hi hover:text-fg active:scale-[0.97] disabled:pointer-events-none disabled:opacity-45"
            >
              Después
            </button>
            <button
              type="button"
              onClick={handleInstall}
              disabled={isDownloading}
              className="rounded-xl bg-fg px-3.5 py-1.5 text-xs font-semibold text-ink transition-[transform,background-color,opacity] duration-150 ease-[cubic-bezier(0.23,1,0.32,1)] hover:bg-white active:scale-[0.97] disabled:pointer-events-none disabled:opacity-60"
            >
              {isDownloading
                ? "Descargando..."
                : status === "error"
                  ? "Reintentar"
                  : "Actualizar"}
            </button>
          </div>
        </motion.aside>
      )}
    </AnimatePresence>
  );
}
