import { useEffect, useState } from "react";
import { apiUrl, isNativeApp } from "./api";
import type { EpisodePointer, MediaItem } from "./types";

export interface WebProbeResult {
  readonly playlatinClean: boolean | null;
  readonly sourcesCount: number;
  readonly versions: readonly string[];
}

const PROBE_TTL_MS = 30 * 60 * 1000;
const PROBE_TIMEOUT_MS = 4200;

const UNKNOWN_PROBE: WebProbeResult = {
  playlatinClean: null,
  sourcesCount: 0,
  versions: [],
};

const probeCache = new Map<string, { at: number; result: WebProbeResult }>();
const probeInFlight = new Map<string, Promise<WebProbeResult>>();

function probeKeyOf(item: MediaItem, episode?: EpisodePointer): string {
  return item.type === "series"
    ? `${item.id}:${episode?.season ?? 1}:${episode?.episode ?? 1}`
    : item.id;
}

async function fetchWebProbe(
  item: MediaItem,
  episode?: EpisodePointer,
): Promise<WebProbeResult> {
  const params = new URLSearchParams({
    imdb: item.id,
    type: item.type,
    webProbe: "1",
  });
  if (item.type === "series") {
    params.set("season", String(episode?.season ?? 1));
    params.set("episode", String(episode?.episode ?? 1));
  }

  try {
    const res = await fetch(apiUrl(`/api/stream?${params.toString()}`), {
      signal: AbortSignal.timeout(PROBE_TIMEOUT_MS),
      headers: { Accept: "application/json" },
    });
    if (!res.ok) return UNKNOWN_PROBE;
    const data = (await res.json()) as Partial<WebProbeResult>;
    return {
      playlatinClean:
        typeof data.playlatinClean === "boolean" ? data.playlatinClean : null,
      sourcesCount: typeof data.sourcesCount === "number" ? data.sourcesCount : 0,
      versions: Array.isArray(data.versions) ? data.versions : [],
    };
  } catch {
    return UNKNOWN_PROBE;
  }
}

export function getCachedWebProbe(
  item: MediaItem,
  episode?: EpisodePointer,
): WebProbeResult | null {
  const key = probeKeyOf(item, episode);
  const hit = probeCache.get(key);
  if (hit && Date.now() - hit.at < PROBE_TTL_MS) {
    return hit.result;
  }
  return null;
}

export function recordPlayLatinVerdict(
  item: MediaItem,
  episode: EpisodePointer | undefined,
  clean: boolean,
): void {
  const key = probeKeyOf(item, episode);
  const prev = probeCache.get(key)?.result;
  probeCache.set(key, {
    at: Date.now(),
    result: {
      playlatinClean: clean,
      sourcesCount: clean ? Math.max(1, prev?.sourcesCount ?? 1) : 0,
      versions: prev?.versions ?? (clean ? ["latino"] : []),
    },
  });
}

/**
 * Prefetches clean-source availability on Web before the user clicks Reproducir,
 * so titles missing from PlayLatin skip the unlimplay 3-ad wall in 0ms.
 */
export function prefetchWebPlayback(item: MediaItem, episode?: EpisodePointer): void {
  if (isNativeApp()) return;
  const key = probeKeyOf(item, episode);
  const hit = probeCache.get(key);
  if (hit && Date.now() - hit.at < PROBE_TTL_MS && hit.result.playlatinClean !== null) {
    return;
  }
  if (probeInFlight.has(key)) return;

  const pending = fetchWebProbe(item, episode)
    .then((result) => {
      if (result.playlatinClean !== null) {
        probeCache.set(key, { at: Date.now(), result });
      }
      return result;
    })
    .finally(() => {
      probeInFlight.delete(key);
    });

  probeInFlight.set(key, pending);
  void pending.catch(() => {});
}

export function useWebPlaybackProbe(
  item: MediaItem,
  episode?: EpisodePointer,
  enabled = true,
): { probe: WebProbeResult; loading: boolean } {
  const key = probeKeyOf(item, episode);
  const [state, setState] = useState<{
    key: string;
    probe: WebProbeResult;
    loading: boolean;
  }>(() => {
    const cached = getCachedWebProbe(item, episode);
    return cached
      ? { key, probe: cached, loading: false }
      : { key, probe: UNKNOWN_PROBE, loading: enabled };
  });

  useEffect(() => {
    if (!enabled) {
      setState({ key, probe: UNKNOWN_PROBE, loading: false });
      return;
    }

    const cached = getCachedWebProbe(item, episode);
    if (cached && cached.playlatinClean !== null) {
      setState({ key, probe: cached, loading: false });
      return;
    }

    let cancelled = false;
    setState((prev) =>
      prev.key === key ? { ...prev, loading: true } : { key, probe: UNKNOWN_PROBE, loading: true },
    );

    let pending = probeInFlight.get(key);
    if (!pending) {
      pending = fetchWebProbe(item, episode)
        .then((result) => {
          if (result.playlatinClean !== null) {
            probeCache.set(key, { at: Date.now(), result });
          }
          return result;
        })
        .finally(() => {
          probeInFlight.delete(key);
        });
      probeInFlight.set(key, pending);
    }

    pending
      .then((result) => {
        if (!cancelled) {
          setState({ key, probe: result, loading: false });
        }
      })
      .catch(() => {
        if (!cancelled) {
          setState({ key, probe: UNKNOWN_PROBE, loading: false });
        }
      });

    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, enabled]);

  const fresh = state.key === key;
  return {
    probe: fresh ? state.probe : UNKNOWN_PROBE,
    loading: enabled && (!fresh || state.loading),
  };
}
