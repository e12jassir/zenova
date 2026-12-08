import type { ResolvedStreamSubtitle } from "../../lib/native-stream";
import { isNativeApp } from "../../lib/api";
import type {
  EpisodePointer,
  LocalEngineConfig,
  MediaItem,
  PlaybackPreferences,
  StremioAddonConfig,
} from "../../lib/types";
import {
  buildBadges,
  buildHumanLabel,
  parseStreamMetadata,
  scoreStreamCandidate,
} from "./stream.ranker";
import type {
  PlayableStreamCandidate,
  StremioManifest,
  StremioRawStream,
} from "./types";

const MANIFEST_TIMEOUT_MS = 10000;
const ENGINE_TEST_TIMEOUT_MS = 3500;
const STREAM_QUERY_TIMEOUT_MS = 3400;

/**
 * Verified live HTTP/HTTPS trackers placed FIRST so residential ISPs & CGNAT
 * routers that drop outbound UDP tracker packets (ports 1337/6969) still discover
 * 30-80+ peers in <1s over TCP/TLS, while preserving uTP hole-punching for peers.
 */
export const FALLBACK_TRACKERS = [
  "http://tracker.opentrackr.org:1337/announce",
  "http://tracker.dler.org:6969/announce",
  "http://tracker2.dler.org:80/announce",
  "http://tracker.dler.com:6969/announce",
  "http://open.tracker.cl:1337/announce",
  "http://tracker.renfei.net:8080/announce",
  "https://tracker.aburaya.live:443/announce",
  "https://t1.hloli.org:443/announce",
  "http://t.overflow.biz:6969/announce",
  "http://tracker.mywaifu.best:6969/announce",
  "https://tracker.pmman.tech:443/announce",
  "https://ht.therarbg.to:443/announce",
  "http://tracker.edkj.club:6969/announce",
  "https://track3r.site:443/announce",
  "udp://tracker.opentrackr.org:1337/announce",
  "udp://open.stealth.si:80/announce",
  "udp://open.demonii.com:1337/announce",
  "udp://exodus.desync.com:6969/announce",
] as const;

interface StremioStreamResponse {
  streams?: StremioRawStream[];
}

