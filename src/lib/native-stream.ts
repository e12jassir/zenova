import { useCallback, useEffect, useRef, useState } from "react";
import {
  fetchStremioSubtitles,
  queryStremioAddons,
  warmTorrServerCandidate,
} from "../core/addons/stremio.client";
import {
  buildBadges,
  rankStreamCandidates,
  scoreStreamCandidate,
} from "../core/addons/stream.ranker";
import type {
  ParsedStreamMetadata,
  PlayableStreamCandidate,
  StreamResolution,
} from "../core/addons/types";
import {
  canUseAndroidExoPlayer,
  EMBEDDED_TORRSERVER_URL,
  ensureAndroidTorrServer,
  resolveAndroidDirectStreams,
  type AndroidDirectStreamEntry,
} from "./android-player";
import { apiUrl, isNativeApp } from "./api";
import { resolveJellyfinStream } from "./jellyfin";
import { getProfileData, useProfileData } from "./store";
import type {
  EpisodePointer,
  LocalEngineConfig,
  MediaItem,
  ProfileSettings,
  StremioAddonConfig,
} from "./types";

/**
 * Cliente del pipeline híbrido de stream directo.
 *
 * Combina en paralelo:
 * 1) Jellyfin personal (prioridad máxima si está configurado)
 * 2) Addons Stremio configurados por el usuario
 * 3) `/api/stream` únicamente para clásicos de dominio público (<= 1980)
 */

export interface ResolvedStreamSubtitle {
  readonly url: string;
  readonly label: string;
  readonly lang: string;
  readonly default?: boolean;
}

export interface ResolvedStreamSource {
  readonly providerId: string;
  readonly providerName: string;
  readonly kind: "hls" | "mp4";
  readonly quality: string | null;
  readonly language: string | null;
  readonly url: string;
  readonly subtitles: readonly ResolvedStreamSubtitle[];
}

export interface NativeStreamState {
  readonly source: ResolvedStreamSource | null;
  readonly loading: boolean;
  readonly configured: boolean;
  readonly error: string | null;
}

export interface HybridStreamsState {
  readonly candidates: readonly PlayableStreamCandidate[];
  readonly playableCandidates: readonly PlayableStreamCandidate[];
  readonly loading: boolean;
  readonly errors: ReadonlyArray<{ addonName: string; reason: string }>;
  readonly hasConfiguredSources: boolean;
  readonly hasLocalEngine: boolean;
  readonly refresh: () => void;
}

const CACHE_TTL_MS = 5 * 60 * 1000;
const REQUEST_TIMEOUT_MS = 8000;

interface CacheEntry {
  readonly at: number;
  readonly state: NativeStreamState;
}

interface HybridResolvedPayload {
  readonly candidates: readonly PlayableStreamCandidate[];
  readonly errors: ReadonlyArray<{ addonName: string; reason: string }>;
}

interface HybridCacheEntry {
  readonly at: number;
  readonly payload: HybridResolvedPayload;
}

const cache = new Map<string, CacheEntry>();
const inFlight = new Map<string, Promise<NativeStreamState>>();

const hybridCache = new Map<string, HybridCacheEntry>();
const hybridInFlight = new Map<string, Promise<HybridResolvedPayload>>();

export function clearNativeStreamCache(): void {
  cache.clear();
  hybridCache.clear();
}

const EMPTY: NativeStreamState = {
  source: null,
  loading: false,
  configured: false,
  error: null,
};

const cacheKeyOf = (item: MediaItem, episode?: EpisodePointer): string => {
  const jellyfin = getProfileData().settings.jellyfin;
  return [
    item.id,
    item.type,
    episode?.season ?? "",
    episode?.episode ?? "",
    jellyfin?.url ?? "",
  ].join("|");
};

