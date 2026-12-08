import type { Episode, MediaType, MetaDetails } from "./types";

const TMDB_ADDON_ES_BASE =
  "https://tmdb.elfhosted.com/%7B%22language%22%3A%22es-MX%22%7D";
const TMDB_V3_BASE = "https://api.themoviedb.org/3";

const CACHE_TTL_MS = 30 * 60 * 1000;
const MISS_TTL_MS = 2 * 60 * 1000;
const TIMEOUT_MS = 3200;
const MAX_TMDB_V3_SEASONS = 12;

const GENERIC_EPISODE_TITLE_RE = /^(?:episodio|episode)\s+\d+$/i;

type RawRecord = Record<string, unknown>;

interface SpanishEpisodeOverlay {
  readonly title?: string;
  readonly overview?: string;
}

interface SpanishOverlay {
  readonly title?: string;
  readonly synopsis?: string;
  readonly episodes?: ReadonlyMap<string, SpanishEpisodeOverlay>;
}

interface CacheEntry {
  readonly value: SpanishOverlay | null;
  readonly expires: number;
}

const overlayCache = new Map<string, CacheEntry>();
const inFlightRequests = new Map<string, Promise<SpanishOverlay | null>>();

const isRecord = (v: unknown): v is RawRecord =>
  typeof v === "object" && v !== null && !Array.isArray(v);

const cleanText = (v: unknown): string => (typeof v === "string" ? v.trim() : "");

const nonNegInt = (v: unknown): number | null => {
  const n = typeof v === "number" ? v : Number.parseInt(cleanText(v), 10);
  return Number.isFinite(n) && n >= 0 ? Math.trunc(n) : null;
};

const episodeCoordKey = (season: number, episode: number): string =>
  `${season}:${episode}`;

const cacheKeyOf = (type: MediaType, id: string): string => `${type}:${id}`;

const isSupportedExternalId = (id: string): boolean =>
  id.startsWith("tt") || id.startsWith("tmdb:");

function getConfiguredTmdbApiKey(): string {
  const raw = (import.meta.env.VITE_TMDB_API_KEY as string | undefined) ?? "";
  return raw.trim();
}

async function fetchJsonWithTimeout(
  url: string,
  timeoutMs: number,
): Promise<unknown | null> {
  if (timeoutMs <= 120) return null;
  const controller = new AbortController();
  const timer = globalThis.setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      signal: controller.signal,
      headers: { Accept: "application/json" },
    });
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  } finally {
    globalThis.clearTimeout(timer);
  }
}

function parseTmdbAddonPayload(
  raw: unknown,
  type: MediaType,
): SpanishOverlay | null {
  if (!isRecord(raw) || !isRecord(raw.meta)) return null;
  const meta = raw.meta;

  const title = cleanText(meta.name) || undefined;
  const synopsis = cleanText(meta.description) || undefined;

  let episodes: Map<string, SpanishEpisodeOverlay> | undefined;
  if (type === "series" && Array.isArray(meta.videos)) {
    const epMap = new Map<string, SpanishEpisodeOverlay>();
    for (const v of meta.videos) {
      if (!isRecord(v)) continue;
      const season = nonNegInt(v.season);
      const episode = nonNegInt(v.episode) ?? nonNegInt(v.number);
      if (season === null || episode === null) continue;

      const epTitle = cleanText(v.name) || cleanText(v.title) || undefined;
      const epOverview =
        cleanText(v.overview) || cleanText(v.description) || undefined;
      if (!epTitle && !epOverview) continue;

      epMap.set(episodeCoordKey(season, episode), {
        title: epTitle,
        overview: epOverview,
      });
    }
    if (epMap.size > 0) episodes = epMap;
  }

  if (!title && !synopsis && !episodes) return null;
  return { title, synopsis, episodes };
}

async function fetchFromTmdbAddon(
  type: MediaType,
  id: string,
  timeoutMs: number,
): Promise<SpanishOverlay | null> {
  const endpoint = `${TMDB_ADDON_ES_BASE}/meta/${type}/${encodeURIComponent(id)}.json`;
  const raw = await fetchJsonWithTimeout(endpoint, timeoutMs);
  return parseTmdbAddonPayload(raw, type);
}

