import { AnimatePresence, motion } from "motion/react";
import { AlertTriangle } from "lucide-react";
import { Component, useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import type { PlayableStreamCandidate } from "../core/addons/types";
import { defaultProviderManager } from "../core/providers/provider.manager";
import { isNativeApp } from "../lib/api";
import { useBodyLock, useMeta } from "../lib/hooks";
import { useHybridStreams } from "../lib/native-stream";
import { navigate } from "../lib/router";
import { findNextEpisode, getRegularEpisodes, resolveSeriesResumePointer } from "../lib/series";
import { actions, getProfileData, useProfileData } from "../lib/store";
import type { Episode, EpisodePointer, MediaItem, PlayerMode } from "../lib/types";
import { ui, useUi } from "../lib/ui";
import type { Panel } from "./player/PlayerControls";
import { PlayerDrawers } from "./player/PlayerDrawers";
import { StreamEngine } from "./player/StreamEngine";
import { TrailerEngine } from "./player/TrailerEngine";
import { WebEmbedEngine } from "./player/WebEmbedEngine";

const WEB_PROVIDER_KEY = "zenova:web-provider";
const WEB_COMPAT_KEY = "zenova:web-compat";

class PlayerErrorBoundary extends Component<{ onClose: () => void; children: ReactNode }, { hasError: boolean }> {
  state = { hasError: false };
  static getDerivedStateFromError(): { hasError: boolean } {
    return { hasError: true };
  }
  render() {
    if (!this.state.hasError) return this.props.children;
    return (
      <div className="fixed inset-0 z-[90] flex flex-col items-center justify-center gap-4 bg-black p-6 text-center">
        <AlertTriangle className="size-10 text-fg/70" />
        <h2 className="text-lg font-semibold text-fg">Hubo un problema cargando el reproductor</h2>
        <p className="max-w-md text-sm text-muted">Puedes reintentar o cerrar para elegir otro título o fuente.</p>
        <div className="flex items-center gap-3">
          <button type="button" onClick={() => this.setState({ hasError: false })} className="rounded-full bg-fg px-5 py-2.5 text-[13px] font-medium text-ink transition hover:scale-105">
            Reintentar
          </button>
          <button type="button" onClick={this.props.onClose} className="rounded-full border border-white/20 bg-white/10 px-5 py-2.5 text-[13px] font-medium text-fg transition hover:bg-white/20">
            Cerrar
          </button>
        </div>
      </div>
    );
  }
}

export function Player() {
  const player = useUi((s) => s.player);
  useBodyLock(Boolean(player));
  return (
    <AnimatePresence>
      {player && (
        <PlayerErrorBoundary key={player.item.id} onClose={ui.closePlayer}>
          <PlayerView
            key={`${player.item.id}:${player.episode?.season ?? "auto"}:${player.episode?.episode ?? "auto"}:${player.mode}:${player.initialPanel ?? ""}`}
            item={player.item}
            initialEpisode={player.episode}
            initialMode={player.mode}
            initialPanel={player.initialPanel}
          />
        </PlayerErrorBoundary>
      )}
    </AnimatePresence>
  );
}

function PlayerView({
  item,
  initialEpisode,
  initialMode,
  initialPanel,
}: {
  item: MediaItem;
  initialEpisode?: EpisodePointer;
  initialMode: PlayerMode;
  initialPanel?: "servers" | "episodes";
}) {
  const { settings, watchedEpisodes } = useProfileData();
  const { details } = useMeta(item.type === "series" ? item : null);
  const episodes = useMemo(
    () =>
      [...(details?.episodes ?? [])].sort(
        (a, b) => a.season - b.season || a.episode - b.episode,
      ),
    [details],
  );
  const regularEpisodes = useMemo(() => getRegularEpisodes(episodes), [episodes]);
  const [mode, setMode] = useState<PlayerMode>(initialMode);
  const manualEpisodeSwitchRef = useRef(false);
  const [episode, setEpisode] = useState<EpisodePointer | undefined>(() => {
    if (initialEpisode) return initialEpisode;
    if (item.type !== "series") return undefined;
    const data = getProfileData();
    return resolveSeriesResumePointer(
      episodes,
      data.progress[item.id],
      data.watchedEpisodes,
      item.id,
    ).pointer;
  });

  useEffect(() => {
    if (initialEpisode || item.type !== "series" || manualEpisodeSwitchRef.current) return;
    if (episodes.length === 0) return;
    const data = getProfileData();
    const resolved = resolveSeriesResumePointer(
      episodes,
      data.progress[item.id],
      data.watchedEpisodes,
      item.id,
    ).pointer;
    setEpisode((curr) =>
      curr && curr.season === resolved.season && curr.episode === resolved.episode ? curr : resolved,
    );
  }, [episodes, initialEpisode, item.id, item.type]);

  const currentEp = episodes.find(
    (e) => e.season === episode?.season && e.episode === episode?.episode,
  );
  const nextEp = useMemo(
    () => (episode ? findNextEpisode(regularEpisodes, episode) : undefined),
    [regularEpisodes, episode],
  );

  const isNative = isNativeApp();
  const streams = useHybridStreams(item, episode, isNative && mode === "stream");
  const [selectedSourceId, setSelectedSourceId] = useState<string | null>(null);
  const [failedSourceIds, setFailedSourceIds] = useState<string[]>([]);

  // Web external embed provider state (ignored on native Android where Stremio/ExoPlayer runs)
  const [webProviderId, setWebProviderId] = useState<string>(() => {
    try {
      const saved = window.localStorage.getItem(WEB_PROVIDER_KEY);
      if (saved && defaultProviderManager.get(saved)) return saved;
    } catch {
      /* ignore */
    }
    return defaultProviderManager.getDefault().id;
  });
  const [webCompatMode, setWebCompatMode] = useState<boolean>(() => {
    try {
      return window.localStorage.getItem(WEB_COMPAT_KEY) === "1";
    } catch {
      return false;
    }
  });

  const handleSwitchWebProvider = useCallback((id: string) => {
    setWebProviderId(id);
    setPanel(null);
    try {
      window.localStorage.setItem(WEB_PROVIDER_KEY, id);
    } catch {
      /* ignore */
    }
    const p = defaultProviderManager.get(id);
    if (p) ui.toast(`Servidor: ${p.shortName}`);
  }, []);

  const handleRotateWebProvider = useCallback(() => {
    setWebProviderId((curr) => {
      const next = defaultProviderManager.getNextProviderId(curr);
      try {
        window.localStorage.setItem(WEB_PROVIDER_KEY, next);
      } catch {
        /* ignore */
      }
      const p = defaultProviderManager.get(next);
      if (p) ui.toast(`Servidor: ${p.shortName}`);
      return next;
    });
  }, []);

  const handleToggleWebCompat = useCallback(() => {
    setWebCompatMode((prev) => {
      const next = !prev;
      try {
        window.localStorage.setItem(WEB_COMPAT_KEY, next ? "1" : "0");
      } catch {
        /* ignore */
      }
      ui.toast(next ? "Modo compatible activado" : "Modo seguro activado");
      return next;
    });
  }, []);

  useEffect(() => {
    setSelectedSourceId(null);
    setFailedSourceIds([]);
  }, [item.id, episode?.season, episode?.episode]);

  const failedSet = useMemo(() => new Set(failedSourceIds), [failedSourceIds]);

  const activeSource = useMemo<PlayableStreamCandidate | null>(() => {
    const playable = streams.playableCandidates;
    if (selectedSourceId) {
      const match = playable.find((c) => c.id === selectedSourceId && !failedSet.has(c.id));
      if (match) return match;
    }
    if (settings.playbackPrefs.autoPick) {
      return playable.find((c) => !failedSet.has(c.id)) ?? null;
    }
    return null;
  }, [streams.playableCandidates, selectedSourceId, failedSet, settings.playbackPrefs.autoPick]);

  const root = useRef<HTMLDivElement>(null);
  const idle = useRef<number | undefined>(undefined);
  const [fullscreen, setFullscreen] = useState(false);
  const [panel, setPanel] = useState<Panel>(initialPanel ?? null);
  const [manualSourceMode, setManualSourceMode] = useState(initialPanel === "servers");
  const [launchNonce, setLaunchNonce] = useState(0);
  const [chrome, setChrome] = useState(true);

  const showChrome = useCallback(() => {
    setChrome(true);
    window.clearTimeout(idle.current);
    idle.current = window.setTimeout(() => setChrome(false), 3400);
  }, []);

  useEffect(() => {
    showChrome();
    const onFs = () => setFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener("fullscreenchange", onFs);
    return () => {
      window.clearTimeout(idle.current);
      document.removeEventListener("fullscreenchange", onFs);
    };
  }, [showChrome]);

  const toggleFullscreen = useCallback(() => {
    if (document.fullscreenElement) void document.exitFullscreen();
    else void root.current?.requestFullscreen?.();
  }, []);

  const close = useCallback(() => {
    if (document.fullscreenElement) void document.exitFullscreen();
    ui.closePlayer();
  }, []);

  const openSettings = useCallback(() => {
    close();
    navigate({ name: "settings" });
  }, [close]);

  const handleSelectSource = useCallback((sourceId: string) => {
    setFailedSourceIds((prev) => prev.filter((id) => id !== sourceId));
    setSelectedSourceId(sourceId);
    setManualSourceMode(false);
    setLaunchNonce((n) => n + 1);
    setPanel(null);
  }, []);

  const handleNextSource = useCallback(() => {
    const playable = streams.playableCandidates;
    if (playable.length === 0) return;

    const currentId = activeSource?.id ?? selectedSourceId;
    const startIdx = currentId ? playable.findIndex((c) => c.id === currentId) : -1;

    let next: PlayableStreamCandidate | undefined;
    for (let offset = 1; offset <= playable.length; offset++) {
      const candidate = playable[(startIdx + offset + playable.length) % playable.length];
      if (!failedSet.has(candidate.id)) {
        next = candidate;
        break;
      }
    }

    if (!next) {
      next = playable[(startIdx + 1 + playable.length) % playable.length];
      setFailedSourceIds((prev) => prev.filter((id) => id !== next!.id));
    }

    setSelectedSourceId(next.id);
    setManualSourceMode(false);
    setLaunchNonce((n) => n + 1);
    setPanel(null);
    ui.toast(`Fuente: ${next.addonName} · ${next.label}`, "accent");
  }, [streams.playableCandidates, activeSource?.id, selectedSourceId, failedSet]);

  const handleSourceError = useCallback(
    (sourceIdOrList: string | readonly string[]) => {
      const incoming = Array.isArray(sourceIdOrList) ? sourceIdOrList : [sourceIdOrList];
      const nextFailed = new Set(failedSourceIds);
      for (const id of incoming) {
        if (id) nextFailed.add(id);
      }
      setFailedSourceIds([...nextFailed]);

      const lastId = incoming[incoming.length - 1] ?? "";
      const playable = streams.playableCandidates;
      const startIdx = playable.findIndex((c) => c.id === lastId);
      let next: PlayableStreamCandidate | undefined;

      for (let offset = 1; offset <= playable.length; offset++) {
        const idx = ((startIdx >= 0 ? startIdx : -1) + offset + playable.length) % playable.length;
        const candidate = playable[idx];
        if (!nextFailed.has(candidate.id)) {
          next = candidate;
          break;
        }
      }

      if (next) {
        setSelectedSourceId(next.id);
        ui.toast(`Fuente falló — probando ${next.addonName}`, "accent");
      } else {
        setSelectedSourceId(null);
        ui.toast("La fuente falló y no quedan alternativas reproducibles");
      }
    },
    [failedSourceIds, streams.playableCandidates],
  );

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (
        e.target instanceof HTMLInputElement ||
        e.target instanceof HTMLTextAreaElement
      ) {
        return;
      }
      showChrome();
      const kc = (e as unknown as { keyCode: number }).keyCode;
      if (e.key === "Escape" || e.key === "BrowserBack" || e.key === "GoBack" || kc === 10009 || kc === 461) {
        if (panel) setPanel(null);
        else if (!document.fullscreenElement) close();
      } else if (e.key === "f" || e.key === "F") {
        toggleFullscreen();
      } else if ((e.key === "s" || e.key === "S") && mode === "stream") {
        if (!isNative) {
          handleRotateWebProvider();
        } else if (streams.playableCandidates.length > 1) {
          handleNextSource();
        }
      } else if ((e.key === "e" || e.key === "E") && episodes.length > 0) {
        setPanel((p) => (p === "episodes" ? null : "episodes"));
      } else if (e.key === "a" || e.key === "A" || e.key === "o" || e.key === "O") {
        setPanel((p) => (p === "servers" ? null : "servers"));
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [
    panel,
    close,
    toggleFullscreen,
    showChrome,
    episodes.length,
    mode,
    isNative,
    streams.playableCandidates.length,
    handleNextSource,
    handleRotateWebProvider,
  ]);

  useEffect(() => {
    const onBack = (e: Event) => {
      if (panel !== null) {
        e.preventDefault();
        setPanel(null);
      }
    };
    window.addEventListener("zenova:player-back", onBack);
    return () => window.removeEventListener("zenova:player-back", onBack);
  }, [panel]);

  const goToEpisode = useCallback(
    (ep: Episode | EpisodePointer, opts?: { markCurrentWatched?: boolean }) => {
      manualEpisodeSwitchRef.current = true;
      const next = { season: ep.season, episode: ep.episode };
      if (opts?.markCurrentWatched && episode) {
        actions.advanceSeriesProgress(item, episode, next);
      } else {
        const estDuration = (item.runtimeMinutes ?? (item.type === "series" ? 45 : 120)) * 60;
        actions.saveProgress(item, 0, estDuration, next);
      }
      setEpisode(next);
      setManualSourceMode(false);
      setPanel(null);
    },
    [episode, item],
  );

  const shared = {
    item,
    episode,
    currentEp,
    nextEp,
    episodesCount: episodes.length,
    chrome,
    panel,
    setPanel,
    fullscreen,
    toggleFullscreen,
    onClose: close,
    showChrome,
  };

  return (
    <motion.div
      ref={root}
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.4 }}
      onMouseMove={showChrome}
      className="fixed inset-0 z-[90] bg-black select-none"
    >
      {mode === "stream" ? (
        isNative ? (
          <StreamEngine
            item={item}
            episode={episode}
            currentEp={currentEp}
            nextEp={nextEp}
            episodesCount={episodes.length}
            streams={streams}
            activeSource={activeSource}
            failedSourceIds={failedSourceIds}
            panel={panel}
            manualSourceMode={manualSourceMode}
            launchNonce={launchNonce}
            onSelectSource={handleSelectSource}
            onNextSource={handleNextSource}
            onSourceError={handleSourceError}
            onOpenSettings={openSettings}
            onSwitchMode={() => {
              setPanel(null);
              setMode("trailer");
            }}
            onNextEpisode={
              nextEp ? () => goToEpisode(nextEp, { markCurrentWatched: true }) : undefined
            }
            onClose={close}
            setPanel={setPanel}
          />
        ) : (
          <WebEmbedEngine
            {...shared}
            providerId={webProviderId}
            compatMode={webCompatMode}
            onToggleCompatMode={handleToggleWebCompat}
            onRotateProvider={handleRotateWebProvider}
            onSwitchMode={() => {
              setPanel(null);
              setMode("trailer");
            }}
            onNextEpisode={
              nextEp ? () => goToEpisode(nextEp, { markCurrentWatched: true }) : undefined
            }
          />
        )
      ) : (
        <TrailerEngine
          {...shared}
          onSwitchMode={() => {
            setPanel(null);
            setMode("stream");
          }}
          onGoToEpisode={goToEpisode}
        />
      )}
      <PlayerDrawers
        panel={panel}
        setPanel={setPanel}
        item={item}
        episodes={episodes}
        episode={episode}
        watchedEpisodes={watchedEpisodes}
        streams={streams}
        activeSourceId={activeSource?.id ?? null}
        failedSourceIds={failedSourceIds}
        onGoToEpisode={goToEpisode}
        onSelectSource={handleSelectSource}
        onNextSource={handleNextSource}
        onOpenSettings={openSettings}
        webEmbed={
          !isNative
            ? {
                providerId: webProviderId,
                compatMode: webCompatMode,
                onSwitchProvider: handleSwitchWebProvider,
                onRotateProvider: handleRotateWebProvider,
                onToggleCompatMode: handleToggleWebCompat,
              }
            : undefined
        }
      />
    </motion.div>
  );
}