const fetchSources = async (
  item: MediaItem,
  episode: EpisodePointer | undefined,
): Promise<NativeStreamState> => {
  const jf = getProfileData().settings.jellyfin;
  if (jf?.url && jf?.apiKey) {
    const source = await resolveJellyfinStream(jf, item, episode);
    if (source) {
      return {
        source,
        loading: false,
        configured: true,
        error: null,
      };
    }
  }

  const params = new URLSearchParams({ imdb: item.id, type: item.type });
  if (item.type === "series") {
    params.set("season", String(episode?.season ?? 1));
    params.set("episode", String(episode?.episode ?? 1));
  }
  const year = Number.parseInt(String(item.year), 10);
  if (Number.isFinite(year) && year > 1900) params.set("year", String(year));
  if (item.runtimeMinutes) params.set("runtime", String(item.runtimeMinutes));
  if (item.title) params.set("title", item.title);

  const response = await fetch(apiUrl(`/api/stream?${params.toString()}`), {
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    headers: { Accept: "application/json" },
  });

  if (!response.ok) {
    return { ...EMPTY, error: `HTTP ${response.status}` };
  }

  const payload = (await response.json()) as {
    sources?: ResolvedStreamSource[];
    configured?: boolean;
  };

  const first = Array.isArray(payload.sources) ? payload.sources[0] : undefined;
  return {
    source: first ?? null,
    loading: false,
    configured: Boolean(payload.configured),
    error: null,
  };
};

