import { AnimatePresence, motion } from "motion/react";
import {
  AlertTriangle,
  ArrowLeft,
  Clapperboard,
  Film,
  Languages,
  ListVideo,
  Maximize,
  Minimize,
  RefreshCw,
  ShieldCheck,
  SkipForward,
  X,
} from "lucide-react";
import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type Dispatch,
  type SetStateAction,
} from "react";
import type { PlaybackResolution } from "../../core/providers/provider.interface";
import { defaultProviderManager } from "../../core/providers/provider.manager";
import { cx } from "../../lib/format";
import { actions, getProfileData } from "../../lib/store";
import type { Episode, EpisodePointer, MediaItem } from "../../lib/types";
import { ui } from "../../lib/ui";
import { recordPlayLatinVerdict, useWebPlaybackProbe } from "../../lib/web-probe";
import { SmartImage } from "../SmartImage";
import type { Panel } from "./PlayerControls";

export interface WebEmbedEngineProps {
  item: MediaItem;
  episode?: EpisodePointer;
  currentEp?: Episode;
  nextEp?: Episode;
  episodesCount: number;
  chrome: boolean;
  panel: Panel;
  setPanel: Dispatch<SetStateAction<Panel>>;
  fullscreen: boolean;
  toggleFullscreen: () => void;
  providerId: string;
  compatMode: boolean;
  onToggleCompatMode: () => void;
  onRotateProvider: () => void;
  onSwitchMode: () => void;
  onNextEpisode?: () => void;
  onClose: () => void;
  showChrome: () => void;
}

