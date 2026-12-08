import type { ResolvedStreamSubtitle } from "../../lib/native-stream";

export interface StremioManifestResource {
  name: string;
  types?: string[];
  idPrefixes?: string[];
}

export interface StremioManifest {
  id: string;
  name: string;
  version?: string;
  description?: string;
  logo?: string;
  resources?: ReadonlyArray<string | StremioManifestResource>;
  types?: readonly string[];
  idPrefixes?: readonly string[];
}

export interface StremioRawStream {
  name?: string;
  title?: string;
  description?: string;
  url?: string;
  infoHash?: string;
  fileIdx?: number;
  externalUrl?: string;
  sources?: readonly string[];
  behaviorHints?: {
    notWebReady?: boolean;
    bingeGroup?: string;
    filename?: string;
    videoSize?: number;
    proxyHeaders?: {
      request?: Record<string, string>;
    };
  };
  subtitles?: ReadonlyArray<{
    id?: string;
    url?: string;
    lang?: string;
  }>;
}

export type StreamResolution = "4k" | "1080p" | "720p" | "sd" | "unknown";
export type StreamContainer = "mp4" | "hls" | "mkv" | "unknown";

export interface ParsedStreamMetadata {
  resolution: StreamResolution;
  isCam: boolean;
  hdr: "dv" | "hdr10" | "hdr" | null;
  audioLanguages: readonly string[];
  sizeBytes?: number;
  sizeLabel?: string;
  seeders?: number;
  codec?: string;
  isDirectHttp: boolean;
  container?: StreamContainer;
  isRemuxOrSurround?: boolean;
  hasProxyHeaders?: boolean;
  hasForeignNonEs?: boolean;
  isMegaPack?: boolean;
}

export interface PlayableStreamCandidate {
  readonly id: string;
  readonly sourceType: "jellyfin" | "direct" | "stremio-addon" | "archive";
  readonly addonId: string;
  readonly addonName: string;
  readonly label: string;
  readonly rawDetails: string;
  readonly streamUrl: string | null;
  readonly kind: "hls" | "mp4";
  readonly infoHash?: string;
  readonly fileIdx?: number;
  readonly filename?: string;
  readonly sources?: readonly string[];
  readonly requiresLocalEngine: boolean;
  readonly requiresProxy: boolean;
  readonly requestHeaders?: Readonly<Record<string, string>>;
  readonly subtitles: readonly ResolvedStreamSubtitle[];
  readonly meta: ParsedStreamMetadata;
  readonly score: number;
  readonly badges: readonly string[];
}
