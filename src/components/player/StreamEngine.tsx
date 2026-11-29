import {
  AlertTriangle,
  ArrowLeft,
  Film,
  Layers,
  ListVideo,
  Play,
  Puzzle,
  RefreshCw,
  Server,
  Settings,
  Sparkles,
} from "lucide-react";
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  type Dispatch,
  type SetStateAction,
} from "react";
import type { PlayableStreamCandidate } from "../../core/addons/types";
import {
  canUseAndroidExoPlayer,
  playInAndroidExoPlayer,
  type AndroidPlaybackResult,
} from "../../lib/android-player";
import { cx } from "../../lib/format";
import type { HybridStreamsState } from "../../lib/native-stream";
import { actions, appStore, getProfileData } from "../../lib/store";
import { resolveProfileAtmosphere } from "../../lib/universes";
import type { Episode, EpisodePointer, MediaItem } from "../../lib/types";
import { NativePlayer } from "../NativePlayer";
import { SmartImage } from "../SmartImage";
import type { Panel } from "./PlayerControls";

type CandidateWithHeaders = PlayableStreamCandidate & {
  readonly requestHeaders?: Readonly<Record<string, string>>;
};

let inFlightAndroidLaunch: {
  key: string;
  promise: Promise<AndroidPlaybackResult>;
} | null = null;

export interface StreamEngineProps {
  item: MediaItem;
  episode?: EpisodePointer;
  currentEp?: Episode;
  nextEp?: Episode;
  episodesCount: number;
  streams: HybridStreamsState;
  activeSource: PlayableStreamCandidate | null;
  failedSourceIds: string[];
  onSelectSource: (sourceId: string) => void;
  onNextSource: () => void;
  onSourceError: (sourceId: string) => void;
  onOpenSettings: () => void;
  onSwitchMode: () => void;
  onNextEpisode?: () => void;
  onClose: () => void;
  setPanel: Dispatch<SetStateAction<Panel>>;
}

