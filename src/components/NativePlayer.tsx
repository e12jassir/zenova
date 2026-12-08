import '@vidstack/react/player/styles/default/theme.css';
import '@vidstack/react/player/styles/default/layouts/video.css';
import {
  isHLSProvider,
  MediaPlayer,
  MediaProvider,
  Track,
  useMediaState,
  type MediaPlayerInstance,
  type MediaProviderAdapter,
  type PlayerSrc,
} from '@vidstack/react';
import { defaultLayoutIcons, DefaultVideoLayout } from '@vidstack/react/player/layouts/default';
import Hls from 'hls.js';
import { ArrowLeft, Film, Layers, ListVideo, Play, RefreshCw, SkipForward, Sparkles } from 'lucide-react';
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { ResolvedStreamSubtitle } from '../lib/native-stream';

export type NativePlayerSubtitle = ResolvedStreamSubtitle;

export interface NativePlayerProps {
  /** Enlace directo al stream HLS (.m3u8) o MP4 */
  streamUrl: string;
  /** Formato del stream resuelto */
  kind?: 'hls' | 'mp4';
  /** Etiqueta del proveedor o addon para mostrar en la barra superior */
  providerLabel?: string;
  /** Insignia opcional de calidad o idioma (ej. "4K · Latino") */
  qualityBadge?: string;
  /** Cantidad de fuentes reproducibles disponibles */
  sourcesCount?: number;
  /** Tiempo inicial en segundos para reanudar reproducción */
  initialTime?: number;
  /** Callback para persistir progreso real de reproducción */
  onProgress?: (currentTime: number, duration: number) => void;
  /** Pistas de subtítulos opcionales */
  subtitles?: NativePlayerSubtitle[];
  /** Título principal de la película o serie */
  title: string;
  /** Imagen de fondo o póster */
  backdrop?: string;
  /** Texto descriptivo del episodio (ej. "T1:E3 · El Comienzo") */
  episodeText?: string;
  /** Abre el cajón de fuentes disponibles */
  onOpenSources?: () => void;
  /** Rota a la siguiente fuente disponible */
  onNextSource?: () => void;
  /** Abre el cajón de episodios */
  onOpenEpisodes?: () => void;
  /** Cambia al modo tráiler */
  onSwitchToTrailer?: () => void;
  /** Callback para avanzar al siguiente episodio */
  onNextEpisode?: () => void;
  /** Reproducir siguiente episodio automáticamente al finalizar */
  autoplayNext?: boolean;
  /** Idioma preferido para seleccionar pista de subtítulos por defecto */
  preferredSubtitle?: 'off' | 'es' | 'en';
  /** Etiqueta descriptiva del siguiente episodio para la cuenta regresiva */
  nextEpisodeLabel?: string;
  /** Callback cuando el episodio/título termina de reproducirse */
  onEpisodeCompleted?: () => void;
  /** Callback cuando el stream falla al cargar o reproducir */
  onPlaybackError?: () => void;
  /** Callback para cerrar el reproductor */
  onClose: () => void;
}

/**
 * NativePlayer — Reproductor nativo de Zenova de alto rendimiento
 * basado en Vidstack y HLS.js con soporte exhaustivo para Smart TV y desktop.
 */
