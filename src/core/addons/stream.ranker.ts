import type { PlaybackPreferences } from "../../lib/types";
import type {
  ParsedStreamMetadata,
  PlayableStreamCandidate,
  StreamContainer,
  StreamResolution,
  StremioRawStream,
} from "./types";

const RESOLUTION_4K_RE = /(?:^|[^a-z0-9])(4k|2160p|uhd)(?=[^a-z0-9]|$)/i;
const RESOLUTION_1080_RE = /(?:^|[^a-z0-9])(1080p|fhd)(?=[^a-z0-9]|$)/i;
const RESOLUTION_720_RE = /(?:^|[^a-z0-9])(720p|hd)(?=[^a-z0-9]|$)/i;
const RESOLUTION_SD_RE = /(?:^|[^a-z0-9])(480p|360p|sd)(?=[^a-z0-9]|$)/i;

const CAM_RE = /\b(cam|hdcam|ts|telesync|tc|telecine|scr|screener|r5)\b/i;

const HDR_DV_RE = /dolby.?vision|\bdv\b/i;
const HDR_10_RE = /hdr10\+?/i;
const HDR_GENERIC_RE = /\bhdr\b/i;

const LANG_LATINO_RE =
  /latino|\blat\b|🇲🇽|🇱🇦|\blatin\b|sololatino|lamovie|cinecalidad|cuevana|pelisplus|esp[-_\s]*lat/i;
const LANG_CASTELLANO_RE =
  /castellano|español\s*españa|🇪🇸|\besp\b|mejortorrent|wolfmax4k|dontorrent|newpct|pctmix|pctnew/i;
const LANG_SPANISH_RE = /\bspanish\b|español/i;
const LANG_DUAL_RE = /\bdual\b|\bmulti\b/i;
const LANG_ENGLISH_RE = /\beng\b|\benglish\b|🇺🇸|🇬🇧/i;
const FOREIGN_NON_ES_RE =
  /🇵🇹|🇧🇷|🇫🇷|🇷🇺|🇩🇪|🇮🇹|🇵🇱|🇺🇦|🇹🇷|🇮🇳|🇯🇵|🇰🇷|comandotorrents|bludv|vacatorrent|rutracker|rutor|torrent9/i;
const MEGA_PACK_RE =
  /\b(complete|completa|1ª?\s*a\s*\d+|s01[-\s]*s0\d|season\s*1[-\s]*\d|temporada\s*completa)\b/i;

const REMUX_SURROUND_RE = /\b(remux|truehd|dts(?:-hd)?|ddp\s*5\.1|ddp\s*7\.1|ac3)\b/i;

const SIZE_RE = /(\d+(?:[.,]\d+)?)\s*(gb|mb)\b/i;
const SEEDERS_EMOJI_RE = /👤\s*(\d+)/;
const SEEDERS_TEXT_RE = /seed(?:er)?s?:?\s*(\d+)/i;

const CODEC_HEVC_RE = /HEVC|x265|H\.?265/i;
const CODEC_X264_RE = /x264|H\.?264|\bAVC\b/i;
const CODEC_AV1_RE = /\bAV1\b/i;

const GB_BYTES = 1024 * 1024 * 1024;
const MB_BYTES = 1024 * 1024;

function formatSizeBytes(bytes: number): string {
  if (bytes >= GB_BYTES) {
    const gb = bytes / GB_BYTES;
    return `${Number(gb.toFixed(1))} GB`;
  }
  const mb = Math.max(1, Math.round(bytes / MB_BYTES));
  return `${mb} MB`;
}

function detectResolution(text: string): StreamResolution {
  if (RESOLUTION_4K_RE.test(text)) return "4k";
  if (RESOLUTION_1080_RE.test(text)) return "1080p";
  if (RESOLUTION_720_RE.test(text)) return "720p";
  if (RESOLUTION_SD_RE.test(text)) return "sd";
  return "unknown";
}

function detectHdr(text: string): ParsedStreamMetadata["hdr"] {
  if (HDR_DV_RE.test(text)) return "dv";
  if (HDR_10_RE.test(text)) return "hdr10";
  if (HDR_GENERIC_RE.test(text)) return "hdr";
  return null;
}

function stripSubtitleLines(raw: StremioRawStream): string {
  return [raw.name, raw.title, raw.description, raw.behaviorHints?.filename]
    .filter((v): v is string => typeof v === "string" && v.trim().length > 0)
    .map((block) =>
      block
        .replace(/📝[^\n]*/g, "")
        .replace(/^.*subtitles?:?.*$/gim, ""),
    )
    .join(" ");
}

function detectAudioLanguages(audioText: string): string[] {
  const langs: string[] = [];
  if (LANG_LATINO_RE.test(audioText)) langs.push("latino");
  if (LANG_CASTELLANO_RE.test(audioText)) langs.push("castellano");
  if (
    LANG_SPANISH_RE.test(audioText) &&
    !langs.includes("latino") &&
    !langs.includes("castellano")
  ) {
    langs.push("spanish");
  }
  if (LANG_DUAL_RE.test(audioText)) langs.push("dual");
  if (LANG_ENGLISH_RE.test(audioText)) langs.push("english");
  return langs;
}