export function WebEmbedEngine({
  item,
  episode,
  currentEp,
  nextEp,
  episodesCount,
  chrome,
  panel,
  setPanel,
  fullscreen,
  toggleFullscreen,
  providerId,
  compatMode,
  onToggleCompatMode,
  onRotateProvider,
  onSwitchMode,
  onNextEpisode,
  onClose,
  showChrome,
}: WebEmbedEngineProps) {
  const episodeProgressKey = `${item.id}:${episode?.season ?? ""}:${episode?.episode ?? ""}`;
  const { probe, loading: probeLoading } = useWebPlaybackProbe(item, episode, true);
  const [skippedForTitle, setSkippedForTitle] = useState<string[]>([]);
  const [probeGateOpen, setProbeGateOpen] = useState<boolean>(
    () => providerId !== "playlatin" || probe.playlatinClean !== null,
  );
  const playlatinConfirmedRef = useRef(false);
  const unlimplayGuardTimerRef = useRef<number | undefined>(undefined);
  const prevProviderPropRef = useRef(providerId);

  useEffect(() => {
    setSkippedForTitle([]);
    playlatinConfirmedRef.current = false;
  }, [episodeProgressKey]);

  // If the user explicitly re-picks a skipped provider in the drawer, honor their manual choice
  useEffect(() => {
    if (prevProviderPropRef.current !== providerId) {
      prevProviderPropRef.current = providerId;
      setSkippedForTitle((prev) => prev.filter((id) => id !== providerId));
    }
  }, [providerId]);

  // Short 620ms preflight gate ONLY on cold opens when PlayLatin's clean-source status isn't cached yet
  useEffect(() => {
    if (providerId !== "playlatin" || probe.playlatinClean !== null || !probeLoading) {
      setProbeGateOpen(true);
      return;
    }
    setProbeGateOpen(false);
    const timer = window.setTimeout(() => setProbeGateOpen(true), 620);
    return () => window.clearTimeout(timer);
  }, [providerId, probe.playlatinClean, probeLoading, episodeProgressKey]);

  const excludedProviders = useMemo(() => {
    const set = new Set(skippedForTitle);
    if (probe.playlatinClean === false) {
      set.add("playlatin");
    }
    return set;
  }, [skippedForTitle, probe.playlatinClean]);

  const resolution = useMemo<PlaybackResolution | null>(() => {
    try {
      return defaultProviderManager.resolvePlayback(
        providerId,
        {
          imdbId: item.id,
          type: item.type,
          season: episode?.season,
          episode: episode?.episode,
        },
        excludedProviders,
      );
    } catch {
      return null;
    }
  }, [providerId, item.id, item.type, episode?.season, episode?.episode, excludedProviders]);

  // Keep sandbox always active on PlayLatin (removing sandbox triggers HTTP 404 / popup leaks)
  const effectiveCompatMode =
    Boolean(resolution?.requiresCompatMode) ||
    (compatMode && resolution?.providerId !== "playlatin");

  const iframeRef = useRef<HTMLIFrameElement>(null);
  const mountTimeRef = useRef<number>(Date.now());
  const watchdogTimer = useRef<number | undefined>(undefined);
  const savedIframeKeyRef = useRef<string>("");
  const autoTriedCountRef = useRef(0);

  const [iframeLoaded, setIframeLoaded] = useState(false);
  const [slowWarning, setSlowWarning] = useState(false);

  useEffect(() => {
    autoTriedCountRef.current = 0;
  }, [item.id, episode?.season, episode?.episode]);

  // Listen for PlayLatin custom-player postMessage telemetry (strict origin validation)
  useEffect(() => {
    if (resolution?.providerId !== "playlatin") return;

    const onMessage = (event: MessageEvent) => {
      if (event.origin !== "https://playlatinsrc.co") return;
      const data = event.data as { type?: unknown } | null;
      if (!data || typeof data.type !== "string") return;

      if (data.type === "meinecloud:sourceused") {
        playlatinConfirmedRef.current = true;
        window.clearTimeout(unlimplayGuardTimerRef.current);
        recordPlayLatinVerdict(item, episode, true);
        setIframeLoaded(true);
        setSlowWarning(false);
      } else if (data.type === "meinecloud:error") {
        window.clearTimeout(unlimplayGuardTimerRef.current);
        recordPlayLatinVerdict(item, episode, false);
        setSkippedForTitle((prev) => (prev.includes("playlatin") ? prev : [...prev, "playlatin"]));
        ui.toast("Cambiando a servidor limpio sin anuncios");
      }
    };

    window.addEventListener("message", onMessage);
    return () => {
      window.removeEventListener("message", onMessage);
      window.clearTimeout(unlimplayGuardTimerRef.current);
    };
  }, [resolution?.providerId, item, episode]);

  const handleRotate = () => {
    const activeId = resolution?.providerId ?? providerId;
    const elapsed = Date.now() - mountTimeRef.current;
    if (resolution && (!iframeLoaded || slowWarning || elapsed < 25_000)) {
      defaultProviderManager.reportFailure(resolution.providerId);
    }
    setSkippedForTitle((prev) => (prev.includes(activeId) ? prev : [...prev, activeId]));
    onRotateProvider();
  };

  useEffect(() => {
    setIframeLoaded(false);
    setSlowWarning(false);
    playlatinConfirmedRef.current = false;
    mountTimeRef.current = Date.now();
    window.clearTimeout(watchdogTimer.current);
    window.clearTimeout(unlimplayGuardTimerRef.current);

    if (!resolution || !probeGateOpen) return;

    const fastRevealTimer = window.setTimeout(() => {
      setIframeLoaded(true);
    }, 1050);

    watchdogTimer.current = window.setTimeout(() => {
      setSlowWarning(true);
    }, 5200);

    const healthyTimer = window.setTimeout(() => {
      defaultProviderManager.reportSuccess(resolution.providerId);
    }, 25_000);

    return () => {
      window.clearTimeout(fastRevealTimer);
      window.clearTimeout(watchdogTimer.current);
      watchdogTimer.current = undefined;
      window.clearTimeout(unlimplayGuardTimerRef.current);
      window.clearTimeout(healthyTimer);
    };
  }, [resolution?.embedUrl, effectiveCompatMode, resolution, probeGateOpen]);

  useEffect(() => {
    if (!resolution) return;
    if (savedIframeKeyRef.current === episodeProgressKey) return;
    savedIframeKeyRef.current = episodeProgressKey;

    const estDuration = (item.runtimeMinutes ?? (item.type === "series" ? 45 : 120)) * 60;
    const prev = getProfileData().progress[item.id];
    const sameEp =
      !episode || (prev?.season === episode.season && prev?.episode === episode.episode);
    const existingPos =
      prev && !prev.completed && sameEp && prev.position > 30 ? prev.position : 90;

    actions.saveProgress(item, existingPos, estDuration, episode);
  }, [resolution, episodeProgressKey, item, episode]);

  // Active Shield: intercept rogue popups & block window.open ad traps
  useEffect(() => {
    const originalOpen = window.open;
    try {
      window.open = () => null;
    } catch {
      /* ignore */
    }
    return () => {
      try {
        window.open = originalOpen;
      } catch {
        /* ignore */
      }
    };
  }, []);

  const visibleChrome = chrome || panel !== null || !iframeLoaded || slowWarning || !resolution;
  const activeStrategy = resolution ? defaultProviderManager.get(resolution.providerId) : undefined;

  if (!resolution) {
    return (
      <div className="flex size-full flex-col items-center justify-center gap-4 bg-black p-6 text-center">
        <AlertTriangle className="size-10 text-fg/70" />
        <h2 className="text-lg font-semibold tracking-[-0.015em] text-fg">
          No hay fuente de video válida para {item.title}
        </h2>
        <p className="max-w-md text-sm text-muted">
          Este título no tiene un identificador de reproducción válido en este momento.
        </p>
        <div className="flex flex-wrap items-center justify-center gap-3">
          {item.trailers.length > 0 && (
            <button
              type="button"
              onClick={onSwitchMode}
              className="rounded-full bg-fg px-5 py-2.5 text-[13px] font-semibold text-ink transition hover:bg-white active:scale-[0.97]"
            >
              Ver tráiler
            </button>
          )}
          <button
            type="button"
            onClick={onClose}
            className="material rounded-full px-5 py-2.5 text-[13px] font-medium text-fg transition hover:bg-white/[0.14] active:scale-[0.97]"
          >
            Cerrar
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="relative size-full overflow-hidden bg-black">
      {/* Top hover/touch sensor so cursor or tap over cross-origin iframe always reveals chrome */}
      <div
        onMouseEnter={showChrome}
        onMouseMove={showChrome}
        onTouchStart={showChrome}
        onClick={showChrome}
        className="fixed inset-x-0 top-0 z-30 h-14 bg-transparent"
      />

      {/* External embed iframe with strict sandbox or compat mode */}
      {probeGateOpen && (
        <iframe
          ref={iframeRef}
          key={`${resolution.embedUrl}:${effectiveCompatMode ? "compat" : "safe"}`}
          src={resolution.embedUrl}
          title={`Reproductor Zenova — ${item.title}`}
          sandbox={effectiveCompatMode ? undefined : resolution.sandboxFlags}
          allow={resolution.allowAttributes}
          referrerPolicy="origin-when-cross-origin"
          allowFullScreen
          onLoad={() => {
            window.clearTimeout(watchdogTimer.current);
            watchdogTimer.current = undefined;
            setIframeLoaded(true);
            setSlowWarning(false);
            if (
              resolution.providerId === "playlatin" &&
              probe.playlatinClean !== true &&
              !playlatinConfirmedRef.current
            ) {
              window.clearTimeout(unlimplayGuardTimerRef.current);
              unlimplayGuardTimerRef.current = window.setTimeout(() => {
                if (!playlatinConfirmedRef.current) {
                  recordPlayLatinVerdict(item, episode, false);
                  setSkippedForTitle((prev) =>
                    prev.includes("playlatin") ? prev : [...prev, "playlatin"],
                  );
                  ui.toast("Fuente con anuncios omitida · Cambiando a servidor limpio");
                }
              }, 2600);
            }
          }}
          onError={() => {
            window.clearTimeout(watchdogTimer.current);
            watchdogTimer.current = undefined;
            defaultProviderManager.reportFailure(resolution.providerId);
            const maxAutoTries = Math.max(0, defaultProviderManager.getAll().length - 1);
            if (autoTriedCountRef.current < maxAutoTries) {
              autoTriedCountRef.current += 1;
              setSkippedForTitle((prev) =>
                prev.includes(resolution.providerId) ? prev : [...prev, resolution.providerId],
              );
              return;
            }
            setIframeLoaded(true);
            setSlowWarning(true);
          }}
          className="absolute inset-0 size-full border-0 bg-black"
        />
      )}

      {/* Backdrop while connecting to server */}
      <AnimatePresence>
        {!iframeLoaded && (
          <motion.div
            initial={{ opacity: 1 }}
            exit={{ opacity: 0, transition: { duration: 0.5 } }}
            className="pointer-events-none absolute inset-0 z-10"
          >
            <SmartImage
              src={item.background}
              fallbackSrc={item.poster || item.posterFallback}
              alt=""
              loading="eager"
              className="absolute inset-0 size-full object-cover opacity-40"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-black via-black/65 to-black/45" />
            <div className="relative flex size-full flex-col items-center justify-center gap-4 px-4 text-center">
              <div className="size-11 animate-spin rounded-full border-2 border-white/15 border-t-fg" />
              <div className="space-y-1">
                <p className="text-[15px] font-semibold tracking-[-0.01em] text-fg">
                  Conectando con {activeStrategy?.shortName ?? "servidor"}…
                </p>
                <p className="text-xs text-muted">{resolution.audioHint}</p>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Slow connection / failover pill */}
      <AnimatePresence>
        {slowWarning && (
          <motion.div
            initial={{ opacity: 0, y: 14 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 10 }}
            transition={{ duration: 0.25, ease: [0.22, 1, 0.36, 1] }}
            className="material-thick fixed inset-x-4 bottom-6 z-30 mx-auto flex max-w-xl flex-wrap items-center justify-between gap-3 rounded-[22px] px-4 py-3 shadow-[0_24px_60px_-18px_rgb(0_0_0/0.95)]"
          >
            <div className="min-w-0 flex-1">
              <p className="text-[13px] font-semibold text-fg">¿Tarda en iniciar o no carga?</p>
              <p className="text-xs text-muted">
                Cambia a otra opción o activa el modo compatible.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handleRotate}
                className="inline-flex h-8 items-center gap-1.5 rounded-full bg-fg px-3.5 text-xs font-semibold text-ink transition hover:bg-white active:scale-[0.97]"
              >
                <RefreshCw className="size-3.5" />
                Otra opción
              </button>
              {!effectiveCompatMode && (
                <button
                  type="button"
                  onClick={onToggleCompatMode}
                  className="inline-flex h-8 items-center rounded-full bg-white/[0.1] px-3 text-xs font-medium text-fg transition hover:bg-white/[0.18]"
                >
                  Compatibilidad
                </button>
              )}
              <button
                type="button"
                onClick={() => setSlowWarning(false)}
                aria-label="Ocultar aviso"
                className="flex size-8 items-center justify-center rounded-full bg-white/[0.08] text-fg/70 transition hover:bg-white/[0.14] hover:text-fg"
              >
                <X className="size-3.5" />
              </button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Top HUD bar */}
      <motion.div
        animate={{ opacity: visibleChrome ? 1 : 0, y: visibleChrome ? 0 : -10 }}
        transition={{ duration: 0.25, ease: [0.22, 1, 0.36, 1] }}
        className={cx(
          "fixed inset-x-0 top-0 z-30 flex flex-wrap items-center justify-between gap-3 bg-gradient-to-b from-black/90 via-black/55 to-transparent px-4 pt-[max(1rem,var(--safe-top))] pb-8 sm:px-8",
          !visibleChrome && "pointer-events-none",
        )}
      >
        {/* Left: Back + Title + Active Provider Badge */}
        <div className="flex min-w-0 items-center gap-3.5">
          <button
            type="button"
            onClick={onClose}
            aria-label="Volver"
            className="material flex size-10 shrink-0 items-center justify-center rounded-full text-fg transition hover:bg-white/[0.16] active:scale-95 sm:size-11"
          >
            <ArrowLeft className="size-5" />
          </button>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="truncate text-[15px] font-semibold tracking-[-0.015em] text-fg sm:text-lg">
                {item.title}
              </h2>
              <span className="material inline-flex shrink-0 items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[11px] font-medium text-fg/80">
                <ShieldCheck className="size-3 text-fg/65" />
                {activeStrategy?.shortName ?? "Servidor"} · {resolution.audioHint}
                {effectiveCompatMode ? " · Compat" : ""}
              </span>
            </div>
            {episode && (
              <p className="truncate text-xs text-fg/60 sm:text-[13px]">
                T{episode.season}:E{episode.episode}
                {currentEp ? ` · ${currentEp.title}` : ""}
              </p>
            )}
          </div>
        </div>

        {/* Right: Mode Toggle + Server Selector + Next Episode + Episodes + Fullscreen */}
        <div className="flex flex-wrap items-center gap-2">
          {item.trailers.length > 0 && (
            <div className="material flex items-center rounded-full p-1">
              <button
                type="button"
                aria-pressed={true}
                className="flex items-center gap-1.5 rounded-full bg-fg px-3 py-1.5 text-xs font-semibold text-ink"
              >
                <Clapperboard className="size-3.5" />
                <span>{item.type === "series" ? "Episodio" : "Película"}</span>
              </button>
              <button
                type="button"
                onClick={onSwitchMode}
                className="flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-medium text-fg/65 transition hover:text-fg"
              >
                <Film className="size-3.5" />
                <span>Tráiler</span>
              </button>
            </div>
          )}

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setPanel((p) => (p === "servers" ? null : "servers"))}
              aria-expanded={panel === "servers"}
              className={cx(
                "flex h-10 items-center gap-2 rounded-full px-4 text-[13px] font-medium transition active:scale-[0.97]",
                panel === "servers"
                  ? "bg-fg text-ink"
                  : "material text-fg hover:bg-white/[0.16]",
              )}
            >
              <Languages className="size-4" />
              <span>{activeStrategy?.shortName ?? "Servidores"}</span>
            </button>

            <button
              type="button"
              onClick={handleRotate}
              title="Rotar servidor si no reproduce (Tecla S)"
              aria-label="Rotar servidor si no reproduce (Tecla S)"
              className="material flex size-10 items-center justify-center rounded-full text-fg transition hover:bg-white/[0.16] active:scale-95"
            >
              <RefreshCw className="size-4" />
            </button>
          </div>

          {onNextEpisode && nextEp && (
            <button
              type="button"
              onClick={onNextEpisode}
              title={`Siguiente: T${nextEp.season}:E${nextEp.episode}`}
              className="material flex h-10 items-center gap-2 rounded-full px-3.5 text-[13px] font-medium text-fg transition hover:bg-white/[0.16] active:scale-[0.97]"
            >
              <SkipForward className="size-4 fill-current" />
              <span className="hidden md:inline">Sig. episodio</span>
            </button>
          )}

          {episodesCount > 0 && (
            <button
              type="button"
              onClick={() => setPanel((p) => (p === "episodes" ? null : "episodes"))}
              aria-label="Lista de episodios"
              title="Episodios"
              className={cx(
                "flex h-10 items-center gap-2 rounded-full px-3.5 text-[13px] font-medium transition active:scale-[0.97]",
                panel === "episodes"
                  ? "bg-fg text-ink"
                  : "material text-fg hover:bg-white/[0.16]",
              )}
            >
              <ListVideo className="size-4" />
              <span className="hidden sm:inline">Episodios</span>
            </button>
          )}

          <button
            type="button"
            onClick={toggleFullscreen}
            aria-label="Pantalla completa (f)"
            title="Pantalla completa (f)"
            className="material flex size-10 items-center justify-center rounded-full text-fg transition hover:bg-white/[0.16] active:scale-95"
          >
            {fullscreen ? <Minimize className="size-4" /> : <Maximize className="size-4" />}
          </button>
        </div>
      </motion.div>
    </div>
  );
}