export function NativePlayer({
  streamUrl,
  kind,
  providerLabel,
  qualityBadge,
  sourcesCount,
  initialTime,
  onProgress,
  subtitles,
  title,
  backdrop,
  episodeText,
  onOpenSources,
  onNextSource,
  onOpenEpisodes,
  onSwitchToTrailer,
  onNextEpisode,
  autoplayNext,
  preferredSubtitle,
  nextEpisodeLabel,
  onEpisodeCompleted,
  onPlaybackError,
  onClose,
}: NativePlayerProps) {
  const playerRef = useRef<MediaPlayerInstance>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const headerRef = useRef<HTMLDivElement>(null);

  const [userActive, setUserActive] = useState(true);
  const [nextCountdown, setNextCountdown] = useState<number | null>(null);
  const idleTimer = useRef<number | undefined>(undefined);

  const appliedInitialSeekRef = useRef(false);
  const onProgressRef = useRef(onProgress);
  onProgressRef.current = onProgress;
  const lastReportedTimeRef = useRef(0);
  const lastReportedAtRef = useRef(0);
  const lastKnownPosRef = useRef<{ time: number; duration: number }>({ time: 0, duration: 0 });

  const mediaSrc = useMemo<PlayerSrc>(() => {
    if (kind === 'mp4') return { src: streamUrl, type: 'video/mp4' };
    if (kind === 'hls') return { src: streamUrl, type: 'application/x-mpegurl' };
    return streamUrl;
  }, [streamUrl, kind]);

  useEffect(() => {
    appliedInitialSeekRef.current = false;
    setNextCountdown(null);
  }, [streamUrl, initialTime]);

  useEffect(() => {
    if (nextCountdown === null) return;
    if (nextCountdown <= 0) {
      setNextCountdown(null);
      onNextEpisode?.();
      return;
    }
    const t = window.setTimeout(
      () => setNextCountdown((c) => (c === null ? null : c - 1)),
      1000,
    );
    return () => window.clearTimeout(t);
  }, [nextCountdown, onNextEpisode]);

  const preferredTrackIndex = useMemo(() => {
    if (!subtitles?.length || !preferredSubtitle || preferredSubtitle === 'off') {
      return -1;
    }
    if (subtitles.some((s) => s.default)) {
      return -1;
    }
    const langPattern = preferredSubtitle === 'es' ? /^(es|spa|lat|es-)/i : /^(en|eng|en-)/i;
    const labelPattern =
      preferredSubtitle === 'es' ? /español|spanish|latino/i : /english|inglés/i;
    return subtitles.findIndex(
      (s) => langPattern.test(s.lang.trim()) || labelPattern.test(s.label),
    );
  }, [subtitles, preferredSubtitle]);

  const tryInitialSeek = useCallback(() => {
    if (appliedInitialSeekRef.current) return;
    const player = playerRef.current;
    if (!player || !initialTime || initialTime <= 10) return;
    const duration = player.duration;
    if (Number.isFinite(duration) && duration > 0 && initialTime >= duration * 0.95) {
      appliedInitialSeekRef.current = true;
      return;
    }
    player.currentTime = initialTime;
    appliedInitialSeekRef.current = true;
  }, [initialTime]);

  const reportProgress = useCallback((t: number, d: number, force = false) => {
    if (!Number.isFinite(t) || !Number.isFinite(d) || d <= 0) return;
    lastKnownPosRef.current = { time: t, duration: d };
    const now = Date.now();
    const timeDelta = Math.abs(t - lastReportedTimeRef.current);
    const elapsed = now - lastReportedAtRef.current;
    if (!force && elapsed < 20_000 && timeDelta < 15) return;
    lastReportedTimeRef.current = t;
    lastReportedAtRef.current = now;
    onProgressRef.current?.(t, d);
  }, []);

  useLayoutEffect(() => {
    lastReportedTimeRef.current = 0;
    lastReportedAtRef.current = 0;
    lastKnownPosRef.current = { time: 0, duration: 0 };
    return () => {
      const player = playerRef.current;
      const t = player ? player.currentTime : lastKnownPosRef.current.time;
      const d = player ? player.duration : lastKnownPosRef.current.duration;
      if (Number.isFinite(t) && Number.isFinite(d) && d > 0 && t > 0) {
        onProgressRef.current?.(t, d);
      }
    };
  }, [streamUrl]);

  // Vidstack internal controls visibility signal
  const isPlayerControlsVisible = useMediaState('controlsVisible', playerRef);
  const isVisible = userActive || isPlayerControlsVisible;

  const showChrome = useCallback(() => {
    setUserActive(true);
    if (idleTimer.current) {
      window.clearTimeout(idleTimer.current);
    }
    idleTimer.current = window.setTimeout(() => {
      setUserActive(false);
    }, 3500);
  }, []);

  useEffect(() => {
    showChrome();
    return () => {
      if (idleTimer.current) {
        window.clearTimeout(idleTimer.current);
      }
    };
  }, [showChrome]);

  // Cierre limpio saliendo de pantalla completa si estuviera activa
  const handleClose = useCallback(() => {
    if (document.fullscreenElement) {
      void document.exitFullscreen().catch(() => {});
    }
    onClose();
  }, [onClose]);

  // Configuración de HLS.js bundled para Smart TV y navegadores sin CDN externo
  const handleProviderChange = useCallback((provider: MediaProviderAdapter | null) => {
    if (isHLSProvider(provider)) {
      provider.library = Hls;
    }
  }, []);

  // Mapeo exhaustivo de teclas de Smart TV (Tizen, webOS, Android) y Teclado
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      showChrome();

      // Si hay un cajón lateral (episodios / fuentes) abierto, dejamos que gestione su navegación y cierre
      if (document.querySelector('[data-player-drawer="true"]')) {
        return;
      }

      const kc = (e as unknown as { keyCode?: number }).keyCode ?? e.which;

      // Botón Atrás en Smart TVs: Tizen 10009, webOS 461, Android 4, Escape 27, BrowserBack, GoBack
      if (
        e.key === 'Escape' ||
        e.key === 'BrowserBack' ||
        e.key === 'GoBack' ||
        kc === 10009 ||
        kc === 461 ||
        kc === 27 ||
        kc === 4
      ) {
        e.preventDefault();
        e.stopPropagation();
        handleClose();
        return;
      }

      // Evitar interceptar si el usuario está interactuando con un input de texto
      if (
        e.target instanceof HTMLInputElement ||
        e.target instanceof HTMLTextAreaElement
      ) {
        return;
      }

      // Permitir navegación D-pad dentro de la barra superior
      const activeEl = document.activeElement;
      if (
        activeEl &&
        headerRef.current?.contains(activeEl) &&
        (e.key === 'ArrowLeft' ||
          e.key === 'ArrowRight' ||
          e.key === 'ArrowUp' ||
          e.key === 'ArrowDown' ||
          kc === 37 ||
          kc === 38 ||
          kc === 39 ||
          kc === 40)
      ) {
        return;
      }

      const player = playerRef.current;
      if (!player) return;

      // Flecha izquierda: Retroceder 10s
      if (e.key === 'ArrowLeft' || kc === 37) {
        e.preventDefault();
        player.currentTime = Math.max(0, player.currentTime - 10);
        return;
      }

      // Flecha derecha: Avanzar 10s
      if (e.key === 'ArrowRight' || kc === 39) {
        e.preventDefault();
        const duration = player.duration;
        player.currentTime = Math.min(
          Number.isFinite(duration) && duration > 0 ? duration : Infinity,
          player.currentTime + 10,
        );
        return;
      }

      // Flecha arriba: Subir volumen (+10%)
      if (e.key === 'ArrowUp' || kc === 38) {
        e.preventDefault();
        player.volume = Math.min(1, Math.round((player.volume + 0.1) * 10) / 10);
        return;
      }

      // Flecha abajo: Bajar volumen (-10%)
      if (e.key === 'ArrowDown' || kc === 40) {
        e.preventDefault();
        player.volume = Math.max(0, Math.round((player.volume - 0.1) * 10) / 10);
        return;
      }

      // Botón OK / Espacio: Play / Pausa
      if (
        e.key === 'Enter' ||
        e.key === ' ' ||
        e.code === 'Space' ||
        kc === 13 ||
        kc === 32
      ) {
        // Si el foco activo está en un botón interactivo, dejamos actuar el evento nativo
        if (document.activeElement instanceof HTMLButtonElement) {
          return;
        }
        e.preventDefault();
        if (player.paused) {
          void player.play();
        } else {
          void player.pause();
        }
      }
    };

    window.addEventListener('keydown', onKeyDown, { capture: true });
    return () => {
      window.removeEventListener('keydown', onKeyDown, { capture: true });
    };
  }, [handleClose, showChrome]);

  const count = sourcesCount ?? 0;

  return (
    <div
      ref={containerRef}
      className="relative size-full flex items-center justify-center bg-black select-none overflow-hidden"
      onMouseMove={showChrome}
      onTouchStart={showChrome}
    >
      <MediaPlayer
        ref={playerRef}
        src={mediaSrc}
        title={title}
        poster={backdrop}
        viewType="video"
        streamType="on-demand"
        logLevel="warn"
        /*
         * Sin `crossOrigin="anonymous"` a propósito.
         *
         * Ese atributo obliga al navegador a exigir CORS en la respuesta del
         * video. Nuestro HLS va por `/api/hls` (mismo origen, no lo necesita) y
         * Archive sirve sus mp4 desde un CDN que NO manda
         * `Access-Control-Allow-Origin`: con el atributo, el video nunca carga.
         *
         * Si algún día se reproducen subtítulos desde otro dominio, hay que
         * pasarlos por el proxy antes de agregarlos aquí.
         */
        playsInline
        autoPlay
        load="eager"
        onProviderChange={handleProviderChange}
        onLoadedMetadata={tryInitialSeek}
        onCanPlay={tryInitialSeek}
        onError={() => onPlaybackError?.()}
        onTimeUpdate={(detail) => {
          const player = playerRef.current;
          const t = detail.currentTime;
          const d = player?.duration ?? 0;
          if (d > 0) {
            lastKnownPosRef.current = { time: t, duration: d };
          }
          reportProgress(t, d, false);
        }}
        onPause={() => {
          const player = playerRef.current;
          if (!player) return;
          reportProgress(player.currentTime, player.duration, true);
        }}
        onEnded={() => {
          const player = playerRef.current;
          if (player) {
            const d = player.duration;
            if (d > 0) {
              reportProgress(d, d, true);
            }
          }
          onEpisodeCompleted?.();
          if (autoplayNext && onNextEpisode) {
            setNextCountdown(6);
          }
        }}
        className="size-full aspect-auto bg-black"
      >
        <MediaProvider className="size-full">
          {subtitles?.map((sub, index) => (
            <Track
              key={`${sub.url}-${sub.lang}-${index}`}
              src={sub.url}
              kind="subtitles"
              label={sub.label}
              lang={sub.lang}
              default={Boolean(sub.default) || index === preferredTrackIndex}
              type={sub.url.toLowerCase().split('?')[0].endsWith('.srt') ? 'srt' : 'vtt'}
            />
          ))}
        </MediaProvider>

        {/* Layout oficial de Vidstack para video con controles limpios */}
        <DefaultVideoLayout icons={defaultLayoutIcons} colorScheme="dark" />

        {/* Top Bar Cinematográfico estilo Zenova (vidrio esmerilado, desenfoque y minimalismo) */}
        <div
          ref={headerRef}
          className={`absolute inset-x-0 top-0 z-30 flex flex-wrap items-center justify-between gap-4 bg-gradient-to-b from-black/95 via-black/60 to-transparent px-4 pt-[max(1rem,var(--safe-top))] pb-12 sm:px-8 sm:pt-[max(1.5rem,var(--safe-top))] transition-all duration-300 ease-out ${
            isVisible
              ? 'opacity-100 translate-y-0 pointer-events-auto'
              : 'opacity-0 -translate-y-2 pointer-events-none'
          }`}
        >
          {/* Lado izquierdo: Botón volver + Título + Badges + Episodio */}
          <div className="flex min-w-0 items-center gap-3.5 sm:gap-4">
            <button
              type="button"
              onClick={handleClose}
              aria-label="Volver"
              className="flex size-11 sm:size-12 shrink-0 items-center justify-center rounded-full bg-white/10 backdrop-blur-xl border border-white/10 text-white shadow-xl transition-all duration-200 hover:scale-105 hover:bg-white/20 active:scale-95 focus:outline-none focus:ring-2 focus:ring-white/25 refract cursor-pointer"
            >
              <ArrowLeft className="size-5 sm:size-6" />
            </button>

            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="truncate text-base font-semibold text-white sm:text-xl drop-shadow-md">
                  {title}
                </h2>
                <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-white/[0.08] px-2.5 py-0.5 text-[11px] font-semibold text-fg/70 ring-1 ring-white/25 backdrop-blur-md">
                  <Sparkles className="size-3" />
                  {providerLabel ?? (kind === 'mp4' ? 'Directo · MP4' : 'Directo · HLS')}
                </span>
                {qualityBadge && (
                  <span className="inline-flex shrink-0 items-center rounded-full bg-white/10 px-2.5 py-0.5 text-[11px] font-semibold text-white/90 ring-1 ring-white/15 backdrop-blur-md">
                    {qualityBadge}
                  </span>
                )}
              </div>
              {episodeText && (
                <p className="truncate text-xs font-medium text-white/75 sm:text-sm drop-shadow mt-0.5">
                  {episodeText}
                </p>
              )}
            </div>
          </div>

          {/* Lado derecho: Fuentes, Sig. fuente, Episodios, Tráiler y Siguiente */}
          <div className="flex flex-wrap items-center gap-2">
            {onOpenSources && (
              <button
                type="button"
                onClick={onOpenSources}
                aria-label="Fuentes disponibles"
                title="Fuentes disponibles (A)"
                className="inline-flex items-center gap-2 rounded-full bg-white/10 px-3.5 py-2 text-xs sm:text-sm font-semibold text-white/95 backdrop-blur-xl border border-white/10 shadow-xl transition-all duration-200 hover:scale-105 hover:bg-white/20 active:scale-95 focus:outline-none focus:ring-2 focus:ring-white/25 refract cursor-pointer"
              >
                <Layers className="size-4 text-fg/70" />
                <span>Fuentes</span>
                {count > 0 && (
                  <span className="inline-flex min-w-5 items-center justify-center rounded-full bg-white/[0.08] px-1.5 py-0.5 text-[10px] font-semibold text-fg/70">
                    {count}
                  </span>
                )}
              </button>
            )}

            {onNextSource && count > 1 && (
              <button
                type="button"
                onClick={onNextSource}
                aria-label="Cambiar fuente (S)"
                title="Cambiar fuente (S)"
                className="inline-flex items-center gap-2 rounded-full bg-white/10 px-3.5 py-2 text-xs sm:text-sm font-semibold text-white/95 backdrop-blur-xl border border-white/10 shadow-xl transition-all duration-200 hover:scale-105 hover:bg-white/20 active:scale-95 focus:outline-none focus:ring-2 focus:ring-white/25 refract cursor-pointer"
              >
                <RefreshCw className="size-4 text-fg/70" />
                <span className="hidden sm:inline">Sig. fuente</span>
              </button>
            )}

            {onOpenEpisodes && (
              <button
                type="button"
                onClick={onOpenEpisodes}
                aria-label="Episodios"
                title="Episodios (E)"
                className="inline-flex items-center gap-2 rounded-full bg-white/10 px-3.5 py-2 text-xs sm:text-sm font-semibold text-white/95 backdrop-blur-xl border border-white/10 shadow-xl transition-all duration-200 hover:scale-105 hover:bg-white/20 active:scale-95 focus:outline-none focus:ring-2 focus:ring-white/25 refract cursor-pointer"
              >
                <ListVideo className="size-4" />
                <span className="hidden sm:inline">Episodios</span>
              </button>
            )}

            {onSwitchToTrailer && (
              <button
                type="button"
                onClick={onSwitchToTrailer}
                aria-label="Ver tráiler"
                title="Ver tráiler"
                className="inline-flex items-center gap-2 rounded-full bg-white/10 px-3.5 py-2 text-xs sm:text-sm font-semibold text-white/95 backdrop-blur-xl border border-white/10 shadow-xl transition-all duration-200 hover:scale-105 hover:bg-white/20 active:scale-95 focus:outline-none focus:ring-2 focus:ring-white/25 refract cursor-pointer"
              >
                <Film className="size-4" />
                <span className="hidden sm:inline">Tráiler</span>
              </button>
            )}

            {onNextEpisode && (
              <button
                type="button"
                onClick={onNextEpisode}
                aria-label="Siguiente episodio"
                className="inline-flex items-center gap-2 rounded-full bg-white/10 px-4 py-2 text-xs sm:text-sm font-semibold text-white backdrop-blur-xl border border-white/10 shadow-xl transition-all duration-200 hover:scale-105 hover:bg-white/20 active:scale-95 focus:outline-none focus:ring-2 focus:ring-white/25 refract cursor-pointer"
              >
                <span>Siguiente</span>
                <SkipForward className="size-4" />
              </button>
            )}
          </div>
        </div>
      </MediaPlayer>

      {nextCountdown !== null && onNextEpisode && (
        <div className="absolute inset-0 z-40 grid place-items-center bg-black/75 px-6 backdrop-blur-sm">
          <div className="glass max-w-md rounded-[24px] border border-line p-7 text-center shadow-2xl refract">
            {nextEpisodeLabel && (
              <p className="mb-1 text-xs font-semibold tracking-wider text-fg/70 uppercase">
                {nextEpisodeLabel}
              </p>
            )}
            <p className="mb-6 text-xl font-semibold text-fg sm:text-2xl">
              Siguiente episodio en {nextCountdown} s
            </p>
            <div className="flex flex-wrap justify-center gap-3">
              <button
                type="button"
                onClick={() => {
                  setNextCountdown(null);
                  onNextEpisode();
                }}
                className="inline-flex items-center gap-2 rounded-full bg-fg px-6 py-3 text-sm font-semibold text-ink transition hover:scale-105 focus:outline-none focus:ring-2 focus:ring-white/25"
              >
                <Play className="size-4 fill-ink" />
                Reproducir ahora
              </button>
              <button
                type="button"
                onClick={() => setNextCountdown(null)}
                className="rounded-full bg-white/15 px-6 py-3 text-sm font-semibold text-fg transition hover:bg-white/25 focus:outline-none focus:ring-2 focus:ring-white/25"
              >
                Cancelar
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default NativePlayer;