function detectContainer(raw: StremioRawStream, text: string): StreamContainer {
  const url = raw.url?.trim() ?? "";
  if (/\bhls\b|\.m3u8(?:$|\?|&|#)/i.test(`${text} ${url}`)) return "hls";
  if (/\.mp4\b|\bmp4\b/i.test(`${text} ${url}`)) return "mp4";
  if (/\.mkv\b|\bmkv\b/i.test(`${text} ${url}`)) return "mkv";
  return "unknown";
}

function detectSize(
  raw: StremioRawStream,
  text: string,
): { sizeBytes?: number; sizeLabel?: string } {
  const hintSize = raw.behaviorHints?.videoSize;
  if (typeof hintSize === "number" && Number.isFinite(hintSize) && hintSize > 0) {
    return { sizeBytes: hintSize, sizeLabel: formatSizeBytes(hintSize) };
  }

  const match = SIZE_RE.exec(text);
  if (!match) return {};

  const num = Number.parseFloat(match[1].replace(",", "."));
  if (!Number.isFinite(num) || num <= 0) return {};

  const unit = match[2].toLowerCase();
  if (unit === "gb") {
    return {
      sizeBytes: Math.round(num * GB_BYTES),
      sizeLabel: `${Number(num.toFixed(1))} GB`,
    };
  }
  return {
    sizeBytes: Math.round(num * MB_BYTES),
    sizeLabel: `${Math.round(num)} MB`,
  };
}

function detectSeeders(text: string): number | undefined {
  const match = SEEDERS_EMOJI_RE.exec(text) ?? SEEDERS_TEXT_RE.exec(text);
  if (!match) return undefined;
  const parsed = Number.parseInt(match[1], 10);
  return Number.isFinite(parsed) ? parsed : undefined;
}

function detectCodec(text: string): string | undefined {
  if (CODEC_HEVC_RE.test(text)) return "HEVC";
  if (CODEC_X264_RE.test(text)) return "x264";
  if (CODEC_AV1_RE.test(text)) return "AV1";
  return undefined;
}

export function parseStreamMetadata(raw: StremioRawStream): ParsedStreamMetadata {
  const text = [
    raw.name,
    raw.title,
    raw.description,
    raw.behaviorHints?.filename,
  ]
    .filter((v): v is string => typeof v === "string" && v.trim().length > 0)
    .join(" ");

  const audioText = stripSubtitleLines(raw);
  const { sizeBytes, sizeLabel } = detectSize(raw, text);
  const proxyHeaders = raw.behaviorHints?.proxyHeaders?.request;

  return {
    resolution: detectResolution(text),
    isCam: CAM_RE.test(text),
    hdr: detectHdr(text),
    audioLanguages: detectAudioLanguages(audioText),
    sizeBytes,
    sizeLabel,
    seeders: detectSeeders(text),
    codec: detectCodec(text),
    isDirectHttp: Boolean(raw.url && /^https?:\/\//i.test(raw.url.trim())),
    container: detectContainer(raw, text),
    isRemuxOrSurround: REMUX_SURROUND_RE.test(text),
    hasProxyHeaders: Boolean(proxyHeaders && Object.keys(proxyHeaders).length > 0),
    hasForeignNonEs: FOREIGN_NON_ES_RE.test(audioText),
    isMegaPack: MEGA_PACK_RE.test(text),
  };
}

const RESOLUTION_LABELS: Record<StreamResolution, string | null> = {
  "4k": "4K",
  "1080p": "1080p",
  "720p": "720p",
  sd: "SD",
  unknown: null,
};

const HDR_LABELS: Record<NonNullable<ParsedStreamMetadata["hdr"]>, string> = {
  dv: "Dolby Vision",
  hdr10: "HDR10",
  hdr: "HDR",
};

const AUDIO_LABELS: Record<string, string> = {
  latino: "Latino",
  castellano: "Castellano",
  spanish: "Español",
  dual: "Dual",
  english: "Inglés",
};

export function buildHumanLabel(
  meta: ParsedStreamMetadata,
  addonName: string,
  _raw: StremioRawStream,
): string {
  const parts: string[] = [];

  const resLabel = RESOLUTION_LABELS[meta.resolution];
  const hdrLabel = meta.hdr ? HDR_LABELS[meta.hdr] : null;
  if (resLabel && hdrLabel) {
    parts.push(`${resLabel} ${hdrLabel}`);
  } else if (resLabel) {
    parts.push(resLabel);
  } else if (hdrLabel) {
    parts.push(hdrLabel);
  }

  if (meta.isCam) {
    parts.push("CAM");
  }

  const audioLabels = meta.audioLanguages
    .map((lang) => AUDIO_LABELS[lang])
    .filter((label): label is string => Boolean(label));
  if (audioLabels.length > 0) {
    parts.push(audioLabels.join(" / "));
  }

  if (meta.sizeLabel) {
    parts.push(meta.sizeLabel);
  }

  return parts.length > 0 ? parts.join(" · ") : addonName;
}

export function buildBadges(
  meta: ParsedStreamMetadata,
  sourceType: PlayableStreamCandidate["sourceType"],
  requiresLocalEngine: boolean,
): string[] {
  const badges: string[] = [];

  const resLabel = RESOLUTION_LABELS[meta.resolution];
  if (resLabel) badges.push(resLabel);

  if (meta.hdr) badges.push(HDR_LABELS[meta.hdr]);
  if (meta.isCam) badges.push("CAM");

  for (const lang of meta.audioLanguages) {
    const label = AUDIO_LABELS[lang];
    if (label && !badges.includes(label)) {
      badges.push(label);
    }
  }

  if (meta.container === "mp4") {
    badges.push("MP4");
  } else if (meta.container === "hls") {
    badges.push("HLS");
  }

  if (sourceType === "jellyfin") {
    badges.push("Jellyfin");
  } else if (sourceType === "archive") {
    badges.push("Directo");
  } else if (requiresLocalEngine) {
    badges.push("P2P Local");
  } else if (meta.isDirectHttp) {
    badges.push("Directo");
  }

  if (typeof meta.seeders === "number") {
    badges.push(`👤 ${meta.seeders}`);
  }

  return badges.slice(0, 5);
}

const RESOLUTION_SCORES: Record<
  PlaybackPreferences["quality"],
  Partial<Record<StreamResolution, number>>
> = {
  "4k": { "4k": 220, "1080p": 140, "720p": 60 },
  "1080p": { "1080p": 220, "4k": 160, "720p": 90 },
  "720p": { "720p": 220, "1080p": 140, "4k": 40 },
  auto: { "1080p": 200, "4k": 180, "720p": 120 },
};

export function scoreStreamCandidate(
  meta: ParsedStreamMetadata,
  playableNow: boolean,
  sourceType: PlayableStreamCandidate["sourceType"],
  prefs: PlaybackPreferences,
  hasProxyConfigured = false,
  isNative = false,
): number {
  let score = 0;

  if (sourceType === "jellyfin") score += 1000;
  if (playableNow) score += 500;
  if (meta.isCam && prefs.excludeCam) score -= 700;

  score += RESOLUTION_SCORES[prefs.quality]?.[meta.resolution] ?? 0;

  const langs = meta.audioLanguages;
  if (prefs.audio === "latino") {
    if (langs.includes("latino")) score += 360;
    else if (langs.includes("spanish")) score += 290;
    else if (langs.includes("castellano")) score += 200;
    else if (langs.includes("dual") && !meta.hasForeignNonEs) score += 40;
  } else if (prefs.audio === "castellano") {
    if (langs.includes("castellano")) score += 360;
    else if (langs.includes("spanish")) score += 290;
    else if (langs.includes("latino")) score += 200;
    else if (langs.includes("dual") && !meta.hasForeignNonEs) score += 40;
  } else if (prefs.audio === "original" && langs.includes("english")) {
    score += 220;
  }

  if (meta.isDirectHttp) score += 120;
  if (isNative) {
    // Native ExoPlayer decodes MKV/HEVC/HDR/DDP5.1 and injects custom headers directly.
    if (meta.container === "mp4") score += 20;
    else if (meta.container === "hls") score += 15;
  } else {
    if (meta.container === "mp4") score += 140;
    else if (meta.container === "hls") score += 110;
    else if (meta.container === "mkv") score -= 160;
    if (meta.isRemuxOrSurround) score -= 120;
    if (meta.hasProxyHeaders && !hasProxyConfigured) score -= 90;
  }

  if (!meta.isDirectHttp) {
    if (meta.seeders === 0) {
      score -= 900;
    } else if (typeof meta.seeders === "number") {
      if (meta.seeders === 1) score -= 650;
      else if (meta.seeders <= 4) score -= 480;
      else if (meta.seeders <= 9) score -= 160;
      else if (meta.seeders < 20) score += 40;
      else score += Math.min(280, Math.round(Math.log10(meta.seeders + 1) * 100));
    }
    if (typeof meta.sizeBytes === "number" && meta.sizeBytes > 0) {
      const gb = meta.sizeBytes / GB_BYTES;
      if (gb <= 3) score += 110;
      else if (gb <= 6) score += 70;
      else if (gb <= 14) score += 20;
      else if (gb <= 25) score -= 60;
      else score -= 200;
    }
    if (meta.isRemuxOrSurround) score -= 90;
    if (meta.isMegaPack) score -= 60;
  } else if (typeof meta.seeders === "number" && meta.seeders > 0) {
    score += Math.min(100, Math.round(Math.log10(meta.seeders + 1) * 45));
  }
  if (meta.codec === "x264") score += 25;

  return score;
}

export function rankStreamCandidates(
  candidates: readonly PlayableStreamCandidate[],
  prefs: PlaybackPreferences,
  hasProxyConfigured = false,
  isNative = false,
): PlayableStreamCandidate[] {
  return candidates
    .map((candidate) => ({
      ...candidate,
      score: scoreStreamCandidate(
        candidate.meta,
        Boolean(candidate.streamUrl),
        candidate.sourceType,
        prefs,
        hasProxyConfigured,
        isNative,
      ),
    }))
    .sort((a, b) => b.score - a.score);
}
