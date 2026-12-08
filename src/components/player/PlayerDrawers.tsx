import { AnimatePresence, motion } from "motion/react";
import { Check, Globe, Languages, Layers, RefreshCw, Settings, ShieldAlert, X } from "lucide-react";
import { useEffect, useMemo, useRef, useState, type Dispatch, type SetStateAction } from "react";
import { defaultProviderManager } from "../../core/providers/provider.manager";
import { cx } from "../../lib/format";
import type { HybridStreamsState } from "../../lib/native-stream";
import { episodeKey, type Episode, type EpisodePointer, type MediaItem } from "../../lib/types";
import { SmartImage } from "../SmartImage";
import type { Panel } from "./PlayerControls";

export interface WebEmbedDrawerProps {
  providerId: string;
  compatMode: boolean;
  onSwitchProvider: (providerId: string) => void;
  onRotateProvider: () => void;
  onToggleCompatMode: () => void;
}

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
  webEmbed?: WebEmbedDrawerProps;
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
  webEmbed,
}: PlayerDrawersProps) {
  const drawerRef = useRef<HTMLElement>(null);
  const isDrawerOpen = panel === "episodes" || panel === "servers";
  const failedSet = useMemo(() => new Set(failedSourceIds), [failedSourceIds]);

  const seasons = useMemo(() => {
    const unique = [...new Set(episodes.map((e) => e.season))];
    return unique.sort((a, b) => {
      if (a === 0) return 1;
      if (b === 0) return -1;
      return a - b;
    });
  }, [episodes]);

  const [selectedSeason, setSelectedSeason] = useState<number | null>(null);

  useEffect(() => {
    if (panel === "episodes") {
      setSelectedSeason(null);
    }
  }, [panel, item.id]);

  const activeSeason = useMemo(() => {
    if (selectedSeason !== null && seasons.includes(selectedSeason)) return selectedSeason;
    if (episode?.season !== undefined && seasons.includes(episode.season)) return episode.season;
    return seasons.find((s) => s > 0) ?? seasons[0];
  }, [selectedSeason, seasons, episode?.season]);

  const seasonEpisodes = useMemo(
    () => episodes.filter((e) => e.season === activeSeason),
    [episodes, activeSeason],
  );

  // Focus & auto-scroll active episode (or first interactive button) when drawer opens
  useEffect(() => {
    if (!isDrawerOpen) return;
    const raf = window.requestAnimationFrame(() => {
      const drawer = drawerRef.current;
      if (!drawer) return;
      if (panel === "episodes") {
        const activeBtn = drawer.querySelector<HTMLButtonElement>('[data-active-episode="true"]');
        if (activeBtn) {
          activeBtn.scrollIntoView({ block: "center" });
          activeBtn.focus();
          return;
        }
      }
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
            data-player-drawer="true"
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
              <h3 className="text-lg font-semibold">Episodios</h3>
              <button
                type="button"
                onClick={() => setPanel(null)}
                aria-label="Cerrar episodios"
                className="rounded-full p-1.5 hover:bg-white/10 focus:outline-none focus:ring-2 focus:ring-white/25"
              >
                <X className="size-5" />
              </button>
            </div>
            {seasons.length > 0 && (
              <div className="no-scrollbar flex shrink-0 items-center gap-2 overflow-x-auto border-b border-line px-4 py-3">
                {seasons.map((s) => {
                  const isSelected = s === activeSeason;
                  return (
                    <button
                      key={s}
                      type="button"
                      aria-pressed={isSelected}
                      onClick={() => setSelectedSeason(s)}
                      className={cx(
                        "shrink-0 rounded-full px-3.5 py-1.5 text-[13px] font-medium transition focus:outline-none focus:ring-2 focus:ring-white/25",
                        isSelected
                          ? "bg-fg text-ink"
                          : "bg-white/[0.07] text-muted hover:bg-white/15 hover:text-fg",
                      )}
                    >
                      {s === 0 ? "Especiales" : `Temp. ${s}`}
                    </button>
                  );
                })}
              </div>
            )}
            <div className="flex-1 space-y-1 overflow-y-auto p-3">
              {seasonEpisodes.map((ep) => {
                const active = ep.season === episode?.season && ep.episode === episode?.episode;
                const watched = Boolean(watchedEpisodes[episodeKey(item.id, ep.season, ep.episode)]);
                return (
                  <button
                    key={ep.id}
                    type="button"
                    data-active-episode={active ? "true" : undefined}
                    onClick={() => onGoToEpisode(ep)}
                    className={cx(
                      "flex w-full gap-3 rounded-xl p-2.5 text-left transition hover:bg-white/[0.07] focus:outline-none focus:ring-2 focus:ring-white/25",
                      active && "bg-white/10 refract",
                    )}
                  >
                    <div className="relative aspect-video w-28 shrink-0 overflow-hidden rounded-lg bg-surface">
                      {ep.thumbnail && (
                        <SmartImage src={ep.thumbnail} alt="" className="size-full object-cover" />
                      )}
                      {watched && (
                        <>
                          <span className="absolute top-1.5 right-1.5 flex size-5 items-center justify-center rounded-full bg-fg text-ink shadow">
                            <Check className="size-3 stroke-[3]" />
                          </span>
                          <span className="absolute inset-x-0 bottom-0 h-[3px] bg-accent" />
                        </>
                      )}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2 text-xs font-semibold text-dim">
                        <span>
                          T{ep.season}:E{ep.episode}
                        </span>
                        {active && <span className="text-fg/70">Reproduciendo</span>}
                        {watched && !active && (
                          <span className="text-fg/45">Visto</span>
                        )}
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

      {/* Sources / External Servers Drawer */}
      <AnimatePresence>
        {panel === "servers" && (
          <motion.aside
            ref={drawerRef}
            data-player-drawer="true"
            role="dialog"
            aria-modal="true"
            aria-label={webEmbed ? "Servidores externos" : "Fuentes disponibles"}
            initial={{ x: "100%" }}
            animate={{ x: 0 }}
            exit={{ x: "100%" }}
            transition={{ duration: 0.38, ease: [0.22, 1, 0.36, 1] }}
            className="material-thick absolute inset-y-0 right-0 z-40 flex w-full max-w-lg flex-col border-l border-white/[0.08] shadow-[0_30px_90px_-20px_rgb(0_0_0/0.95)]"
          >
            {webEmbed ? (
              <WebEmbedServersBody webEmbed={webEmbed} onClose={() => setPanel(null)} />
            ) : (
              <>
                {/* Header */}
                <div className="flex items-center justify-between border-b border-line px-6 py-5">
                  <div className="flex items-center gap-3">
                    <span className="flex size-10 items-center justify-center rounded-2xl bg-white/[0.08] text-fg/70">
                      <Layers className="size-5" />
                    </span>
                    <div>
                      <div className="flex items-center gap-2">
                        <h3 className="text-lg font-semibold text-fg">Fuentes disponibles</h3>
                        <span className="rounded-full bg-white/[0.08] px-2 py-0.5 text-[10px] font-semibold tracking-wide text-fg/70 uppercase">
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
                    className="flex size-9 items-center justify-center rounded-full text-muted hover:bg-white/10 hover:text-fg focus:outline-none focus:ring-2 focus:ring-white/25"
                  >
                    <X className="size-5" />
                  </button>
                </div>

                <div className="flex-1 space-y-5 overflow-y-auto p-5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold tracking-wider text-dim uppercase">
                      Candidatos ordenados
                    </span>
                    {streams.playableCandidates.length > 1 && (
                      <button
                        type="button"
                        onClick={onNextSource}
                        className="inline-flex items-center gap-1.5 text-xs font-semibold text-fg/70 hover:underline focus:outline-none focus:ring-2 focus:ring-white/25"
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
                              "group/opt flex w-full items-center justify-between gap-3 rounded-2xl p-4 text-left transition focus:outline-none focus:ring-2 focus:ring-white/25",
                              !playable
                                ? "cursor-not-allowed border border-white/5 bg-white/[0.02] opacity-60"
                                : active
                                  ? "bg-white/12 text-fg ring-1 ring-white/25 refract"
                                  : "bg-white/[0.04] text-muted hover:bg-white/10 hover:text-fg",
                            )}
                          >
                            <div className="flex min-w-0 items-center gap-3.5">
                              <span
                                className={cx(
                                  "flex size-9 shrink-0 items-center justify-center rounded-xl text-xs font-semibold",
                                  active
                                    ? "bg-fg text-ink"
                                    : "bg-white/10 text-dim group-hover/opt:text-fg",
                                )}
                              >
                                #{idx + 1}
                              </span>
                              <div className="min-w-0">
                                <div className="flex flex-wrap items-center gap-2 text-sm font-semibold text-fg">
                                  <span className="truncate">{cand.label}</span>
                                  {active && (
                                    <span className="rounded-full bg-white/[0.08] px-2 py-0.5 text-[10px] font-semibold text-fg/70">
                                      Reproduciendo
                                    </span>
                                  )}
                                  {!active && failed && (
                                    <span className="rounded-full bg-red-500/20 px-2 py-0.5 text-[10px] font-semibold text-red-300">
                                      Falló
                                    </span>
                                  )}
                                  {!playable && (
                                    <span className="rounded-full bg-amber-500/20 px-2 py-0.5 text-[10px] font-semibold text-amber-300">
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
                            {active && <Check className="size-5 shrink-0 text-fg/70" />}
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
                      className="flex w-full items-center justify-center gap-2 rounded-2xl border border-white/15 bg-white/[0.06] px-4 py-3 text-xs font-semibold text-fg transition hover:bg-white/15 focus:outline-none focus:ring-2 focus:ring-white/25"
                    >
                      <Settings className="size-4 text-fg/70" />
                      <span>Gestionar Addons en Ajustes</span>
                    </button>

                    <div className="rounded-2xl border border-line bg-white/[0.02] p-4 text-xs text-muted">
                      <div className="mb-1.5 font-semibold text-fg">Atajos de control remoto y teclado:</div>
                      <div className="grid grid-cols-2 gap-2 text-[11px] text-dim">
                        <div>• <strong className="text-fg">S</strong>: Siguiente fuente</div>
                        <div>• <strong className="text-fg">A</strong>: Abrir fuentes</div>
                        <div>• <strong className="text-fg">E</strong>: Ver episodios</div>
                        <div>• <strong className="text-fg">F</strong>: Pantalla completa</div>
                      </div>
                    </div>
                  </div>
                </div>
              </>
            )}
          </motion.aside>
        )}
      </AnimatePresence>
    </>
  );
}

function WebEmbedServersBody({
  webEmbed,
  onClose,
}: {
  webEmbed: WebEmbedDrawerProps;
  onClose: () => void;
}) {
  const { providerId, compatMode, onSwitchProvider, onRotateProvider, onToggleCompatMode } = webEmbed;
  const providers = defaultProviderManager.getAll();

  return (
    <>
      <div className="flex items-center justify-between border-b border-white/[0.07] px-6 py-5">
        <div className="flex items-center gap-3">
          <span className="flex size-10 items-center justify-center rounded-2xl bg-white/[0.08] text-fg/75">
            <Languages className="size-5" />
          </span>
          <div>
            <h3 className="text-[17px] font-semibold tracking-[-0.015em] text-fg">
              Audio y servidores
            </h3>
            <p className="text-xs text-muted">
              Reproductores externos · {providers.length} opciones
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Cerrar panel"
          className="flex size-9 items-center justify-center rounded-full bg-white/[0.08] text-fg/70 transition hover:bg-white/[0.14] hover:text-fg"
        >
          <X className="size-4" />
        </button>
      </div>

      <div className="flex-1 space-y-6 overflow-y-auto p-5">
        {/* Compat mode toggle */}
        <button
          type="button"
          onClick={onToggleCompatMode}
          aria-pressed={compatMode}
          className={cx(
            "flex w-full items-center justify-between gap-3 rounded-2xl p-4 text-left transition",
            compatMode
              ? "bg-white/[0.12] shadow-[inset_0_0_0_1px_rgb(255_255_255/0.2)]"
              : "bg-white/[0.05] hover:bg-white/[0.08]",
          )}
        >
          <div className="flex items-center gap-3">
            <ShieldAlert className="size-5 shrink-0 text-fg/70" />
            <div>
              <div className="text-[13.5px] font-semibold text-fg">Modo compatible</div>
              <div className="text-xs text-muted">
                Actívalo si en tu navegador el video no arranca.
              </div>
            </div>
          </div>
          <span
            className={cx(
              "rounded-full px-2.5 py-1 text-[11px] font-semibold",
              compatMode ? "bg-fg text-ink" : "bg-white/[0.08] text-fg/65",
            )}
          >
            {compatMode ? "ON" : "OFF"}
          </span>
        </button>

        {/* Quick language presets */}
        <div>
          <span className="eyebrow mb-3 block px-1 text-fg/45">Acceso rápido por idioma</span>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            <button
              type="button"
              onClick={() => onSwitchProvider("playlatin")}
              className={cx(
                "flex items-center gap-3 rounded-2xl p-3.5 text-left transition active:scale-[0.98]",
                providerId === "playlatin"
                  ? "bg-fg text-ink"
                  : "bg-white/[0.05] text-fg hover:bg-white/[0.09]",
              )}
            >
              <span
                className={cx(
                  "flex size-9 shrink-0 items-center justify-center rounded-xl text-xs font-semibold",
                  providerId === "playlatin" ? "bg-ink/10 text-ink" : "bg-white/[0.08] text-fg/80",
                )}
              >
                ES
              </span>
              <div className="min-w-0">
                <div className="text-[13.5px] font-semibold">Español Latino</div>
                <div
                  className={cx(
                    "text-xs",
                    providerId === "playlatin" ? "text-ink/70" : "text-muted",
                  )}
                >
                  Doblaje latino y selector
                </div>
              </div>
            </button>

            <button
              type="button"
              onClick={() => onSwitchProvider("vidsrc_to")}
              className={cx(
                "flex items-center gap-3 rounded-2xl p-3.5 text-left transition active:scale-[0.98]",
                providerId === "vidsrc_to"
                  ? "bg-fg text-ink"
                  : "bg-white/[0.05] text-fg hover:bg-white/[0.09]",
              )}
            >
              <span
                className={cx(
                  "flex size-9 shrink-0 items-center justify-center rounded-xl",
                  providerId === "vidsrc_to" ? "bg-ink/10 text-ink" : "bg-white/[0.08] text-fg/80",
                )}
              >
                <Globe className="size-4" />
              </span>
              <div className="min-w-0">
                <div className="text-[13.5px] font-semibold">Ultra HD Multi-Audio</div>
                <div
                  className={cx(
                    "text-xs",
                    providerId === "vidsrc_to" ? "text-ink/70" : "text-muted",
                  )}
                >
                  Carga rápida y subtítulos
                </div>
              </div>
            </button>
          </div>
        </div>

        {/* Full server list */}
        <div>
          <div className="mb-3 flex items-center justify-between px-1">
            <span className="eyebrow text-fg/45">Servidores disponibles</span>
            <button
              type="button"
              onClick={onRotateProvider}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-fg/75 transition hover:text-fg"
            >
              <RefreshCw className="size-3.5" /> Rotar (Tecla S)
            </button>
          </div>

          <div className="space-y-2">
            {providers.map((p, idx) => {
              const active = p.id === providerId;
              const circuit = defaultProviderManager.getCircuitState(p.id);
              return (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => onSwitchProvider(p.id)}
                  className={cx(
                    "group/opt flex w-full items-center justify-between rounded-2xl p-3.5 text-left transition active:scale-[0.99]",
                    active
                      ? "bg-white/[0.12] text-fg shadow-[inset_0_0_0_1px_rgb(255_255_255/0.2)]"
                      : "bg-white/[0.04] text-muted hover:bg-white/[0.08] hover:text-fg",
                  )}
                >
                  <div className="flex items-center gap-3.5">
                    <span
                      className={cx(
                        "flex size-9 shrink-0 items-center justify-center rounded-xl text-xs font-semibold",
                        active ? "bg-fg text-ink" : "bg-white/[0.08] text-fg/70",
                      )}
                    >
                      {idx + 1}
                    </span>
                    <div>
                      <div className="flex flex-wrap items-center gap-2 text-[13.5px] font-semibold text-fg">
                        <span>{p.name}</span>
                        {active && (
                          <span className="rounded-full bg-white/[0.1] px-2 py-0.5 text-[10px] font-medium text-fg/85">
                            Activa
                          </span>
                        )}
                        {circuit === "OPEN" && (
                          <span className="rounded-full bg-amber-500/20 px-2 py-0.5 text-[10px] font-semibold text-amber-300">
                            Inestable
                          </span>
                        )}
                      </div>
                      <div className="text-xs text-muted">{p.audioHint}</div>
                    </div>
                  </div>
                  {active && <Check className="size-4 shrink-0 text-fg" />}
                </button>
              );
            })}
          </div>
        </div>

        {/* Keyboard shortcuts */}
        <div className="rounded-2xl bg-white/[0.03] p-4 text-xs text-muted shadow-[inset_0_0_0_1px_rgb(255_255_255/0.06)]">
          <div className="mb-1.5 font-semibold text-fg">Atajos de teclado</div>
          <div className="grid grid-cols-2 gap-2 text-[11px] text-dim">
            <div>• <strong className="text-fg">S</strong>: Rotar servidor</div>
            <div>• <strong className="text-fg">A</strong>: Abrir servidores</div>
            <div>• <strong className="text-fg">E</strong>: Ver episodios</div>
            <div>• <strong className="text-fg">F</strong>: Pantalla completa</div>
          </div>
        </div>
      </div>
    </>
  );
}