export function StreamEngine({
  item,
  episode,
  currentEp,
  episodesCount,
  streams,
  activeSource,
  failedSourceIds,
  onSelectSource,
  onNextSource,
  onSourceError,
  onOpenSettings,
  onSwitchMode,
  onNextEpisode,
  onClose,
  setPanel,
}: StreamEngineProps) {
  const failedSet = useMemo(() => new Set(failedSourceIds), [failedSourceIds]);

  const nativeInitialTime = useMemo(() => {
    const prev = getProfileData().progress[item.id];
    if (!prev || prev.completed) return undefined;
    const sameEp =
      !episode || (prev.season === episode.season && prev.episode === episode.episode);
    return sameEp && prev.position > 10 ? prev.position : undefined;
  }, [item.id, episode?.season, episode?.episode]);

  const episodeText = episode
    ? `T${episode.season}:E${episode.episode}${currentEp ? ` · ${currentEp.title}` : ""}`
    : undefined;

  const isAndroidNative = canUseAndroidExoPlayer();

  const mountedRef = useRef(true);
  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const latestRef = useRef({
    item,
    episode,
    onSourceError,
    onNextEpisode,
    onClose,
    setPanel,
  });
  latestRef.current = { item, episode, onSourceError, onNextEpisode, onClose, setPanel };

  const handleExoResult = useCallback((sourceId: string, res: AndroidPlaybackResult) => {
    const latest = latestRef.current;
    if (res.duration > 0 && res.currentTime > 0) {
      actions.saveProgress(latest.item, res.currentTime, res.duration, latest.episode);
    }
    if (res.hadError) {
      latest.onSourceError(sourceId);
    } else if (res.switchSource) {
      latest.setPanel("servers");
    } else if (res.completed && latest.onNextEpisode) {
      latest.onNextEpisode();
    } else {
      latest.onClose();
    }
  }, []);

  const startExoPlayerPromise = useCallback(
    (source: PlayableStreamCandidate, force = false): Promise<AndroidPlaybackResult> | null => {
      if (!source.streamUrl) return null;
      const launchKey = `${item.id}:${episode?.season ?? ""}:${episode?.episode ?? ""}:${source.id}`;

      if (!force && inFlightAndroidLaunch?.key === launchKey) {
        return inFlightAndroidLaunch.promise;
      }

      const rawHeaders = (source as CandidateWithHeaders).requestHeaders;
      const headers = rawHeaders ? { ...rawHeaders } : undefined;
      const { settings } = getProfileData();
      const state = appStore.get();
      const activeProfile = state.profiles.find((p) => p.id === state.activeProfileId);
      const playbackPrefs = settings.playbackPrefs;

      const promise = playInAndroidExoPlayer({
        url: source.streamUrl,
        title: item.title,
        subtitleText: episodeText,
        kind: source.kind,
        headers,
        subtitles: source.subtitles.map((s) => ({
          url: s.url,
          label: s.label,
          lang: s.lang,
        })),
        initialTimeSec: nativeInitialTime,
        preferredAudio: playbackPrefs.audio,
        preferredSubtitle: settings.subtitles,
        accentColor: resolveProfileAtmosphere(activeProfile, settings).palette.accent,
      }).finally(() => {
        if (inFlightAndroidLaunch?.promise === promise) {
          inFlightAndroidLaunch = null;
        }
      });

      inFlightAndroidLaunch = { key: launchKey, promise };
      return promise;
    },
    [item.id, item.title, episode?.season, episode?.episode, episodeText, nativeInitialTime],
  );

  const launchExoPlayer = useCallback(() => {
    if (!isAndroidNative || !activeSource?.streamUrl) return;
    const sourceId = activeSource.id;
    const promise = startExoPlayerPromise(activeSource, true);
    if (!promise) return;
    promise
      .then((res) => {
        if (!mountedRef.current) return;
        handleExoResult(sourceId, res);
      })
      .catch(() => {
        // Keep backdrop card open so user can retry or switch source
      });
  }, [isAndroidNative, activeSource, startExoPlayerPromise, handleExoResult]);

  useEffect(() => {
    if (!isAndroidNative || !activeSource?.streamUrl) return;
    let alive = true;
    const sourceId = activeSource.id;
    const promise = startExoPlayerPromise(activeSource, false);
    if (!promise) return;

    promise
      .then((res) => {
        if (!alive) return;
        handleExoResult(sourceId, res);
      })
      .catch(() => {
        // Keep backdrop card open so user can retry or switch source
      });

    return () => {
      alive = false;
    };
  }, [
    isAndroidNative,
    activeSource?.id,
    activeSource?.streamUrl,
    startExoPlayerPromise,
    handleExoResult,
  ]);

  // Estado 1: Buscando fuentes en addons y biblioteca
  if (streams.loading && !activeSource) {
    return (
      <div className="relative flex size-full items-center justify-center overflow-hidden bg-black">
        <SmartImage
          src={item.background}
          alt=""
          loading="eager"
          className="absolute inset-0 size-full object-cover opacity-50"
        />
        <div className="absolute inset-0 bg-gradient-to-t from-black via-black/70 to-black/50" />

        <div className="absolute inset-x-0 top-0 z-10 flex items-center justify-between px-4 pt-4 sm:px-8 sm:pt-6">
          <button
            type="button"
            onClick={onClose}
            aria-label="Volver"
            className="flex size-11 items-center justify-center rounded-full border border-white/10 bg-white/10 text-fg backdrop-blur-xl transition hover:scale-105 hover:bg-white/20 focus:outline-none focus:ring-2 focus:ring-accent refract"
          >
            <ArrowLeft className="size-5" />
          </button>
        </div>

        <div className="relative z-10 flex flex-col items-center gap-4 px-6 text-center">
          <div className="size-14 animate-spin rounded-full border-[3px] border-white/15 border-t-accent" />
          <div>
            <p className="text-base font-bold tracking-wide text-fg sm:text-lg">
              Buscando la mejor fuente…
            </p>
            <p className="mt-1 text-xs text-muted sm:text-sm">
              Analizando tus addons y biblioteca…
            </p>
          </div>
        </div>
      </div>
    );
  }

  // Estado 2: Fuente activa lista para ExoPlayer (Android nativo) o NativePlayer (Web/TV browser)
  if (activeSource && activeSource.streamUrl) {
    if (isAndroidNative) {
      return (
        <div className="relative flex size-full flex-col items-center justify-center overflow-hidden bg-black p-6 text-center">
          <SmartImage
            src={item.background}
            alt=""
            loading="eager"
            className="absolute inset-0 size-full object-cover opacity-35"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-black via-black/80 to-black/60" />

          <div className="glass relative z-10 w-full max-w-lg rounded-3xl border border-line p-7 shadow-2xl refract">
            <span className="mx-auto mb-4 flex size-12 items-center justify-center rounded-2xl bg-accent/20 text-accent">
              <Play className="ml-0.5 size-6 fill-accent" />
            </span>
            <h2 className="text-lg font-bold text-fg sm:text-xl">
              Reproduciendo en ExoPlayer…
            </h2>
            <p className="mt-1 truncate text-sm font-medium text-fg/90">{item.title}</p>
            {episodeText && (
              <p className="mt-0.5 truncate text-xs text-muted">{episodeText}</p>
            )}

            <div className="mt-4 flex flex-wrap items-center justify-center gap-1.5">
              <span className="rounded-full bg-accent/20 px-2.5 py-0.5 text-xs font-semibold text-accent">
                {activeSource.addonName}
              </span>
              {activeSource.badges.map((badge) => (
                <span
                  key={badge}
                  className="rounded-full bg-white/10 px-2.5 py-0.5 text-xs font-semibold text-fg/85"
                >
                  {badge}
                </span>
              ))}
            </div>

            <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
              <button
                type="button"
                onClick={launchExoPlayer}
                aria-label="Abrir reproductor"
                className="inline-flex items-center gap-2 rounded-full bg-fg px-5 py-2.5 text-xs font-bold text-ink transition hover:scale-105 focus:outline-none focus:ring-2 focus:ring-accent"
              >
                <Play className="size-4 fill-ink" />
                <span>Abrir de nuevo</span>
              </button>
              <button
                type="button"
                onClick={() => setPanel("servers")}
                className="inline-flex items-center gap-2 rounded-full border border-white/20 bg-white/10 px-5 py-2.5 text-xs font-bold text-fg transition hover:bg-white/20 focus:outline-none focus:ring-2 focus:ring-accent"
              >
                <Layers className="size-4 text-accent" />
                <span>Cambiar fuente</span>
              </button>
              <button
                type="button"
                onClick={onClose}
                className="inline-flex items-center gap-2 rounded-full border border-white/20 bg-white/10 px-5 py-2.5 text-xs font-bold text-fg transition hover:bg-white/20 focus:outline-none focus:ring-2 focus:ring-accent"
              >
                <ArrowLeft className="size-4" />
                <span>Volver</span>
              </button>
            </div>
          </div>
        </div>
      );
    }

    return (
      <NativePlayer
        streamUrl={activeSource.streamUrl}
        kind={activeSource.kind}
        providerLabel={activeSource.addonName}
        qualityBadge={activeSource.badges.slice(0, 2).join(" · ") || undefined}
        subtitles={[...activeSource.subtitles]}
        title={item.title}
        backdrop={item.background}
        episodeText={episodeText}
        initialTime={nativeInitialTime}
        onProgress={(pos, dur) => actions.saveProgress(item, pos, dur, episode)}
        onPlaybackError={() => onSourceError(activeSource.id)}
        sourcesCount={streams.playableCandidates.length}
        onOpenSources={() => setPanel("servers")}
        onNextSource={streams.playableCandidates.length > 1 ? onNextSource : undefined}
        onOpenEpisodes={episodesCount > 0 ? () => setPanel("episodes") : undefined}
        onSwitchToTrailer={item.trailers.length > 0 ? onSwitchMode : undefined}
        onNextEpisode={onNextEpisode}
        onClose={onClose}
      />
    );
  }

  // Estado 3: Selector de Fuentes Zenova (cuando autoPick está desactivado o se requiere selección manual)
  if (!streams.loading && !activeSource && streams.playableCandidates.length > 0) {
    return (
      <div className="relative flex size-full flex-col overflow-hidden bg-black">
        <SmartImage
          src={item.background}
          alt=""
          loading="eager"
          className="absolute inset-0 size-full object-cover opacity-35"
        />
        <div className="absolute inset-0 bg-gradient-to-t from-black via-black/80 to-black/60" />

        {/* Barra superior */}
        <div className="relative z-10 flex flex-wrap items-center justify-between gap-4 px-4 pt-4 pb-3 sm:px-8 sm:pt-6">
          <div className="flex min-w-0 items-center gap-3.5">
            <button
              type="button"
              onClick={onClose}
              aria-label="Volver"
              className="flex size-11 shrink-0 items-center justify-center rounded-full border border-white/10 bg-white/10 text-fg backdrop-blur-xl transition hover:scale-105 hover:bg-white/20 focus:outline-none focus:ring-2 focus:ring-accent refract"
            >
              <ArrowLeft className="size-5" />
            </button>
            <div className="min-w-0">
              <h2 className="truncate text-lg font-bold text-fg sm:text-xl">{item.title}</h2>
              {episodeText && <p className="truncate text-xs text-muted sm:text-sm">{episodeText}</p>}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {episodesCount > 0 && (
              <button
                type="button"
                onClick={() => setPanel("episodes")}
                className="inline-flex items-center gap-2 rounded-full border border-white/10 bg-white/10 px-3.5 py-2 text-xs font-semibold text-fg backdrop-blur-xl transition hover:bg-white/20 focus:outline-none focus:ring-2 focus:ring-accent"
              >
                <ListVideo className="size-4" />
                <span>Episodios</span>
              </button>
            )}
            {item.trailers.length > 0 && (
              <button
                type="button"
                onClick={onSwitchMode}
                className="inline-flex items-center gap-2 rounded-full border border-white/10 bg-white/10 px-3.5 py-2 text-xs font-semibold text-fg backdrop-blur-xl transition hover:bg-white/20 focus:outline-none focus:ring-2 focus:ring-accent"
              >
                <Film className="size-4" />
                <span>Tráiler</span>
              </button>
            )}
            <button
              type="button"
              onClick={onOpenSettings}
              className="inline-flex items-center gap-2 rounded-full border border-white/10 bg-white/10 px-3.5 py-2 text-xs font-semibold text-fg backdrop-blur-xl transition hover:bg-white/20 focus:outline-none focus:ring-2 focus:ring-accent"
            >
              <Settings className="size-4" />
              <span>Ajustes</span>
            </button>
          </div>
        </div>

        {/* Selector central */}
        <div className="relative z-10 mx-auto flex w-full max-w-3xl flex-1 flex-col justify-center overflow-y-auto px-4 py-6 sm:px-8">
          <div className="glass rounded-3xl border border-line p-5 shadow-2xl sm:p-7 refract">
            <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <span className="flex size-10 items-center justify-center rounded-2xl bg-accent/20 text-accent">
                  <Sparkles className="size-5" />
                </span>
                <div>
                  <h3 className="text-base font-bold text-fg sm:text-lg">
                    Selector de Fuentes Zenova
                  </h3>
                  <p className="text-xs text-muted">
                    Elige una de las {streams.playableCandidates.length} fuentes reproducibles para iniciar
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setPanel("servers")}
                className="inline-flex items-center gap-1.5 rounded-full border border-white/10 bg-white/10 px-3 py-1.5 text-xs font-semibold text-fg transition hover:bg-white/20 focus:outline-none focus:ring-2 focus:ring-accent"
              >
                <Layers className="size-3.5 text-accent" />
                <span>Ver todas ({streams.candidates.length})</span>
              </button>
            </div>

            <div className="max-h-[54vh] space-y-2.5 overflow-y-auto pr-1">
              {streams.playableCandidates.map((candidate, idx) => {
                const failed = failedSet.has(candidate.id);
                return (
                  <button
                    key={candidate.id}
                    type="button"
                    onClick={() => onSelectSource(candidate.id)}
                    className={cx(
                      "group flex w-full items-center justify-between gap-4 rounded-2xl border p-4 text-left transition hover:scale-[1.01] focus:outline-none focus:ring-2 focus:ring-accent",
                      failed
                        ? "border-amber-500/25 bg-amber-500/[0.06] hover:bg-amber-500/15"
                        : "border-white/10 bg-white/[0.05] hover:border-accent/40 hover:bg-white/10",
                    )}
                  >
                    <div className="flex min-w-0 items-center gap-3.5">
                      <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-white/10 text-xs font-black text-fg group-hover:bg-accent group-hover:text-accent-ink">
                        #{idx + 1}
                      </span>
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="truncate text-sm font-bold text-fg">
                            {candidate.label}
                          </span>
                          {failed && (
                            <span className="rounded-full bg-amber-500/20 px-2 py-0.5 text-[10px] font-bold text-amber-300">
                              Falló antes · Reintentar
                            </span>
                          )}
                        </div>
                        <div className="mt-1 flex flex-wrap items-center gap-1.5 text-xs text-muted">
                          <span className="font-semibold text-accent">{candidate.addonName}</span>
                          {candidate.badges.map((badge) => (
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
                    <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-fg text-ink transition group-hover:scale-105">
                      <Play className="ml-0.5 size-4 fill-ink" />
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </div>
    );
  }

  // Estado 4: No hay fuentes reproducibles directamente (P2P local, sin configurar, o sin resultados)
  const hasLocalEngineCandidates = streams.candidates.some((c) => c.requiresLocalEngine);

  return (
    <div className="relative flex size-full flex-col items-center justify-center overflow-hidden bg-black p-6 text-center">
      <SmartImage
        src={item.background}
        alt=""
        loading="eager"
        className="absolute inset-0 size-full object-cover opacity-30"
      />
      <div className="absolute inset-0 bg-gradient-to-t from-black via-black/80 to-black/60" />

      {/* Botón Volver siempre visible en la esquina superior izquierda */}
      <div className="absolute inset-x-0 top-0 z-10 flex items-center justify-between px-4 pt-4 sm:px-8 sm:pt-6">
        <button
          type="button"
          onClick={onClose}
          className="inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/10 px-4 py-2 text-xs font-bold text-fg backdrop-blur-xl transition hover:scale-105 hover:bg-white/20 focus:outline-none focus:ring-2 focus:ring-accent refract"
        >
          <ArrowLeft className="size-4" />
          <span>Volver</span>
        </button>

        {episodesCount > 0 && (
          <button
            type="button"
            onClick={() => setPanel("episodes")}
            className="inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/10 px-4 py-2 text-xs font-bold text-fg backdrop-blur-xl transition hover:bg-white/20 focus:outline-none focus:ring-2 focus:ring-accent refract"
          >
            <ListVideo className="size-4" />
            <span>Episodios</span>
          </button>
        )}
      </div>

      <div className="glass relative z-10 max-w-lg rounded-3xl border border-line p-7 shadow-2xl refract">
        {hasLocalEngineCandidates ? (
          <>
            <span className="mx-auto mb-4 flex size-12 items-center justify-center rounded-2xl bg-accent/20 text-accent">
              <Server className="size-6" />
            </span>
            <h2 className="text-lg font-bold text-fg sm:text-xl">
              {streams.candidates.length} fuentes P2P (1080p/4K) encontradas
            </h2>
            <p className="mt-2 text-sm leading-relaxed text-muted">
              Para reproducir torrents directamente en el navegador necesitas activar{" "}
              <strong className="text-fg">Stremio Service</strong> (
              <code className="text-xs text-accent">127.0.0.1:11470</code>) o{" "}
              <strong className="text-fg">TorrServer</strong> (
              <code className="text-xs text-accent">127.0.0.1:8090</code>) en Ajustes.
            </p>
            <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
              <button
                type="button"
                onClick={onOpenSettings}
                className="inline-flex items-center gap-2 rounded-full bg-fg px-5 py-2.5 text-xs font-bold text-ink transition hover:scale-105 focus:outline-none focus:ring-2 focus:ring-accent"
              >
                <Settings className="size-4" />
                <span>Configurar motor local</span>
              </button>
              <button
                type="button"
                onClick={() => setPanel("servers")}
                className="inline-flex items-center gap-2 rounded-full border border-white/20 bg-white/10 px-5 py-2.5 text-xs font-bold text-fg transition hover:bg-white/20 focus:outline-none focus:ring-2 focus:ring-accent"
              >
                <Layers className="size-4 text-accent" />
                <span>Ver fuentes</span>
              </button>
              {item.trailers.length > 0 && (
                <button
                  type="button"
                  onClick={onSwitchMode}
                  className="inline-flex items-center gap-2 rounded-full border border-white/20 bg-white/10 px-5 py-2.5 text-xs font-bold text-fg transition hover:bg-white/20 focus:outline-none focus:ring-2 focus:ring-accent"
                >
                  <Film className="size-4" />
                  <span>Ver tráiler</span>
                </button>
              )}
            </div>
          </>
        ) : !streams.hasConfiguredSources ? (
          <>
            <span className="mx-auto mb-4 flex size-12 items-center justify-center rounded-2xl bg-accent/20 text-accent">
              <Puzzle className="size-6" />
            </span>
            <h2 className="text-lg font-bold text-fg sm:text-xl">
              Configura tus fuentes de streaming
            </h2>
            <p className="mt-2 text-sm leading-relaxed text-muted">
              Zenova reproduce directo sin anuncios ni iframes mediante addons compatibles con{" "}
              <strong className="text-fg">Stremio</strong> o tu servidor personal{" "}
              <strong className="text-fg">Jellyfin</strong>.
            </p>
            <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
              <button
                type="button"
                onClick={onOpenSettings}
                className="inline-flex items-center gap-2 rounded-full bg-fg px-5 py-2.5 text-xs font-bold text-ink transition hover:scale-105 focus:outline-none focus:ring-2 focus:ring-accent"
              >
                <Settings className="size-4" />
                <span>Configurar Addons</span>
              </button>
              {item.trailers.length > 0 && (
                <button
                  type="button"
                  onClick={onSwitchMode}
                  className="inline-flex items-center gap-2 rounded-full border border-white/20 bg-white/10 px-5 py-2.5 text-xs font-bold text-fg transition hover:bg-white/20 focus:outline-none focus:ring-2 focus:ring-accent"
                >
                  <Film className="size-4" />
                  <span>Ver tráiler</span>
                </button>
              )}
            </div>
          </>
        ) : (
          <>
            <span className="mx-auto mb-4 flex size-12 items-center justify-center rounded-2xl bg-accent/20 text-accent">
              <AlertTriangle className="size-6" />
            </span>
            <h2 className="text-lg font-bold text-fg sm:text-xl">
              No se encontraron streams reproducibles
            </h2>
            <p className="mt-2 text-sm leading-relaxed text-muted">
              No hay fuentes directas disponibles para <strong className="text-fg">{item.title}</strong>{" "}
              en tus addons activos en este momento.
            </p>
            <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
              <button
                type="button"
                onClick={streams.refresh}
                className="inline-flex items-center gap-2 rounded-full bg-fg px-5 py-2.5 text-xs font-bold text-ink transition hover:scale-105 focus:outline-none focus:ring-2 focus:ring-accent"
              >
                <RefreshCw className="size-4" />
                <span>Reintentar</span>
              </button>
              <button
                type="button"
                onClick={onOpenSettings}
                className="inline-flex items-center gap-2 rounded-full border border-white/20 bg-white/10 px-5 py-2.5 text-xs font-bold text-fg transition hover:bg-white/20 focus:outline-none focus:ring-2 focus:ring-accent"
              >
                <Settings className="size-4" />
                <span>Ajustes de Addons</span>
              </button>
              {item.trailers.length > 0 && (
                <button
                  type="button"
                  onClick={onSwitchMode}
                  className="inline-flex items-center gap-2 rounded-full border border-white/20 bg-white/10 px-5 py-2.5 text-xs font-bold text-fg transition hover:bg-white/20 focus:outline-none focus:ring-2 focus:ring-accent"
                >
                  <Film className="size-4" />
                  <span>Ver tráiler</span>
                </button>
              )}
            </div>
          </>
        )}
      </div>
    </div>
  );
}
