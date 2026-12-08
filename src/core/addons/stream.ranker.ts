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
  /🇵🇹|🇧🇷|🇫🇷|🇷🇺|🇩🇪|🇮🇹|🇵🇱|🇺🇦|🇹🇷|🇮🇳|🇯🇵|🇰🇷|comandotorrents|bludv|vacatorrent|rutracker|rutor|torrent9|\b(hindi|dublado|vostfr|truefrench|pt[-_]?br|rus|ukr)\b/i;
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

function hasSpanishAudioTag(meta: ParsedStreamMetadata): boolean {
  return (
    meta.audioLanguages.includes("latino") ||
    meta.audioLanguages.includes("castellano") ||
    meta.audioLanguages.includes("spanish")
  );
}

function isPureSpanishAudio(meta: ParsedStreamMetadata): boolean {
  return (
    hasSpanishAudioTag(meta) &&
    !meta.audioLanguages.includes("dual") &&
    !meta.audioLanguages.includes("english") &&
    !meta.hasForeignNonEs
  );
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

  if (isPureSpanishAudio(meta)) {
    badges.push(meta.audioLanguages.includes("latino") ? "Solo Latino" : "Solo Español");
  } else {
    for (const lang of meta.audioLanguages) {
      const label = AUDIO_LABELS[lang];
      if (label && !badges.includes(label)) {
        badges.push(label);
      }
    }
  }

  if (meta.container === "mp4") {
    badges.push("MP4");
  } else if (meta.container === "hls") {
    badges.push("HLS");
  }

  if (sourceType === "jellyfin") {
    badges.push("Jellyfin");
  } else if (sourceType === "direct" || sourceType === "archive") {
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
  "4k": { "4k": 320, "1080p": 150, "720p": 40, sd: -120 },
  "1080p": { "1080p": 320, "720p": 170, "4k": 90, sd: -100 },
  "720p": { "720p": 320, "1080p": 150, sd: 20, "4k": -60 },
  auto: { "1080p": 280, "720p": 220, "4k": 110, sd: -80 },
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
  if (meta.isCam && prefs.excludeCam) score -= 800;

  // 1. Calidad configurada por el usuario (o perfil liviano en Modo Ahorro)
  const dataSaver = Boolean(prefs.dataSaver);
  if (dataSaver) {
    const saverRes: Partial<Record<StreamResolution, number>> = {
      "720p": 320,
      "1080p": 250,
      sd: 40,
      "4k": -280,
    };
    score += saverRes[meta.resolution] ?? 0;
  } else {
    score += RESOLUTION_SCORES[prefs.quality]?.[meta.resolution] ?? 0;
  }

  // 2. Idioma preferido del usuario (prioridad fuerte para pureza en español sobre Dual/extranjeros)
  const langs = meta.audioLanguages;
  const hasLatino = langs.includes("latino");
  const hasCastellano = langs.includes("castellano");
  const hasGenericSpanish = langs.includes("spanish");
  const hasSpanish = hasLatino || hasCastellano || hasGenericSpanish;
  const hasDual = langs.includes("dual");
  const hasEnglish = langs.includes("english");
  const isPureSpanish = hasSpanish && !hasDual && !hasEnglish && !meta.hasForeignNonEs;
  const isHealthyForPurity =
    meta.isDirectHttp || meta.seeders === undefined || meta.seeders >= 5;

  if (prefs.audio === "latino") {
    if (hasLatino) score += 560;
    else if (hasGenericSpanish) score += 460;
    else if (hasCastellano) score += 360;
    else if (hasDual && !meta.hasForeignNonEs) score += 120;
    else if (meta.hasForeignNonEs) score -= 260;
    else if (hasEnglish) score -= 220;
    else score -= 120;

    if (isPureSpanish && isHealthyForPurity) {
      score += hasLatino || (!hasCastellano && hasGenericSpanish) ? 340 : 160;
    } else if (meta.hasForeignNonEs && (hasDual || hasSpanish)) {
      score -= 550;
    }
  } else if (prefs.audio === "castellano") {
    if (hasCastellano) score += 560;
    else if (hasGenericSpanish) score += 460;
    else if (hasLatino) score += 360;
    else if (hasDual && !meta.hasForeignNonEs) score += 120;
    else if (meta.hasForeignNonEs) score -= 260;
    else if (hasEnglish) score -= 220;
    else score -= 120;

    if (isPureSpanish && isHealthyForPurity) {
      score += hasCastellano || (!hasLatino && hasGenericSpanish) ? 340 : 160;
    } else if (meta.hasForeignNonEs && (hasDual || hasSpanish)) {
      score -= 550;
    }
  } else if (prefs.audio === "original") {
    if (hasEnglish || hasDual) score += 320;
    else if (meta.hasForeignNonEs && !hasSpanish) score -= 160;
  }

  if (meta.isDirectHttp) {
    // Direct HTTPS/HLS streams bypass residential ISP CGNAT/UDP throttling and open in ~1.5-2.5s
    score += isNative ? (prefs.quality === "4k" ? 220 : 580) : 140;
  }
  if (isNative) {
    // Native ExoPlayer + FFmpeg decodes MKV/AC3/EAC3/DTS directly.
    if (meta.container === "mp4") score += 25;
    else if (meta.container === "hls") score += 15;
  } else {
    if (meta.container === "mp4") score += 140;
    else if (meta.container === "hls") score += 110;
    else if (meta.container === "mkv") score -= 160;
    if (meta.isRemuxOrSurround) score -= 120;
    if (meta.hasProxyHeaders && !hasProxyConfigured) score -= 90;
  }

  // 3. Salud real de seeds (gate estricto contra torrents fantasma/muertos) + preferencia por arranque rápido
  if (!meta.isDirectHttp) {
    if (meta.seeders === 0) {
      score -= 1600;
    } else if (typeof meta.seeders === "number") {
      if (meta.seeders <= 2) score -= 1100;
      else if (meta.seeders <= 4) score -= 720;
      else if (meta.seeders <= 7) score -= 240;
      else if (meta.seeders <= 11) score += 45;
      else if (meta.seeders < 25) score += 165;
      else score += 240 + Math.min(260, Math.round(Math.log10(meta.seeders) * 105));
    } else {
      // Unknown seeder count is risky on P2P
      score -= 220;
    }
    if (typeof meta.sizeBytes === "number" && meta.sizeBytes > 0) {
      const gb = meta.sizeBytes / GB_BYTES;
      if (dataSaver) {
        if (gb <= 0.9) score += 320;
        else if (gb <= 1.6) score += 240;
        else if (gb <= 2.5) score += 95;
        else if (gb <= 4.5) score -= 160;
        else if (gb <= 8) score -= 380;
        else score -= 640;
      } else if (prefs.quality === "4k") {
        if (gb <= 6) score += 180;
        else if (gb <= 14) score += 110;
        else if (gb <= 24) score -= 40;
        else score -= 280;
      } else {
        // For 1080p / 720p / auto, 0.8–3.5 GB files deliver first keyframe 3-5x faster than heavy BluRay rips
        if (gb <= 1.6) score += 240;
        else if (gb <= 3.2) score += 195;
        else if (gb <= 5.0) score += 90;
        else if (gb <= 8.5) score -= 60;
        else if (gb <= 14) score -= 260;
        else score -= 540;
      }
    }
    if (meta.isRemuxOrSurround) score -= dataSaver ? 300 : prefs.quality === "4k" ? 90 : 210;
    if (meta.isMegaPack) score -= 120;
  } else if (typeof meta.seeders === "number" && meta.seeders > 0) {
    score += Math.min(100, Math.round(Math.log10(meta.seeders + 1) * 45));
  }
  if (meta.codec === "x264") score += 75;
  else if (meta.codec === "HEVC") score -= dataSaver ? 10 : 30;
  // Most Android phones (e.g. Snapdragon 778G) and budget 4K TVs lack hardware AV1 silicon;
  // software dav1d decoding drops frames and stalls startup for 10-20s even at 400+ KB/s.
  else if (meta.codec === "AV1") score -= 520;

  return score;
}

function isFastSpanishCandidate(
  candidate: PlayableStreamCandidate,
  prefs: PlaybackPreferences,
): boolean {
  if (!candidate.streamUrl) return false;
  if (!hasSpanishAudioTag(candidate.meta)) return false;
  if (candidate.meta.isDirectHttp) return true;
  if (candidate.meta.codec === "AV1") return false;
  const seeds = candidate.meta.seeders ?? 0;
  if (seeds < 10) return false;
  const maxFastGb = prefs.quality === "4k" ? 20 : 8.5;
  if (
    typeof candidate.meta.sizeBytes === "number" &&
    candidate.meta.sizeBytes > maxFastGb * GB_BYTES
  ) {
    return false;
  }
  return true;
}

function isViableSwarmCandidate(
  candidate: PlayableStreamCandidate,
  prefs: PlaybackPreferences,
): boolean {
  if (!candidate.streamUrl) return false;
  if (candidate.meta.isDirectHttp || candidate.sourceType === "jellyfin") return true;
  if (candidate.meta.codec === "AV1") return false;
  const seeds = candidate.meta.seeders ?? 0;
  if (seeds < 5) return false;
  const maxViableGb = prefs.quality === "4k" ? 28 : 13;
  if (
    typeof candidate.meta.sizeBytes === "number" &&
    candidate.meta.sizeBytes > maxViableGb * GB_BYTES
  ) {
    return false;
  }
  return true;
}

export function rankStreamCandidates(
  candidates: readonly PlayableStreamCandidate[],
  prefs: PlaybackPreferences,
  hasProxyConfigured = false,
  isNative = false,
  audioPref?: PlaybackPreferences["audio"],
): PlayableStreamCandidate[] {
  const effectiveAudio = audioPref ?? prefs.audio;
  const effectivePrefs =
    effectiveAudio === prefs.audio ? prefs : { ...prefs, audio: effectiveAudio };

  const ranked = candidates
    .map((candidate) => ({
      ...candidate,
      score: scoreStreamCandidate(
        candidate.meta,
        Boolean(candidate.streamUrl),
        candidate.sourceType,
        effectivePrefs,
        hasProxyConfigured,
        isNative,
      ),
    }))
    .sort((a, b) => b.score - a.score);

  if (effectiveAudio === "latino" || effectiveAudio === "castellano") {
    const tier1FastSpanish: PlayableStreamCandidate[] = [];
    const tier2ViableSpanishOrDual: PlayableStreamCandidate[] = [];
    const tier3HighSeedOriginal: PlayableStreamCandidate[] = [];
    const tier4LowHealthTail: PlayableStreamCandidate[] = [];

    for (const candidate of ranked) {
      if (
        candidate.sourceType === "jellyfin" ||
        isFastSpanishCandidate(candidate, effectivePrefs)
      ) {
        tier1FastSpanish.push(candidate);
      } else if (
        isViableSwarmCandidate(candidate, effectivePrefs) &&
        (hasSpanishAudioTag(candidate.meta) ||
          (candidate.meta.audioLanguages.includes("dual") &&
            !candidate.meta.hasForeignNonEs &&
            (candidate.meta.seeders ?? 0) >= 15))
      ) {
        tier2ViableSpanishOrDual.push(candidate);
      } else if (
        isViableSwarmCandidate(candidate, effectivePrefs) &&
        (candidate.meta.seeders ?? 0) >= 18
      ) {
        tier3HighSeedOriginal.push(candidate);
      } else {
        tier4LowHealthTail.push(candidate);
      }
    }

    // Guarantees instant-loading Spanish streams first, backed immediately by healthy
    // Dual/Original swarms instead of chaining through 5-15 dead 1-4 seeder or 28GB REMUX torrents.
    return [
      ...tier1FastSpanish,
      ...tier2ViableSpanishOrDual,
      ...tier3HighSeedOriginal,
      ...tier4LowHealthTail,
    ];
  }

  return ranked;
}
