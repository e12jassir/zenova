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

const MANIFEST_TIMEOUT_MS = 12000;
const ENGINE_TEST_TIMEOUT_MS = 4000;
const STREAM_QUERY_TIMEOUT_MS = 15000;
const FALLBACK_TRACKERS = [
  "udp://tracker.opentrackr.org:1337/announce",
  "udp://open.stealth.si:80/announce",
  "udp://tracker.torrent.eu.org:451/announce",
  "udp://open.demonii.com:1337/announce",
  "udp://exodus.desync.com:6969/announce",
  "udp://tracker.bittor.pw:1337/announce",
  "udp://tracker.dler.org:6969/announce",
  "udp://explodie.org:6969/announce",
  "udp://tracker.tiny-vps.com:6969/announce",
  "udp://p4p.arenabg.com:1337/announce",
  "http://tracker.opentrackr.org:1337/announce",
  "http://tracker.bt4g.com:2095/announce",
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
    const cleanedTitle = title?.trim().replace(/[/\\]+/g, " ") || "";
    const safeLabel = cleanedTitle || `${hash}.mkv`;
    const extractedTrackers: string[] = [];
    if (Array.isArray(sources)) {
      for (const src of sources) {
        if (typeof src === "string" && src.startsWith("tracker:")) {
          const tracker = src.slice("tracker:".length).trim();
          if (tracker && !extractedTrackers.includes(tracker)) {
            extractedTrackers.push(tracker);
            if (extractedTrackers.length >= 12) break;
          }
        }
      }
    }
    const trackers = extractedTrackers.length > 0 ? extractedTrackers : FALLBACK_TRACKERS;
    const trParams = trackers.map((tr) => `&tr=${encodeURIComponent(tr)}`).join("");
    const magnet = `magnet:?xt=urn:btih:${encodeURIComponent(hash)}&dn=${encodeURIComponent(safeLabel)}${trParams}`;
    return `${base}/stream/${encodeURIComponent(safeLabel)}?link=${encodeURIComponent(magnet)}&index=${idx + 1}&play`;
  }
  return null;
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
  let base = manifestBaseUrl(manifestUrl);
  const isTorrentio = /^https?:\/\/torrentio\.strem\.fun(?:\/|$)/i.test(base);
  const isDefaultAddon = addon.id.startsWith("default-addon-");
  const hasLanguageSegment = base.includes("/language=");

  if (!isTorrentio || (!isDefaultAddon && hasLanguageSegment)) {
    return base;
  }

  const audio = prefs?.audio;
  if (audio === "latino") {
    if (/\/language=[^/]+/i.test(base)) {
      if (isDefaultAddon) {
        base = base.replace(/\/language=[^/]+/i, "/language=latino,spanish");
      }
    } else {
      base = `${base}/language=latino,spanish`;
    }
  } else if (audio === "castellano") {
    if (/\/language=[^/]+/i.test(base)) {
      if (isDefaultAddon) {
        base = base.replace(/\/language=[^/]+/i, "/language=spanish,latino");
      }
    } else {
      base = `${base}/language=spanish,latino`;
    }
  } else if (audio === "original" || audio === "any") {
    if (isDefaultAddon) {
      base = base.replace(/\/language=[^/]+/i, "");
    }
  }

  return base.replace(/\/+$/, "");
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
  const endpoint = `${base}/stream/${item.type}/${encodeURIComponent(streamId)}.json`;

  const response = await fetch(endpoint, {
    signal: AbortSignal.timeout(STREAM_QUERY_TIMEOUT_MS),
    headers: { Accept: "application/json" },
  });

  if (!response.ok) {
    throw new Error(`HTTP ${response.status}`);
  }

  const payload = (await response.json()) as StremioStreamResponse;
  const streams = Array.isArray(payload.streams) ? payload.streams : [];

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
  const errors: Array<{ addonName: string; reason: string }> = [];

  settled.forEach((result, idx) => {
    const addon = enabledAddons[idx];
    if (result.status === "fulfilled") {
      candidates.push(...result.value);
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
