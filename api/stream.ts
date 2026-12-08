import type { VercelRequest, VercelResponse } from "@vercel/node";
import { applyCors } from "./_lib/db.js";
import { proxiedStreamPath } from "./_lib/stream-sign.js";
import { ArchiveStreamResolver } from "../src/core/streams/resolvers/archive.resolver.js";
import { DemoStreamResolver } from "../src/core/streams/resolvers/demo.resolver.js";
import { StreamManager } from "../src/core/streams/stream.manager.js";
import type { IStreamResolver, StreamRequest } from "../src/core/streams/types.js";

/**
 * Resolución de fuentes directas.
 *
 * Este endpoint es el único lugar donde vive la lógica de scraping. El cliente
 * pide un título y recibe rutas ya firmadas hacia `/api/hls`; nunca ve la URL
 * upstream ni las cabeceras que el proveedor exige.
 *
 * Excepción: una fuente puede declarar `requiresProxy: false` (contenido público
 * y estable, como Internet Archive). Ahí la URL sí llega al cliente, porque no
 * hay token que proteger y el proxy solo agregaría bandwidth.
 */

const ID_PATTERN = /^[a-zA-Z0-9:_-]{2,40}$/;
const MAX_SOURCES = 6;
const WEB_PROBE_TTL_MS = 30 * 60 * 1000;
const WEB_PROBE_MAX_CACHE = 400;

interface PlayLatinProbePayload {
  readonly playlatinClean: boolean | null;
  readonly sourcesCount: number;
  readonly versions: readonly string[];
}

const playlatinProbeCache = new Map<string, { at: number; payload: PlayLatinProbePayload }>();

function extractHtmlAttr(html: string, attr: string): string {
  const match = new RegExp(`${attr}=["']([^"']+)["']`, "i").exec(html);
  return match ? match[1] : "";
}

async function probePlayLatinCleanSource(req: StreamRequest): Promise<PlayLatinProbePayload> {
  const s = req.season ?? 1;
  const e = req.episode ?? 1;
  const key = req.type === "series" ? `${req.imdbId}:${s}:${e}` : req.imdbId;
  const cached = playlatinProbeCache.get(key);
  if (cached && Date.now() - cached.at < WEB_PROBE_TTL_MS) {
    return cached.payload;
  }

  const encodedId = encodeURIComponent(req.imdbId.trim());
  const pageUrl =
    req.type === "series"
      ? `https://playlatinsrc.co/custom/serial/${encodedId}/${s}/${e}`
      : `https://playlatinsrc.co/custom/movie/${encodedId}`;

  try {
    const pageRes = await fetch(pageUrl, {
      signal: AbortSignal.timeout(3800),
      headers: {
        "User-Agent":
          "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
        Referer: "https://zenovaplus.vercel.app/",
      },
    });
    if (!pageRes.ok) {
      const dead: PlayLatinProbePayload = {
        playlatinClean: pageRes.status === 404 ? false : null,
        sourcesCount: 0,
        versions: [],
      };
      if (dead.playlatinClean === false) {
        playlatinProbeCache.set(key, { at: Date.now(), payload: dead });
      }
      return dead;
    }

    const html = await pageRes.text();
    const token = extractHtmlAttr(html, "data-resolve-token");
    if (!token) {
      const noToken: PlayLatinProbePayload = {
        playlatinClean: /unlimplay\.com/i.test(html) ? false : null,
        sourcesCount: 0,
        versions: [],
      };
      return noToken;
    }

    const rawCookies =
      typeof pageRes.headers.getSetCookie === "function"
        ? pageRes.headers
            .getSetCookie()
            .map((c) => c.split(";")[0])
            .join("; ")
        : (pageRes.headers.get("set-cookie") ?? "").split(";")[0];

    const resolveBody = {
      type: extractHtmlAttr(html, "data-type") || (req.type === "series" ? "tv" : "movie"),
      id: extractHtmlAttr(html, "data-id") || req.imdbId,
      season: extractHtmlAttr(html, "data-season") || (req.type === "series" ? String(s) : null),
      episode: extractHtmlAttr(html, "data-episode") || (req.type === "series" ? String(e) : null),
      mode: extractHtmlAttr(html, "data-mode") || "custom",
      token,
    };

    const resolveRes = await fetch("https://playlatinsrc.co/api/resolve", {
      method: "POST",
      signal: AbortSignal.timeout(3800),
      headers: {
        "Content-Type": "application/json",
        "User-Agent":
          "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
        Referer: pageUrl,
        Origin: "https://playlatinsrc.co",
        ...(rawCookies ? { Cookie: rawCookies } : {}),
      },
      body: JSON.stringify(resolveBody),
    });

    if (resolveRes.status === 404) {
      const notCarried: PlayLatinProbePayload = {
        playlatinClean: false,
        sourcesCount: 0,
        versions: [],
      };
      if (playlatinProbeCache.size >= WEB_PROBE_MAX_CACHE) {
        const oldest = playlatinProbeCache.keys().next().value;
        if (oldest) playlatinProbeCache.delete(oldest);
      }
      playlatinProbeCache.set(key, { at: Date.now(), payload: notCarried });
      return notCarried;
    }

    if (!resolveRes.ok) {
      return { playlatinClean: null, sourcesCount: 0, versions: [] };
    }

    const data = (await resolveRes.json()) as {
      ok?: boolean;
      sources?: Array<{ url?: string; version?: string }>;
    };
    const rawSources = Array.isArray(data?.sources) ? data.sources : [];
    const cleanSources = rawSources.filter(
      (src) => typeof src?.url === "string" && src.url.length > 0 && !/unlimplay\.com/i.test(src.url),
    );
    const versions = [
      ...new Set(
        cleanSources
          .map((src) => (typeof src.version === "string" ? src.version.toLowerCase() : "latino"))
          .filter(Boolean),
      ),
    ];

    const payload: PlayLatinProbePayload = {
      playlatinClean: Boolean(data?.ok) && cleanSources.length > 0,
      sourcesCount: cleanSources.length,
      versions,
    };
    if (playlatinProbeCache.size >= WEB_PROBE_MAX_CACHE) {
      const oldest = playlatinProbeCache.keys().next().value;
      if (oldest) playlatinProbeCache.delete(oldest);
    }
    playlatinProbeCache.set(key, { at: Date.now(), payload });
    return payload;
  } catch {
    return { playlatinClean: null, sourcesCount: 0, versions: [] };
  }
}

