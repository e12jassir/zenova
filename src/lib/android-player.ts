import { Capacitor, registerPlugin } from "@capacitor/core";
import { isNativeApp } from "./api";

export interface AndroidFallbackSource {
  sourceId: string;
  url: string;
  kind?: "hls" | "mp4";
  label?: string;
  addonName?: string;
  headers?: Record<string, string>;
  subtitles?: Array<{ url: string; label: string; lang: string }>;
  targetFilename?: string;
  torrHash?: string;
  hasExplicitFileIdx?: boolean;
}

export interface AndroidPlaybackResult {
  currentTime: number;
  duration: number;
  completed: boolean;
  hadError: boolean;
  errorMessage?: string;
  switchSource?: boolean;
  openEpisodes?: boolean;
  nextEpisode?: boolean;
  activeSourceId?: string;
  failedSourceIds?: string[];
}

export interface AndroidPlayOptions {
  sourceId?: string;
  url: string;
  title: string;
  subtitleText?: string;
  kind?: "hls" | "mp4";
  headers?: Record<string, string>;
  subtitles?: Array<{ url: string; label: string; lang: string }>;
  initialTimeSec?: number;
  preferredAudio?: "latino" | "castellano" | "original" | "any";
  preferredSubtitle?: "es" | "en" | "off";
  accentColor?: string;
  hasNextEpisode?: boolean;
  nextEpisodeLabel?: string;
  hasEpisodes?: boolean;
  autoplayNext?: boolean;
  targetFilename?: string;
  imdbId?: string;
  season?: number;
  episode?: number;
  isMovie?: boolean;
  torrHash?: string;
  hasExplicitFileIdx?: boolean;
  fallbackSources?: AndroidFallbackSource[];
}

export interface AndroidDirectStreamEntry {
  id: string;
  providerName: string;
  url: string;
  kind: "hls" | "mp4";
  quality?: string;
  language?: string;
  headers?: Record<string, string>;
}

export interface ZenovaNativePlayerPlugin {
  play(options: AndroidPlayOptions): Promise<AndroidPlaybackResult>;
  isTv(): Promise<{ isTv: boolean }>;
  exitApp(): Promise<void>;
  ensureTorrServer(): Promise<{ running: boolean; url: string }>;
  resolveDirectStreams(options: {
    imdbId: string;
    type: "movie" | "series";
    season?: number;
    episode?: number;
    preferredAudio?: string;
  }): Promise<{ streams: AndroidDirectStreamEntry[] }>;
}

export const EMBEDDED_TORRSERVER_URL = "http://127.0.0.1:8090";

const ZenovaNativePlayer = registerPlugin<ZenovaNativePlayerPlugin>("ZenovaNativePlayer");

export function canUseAndroidExoPlayer(): boolean {
  return isNativeApp() && Capacitor.getPlatform() === "android";
}

export async function ensureAndroidTorrServer(): Promise<{ running: boolean; url: string }> {
  if (!canUseAndroidExoPlayer()) {
    return { running: false, url: EMBEDDED_TORRSERVER_URL };
  }
  try {
    const res = await ZenovaNativePlayer.ensureTorrServer();
    return {
      running: Boolean(res?.running),
      url: res?.url || EMBEDDED_TORRSERVER_URL,
    };
  } catch {
    return { running: false, url: EMBEDDED_TORRSERVER_URL };
  }
}

export function playInAndroidExoPlayer(
  options: AndroidPlayOptions,
): Promise<AndroidPlaybackResult> {
  return ZenovaNativePlayer.play(options);
}

export async function isAndroidTv(): Promise<boolean> {
  if (!canUseAndroidExoPlayer()) return false;
  try {
    const res = await ZenovaNativePlayer.isTv();
    return Boolean(res?.isTv);
  } catch {
    return false;
  }
}

export async function resolveAndroidDirectStreams(params: {
  imdbId: string;
  type: "movie" | "series";
  season?: number;
  episode?: number;
  preferredAudio?: string;
}): Promise<AndroidDirectStreamEntry[]> {
  if (!canUseAndroidExoPlayer() || !params.imdbId) {
    return [];
  }
  try {
    const timeout = new Promise<{ streams: AndroidDirectStreamEntry[] }>((resolve) => {
      window.setTimeout(() => resolve({ streams: [] }), 4200);
    });
    const res = await Promise.race([
      ZenovaNativePlayer.resolveDirectStreams(params),
      timeout,
    ]);
    return Array.isArray(res?.streams) ? res.streams : [];
  } catch {
    return [];
  }
}

export async function exitAndroidApp(): Promise<void> {
  try {
    await ZenovaNativePlayer.exitApp();
  } catch {
    // Ignore when running outside native Android runtime
  }
}
