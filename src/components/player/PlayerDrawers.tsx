import { AnimatePresence, motion } from "motion/react";
import { Check, Layers, RefreshCw, Settings, X } from "lucide-react";
import { useEffect, useMemo, useRef, type Dispatch, type SetStateAction } from "react";
import { cx } from "../../lib/format";
import type { HybridStreamsState } from "../../lib/native-stream";
import { episodeKey, type Episode, type EpisodePointer, type MediaItem } from "../../lib/types";
import { SmartImage } from "../SmartImage";
import type { Panel } from "./PlayerControls";

export interface PlayerDrawersProps {
  panel: Panel;
  setPanel: Dispatch<SetStateAction<Panel>>;
  item: MediaItem;
  episodes: Episode[];
  episode?: EpisodePointer;
  watchedEpisodes: Record<string, true>;
  streams: HybridStreamsState;
  activeSourceId: string | null;
  failedSourceIds: string[];
  onGoToEpisode: (ep: Episode | EpisodePointer) => void;
  onSelectSource: (sourceId: string) => void;
  onNextSource: () => void;
  onOpenSettings: () => void;
}

export function PlayerDrawers({
  panel,
  setPanel,
  item,
  episodes,
  episode,
  watchedEpisodes,
  streams,
  activeSourceId,
  failedSourceIds,
  onGoToEpisode,
  onSelectSource,
  onNextSource,
  onOpenSettings,
}: PlayerDrawersProps) {
  const drawerRef = useRef<HTMLElement>(null);
  const isDrawerOpen = panel === "episodes" || panel === "servers";
  const failedSet = useMemo(() => new Set(failedSourceIds), [failedSourceIds]);

  // Focus first interactive button when episodes/sources drawer opens
  useEffect(() => {
    if (!isDrawerOpen) return;
    const raf = window.requestAnimationFrame(() => {
      const drawer = drawerRef.current;
      if (!drawer) return;
      const firstButton = drawer.querySelector<HTMLButtonElement>("button:not(:disabled)");
      firstButton?.focus();
    });
    return () => window.cancelAnimationFrame(raf);
  }, [isDrawerOpen, panel]);

  // Accessible D-pad navigation & Back/Escape dismissal while drawer is open
  useEffect(() => {
    if (!isDrawerOpen) return;

    const onKeyDown = (e: KeyboardEvent) => {
      const kc = (e as unknown as { keyCode?: number }).keyCode ?? e.which;

      if (
        e.key === "Escape" ||
        e.key === "BrowserBack" ||
        e.key === "GoBack" ||
        kc === 10009 ||
        kc === 461
      ) {
        e.preventDefault();
        e.stopPropagation();
        setPanel(null);
        return;
      }

      const isUp = e.key === "ArrowUp" || kc === 38;
      const isDown = e.key === "ArrowDown" || kc === 40;
      if (!isUp && !isDown) return;

      const drawer = drawerRef.current;
      if (!drawer) return;
      const buttons = Array.from(drawer.querySelectorAll<HTMLButtonElement>("button:not(:disabled)"));
      if (buttons.length === 0) return;

      e.preventDefault();
      e.stopPropagation();

      const activeIdx = buttons.indexOf(document.activeElement as HTMLButtonElement);
      const nextIdx =
        activeIdx < 0
          ? 0
          : isDown
            ? (activeIdx + 1) % buttons.length
            : (activeIdx - 1 + buttons.length) % buttons.length;

      const target = buttons[nextIdx];
      target.focus();
      target.scrollIntoView({ block: "nearest" });
    };

    window.addEventListener("keydown", onKeyDown, { capture: true });
    return () => window.removeEventListener("keydown", onKeyDown, { capture: true });
  }, [isDrawerOpen, setPanel]);

  return (
    <>
      {/* Shared Episodes Drawer */}
      <AnimatePresence>
        {panel === "episodes" && (
          <motion.aside
            ref={drawerRef}
            role="dialog"
            aria-modal="true"
            aria-label="Episodios"
            initial={{ x: "100%" }}
            animate={{ x: 0 }}
            exit={{ x: "100%" }}
            transition={{ duration: 0.55, ease: [0.32, 0.72, 0, 1] }}
            className="glass absolute inset-y-0 right-0 z-40 flex w-full max-w-md flex-col border-l border-line"
          >
            <div className="flex items-center justify-between border-b border-line px-6 py-5">
              <h3 className="text-lg font-bold">Episodios</h3>
              <button
                type="button"
                onClick={() => setPanel(null)}
                aria-label="Cerrar episodios"
                className="rounded-full p-1.5 hover:bg-white/10 focus:outline-none focus:ring-2 focus:ring-accent"
              >
                <X className="size-5" />
              </button>
            </div>
            <div className="flex-1 space-y-1 overflow-y-auto p-3">
              {episodes.map((ep) => {
                const active = ep.season === episode?.season && ep.episode === episode?.episode;
                const watched = watchedEpisodes[episodeKey(item.id, ep.season, ep.episode)];
                return (
                  <button
                    key={ep.id}
                    type="button"
                    onClick={() => onGoToEpisode(ep)}
                    className={cx(
                      "flex w-full gap-3 rounded-xl p-2.5 text-left transition hover:bg-white/[0.07] focus:outline-none focus:ring-2 focus:ring-accent",
                      active && "bg-white/10 refract",
                    )}
                  >
                    <div className="relative aspect-video w-28 shrink-0 overflow-hidden rounded-lg bg-surface">
                      {ep.thumbnail && (
                        <SmartImage src={ep.thumbnail} alt="" className="size-full object-cover" />
                      )}
                      {watched && (
                        <span className="absolute inset-x-0 bottom-0 h-[3px] bg-accent" />
                      )}
                    </div>
                    <div className="min-w-0">
                      <div className="text-xs font-bold text-dim">
                        T{ep.season}:E{ep.episode}
                        {active && <span className="ml-2 text-accent">Reproduciendo</span>}
                      </div>
                      <div className="line-clamp-2 text-sm font-semibold">{ep.title}</div>
                    </div>
                  </button>
                );
              })}
            </div>
          </motion.aside>
        )}
      </AnimatePresence>

      {/* Sources Drawer (Smart Auto-Pick) */}
      <AnimatePresence>
        {panel === "servers" && (
          <motion.aside
            ref={drawerRef}
            role="dialog"
            aria-modal="true"
            aria-label="Fuentes disponibles"
            initial={{ x: "100%" }}
            animate={{ x: 0 }}
            exit={{ x: "100%" }}
            transition={{ duration: 0.45, ease: [0.32, 0.72, 0, 1] }}
            className="glass absolute inset-y-0 right-0 z-40 flex w-full max-w-lg flex-col border-l border-line shadow-2xl"
          >
            {/* Header */}
            <div className="flex items-center justify-between border-b border-line px-6 py-5">
              <div className="flex items-center gap-3">
                <span className="flex size-10 items-center justify-center rounded-2xl bg-accent/20 text-accent">
                  <Layers className="size-5" />
                </span>
                <div>
                  <div className="flex items-center gap-2">
                    <h3 className="text-lg font-bold text-fg">Fuentes disponibles</h3>
                    <span className="rounded-full bg-accent/15 px-2 py-0.5 text-[10px] font-extrabold tracking-wide text-accent uppercase">
                      Smart Auto-Pick
                    </span>
                  </div>
                  <p className="text-xs text-muted">
                    {streams.playableCandidates.length} reproducibles · {streams.candidates.length} totales
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setPanel(null)}
                aria-label="Cerrar panel"
                className="flex size-9 items-center justify-center rounded-full text-muted hover:bg-white/10 hover:text-fg focus:outline-none focus:ring-2 focus:ring-accent"
              >
                <X className="size-5" />
              </button>
            </div>

            <div className="flex-1 space-y-5 overflow-y-auto p-5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold tracking-wider text-dim uppercase">
                  Candidatos ordenados
                </span>
                {streams.playableCandidates.length > 1 && (
                  <button
                    type="button"
                    onClick={onNextSource}
                    className="inline-flex items-center gap-1.5 text-xs font-bold text-accent hover:underline focus:outline-none focus:ring-2 focus:ring-accent"
                  >
                    <RefreshCw className="size-3.5" /> Siguiente fuente (Tecla S)
                  </button>
                )}
              </div>

              {streams.candidates.length === 0 ? (
                <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-6 text-center">
                  <p className="text-sm font-semibold text-fg">
                    No se encontraron fuentes para este título
                  </p>
                  <p className="mt-1 text-xs text-muted">
                    Verifica tus addons de Stremio o tu servidor Jellyfin en Ajustes.
                  </p>
                </div>
              ) : (
                <div className="space-y-2">
                  {streams.candidates.map((cand, idx) => {
                    const playable = cand.streamUrl !== null;
                    const active = playable && cand.id === activeSourceId;
                    const failed = failedSet.has(cand.id);

                    return (
                      <button
                        key={cand.id}
                        type="button"
                        disabled={!playable}
                        onClick={() => onSelectSource(cand.id)}
                        className={cx(
                          "group/opt flex w-full items-center justify-between gap-3 rounded-2xl p-4 text-left transition focus:outline-none focus:ring-2 focus:ring-accent",
                          !playable
                            ? "cursor-not-allowed border border-white/5 bg-white/[0.02] opacity-60"
                            : active
                              ? "bg-white/12 text-fg ring-1 ring-accent/50 refract"
                              : "bg-white/[0.04] text-muted hover:bg-white/10 hover:text-fg",
                        )}
                      >
                        <div className="flex min-w-0 items-center gap-3.5">
                          <span
                            className={cx(
                              "flex size-9 shrink-0 items-center justify-center rounded-xl text-xs font-black",
                              active
                                ? "bg-accent text-accent-ink"
                                : "bg-white/10 text-dim group-hover/opt:text-fg",
                            )}
                          >
                            #{idx + 1}
                          </span>
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-2 text-sm font-bold text-fg">
                              <span className="truncate">{cand.label}</span>
                              {active && (
                                <span className="rounded-full bg-accent/20 px-2 py-0.5 text-[10px] font-bold text-accent">
                                  Reproduciendo
                                </span>
                              )}
                              {!active && failed && (
                                <span className="rounded-full bg-red-500/20 px-2 py-0.5 text-[10px] font-bold text-red-300">
                                  Falló
                                </span>
                              )}
                              {!playable && (
                                <span className="rounded-full bg-amber-500/20 px-2 py-0.5 text-[10px] font-bold text-amber-300">
                                  Requiere motor local
                                </span>
                              )}
                            </div>

                            <div className="mt-1 flex flex-wrap items-center gap-1.5 text-xs text-muted">
                              <span className="font-semibold text-fg/85">{cand.addonName}</span>
                              {cand.badges.map((badge) => (
                                <span
                                  key={badge}
                                  className="rounded-full bg-white/10 px-2 py-0.5 text-[10px] font-semibold text-fg/85"
                                >
                                  {badge}
                                </span>
                              ))}
                            </div>
                          </div>
                        </div>
                        {active && <Check className="size-5 shrink-0 text-accent" />}
                      </button>
                    );
                  })}
                </div>
              )}

              {/* Footer: Settings + Shortcuts */}
              <div className="space-y-3 pt-2">
                <button
                  type="button"
                  onClick={onOpenSettings}
                  className="flex w-full items-center justify-center gap-2 rounded-2xl border border-white/15 bg-white/[0.06] px-4 py-3 text-xs font-bold text-fg transition hover:bg-white/15 focus:outline-none focus:ring-2 focus:ring-accent"
                >
                  <Settings className="size-4 text-accent" />
                  <span>Gestionar Addons en Ajustes</span>
                </button>

                <div className="rounded-2xl border border-line bg-white/[0.02] p-4 text-xs text-muted">
                  <div className="mb-1.5 font-bold text-fg">Atajos de control remoto y teclado:</div>
                  <div className="grid grid-cols-2 gap-2 text-[11px] text-dim">
                    <div>• <strong className="text-fg">S</strong>: Siguiente fuente</div>
                    <div>• <strong className="text-fg">A</strong>: Abrir fuentes</div>
                    <div>• <strong className="text-fg">E</strong>: Ver episodios</div>
                    <div>• <strong className="text-fg">F</strong>: Pantalla completa</div>
                  </div>
                </div>
              </div>
            </div>
          </motion.aside>
        )}
      </AnimatePresence>
    </>
  );
}