const buildManager = (): StreamManager => {
  // Archive sirve películas de dominio público: es el resolver real, siempre activo.
  const resolvers: IStreamResolver[] = [new ArchiveStreamResolver()];
  // El resolver de verificación solo existe si se pide explícitamente y queda
  // de último: nunca le gana a una película real.
  if (process.env.STREAM_DEMO_RESOLVER === "1") {
    resolvers.push(new DemoStreamResolver());
  }
  return new StreamManager(resolvers);
};

const manager = buildManager();

const parseRequest = (query: VercelRequest["query"]): StreamRequest | null => {
  const imdbId = typeof query.imdb === "string" ? query.imdb.trim() : "";
  if (!ID_PATTERN.test(imdbId)) return null;

  const type = query.type === "series" ? "series" : "movie";
  const season = Number.parseInt(String(query.season ?? ""), 10);
  const episode = Number.parseInt(String(query.episode ?? ""), 10);
  const year = Number.parseInt(String(query.year ?? ""), 10);
  const runtime = Number.parseInt(String(query.runtime ?? ""), 10);

  return {
    imdbId,
    type,
    season: Number.isFinite(season) && season > 0 ? season : undefined,
    episode: Number.isFinite(episode) && episode > 0 ? episode : undefined,
    year: Number.isFinite(year) && year > 1900 ? year : undefined,
    runtimeMinutes: Number.isFinite(runtime) && runtime > 0 ? runtime : undefined,
    title: typeof query.title === "string" ? query.title.trim() : undefined,
  };
};

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (applyCors(req, res)) return;
  if (req.method !== "GET") {
    return res.status(405).json({ error: "Método no permitido" });
  }

  const request = parseRequest(req.query);
  if (!request) {
    return res.status(400).json({ error: "Parámetros inválidos: se requiere `imdb`." });
  }

  if (req.query.webProbe === "1") {
    const probe = await probePlayLatinCleanSource(request);
    res.setHeader(
      "Cache-Control",
      probe.playlatinClean === null
        ? "public, s-maxage=60, stale-while-revalidate=120"
        : "public, s-maxage=1800, stale-while-revalidate=7200",
    );
    return res.status(200).json(probe);
  }

  try {
    const resolution = await manager.resolve(request);

    const sources = resolution.sources.slice(0, MAX_SOURCES).map((source) => ({
      providerId: source.providerId,
      providerName: source.providerName,
      kind: source.kind,
      quality: source.quality ?? null,
      language: source.language ?? null,
      /**
       * Un resolver puede declarar que su fuente es pública y estable
       * (`requiresProxy: false`). Ahí la URL sale tal cual: el navegador la pide
       * con `Range` sin gastar bandwidth del proxy. El resto se firma.
       */
      url: source.requiresProxy === false ? source.url : proxiedStreamPath(source.url),
      direct: source.requiresProxy === false,
      subtitles: source.subtitles ?? [],
    }));

    res.setHeader("Cache-Control", "public, s-maxage=300, stale-while-revalidate=600");

    return res.status(200).json({
      sources,
      attempts: resolution.attempts,
      /**
       * `true` cuando hay al menos un resolver real registrado (no el demo).
       */
      configured: manager.getAll().some((resolver) => resolver.id !== "demo"),
    });
  } catch (err) {
    if (err instanceof Error && err.message === "STREAM_SIGNING_SECRET_MISSING") {
      return res.status(503).json({ error: "Secreto de firma de stream no configurado en el servidor." });
    }
    console.error("[stream]", err);
    return res.status(500).json({ error: "Error interno al resolver stream." });
  }
}
