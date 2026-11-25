import { AnimatePresence, motion } from "motion/react";
import { AlertTriangle } from "lucide-react";
import { Component, useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import type { PlayableStreamCandidate } from "../core/addons/types";
import { useBodyLock, useMeta } from "../lib/hooks";
import { useHybridStreams } from "../lib/native-stream";
import { navigate } from "../lib/router";
import { actions, getProfileData, useProfileData } from "../lib/store";
import type { Episode, EpisodePointer, MediaItem, PlayerMode } from "../lib/types";
import { ui, useUi } from "../lib/ui";
import type { Panel } from "./player/PlayerControls";
import { PlayerDrawers } from "./player/PlayerDrawers";
import { StreamEngine } from "./player/StreamEngine";
import { TrailerEngine } from "./player/TrailerEngine";

class PlayerErrorBoundary extends Component<{ onClose: () => void; children: ReactNode }, { hasError: boolean }> {
  state = { hasError: false };
  static getDerivedStateFromError(): { hasError: boolean } {
    return { hasError: true };
  }
  render() {
    if (!this.state.hasError) return this.props.children;
    return (
      <div className="fixed inset-0 z-[90] flex flex-col items-center justify-center gap-4 bg-black p-6 text-center">
        <AlertTriangle className="size-10 text-accent" />
        <h2 className="text-lg font-bold text-fg">Hubo un problema cargando el reproductor</h2>
        <p className="max-w-md text-sm text-muted">Puedes reintentar o cerrar para elegir otro título o fuente.</p>
        <div className="flex items-center gap-3">
          <button type="button" onClick={() => this.setState({ hasError: false })} className="rounded-full bg-fg px-5 py-2.5 text-xs font-bold text-ink transition hover:scale-105">
            Reintentar
          </button>
          <button type="button" onClick={this.props.onClose} className="rounded-full border border-white/20 bg-white/10 px-5 py-2.5 text-xs font-bold text-fg transition hover:bg-white/20">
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
          <PlayerView item={player.item} initialEpisode={player.episode} initialMode={player.mode} />
        </PlayerErrorBoundary>
      )}
    </AnimatePresence>
  );
}

function PlayerView({
  item,
  initialEpisode,
  initialMode,
}: {
  item: MediaItem;
  initialEpisode?: EpisodePointer;
  initialMode: PlayerMode;
}) {
  const { settings, watchedEpisodes } = useProfileData();
  const { details } = useMeta(item.type === "series" ? item : null);
  const episodes = useMemo(() => (details?.episodes ?? []).filter((e) => e.season > 0), [details]);
  const [mode, setMode] = useState<PlayerMode>(initialMode);
  const [episode, setEpisode] = useState<EpisodePointer | undefined>(() => {
    if (initialEpisode) return initialEpisode;
    if (item.type !== "series") return undefined;
    const prev = getProfileData().progress[item.id];
    return prev?.season && prev.episode ? { season: prev.season, episode: prev.episode } : { season: 1, episode: 1 };
  });

  const currentEp = episodes.find((e) => e.season === episode?.season && e.episode === episode?.episode);
  const nextEp = useMemo(() => {
    if (!episode) return undefined;
    const i = episodes.findIndex((e) => e.season === episode.season && e.episode === episode.episode);
    return i >= 0 ? episodes[i + 1] : undefined;
  }, [episodes, episode]);

  const streams = useHybridStreams(item, episode, mode === "stream");
  const [selectedSourceId, setSelectedSourceId] = useState<string | null>(null);
  const [failedSourceIds, setFailedSourceIds] = useState<string[]>([]);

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
  const [panel, setPanel] = useState<Panel>(null);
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
    setPanel(null);
    ui.toast(`Fuente: ${next.addonName} · ${next.label}`, "accent");
  }, [streams.playableCandidates, activeSource?.id, selectedSourceId, failedSet]);

  const handleSourceError = useCallback(
    (sourceId: string) => {
      const nextFailed = new Set(failedSourceIds);
      nextFailed.add(sourceId);
      setFailedSourceIds((prev) => (prev.includes(sourceId) ? prev : [...prev, sourceId]));

      const playable = streams.playableCandidates;
      const startIdx = playable.findIndex((c) => c.id === sourceId);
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
      } else if (
        (e.key === "s" || e.key === "S") &&
        mode === "stream" &&
        streams.playableCandidates.length > 1
      ) {
        handleNextSource();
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
    streams.playableCandidates.length,
    handleNextSource,
  ]);

  const goToEpisode = useCallback(
    (ep: Episode | EpisodePointer) => {
      if (episode) actions.setEpisodeWatched(item.id, episode.season, episode.episode, true);
      const next = { season: ep.season, episode: ep.episode };
      setEpisode(next);
      setPanel(null);
      const estDuration = (item.runtimeMinutes ?? (item.type === "series" ? 45 : 120)) * 60;
      actions.saveProgress(item, 0, estDuration, next);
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
        <StreamEngine
          item={item}
          episode={episode}
          currentEp={currentEp}
          nextEp={nextEp}
          episodesCount={episodes.length}
          streams={streams}
          activeSource={activeSource}
          failedSourceIds={failedSourceIds}
          onSelectSource={handleSelectSource}
          onNextSource={handleNextSource}
          onSourceError={handleSourceError}
          onOpenSettings={openSettings}
          onSwitchMode={() => {
            setPanel(null);
            setMode("trailer");
          }}
          onNextEpisode={nextEp ? () => goToEpisode(nextEp) : undefined}
          onClose={close}
          setPanel={setPanel}
        />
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
      />
    </motion.div>
  );
}