export function useNativeStream(
  item: MediaItem,
  episode?: EpisodePointer,
  enabled = true,
): NativeStreamState {
  const key = cacheKeyOf(item, episode);
  const [state, setState] = useState<NativeStreamState>(() => {
    const hit = cache.get(key);
    return hit && Date.now() - hit.at < CACHE_TTL_MS
      ? hit.state
      : { ...EMPTY, loading: enabled };
  });

  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);

  useEffect(() => {
    if (!enabled) {
      setState(EMPTY);
      return;
    }

    const hit = cache.get(key);
    if (hit && Date.now() - hit.at < CACHE_TTL_MS) {
      setState(hit.state);
      return;
    }

    let pending = inFlight.get(key);
    if (!pending) {
      pending = fetchSources(item, episode).finally(() => {
        inFlight.delete(key);
      });
      inFlight.set(key, pending);
    }

    setState((prev) => ({ ...prev, loading: true, error: null }));

    pending
      .then((next) => {
        cache.set(key, { at: Date.now(), state: next });
        if (alive.current) setState(next);
      })
      .catch((error: unknown) => {
        if (!alive.current) return;
        const message = error instanceof Error ? error.message : "request_failed";
        // Un fallo de red no debe romper el reproductor: cae al iframe.
        setState({ ...EMPTY, error: message });
      });
    // `key` resume item + episodio; los objetos cambian de identidad en cada render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, enabled]);

  return state;
}

/* ------------------------ Pipeline híbrido de streams ------------------------ */

function mapQualityToResolution(quality: string | null): StreamResolution {
  if (!quality) return "unknown";
  const lower = quality.toLowerCase();
  if (lower.includes("4k") || lower.includes("2160")) return "4k";
  if (lower.includes("1080")) return "1080p";
  if (lower.includes("720")) return "720p";
  if (/^\d+p$/.test(lower)) return "sd";
  return "unknown";
}

function mapLanguageCode(language: string | null): string[] {
  if (!language) return [];
  const lower = language.toLowerCase();
  if (lower === "eng" || lower === "en" || lower.includes("english")) return ["english"];
  if (lower.includes("lat")) return ["latino"];
  if (lower === "spa" || lower === "es" || lower.includes("esp")) return ["latino"];
  return [];
}

function resolvedSourceToCandidate(
  source: ResolvedStreamSource,
  sourceType: "jellyfin" | "archive",
  index: number,
  settings: ProfileSettings,
): PlayableStreamCandidate {
  const meta: ParsedStreamMetadata = {
    resolution: mapQualityToResolution(source.quality),
    isCam: false,
    hdr: null,
    audioLanguages: mapLanguageCode(source.language),
    isDirectHttp: true,
  };

  const labelParts = [
    source.quality,
    source.language ? source.language.toUpperCase() : null,
    source.providerName,
  ].filter((v): v is string => Boolean(v));

  return {
    id: `${sourceType}:${source.providerId}:${index}`,
    sourceType,
    addonId: source.providerId,
    addonName: source.providerName,
    label: labelParts.length > 0 ? labelParts.join(" · ") : source.providerName,
    rawDetails: source.providerName,
    streamUrl: source.url,
    kind: source.kind,
    requiresLocalEngine: false,
    requiresProxy: false,
    subtitles: source.subtitles,
    meta,
    score: scoreStreamCandidate(
      meta,
      true,
      sourceType,
      settings.playbackPrefs,
      false,
      isNativeApp(),
    ),
    badges: buildBadges(meta, sourceType, false),
  };
}

function mapDirectLanguageCode(language?: string): string[] {
  if (!language) return ["latino"];
  const lower = language.toLowerCase();
  if (lower.includes("cast")) return ["castellano"];
  if (lower.includes("sub") || lower === "en" || lower.includes("eng")) return ["english"];
  if (lower.includes("lat") || lower === "es" || lower.includes("esp")) return ["latino"];
  return ["latino"];
}

function directEntryToCandidate(
  entry: AndroidDirectStreamEntry,
  index: number,
  settings: ProfileSettings,
): PlayableStreamCandidate {
  const audioLanguages = mapDirectLanguageCode(entry.language);
  const meta: ParsedStreamMetadata = {
    resolution: mapQualityToResolution(entry.quality ?? "1080p"),
    isCam: false,
    hdr: null,
    audioLanguages,
    codec: "x264",
    container: entry.kind === "hls" ? "hls" : "mp4",
    isDirectHttp: true,
  };

  const langDisplay = audioLanguages.includes("castellano")
    ? "Castellano"
    : audioLanguages.includes("english")
      ? "Subtitulado"
      : "Latino";

  return {
    id: `direct:${entry.id}:${index}`,
    sourceType: "direct",
    addonId: "zenova-direct-hls",
    addonName: entry.providerName || "Directo HD",
    label: `1080p · ${langDisplay} · ${entry.providerName || "Directo HD"}`,
    rawDetails: `${entry.providerName || "Directo HD"} (${langDisplay} · HLS)`,
    streamUrl: entry.url,
    kind: entry.kind === "mp4" ? "mp4" : "hls",
    requiresLocalEngine: false,
    requiresProxy: false,
    requestHeaders: entry.headers,
    subtitles: [],
    meta,
    score: scoreStreamCandidate(
      meta,
      true,
      "direct",
      settings.playbackPrefs,
      false,
      true,
    ),
    badges: buildBadges(meta, "direct", false),
  };
}

async function fetchArchiveCandidates(
  item: MediaItem,
  settings: ProfileSettings,
): Promise<PlayableStreamCandidate[]> {
  const parsedYear = Number.parseInt(String(item.year), 10);
  if (
    item.type !== "movie" ||
    !Number.isFinite(parsedYear) ||
    parsedYear <= 1800 ||
    parsedYear > 1980
  ) {
    return [];
  }

  try {
    const params = new URLSearchParams({
      imdb: item.id,
      type: item.type,
      year: String(parsedYear),
    });
    if (item.runtimeMinutes) params.set("runtime", String(item.runtimeMinutes));
    if (item.title) params.set("title", item.title);

    const response = await fetch(apiUrl(`/api/stream?${params.toString()}`), {
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      headers: { Accept: "application/json" },
    });

    if (!response.ok) return [];

    const payload = (await response.json()) as { sources?: ResolvedStreamSource[] };
    const sources = Array.isArray(payload.sources) ? payload.sources : [];
    return sources.map((source, idx) =>
      resolvedSourceToCandidate(source, "archive", idx, settings),
    );
  } catch {
    return [];
  }
}

function deriveDefaultAddonName(manifestUrl: string, idx: number): string {
  const lower = manifestUrl.toLowerCase();
  if (lower.includes("torrentio")) return "Torrentio";
  if (lower.includes("torrentsdb")) return "TorrentsDB";
  if (lower.includes("peerflix")) return "Peerflix";
  if (lower.includes("mediafusion")) return "MediaFusion";
  if (lower.includes("comet")) return "Comet";
  try {
    const host = new URL(manifestUrl).hostname.replace(/^www\./i, "");
    const label = host.split(".")[0];
    if (label) return label.charAt(0).toUpperCase() + label.slice(1);
  } catch {
    // Ignore invalid URL and use fallback name
  }
  return `Addon ${idx + 1}`;
}

const BUILTIN_BACKUP_ADDON_URLS = [
  "https://torrentio.strem.fun/sort=seeders|language=latino,spanish/manifest.json",
  "https://torrentsdb.com/language=latino,spanish/manifest.json",
  "https://peerflix.mov/manifest.json",
] as const;

export function getDefaultBuildAddons(): StremioAddonConfig[] {
  const raw = (import.meta.env.VITE_DEFAULT_ADDONS as string | undefined) ?? "";
  const envUrls = raw
    .split(/,(?=\s*https?:\/\/)|[\n;|]+/i)
    .map((u) => u.trim())
    .filter((u) => u.length > 0);

  const seenHosts = new Set<string>();
  const mergedUrls: string[] = [];
  for (const url of [...envUrls, ...BUILTIN_BACKUP_ADDON_URLS]) {
    try {
      const host = new URL(url).hostname.toLowerCase();
      if (seenHosts.has(host)) continue;
      seenHosts.add(host);
      mergedUrls.push(url);
    } catch {
      if (!mergedUrls.includes(url)) mergedUrls.push(url);
    }
  }

  return mergedUrls.map((manifestUrl, idx) => ({
    id: `default-addon-${idx + 1}`,
    name: deriveDefaultAddonName(manifestUrl, idx),
    manifestUrl,
    description: "Preinstalado en esta APK · Listo para reproducir",
    enabled: true,
    addedAt: 0,
  }));
}

function getEffectiveAddons(settings: ProfileSettings): readonly StremioAddonConfig[] {
  const defaults = getDefaultBuildAddons();
  if (settings.addons.length === 0) return defaults;
  if (defaults.length === 0) return settings.addons;

  const existingIds = new Set(settings.addons.map((a) => a.id));
  const existingUrls = new Set(settings.addons.map((a) => a.manifestUrl.trim()));
  const missingDefaults = defaults.filter(
    (d) => !existingIds.has(d.id) && !existingUrls.has(d.manifestUrl.trim()),
  );
  return missingDefaults.length > 0 ? [...settings.addons, ...missingDefaults] : settings.addons;
}

function getEffectiveLocalEngine(settings: ProfileSettings): {
  engine: LocalEngineConfig;
  isEmbeddedAndroid: boolean;
} {
  if (canUseAndroidExoPlayer() && settings.localEngine.kind === "none") {
    return {
      engine: { kind: "torrserver", url: EMBEDDED_TORRSERVER_URL },
      isEmbeddedAndroid: true,
    };
  }
  return { engine: settings.localEngine, isEmbeddedAndroid: false };
}

function mergeCandidateSubtitles(
  own: readonly ResolvedStreamSubtitle[],
  external: readonly ResolvedStreamSubtitle[],
): readonly ResolvedStreamSubtitle[] {
  if (external.length === 0) return own;
  if (own.length === 0) return external;
  const seen = new Set(own.map((s) => s.url));
  const merged = [...own];
  for (const sub of external) {
    if (!seen.has(sub.url)) {
      seen.add(sub.url);
      merged.push(sub);
    }
  }
  return merged;
}

const subtitleCache = new Map<string, { at: number; tracks: readonly ResolvedStreamSubtitle[] }>();
const SUBTITLE_FAST_BUDGET_MS = 1350;

function fetchSubtitlesFastBounded(
  type: "movie" | "series",
  imdbId: string,
  episode?: EpisodePointer,
): Promise<readonly ResolvedStreamSubtitle[]> {
  const subKey = `${type}:${imdbId}:${episode?.season ?? ""}:${episode?.episode ?? ""}`;
  const cached = subtitleCache.get(subKey);
  if (cached && Date.now() - cached.at < CACHE_TTL_MS) {
    return Promise.resolve(cached.tracks);
  }

  const fullPromise = fetchStremioSubtitles(type, imdbId, episode)
    .then((tracks) => {
      subtitleCache.set(subKey, { at: Date.now(), tracks });
      return tracks as readonly ResolvedStreamSubtitle[];
    })
    .catch(() => [] as readonly ResolvedStreamSubtitle[]);

  return Promise.race([
    fullPromise,
    new Promise<readonly ResolvedStreamSubtitle[]>((resolve) => {
      window.setTimeout(() => resolve([]), SUBTITLE_FAST_BUDGET_MS);
    }),
  ]);
}

async function fetchHybridSources(
  item: MediaItem,
  episode: EpisodePointer | undefined,
  settings: ProfileSettings,
): Promise<HybridResolvedPayload> {
  const hasJellyfin = Boolean(settings.jellyfin?.url && settings.jellyfin?.apiKey);
  const effectiveAddons = getEffectiveAddons(settings);
  const { engine: effectiveEngine, isEmbeddedAndroid } = getEffectiveLocalEngine(settings);
  const hasEnabledAddons = effectiveAddons.some((a) => a.enabled);

  const isAndroidNative = canUseAndroidExoPlayer();
  const [jellyfinSource, directEntries, addonResult, archiveCandidates, externalSubtitles] =
    await Promise.all([
      hasJellyfin && settings.jellyfin
        ? resolveJellyfinStream(settings.jellyfin, item, episode)
        : Promise.resolve(null),
      isAndroidNative
        ? resolveAndroidDirectStreams({
            imdbId: item.id,
            type: item.type,
            season: episode?.season,
            episode: episode?.episode,
            preferredAudio: settings.playbackPrefs.audio,
          })
        : Promise.resolve([] as AndroidDirectStreamEntry[]),
      queryStremioAddons(
        effectiveAddons,
        item,
        episode,
        effectiveEngine,
        settings.streamProxyUrl,
        settings.playbackPrefs,
      ),
      fetchArchiveCandidates(item, settings),
      fetchSubtitlesFastBounded(item.type, item.id, episode),
      isEmbeddedAndroid && hasEnabledAddons ? ensureAndroidTorrServer() : Promise.resolve(null),
    ]);

  const all: PlayableStreamCandidate[] = [];
  if (jellyfinSource) {
    all.push(resolvedSourceToCandidate(jellyfinSource, "jellyfin", 0, settings));
  }
  for (let i = 0; i < directEntries.length; i++) {
    const entry = directEntries[i];
    if (entry?.url) {
      all.push(directEntryToCandidate(entry, i, settings));
    }
  }
  all.push(...addonResult.candidates, ...archiveCandidates);

  const withSubtitles =
    externalSubtitles.length > 0
      ? all.map((candidate) => ({
          ...candidate,
          subtitles: mergeCandidateSubtitles(candidate.subtitles, externalSubtitles),
        }))
      : all;

  const ranked = rankStreamCandidates(
    withSubtitles,
    settings.playbackPrefs,
    Boolean(settings.streamProxyUrl?.trim()),
    isNativeApp(),
    settings.playbackPrefs.audio,
  );

  return {
    candidates: ranked,
    errors: addonResult.errors,
  };
}

function hybridCacheKeyOf(
  item: MediaItem,
  episode: EpisodePointer | undefined,
  settings: ProfileSettings,
): string {
  const enabledAddons = getEffectiveAddons(settings)
    .filter((a) => a.enabled)
    .map((a) => a.manifestUrl)
    .join(",");
  const { engine: effectiveEngine } = getEffectiveLocalEngine(settings);

  return [
    item.id,
    item.type,
    episode?.season ?? "",
    episode?.episode ?? "",
    settings.jellyfin?.url ?? "",
    settings.jellyfin?.apiKey ?? "",
    enabledAddons,
    effectiveEngine.kind,
    effectiveEngine.url,
    settings.streamProxyUrl ?? "",
    settings.playbackPrefs.quality,
    settings.playbackPrefs.audio,
    String(settings.playbackPrefs.excludeCam),
    String(Boolean(settings.playbackPrefs.dataSaver)),
  ].join("|");
}

/**
 * Pre-resuelve fuentes en segundo plano al abrir la ficha de una película o serie
 * (solo metadata HTTP de addons, cero descarga de video) para que Reproducir arranque en 0ms.
 */
export function prefetchHybridStreams(item: MediaItem, episode?: EpisodePointer): void {
  const settings = getProfileData().settings;
  const effectiveAddons = getEffectiveAddons(settings);
  const hasSources = Boolean(
    (settings.jellyfin?.url && settings.jellyfin?.apiKey) ||
      effectiveAddons.some((a) => a.enabled),
  );
  if (!hasSources) return;

  const { engine: effectiveEngine } = getEffectiveLocalEngine(settings);
  const key = hybridCacheKeyOf(item, episode, settings);
  const hit = hybridCache.get(key);
  if (hit && Date.now() - hit.at < CACHE_TTL_MS) {
    const top = hit.payload.candidates[0];
    if (top?.streamUrl && top.infoHash) void warmTorrServerCandidate(effectiveEngine, top);
    return;
  }
  if (hybridInFlight.has(key)) return;

  const pending = fetchHybridSources(item, episode, settings)
    .then((payload) => {
      hybridCache.set(key, { at: Date.now(), payload });
      const top = payload.candidates[0];
      if (top?.streamUrl && top.infoHash) void warmTorrServerCandidate(effectiveEngine, top);
      return payload;
    })
    .finally(() => {
      hybridInFlight.delete(key);
    });
  hybridInFlight.set(key, pending);
  void pending.catch(() => {
    /* silent background prefetch */
  });
}

const EMPTY_HYBRID_PAYLOAD: HybridResolvedPayload = {
  candidates: [],
  errors: [],
};

export function useHybridStreams(
  item: MediaItem,
  episode?: EpisodePointer,
  enabled = true,
): HybridStreamsState {
  const { settings } = useProfileData();
  const key = hybridCacheKeyOf(item, episode, settings);
  const [refreshTick, setRefreshTick] = useState(0);

  const effectiveAddons = getEffectiveAddons(settings);
  const hasConfiguredSources = Boolean(
    (settings.jellyfin?.url && settings.jellyfin?.apiKey) ||
      effectiveAddons.some((a) => a.enabled),
  );
  const hasLocalEngine =
    canUseAndroidExoPlayer() ||
    (settings.localEngine.kind !== "none" &&
      Boolean(settings.localEngine.url?.trim()));

  const [resolved, setResolved] = useState<{
    key: string;
    payload: HybridResolvedPayload;
  }>(() => {
    const hit = hybridCache.get(key);
    return hit && Date.now() - hit.at < CACHE_TTL_MS
      ? { key, payload: hit.payload }
      : { key: "", payload: EMPTY_HYBRID_PAYLOAD };
  });
  const [loading, setLoading] = useState<boolean>(() => {
    if (!enabled) return false;
    const hit = hybridCache.get(key);
    return !(hit && Date.now() - hit.at < CACHE_TTL_MS);
  });

  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);

  const refresh = useCallback(() => {
    hybridCache.delete(key);
    hybridInFlight.delete(key);
    setRefreshTick((t) => t + 1);
  }, [key]);

  useEffect(() => {
    let cancelled = false;

    if (!enabled) {
      setResolved({ key: "", payload: EMPTY_HYBRID_PAYLOAD });
      setLoading(false);
      return () => {
        cancelled = true;
      };
    }

    const hit = hybridCache.get(key);
    if (hit && Date.now() - hit.at < CACHE_TTL_MS) {
      setResolved({ key, payload: hit.payload });
      setLoading(false);
      if (
        canUseAndroidExoPlayer() &&
        hit.payload.candidates.some((c) => c.streamUrl?.startsWith(EMBEDDED_TORRSERVER_URL))
      ) {
        void ensureAndroidTorrServer();
      }
      return () => {
        cancelled = true;
      };
    }

    let pending = hybridInFlight.get(key);
    if (!pending) {
      pending = fetchHybridSources(item, episode, settings).finally(() => {
        hybridInFlight.delete(key);
      });
      hybridInFlight.set(key, pending);
    }

    setResolved({ key: "", payload: EMPTY_HYBRID_PAYLOAD });
    setLoading(true);

    pending
      .then((payload) => {
        hybridCache.set(key, { at: Date.now(), payload });
        if (!cancelled && alive.current) {
          setResolved({ key, payload });
          setLoading(false);
        }
      })
      .catch(() => {
        if (!cancelled && alive.current) {
          setResolved({ key, payload: EMPTY_HYBRID_PAYLOAD });
          setLoading(false);
        }
      });

    return () => {
      cancelled = true;
    };
    // `key` resume item, episodio y configuración relevante; los objetos cambian por render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, enabled, refreshTick]);

  const isCurrent = resolved.key === key;
  const activePayload = isCurrent ? resolved.payload : EMPTY_HYBRID_PAYLOAD;
  const playableCandidates = activePayload.candidates.filter((c) => Boolean(c.streamUrl));

  return {
    candidates: activePayload.candidates,
    playableCandidates,
    loading: enabled && (!isCurrent || loading),
    errors: activePayload.errors,
    hasConfiguredSources,
    hasLocalEngine,
    refresh,
  };
}