export function normalizeManifestUrl(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return "";

  let normalized = trimmed.replace(/^stremio:\/\//i, "https://");
  if (!/^https?:\/\//i.test(normalized)) {
    normalized = `https://${normalized}`;
  }

  try {
    const parsed = new URL(normalized);
    if (!parsed.pathname.toLowerCase().endsWith(".json")) {
      const cleanPath = parsed.pathname.replace(/\/+$/, "");
      parsed.pathname = `${cleanPath}/manifest.json`;
    }
    return parsed.toString();
  } catch {
    const [base, query] = normalized.split("?");
    const cleanBase = base.replace(/\/+$/, "");
    const withManifest = cleanBase.toLowerCase().endsWith(".json")
      ? cleanBase
      : `${cleanBase}/manifest.json`;
    return query ? `${withManifest}?${query}` : withManifest;
  }
}

export function manifestBaseUrl(manifestUrl: string): string {
  return manifestUrl
    .trim()
    .replace(/\/manifest\.json(?:\?.*)?$/i, "")
    .replace(/\/+$/, "");
}

function hasStreamResource(manifest: StremioManifest): boolean {
  if (!Array.isArray(manifest.resources)) return false;
  return manifest.resources.some((resource) => {
    if (typeof resource === "string") return resource === "stream";
    return Boolean(resource && typeof resource === "object" && resource.name === "stream");
  });
}

export async function fetchAddonManifest(rawUrl: string): Promise<StremioAddonConfig> {
  const manifestUrl = normalizeManifestUrl(rawUrl);
  if (!manifestUrl) {
    throw new Error("URL del manifest inválida.");
  }

  const response = await fetch(manifestUrl, {
    signal: AbortSignal.timeout(MANIFEST_TIMEOUT_MS),
    headers: { Accept: "application/json" },
  });

  if (!response.ok) {
    throw new Error(`No se pudo cargar el manifest (HTTP ${response.status}).`);
  }

  const manifest = (await response.json()) as Partial<StremioManifest>;
  if (!manifest || typeof manifest.id !== "string" || !manifest.id.trim()) {
    throw new Error("El manifest no contiene un identificador válido.");
  }
  if (typeof manifest.name !== "string" || !manifest.name.trim()) {
    throw new Error("El manifest no contiene un nombre válido.");
  }
  if (!hasStreamResource(manifest as StremioManifest)) {
    throw new Error("El manifest no declara soporte de streams.");
  }

  return {
    id: manifest.id.trim(),
    name: manifest.name.trim(),
    manifestUrl,
    description: typeof manifest.description === "string" ? manifest.description : undefined,
    logo: typeof manifest.logo === "string" ? manifest.logo : undefined,
    version: typeof manifest.version === "string" ? manifest.version : undefined,
    enabled: true,
    addedAt: Date.now(),
  };
}

export function normalizeEngineUrl(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return "";
  const withProto = /^https?:\/\//i.test(trimmed) ? trimmed : `http://${trimmed}`;
  return withProto.replace(/\/+$/, "");
}

export function resolveLocalEngineUrl(
  engine: LocalEngineConfig,
  infoHash: string,
  fileIdx?: number,
  title?: string,
  sources?: readonly string[],
): string | null {
  if (engine.kind === "none") return null;
  const base = normalizeEngineUrl(engine.url);
  const hash = infoHash.trim();
  if (!base || !hash) return null;

  const idx = fileIdx ?? 0;
  if (engine.kind === "stremio-service") {
    return `${base}/${encodeURIComponent(hash)}/${idx}`;
  }
  if (engine.kind === "torrserver") {
    const magnet = buildTorrServerMagnet(hash, title, sources);
    const cleanedTitle = title?.trim().replace(/[/\\]+/g, " ") || "";
    const safeLabel = cleanedTitle || `${hash}.mkv`;
    return `${base}/stream/${encodeURIComponent(safeLabel)}?link=${encodeURIComponent(magnet)}&index=${idx + 1}&play`;
  }
  return null;
}

export function buildTorrServerMagnet(
  infoHash: string,
  title?: string,
  sources?: readonly string[],
): string {
  const hash = infoHash.trim();
  const cleanedTitle = title?.trim().replace(/[/\\]+/g, " ") || "";
  const safeLabel = cleanedTitle || `${hash}.mkv`;
  const mergedTrackers: string[] = [...FALLBACK_TRACKERS];
  if (Array.isArray(sources)) {
    // Prioritize HTTP/HTTPS trackers from addon metadata first (ISP UDP-safe), then UDP
    const extraHttp: string[] = [];
    const extraOther: string[] = [];
    for (const src of sources) {
      if (typeof src === "string" && src.startsWith("tracker:")) {
        const tracker = src.slice("tracker:".length).trim();
        if (!tracker || mergedTrackers.includes(tracker)) continue;
        if (/^https?:\/\//i.test(tracker)) extraHttp.push(tracker);
        else extraOther.push(tracker);
      }
    }
    for (const tracker of [...extraHttp, ...extraOther]) {
      if (!mergedTrackers.includes(tracker)) {
        mergedTrackers.push(tracker);
        if (mergedTrackers.length >= 24) break;
      }
    }
  }
  const trParams = mergedTrackers.map((tr) => `&tr=${encodeURIComponent(tr)}`).join("");
  return `magnet:?xt=urn:btih:${encodeURIComponent(hash)}&dn=${encodeURIComponent(safeLabel)}${trParams}`;
}

export async function testLocalEngine(
  engine: LocalEngineConfig,
): Promise<{ ok: boolean; detail: string }> {
  if (engine.kind === "none") {
    return { ok: false, detail: "Sin motor local configurado" };
  }

  const base = normalizeEngineUrl(engine.url);
  if (!base) {
    return { ok: false, detail: "URL del motor local requerida" };
  }

  const endpoint = engine.kind === "torrserver" ? `${base}/echo` : `${base}/settings`;

  try {
    const response = await fetch(endpoint, {
      signal: AbortSignal.timeout(ENGINE_TEST_TIMEOUT_MS),
      headers: { Accept: "application/json, text/plain, */*" },
    });

    if (!response.ok) {
      return { ok: false, detail: `HTTP ${response.status}` };
    }

    const detail =
      engine.kind === "torrserver"
        ? "TorrServer conectado"
        : "Stremio Service conectado";
    return { ok: true, detail };
  } catch (err: unknown) {
    const detail =
      err instanceof Error ? err.message : "No se pudo conectar con el motor local";
    return { ok: false, detail };
  }
}

function buildProxiedUrl(
  rawUrl: string,
  proxyHeaders: Record<string, string>,
  streamProxyUrl: string,
): string {
  const cleanProxy = streamProxyUrl.trim().replace(/\/+$/, "");
  const params = new URLSearchParams({
    url: rawUrl,
    headers: JSON.stringify(proxyHeaders),
  });
  const separator = cleanProxy.includes("?") ? "&" : "?";
  return `${cleanProxy}${separator}${params.toString()}`;
}

function mapRawStreamToCandidate(
  raw: StremioRawStream,
  index: number,
  addon: StremioAddonConfig,
  item: MediaItem,
  localEngine: LocalEngineConfig,
  streamProxyUrl: string | undefined,
  prefs: PlaybackPreferences,
): PlayableStreamCandidate | null {
  const rawUrl = raw.url?.trim();
  const infoHash = raw.infoHash?.trim();
  if (!rawUrl && !infoHash) return null;

  const meta = parseStreamMetadata(raw);
  const proxyRequestHeaders = raw.behaviorHints?.proxyHeaders?.request;
  const hasProxyHeaders = Boolean(
    proxyRequestHeaders && Object.keys(proxyRequestHeaders).length > 0,
  );
  const isNative = isNativeApp();

  let streamUrl: string | null = null;
  let kind: PlayableStreamCandidate["kind"] = "mp4";
  let requiresLocalEngine = false;
  let requiresProxy = false;

  if (rawUrl) {
    kind =
      meta.container === "hls" || /\.m3u8(?:$|\?|&|#)|\/hls\b|format=hls/i.test(rawUrl)
        ? "hls"
        : "mp4";
    if (hasProxyHeaders && proxyRequestHeaders) {
      if (isNative) {
        // ExoPlayer sends requestHeaders natively without CORS.
        streamUrl = rawUrl;
      } else {
        requiresProxy = true;
        streamUrl = streamProxyUrl?.trim()
          ? buildProxiedUrl(rawUrl, proxyRequestHeaders, streamProxyUrl)
          : rawUrl;
      }
    } else {
      streamUrl = rawUrl;
    }
  } else if (infoHash) {
    requiresLocalEngine = true;
    streamUrl = resolveLocalEngineUrl(
      localEngine,
      infoHash,
      raw.fileIdx,
      raw.behaviorHints?.filename || item.title,
      raw.sources,
    );
  }

  const subtitles = Array.isArray(raw.subtitles)
    ? raw.subtitles
        .filter((s) => typeof s?.url === "string" && /^https?:\/\//i.test(s.url))
        .map((s) => ({
          url: s.url as string,
          lang: (s.lang || "es").slice(0, 8),
          label: (s.lang || "Subtítulo").toUpperCase(),
        }))
    : [];

  const rawDetails = [raw.name, raw.title, raw.description]
    .filter((v): v is string => typeof v === "string" && v.trim().length > 0)
    .map((v) => v.trim())
    .join(" · ");

  const label = buildHumanLabel(meta, addon.name, raw);
  const badges = buildBadges(meta, "stremio-addon", requiresLocalEngine);
  const score = scoreStreamCandidate(
    meta,
    Boolean(streamUrl),
    "stremio-addon",
    prefs,
    Boolean(streamProxyUrl?.trim()),
    isNative,
  );

  return {
    id: `${addon.id}:${index}:${infoHash ?? rawUrl ?? "stream"}`,
    sourceType: "stremio-addon",
    addonId: addon.id,
    addonName: addon.name,
    label,
    rawDetails,
    streamUrl,
    kind,
    infoHash: infoHash || undefined,
    fileIdx: raw.fileIdx,
    filename: raw.behaviorHints?.filename?.trim() || undefined,
    sources: raw.sources,
    requiresLocalEngine,
    requiresProxy,
    requestHeaders: hasProxyHeaders ? proxyRequestHeaders : undefined,
    subtitles,
    meta,
    score,
    badges,
  };
}

function normalizeAddonBaseUrl(
  manifestUrl: string,
  addon: StremioAddonConfig,
  prefs?: PlaybackPreferences,
): string {
  const base = manifestBaseUrl(manifestUrl);
  const isTorrentio = /^https?:\/\/torrentio\.strem\.fun(?:\/|$)/i.test(base);
  const isDefaultAddon = addon.id.startsWith("default-addon-");
  const audio = prefs?.audio;
  const targetLangParam =
    audio === "latino"
      ? "language=latino,spanish"
      : audio === "castellano"
        ? "language=spanish,latino"
        : null;

  const ensureSeedersSort = (seg: string): string => {
    if (!isDefaultAddon || /(?:^|\|)sort=[^/|]+/i.test(seg)) return seg;
    return seg ? `sort=seeders|${seg}` : "sort=seeders";
  };

  const updateSegment = (segment: string): string | null => {
    const cleanSegment = segment.replace(/^\/+|\/+$/g, "");
    const hasLanguageSegment = /(?:^|\|)language=[^/|]+/i.test(cleanSegment);
    if (!isTorrentio || (!isDefaultAddon && hasLanguageSegment)) {
      return null;
    }

    if (targetLangParam) {
      if (hasLanguageSegment) {
        return ensureSeedersSort(
          cleanSegment.replace(/(^|\|)language=[^/|]+/i, `$1${targetLangParam}`),
        );
      }
      return ensureSeedersSort(
        cleanSegment ? `${cleanSegment}|${targetLangParam}` : targetLangParam,
      );
    }

    if ((audio === "original" || audio === "any") && isDefaultAddon && hasLanguageSegment) {
      const stripped = cleanSegment
        .replace(/(?:^|\|)language=[^/|]+/gi, "")
        .replace(/^\|+|\|+$/g, "")
        .replace(/\|{2,}/g, "|");
      return ensureSeedersSort(stripped);
    }

    return ensureSeedersSort(cleanSegment);
  };

  try {
    const parsed = new URL(base);
    const nextSegment = updateSegment(parsed.pathname);
    if (nextSegment === null) return base;
    parsed.pathname = nextSegment ? `/${nextSegment}` : "";
    return parsed.toString().replace(/\/+$/, "");
  } catch {
    const protoMatch = /^(https?:\/\/[^/]+)(.*)$/i.exec(base);
    if (!protoMatch) return base;
    const [, origin, restPath] = protoMatch;
    const nextSegment = updateSegment(restPath);
    if (nextSegment === null) return base;
    return (nextSegment ? `${origin}/${nextSegment}` : origin).replace(/\/+$/, "");
  }
}

async function fetchStreamEndpoint(endpoint: string): Promise<StremioRawStream[]> {
  const response = await fetch(endpoint, {
    signal: AbortSignal.timeout(STREAM_QUERY_TIMEOUT_MS),
    headers: { Accept: "application/json" },
  });

  if (!response.ok) {
    throw new Error(`HTTP ${response.status}`);
  }

  const payload = (await response.json()) as StremioStreamResponse;
  return Array.isArray(payload.streams) ? payload.streams : [];
}

async function querySingleAddon(
  addon: StremioAddonConfig,
  item: MediaItem,
  streamId: string,
  localEngine: LocalEngineConfig,
  streamProxyUrl: string | undefined,
  prefs: PlaybackPreferences,
): Promise<PlayableStreamCandidate[]> {
  const base = normalizeAddonBaseUrl(addon.manifestUrl, addon, prefs);
  const encodedId = encodeURIComponent(streamId);
  const endpoint = `${base}/stream/${item.type}/${encodedId}.json`;
  const isFilteredTorrentio =
    /^https?:\/\/torrentio\.strem\.fun\/.+/i.test(base);
  const rootTorrentioEndpoint = `https://torrentio.strem.fun/sort=seeders/stream/${item.type}/${encodedId}.json`;

  let streams: StremioRawStream[] = [];
  let lastError: unknown = null;

  if (isFilteredTorrentio && rootTorrentioEndpoint !== endpoint) {
    const [filteredRes, rootRes] = await Promise.allSettled([
      fetchStreamEndpoint(endpoint),
      fetchStreamEndpoint(rootTorrentioEndpoint),
    ]);
    const combined: StremioRawStream[] = [];
    const seenKeys = new Set<string>();
    const pushUnique = (list: StremioRawStream[]) => {
      for (const s of list) {
        const key = s.infoHash
          ? `btih:${s.infoHash.trim().toLowerCase()}:${s.fileIdx ?? ""}`
          : s.url
            ? `url:${s.url.trim()}`
            : "";
        if (key && seenKeys.has(key)) continue;
        if (key) seenKeys.add(key);
        combined.push(s);
      }
    };
    if (filteredRes.status === "fulfilled") pushUnique(filteredRes.value);
    else lastError = filteredRes.reason;
    if (rootRes.status === "fulfilled") {
      pushUnique(rootRes.value);
      lastError = null;
    } else if (combined.length === 0) {
      lastError = lastError ?? rootRes.reason;
    }
    streams = combined;
  } else {
    try {
      streams = await fetchStreamEndpoint(endpoint);
    } catch (err) {
      lastError = err;
    }
  }

  if (streams.length === 0 && lastError) {
    throw lastError;
  }

  return streams
    .map((raw, index) =>
      mapRawStreamToCandidate(
        raw,
        index,
        addon,
        item,
        localEngine,
        streamProxyUrl,
        prefs,
      ),
    )
    .filter((c): c is PlayableStreamCandidate => c !== null);
}

export async function queryStremioAddons(
  addons: readonly StremioAddonConfig[],
  item: MediaItem,
  episode: EpisodePointer | undefined,
  localEngine: LocalEngineConfig,
  streamProxyUrl: string | undefined,
  prefs: PlaybackPreferences,
): Promise<{
  candidates: PlayableStreamCandidate[];
  errors: Array<{ addonName: string; reason: string }>;
}> {
  const enabledAddons = addons.filter((a) => a.enabled);
  if (enabledAddons.length === 0) {
    return { candidates: [], errors: [] };
  }

  const streamId =
    item.type === "series"
      ? `${item.id}:${episode?.season ?? 1}:${episode?.episode ?? 1}`
      : item.id;

  const settled = await Promise.allSettled(
    enabledAddons.map((addon) =>
      querySingleAddon(
        addon,
        item,
        streamId,
        localEngine,
        streamProxyUrl,
        prefs,
      ),
    ),
  );

  const candidates: PlayableStreamCandidate[] = [];
  const seenSwarms = new Set<string>();
  const errors: Array<{ addonName: string; reason: string }> = [];

  settled.forEach((result, idx) => {
    const addon = enabledAddons[idx];
    if (result.status === "fulfilled") {
      for (const cand of result.value) {
        const swarmKey = cand.infoHash
          ? `btih:${cand.infoHash.toLowerCase()}`
          : cand.streamUrl
            ? `url:${cand.streamUrl}`
            : cand.id;
        if (seenSwarms.has(swarmKey)) continue;
        seenSwarms.add(swarmKey);
        candidates.push(cand);
      }
    } else {
      const reason =
        result.reason instanceof Error
          ? result.reason.message
          : "Error al consultar addon";
      errors.push({ addonName: addon.name, reason });
    }
  });

  return { candidates, errors };
}

const SUBTITLES_TIMEOUT_MS = 6000;
const MAX_EXTERNAL_SUBTITLES = 12;

interface OpenSubtitlesResponse {
  subtitles?: Array<{
    id?: string;
    url?: string;
    lang?: string;
  }>;
}

function normalizeSubtitleTrack(rawLang: string | undefined): {
  lang: string;
  label: string;
  rank: number;
} {
  const code = (rawLang || "").trim().toLowerCase();
  if (
    code === "es-419" ||
    code === "lat" ||
    code === "es-la" ||
    code === "es-mx" ||
    code === "spl"
  ) {
    return { lang: "es", label: "Español (Latam)", rank: 0 };
  }
  if (code === "spa" || code === "es" || code === "es-es") {
    return { lang: "es", label: "Español", rank: 0 };
  }
  if (code === "eng" || code === "en" || code === "en-us" || code === "en-gb") {
    return { lang: "en", label: "English", rank: 1 };
  }
  if (code === "pob" || code === "pt-br") {
    return { lang: "pt-BR", label: "Português (Brasil)", rank: 2 };
  }
  if (code === "por" || code === "pt") {
    return { lang: "pt", label: "Português", rank: 2 };
  }
  if (code === "fre" || code === "fra" || code === "fr") {
    return { lang: "fr", label: "Français", rank: 2 };
  }
  if (code === "ger" || code === "deu" || code === "de") {
    return { lang: "de", label: "Deutsch", rank: 2 };
  }
  if (code === "ita" || code === "it") {
    return { lang: "it", label: "Italiano", rank: 2 };
  }
  return {
    lang: code ? code.slice(0, 8) : "und",
    label: code ? code.toUpperCase() : "Subtítulo",
    rank: 2,
  };
}

export async function fetchStremioSubtitles(
  type: "movie" | "series",
  imdbId: string,
  episode?: EpisodePointer,
): Promise<ResolvedStreamSubtitle[]> {
  const cleanId = imdbId.trim();
  if (!cleanId) return [];

  const streamId =
    type === "series"
      ? `${cleanId}:${episode?.season ?? 1}:${episode?.episode ?? 1}`
      : cleanId;
  const endpoint = `https://opensubtitles-v3.strem.io/subtitles/${type}/${encodeURIComponent(streamId)}.json`;

  try {
    const response = await fetch(endpoint, {
      signal: AbortSignal.timeout(SUBTITLES_TIMEOUT_MS),
      headers: { Accept: "application/json" },
    });
    if (!response.ok) return [];

    const payload = (await response.json()) as OpenSubtitlesResponse;
    if (!Array.isArray(payload.subtitles)) return [];

    const seenUrls = new Set<string>();
    const normalized: Array<{ track: ResolvedStreamSubtitle; rank: number; order: number }> = [];

    for (const sub of payload.subtitles) {
      const url = typeof sub?.url === "string" ? sub.url.trim() : "";
      if (!url || !/^https?:\/\//i.test(url) || seenUrls.has(url)) continue;
      seenUrls.add(url);

      const { lang, label, rank } = normalizeSubtitleTrack(sub.lang);
      normalized.push({
        track: { url, lang, label },
        rank,
        order: normalized.length,
      });
    }

    normalized.sort((a, b) => a.rank - b.rank || a.order - b.order);
    return normalized.slice(0, MAX_EXTERNAL_SUBTITLES).map((entry) => entry.track);
  } catch {
    return [];
  }
}

const VIDEO_FILE_RE = /\.(mkv|mp4|avi|mov|m4v|webm|ts|m2ts)$/i;
const SAMPLE_FILE_RE = /\bsample\b/i;

function basenameOf(filePath: string): string {
  const parts = filePath.split(/[/\\]/);
  return parts[parts.length - 1] ?? filePath;
}

function normalizeFilenameForMatch(name: string): string {
  return name.toLowerCase().replace(/[._\-\s]+/g, " ").trim();
}

export function matchTorrServerFileId(
  files: ReadonlyArray<{ id: number; path: string; length?: number }>,
  opts: {
    targetFilename?: string;
    season?: number;
    episode?: number;
    isMovie: boolean;
    fallbackFileIdx?: number;
  },
): number | null {
  const videoFiles = files.filter((f) => VIDEO_FILE_RE.test(f.path));
  if (videoFiles.length === 0) return null;

  const nonSample = videoFiles.filter((f) => !SAMPLE_FILE_RE.test(f.path));
  const candidates = nonSample.length > 0 ? nonSample : videoFiles;

  const targetRaw = opts.targetFilename?.trim();
  if (targetRaw) {
    const targetBase = basenameOf(targetRaw).trim().toLowerCase();
    if (targetBase) {
      const exact = candidates.find(
        (f) => basenameOf(f.path).trim().toLowerCase() === targetBase,
      );
      if (exact) return exact.id;

      const targetNorm = normalizeFilenameForMatch(targetBase);
      const normMatch = candidates.find(
        (f) => normalizeFilenameForMatch(basenameOf(f.path)) === targetNorm,
      );
      if (normMatch) return normMatch.id;
    }
  }

  if (!opts.isMovie && opts.season !== undefined && opts.episode !== undefined) {
    const s = opts.season;
    const e = opts.episode;
    const patterns = [
      new RegExp(`(?:^|[^a-z0-9])s0?${s}[ ._-]*e0?${e}(?!\\d)`, "i"),
      new RegExp(`(?:^|[^a-z0-9])${s}x0?${e}(?!\\d)`, "i"),
      new RegExp(`cap\\.?\\s*${s}${String(e).padStart(2, "0")}(?!\\d)`, "i"),
      new RegExp(`season\\s*0?${s}.*?(?:ep(?:isode)?|e)\\s*0?${e}(?!\\d)`, "i"),
    ];

    for (const pattern of patterns) {
      const byBase = candidates.find((f) => pattern.test(basenameOf(f.path)));
      if (byBase) return byBase.id;
      const byPath = candidates.find((f) => pattern.test(f.path));
      if (byPath) return byPath.id;
    }

    const detectedSeasons = new Set<number>();
    for (const f of candidates) {
      for (const match of f.path.matchAll(/(?:^|[^a-z0-9])s0*(\d+)(?=[^a-z0-9]|e\d|$)/gi)) {
        detectedSeasons.add(Number.parseInt(match[1], 10));
      }
    }
    if (detectedSeasons.size === 0 || (detectedSeasons.size === 1 && detectedSeasons.has(s))) {
      const standaloneEp = new RegExp(`(?:^|[^a-z0-9])(?:e|ep\\.?\\s*)0?${e}(?!\\d)`, "i");
      const byBase = candidates.find((f) => standaloneEp.test(basenameOf(f.path)));
      if (byBase) return byBase.id;
      const byPath = candidates.find((f) => standaloneEp.test(f.path));
      if (byPath) return byPath.id;
    }
  }

  if (opts.isMovie) {
    let largest = candidates[0];
    for (let i = 1; i < candidates.length; i++) {
      if ((candidates[i].length ?? 0) > (largest.length ?? 0)) {
        largest = candidates[i];
      }
    }
    return largest.id;
  }

  if (opts.fallbackFileIdx !== undefined) {
    const byIdx = candidates.find((f) => f.id === opts.fallbackFileIdx! + 1);
    if (byIdx) return byIdx.id;
  }

  return candidates[0].id;
}

export async function dropTorrServerTorrent(engineUrl: string, hash: string): Promise<void> {
  const base = normalizeEngineUrl(engineUrl);
  const cleanHash = hash.trim();
  if (!base || !cleanHash) return;

  try {
    await fetch(`${base}/torrents`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "drop", hash: cleanHash }),
      signal: AbortSignal.timeout(1500),
    });
  } catch {
    // Ignore cleanup errors when TorrServer is unreachable or already stopped.
  }
}

let lastWarmedHash: { engineBase: string; hash: string } | null = null;

/**
 * Pre-warms torrent metadata (`file_stats`) and HTTP tracker / uTP peer handshakes
 * inside TorrServer without reading `/stream/...&play` (zero video chunk bandwidth),
 * so pressing Reproducir starts ExoPlayer immediately.
 */
export async function warmTorrServerCandidate(
  engine: LocalEngineConfig,
  candidate: PlayableStreamCandidate | undefined,
): Promise<void> {
  if (engine.kind !== "torrserver" || !candidate?.infoHash) return;
  const base = normalizeEngineUrl(engine.url);
  const hash = candidate.infoHash.trim().toLowerCase();
  if (!base || !hash) return;

  if (lastWarmedHash && lastWarmedHash.hash === hash && lastWarmedHash.engineBase === base) {
    return;
  }
  if (lastWarmedHash && lastWarmedHash.hash !== hash) {
    void dropTorrServerTorrent(lastWarmedHash.engineBase, lastWarmedHash.hash);
  }
  lastWarmedHash = { engineBase: base, hash };

  const magnet = buildTorrServerMagnet(hash, candidate.filename || candidate.label, candidate.sources);
  try {
    await fetch(`${base}/torrents`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "add", link: magnet, save_to_db: false }),
      signal: AbortSignal.timeout(2500),
    });
  } catch {
    // Ignore pre-warm errors while TorrServer is still starting up.
  }
}