async function fetchFromTmdbApiV3(
  type: MediaType,
  imdbId: string,
  seasons: readonly number[],
  apiKey: string,
  timeoutMs: number,
): Promise<SpanishOverlay | null> {
  if (!imdbId.startsWith("tt") || !apiKey) return null;
  const deadline = Date.now() + timeoutMs;

  const findUrl =
    `${TMDB_V3_BASE}/find/${encodeURIComponent(imdbId)}` +
    `?external_source=imdb_id&language=es-MX&api_key=${encodeURIComponent(apiKey)}`;
  const findRaw = await fetchJsonWithTimeout(findUrl, deadline - Date.now());
  if (!isRecord(findRaw)) return null;

  const listKey = type === "series" ? "tv_results" : "movie_results";
  const results = Array.isArray(findRaw[listKey]) ? findRaw[listKey] : [];
  const match = results.find(isRecord);
  if (!match) return null;

  const tmdbId = nonNegInt(match.id);
  const title =
    cleanText(type === "series" ? match.name : match.title) || undefined;
  const synopsis = cleanText(match.overview) || undefined;

  let episodes: Map<string, SpanishEpisodeOverlay> | undefined;
  if (type === "series" && tmdbId !== null && seasons.length > 0) {
    const remaining = deadline - Date.now();
    if (remaining > 250) {
      const targetSeasons = seasons.slice(0, MAX_TMDB_V3_SEASONS);
      const seasonPayloads = await Promise.all(
        targetSeasons.map((season) => {
          const seasonUrl =
            `${TMDB_V3_BASE}/tv/${tmdbId}/season/${season}` +
            `?language=es-MX&api_key=${encodeURIComponent(apiKey)}`;
          return fetchJsonWithTimeout(seasonUrl, remaining).then((data) => ({
            season,
            data,
          }));
        }),
      );

      const epMap = new Map<string, SpanishEpisodeOverlay>();
      for (const { season, data } of seasonPayloads) {
        if (!isRecord(data) || !Array.isArray(data.episodes)) continue;
        for (const ep of data.episodes) {
          if (!isRecord(ep)) continue;
          const episodeNum = nonNegInt(ep.episode_number);
          if (episodeNum === null) continue;
          const epTitle = cleanText(ep.name) || undefined;
          const epOverview = cleanText(ep.overview) || undefined;
          if (!epTitle && !epOverview) continue;
          epMap.set(episodeCoordKey(season, episodeNum), {
            title: epTitle,
            overview: epOverview,
          });
        }
      }
      if (epMap.size > 0) episodes = epMap;
    }
  }

  if (!title && !synopsis && !episodes) return null;
  return { title, synopsis, episodes };
}

function resolveSpanishOverlay(
  type: MediaType,
  id: string,
  seasons: readonly number[],
): Promise<SpanishOverlay | null> {
  const cleanId = id.trim();
  if (!cleanId || !isSupportedExternalId(cleanId)) {
    return Promise.resolve(null);
  }

  const key = cacheKeyOf(type, cleanId);
  const hit = overlayCache.get(key);
  if (hit && hit.expires > Date.now()) {
    return Promise.resolve(hit.value);
  }

  const pending = inFlightRequests.get(key);
  if (pending) return pending;

  const task = (async (): Promise<SpanishOverlay | null> => {
    const deadline = Date.now() + TIMEOUT_MS;
    let overlay = await fetchFromTmdbAddon(type, cleanId, TIMEOUT_MS);

    if (!overlay) {
      const apiKey = getConfiguredTmdbApiKey();
      const remaining = deadline - Date.now();
      if (apiKey && remaining > 250) {
        overlay = await fetchFromTmdbApiV3(
          type,
          cleanId,
          seasons,
          apiKey,
          remaining,
        );
      }
    }

    overlayCache.set(key, {
      value: overlay,
      expires: Date.now() + (overlay ? CACHE_TTL_MS : MISS_TTL_MS),
    });
    return overlay;
  })()
    .catch(() => null)
    .finally(() => {
      inFlightRequests.delete(key);
    });

  inFlightRequests.set(key, task);
  return task;
}

/**
 * Starts the Spanish metadata request ahead of time so it can overlap with Cinemeta.
 */
export function prefetchSpanishMeta(type: MediaType, id: string): void {
  void resolveSpanishOverlay(type, id, []);
}

function mergeEpisode(
  episode: Episode,
  overlayMap: ReadonlyMap<string, SpanishEpisodeOverlay>,
): Episode {
  const esEp = overlayMap.get(episodeCoordKey(episode.season, episode.episode));
  if (!esEp) return episode;

  let nextTitle = episode.title;
  if (esEp.title) {
    const esIsGeneric = GENERIC_EPISODE_TITLE_RE.test(esEp.title);
    const baseHasRealTitle =
      episode.title.trim().length > 0 &&
      !GENERIC_EPISODE_TITLE_RE.test(episode.title.trim());
    if (!esIsGeneric || !baseHasRealTitle) {
      nextTitle = esEp.title;
    }
  }

  const nextOverview = esEp.overview || episode.overview;
  if (nextTitle === episode.title && nextOverview === episode.overview) {
    return episode;
  }

  return {
    ...episode,
    title: nextTitle,
    overview: nextOverview,
  };
}

/**
 * Overlays verified Spanish (es-MX) synopsis, title, and episode metadata onto
 * a Cinemeta MetaDetails payload. Always falls back silently to `base` on error
 * or timeout so playback and detail rendering are never blocked.
 */
export async function enrichMetaWithSpanish(
  base: MetaDetails,
): Promise<MetaDetails> {
  try {
    const seasons =
      base.item.type === "series" && base.episodes.length > 0
        ? Array.from(
            new Set(base.episodes.map((ep) => ep.season).filter((s) => s > 0)),
          ).sort((a, b) => a - b)
        : [];

    const overlay = await resolveSpanishOverlay(
      base.item.type,
      base.item.id,
      seasons,
    );
    if (!overlay) return base;

    const nextTitle = overlay.title || base.item.title;
    const nextSynopsis = overlay.synopsis || base.item.synopsis;
    const nextItem =
      nextTitle === base.item.title && nextSynopsis === base.item.synopsis
        ? base.item
        : {
            ...base.item,
            title: nextTitle,
            synopsis: nextSynopsis,
          };

    const nextEpisodes =
      overlay.episodes && base.episodes.length > 0
        ? base.episodes.map((ep) => mergeEpisode(ep, overlay.episodes!))
        : base.episodes;

    if (nextItem === base.item && nextEpisodes === base.episodes) {
      return base;
    }

    return {
      item: nextItem,
      episodes: nextEpisodes,
    };
  } catch {
    return base;
  }
}
