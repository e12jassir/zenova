import { Capacitor, registerPlugin, type PluginListenerHandle } from "@capacitor/core";
import { isNativeApp } from "./api";

const GITHUB_LATEST_RELEASE_URL =
  "https://api.github.com/repos/e12jassir/zenova/releases/latest";
const UPDATE_CACHE_KEY = "zenova:update-check:v1";
const UPDATE_DISMISSED_KEY = "zenova:update-dismissed:v1";
const CHECK_INTERVAL_MS = 6 * 60 * 60 * 1000;
const FETCH_TIMEOUT_MS = 4000;

export interface NativeAppInfo {
  versionName: string;
  versionCode: number;
  primaryAbi: string;
}

export interface DownloadProgressEvent {
  percent: number;
  bytesDownloaded: number;
  totalBytes: number;
}

export interface GitHubReleaseAsset {
  name: string;
  browser_download_url: string;
  size?: number;
  content_type?: string;
}

interface GitHubReleaseResponse {
  tag_name?: string;
  html_url?: string;
  draft?: boolean;
  prerelease?: boolean;
  assets?: GitHubReleaseAsset[];
}

export interface AvailableAppUpdate {
  tagName: string;
  version: string;
  currentVersion: string;
  downloadUrl: string;
  assetName: string;
  assetSizeBytes: number;
  releaseUrl?: string;
}

interface CachedUpdateCheck {
  checkedAt: number;
  checkedFromVersion: string;
  primaryAbi: string;
  update: AvailableAppUpdate | null;
}

interface ZenovaUpdaterPlugin {
  getAppInfo(): Promise<NativeAppInfo>;
  downloadAndInstall(options: { url: string }): Promise<{ started: boolean; filePath?: string }>;
  addListener(
    eventName: "downloadProgress",
    listenerFunc: (event: DownloadProgressEvent) => void,
  ): Promise<PluginListenerHandle>;
}

const ZenovaUpdater = registerPlugin<ZenovaUpdaterPlugin>("ZenovaUpdater");

type ApkArch = "arm64-v8a" | "x86_64" | "armeabi-v7a" | "x86" | "universal";

export function canUseAndroidUpdater(): boolean {
  return isNativeApp() && Capacitor.getPlatform() === "android";
}

function isAllowedApkUrl(url: string): boolean {
  if (!url.startsWith("https://")) return false;
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== "https:") return false;
    const host = parsed.hostname.toLowerCase();
    if (host === "github.com") {
      return parsed.pathname.startsWith("/e12jassir/zenova/");
    }
    return (
      host === "objects.githubusercontent.com" ||
      host === "release-assets.githubusercontent.com"
    );
  } catch {
    return false;
  }
}

interface ParsedSemver {
  major: number;
  minor: number;
  patch: number;
  prerelease: string;
}

function parseSemver(raw: string): ParsedSemver | null {
  const cleaned = raw.trim().replace(/^v/i, "");
  if (!cleaned) return null;
  const [withoutBuild] = cleaned.split("+");
  const dashIdx = withoutBuild.indexOf("-");
  const core = dashIdx >= 0 ? withoutBuild.slice(0, dashIdx) : withoutBuild;
  const prerelease = dashIdx >= 0 ? withoutBuild.slice(dashIdx + 1) : "";
  const parts = core.split(".");
  if (parts.length === 0 || parts.length > 3) return null;

  const nums = parts.map((part) => {
    if (!/^\d+$/.test(part)) return Number.NaN;
    return Number.parseInt(part, 10);
  });
  if (nums.some((n) => !Number.isFinite(n))) return null;

  return {
    major: nums[0] ?? 0,
    minor: nums[1] ?? 0,
    patch: nums[2] ?? 0,
    prerelease,
  };
}

export function isNewerVersion(remoteTag: string, currentVersion: string): boolean {
  const remote = parseSemver(remoteTag);
  const current = parseSemver(currentVersion);
  if (!remote || !current) return false;

  if (remote.major !== current.major) return remote.major > current.major;
  if (remote.minor !== current.minor) return remote.minor > current.minor;
  if (remote.patch !== current.patch) return remote.patch > current.patch;

  if (!remote.prerelease && current.prerelease) return true;
  return false;
}

function detectAssetArch(filename: string): ApkArch {
  const lower = filename.toLowerCase();
  if (lower.includes("universal")) return "universal";
  if (/(?:arm64[-_]?v8a|arm64|aarch64)/.test(lower)) return "arm64-v8a";
  if (/(?:x86[-_]?64|amd64|x64)/.test(lower)) return "x86_64";
  if (/(?:armeabi[-_]?v7a|armv7)/.test(lower)) return "armeabi-v7a";
  if (/(?:^|[^a-z0-9])x86(?:[^a-z0-9]|$)/.test(lower) && !/x86[-_]?64/.test(lower)) {
    return "x86";
  }
  return "universal";
}

function normalizeAbi(primaryAbi: string): ApkArch {
  const lower = primaryAbi.trim().toLowerCase();
  if (lower === "arm64-v8a" || lower.includes("arm64") || lower.includes("aarch64")) {
    return "arm64-v8a";
  }
  if (lower === "x86_64" || lower.includes("amd64") || lower.includes("x64")) {
    return "x86_64";
  }
  if (lower === "armeabi-v7a" || lower.includes("armv7")) {
    return "armeabi-v7a";
  }
  if (lower === "x86") {
    return "x86";
  }
  return "universal";
}

export function pickBestApkAsset(
  assets: GitHubReleaseAsset[],
  primaryAbi: string,
): GitHubReleaseAsset | null {
  const apkAssets = assets.filter(
    (asset) =>
      typeof asset?.name === "string" &&
      asset.name.toLowerCase().endsWith(".apk") &&
      typeof asset?.browser_download_url === "string" &&
      isAllowedApkUrl(asset.browser_download_url),
  );
  if (apkAssets.length === 0) return null;

  const targetAbi = normalizeAbi(primaryAbi);
  const byArch = apkAssets.map((asset) => ({
    asset,
    arch: detectAssetArch(asset.name),
    explicitUniversal: asset.name.toLowerCase().includes("universal"),
  }));

  const findUniversal = (): GitHubReleaseAsset | null => {
    const explicit = byArch.find((item) => item.arch === "universal" && item.explicitUniversal);
    if (explicit) return explicit.asset;
    const generic = byArch.find((item) => item.arch === "universal");
    return generic ? generic.asset : null;
  };

  if (targetAbi !== "universal") {
    const exact = byArch.find((item) => item.arch === targetAbi);
    if (exact) return exact.asset;
    return findUniversal();
  }

  return (
    findUniversal() ??
    byArch.find((item) => item.arch === "arm64-v8a")?.asset ??
    byArch.find((item) => item.arch === "x86_64")?.asset ??
    apkAssets[0] ??
    null
  );
}

function readCachedCheck(): CachedUpdateCheck | null {
  try {
    const raw = localStorage.getItem(UPDATE_CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<CachedUpdateCheck>;
    if (
      typeof parsed.checkedAt !== "number" ||
      typeof parsed.checkedFromVersion !== "string" ||
      typeof parsed.primaryAbi !== "string"
    ) {
      return null;
    }
    return {
      checkedAt: parsed.checkedAt,
      checkedFromVersion: parsed.checkedFromVersion,
      primaryAbi: parsed.primaryAbi,
      update: parsed.update ?? null,
    };
  } catch {
    return null;
  }
}

function writeCachedCheck(entry: CachedUpdateCheck): void {
  try {
    localStorage.setItem(UPDATE_CACHE_KEY, JSON.stringify(entry));
  } catch {
    // Ignore storage quota or private mode errors
  }
}

export function isUpdateDismissed(tagName: string): boolean {
  try {
    return localStorage.getItem(UPDATE_DISMISSED_KEY) === tagName;
  } catch {
    return false;
  }
}

export function dismissUpdateTag(tagName: string): void {
  try {
    localStorage.setItem(UPDATE_DISMISSED_KEY, tagName);
  } catch {
    // Ignore storage errors
  }
}

export async function getNativeAppInfo(): Promise<NativeAppInfo | null> {
  if (!canUseAndroidUpdater()) return null;
  try {
    const info = await ZenovaUpdater.getAppInfo();
    if (!info || typeof info.versionName !== "string") return null;
    return {
      versionName: info.versionName,
      versionCode: Number(info.versionCode) || 0,
      primaryAbi: typeof info.primaryAbi === "string" ? info.primaryAbi : "universal",
    };
  } catch {
    return null;
  }
}

export async function checkForAppUpdate(options?: {
  force?: boolean;
}): Promise<AvailableAppUpdate | null> {
  if (!canUseAndroidUpdater()) return null;

  const appInfo = await getNativeAppInfo();
  if (!appInfo) return null;

  if (!options?.force) {
    const cached = readCachedCheck();
    if (
      cached &&
      Date.now() - cached.checkedAt < CHECK_INTERVAL_MS &&
      cached.checkedFromVersion === appInfo.versionName &&
      cached.primaryAbi === appInfo.primaryAbi
    ) {
      if (
        cached.update &&
        isNewerVersion(cached.update.tagName, appInfo.versionName) &&
        isAllowedApkUrl(cached.update.downloadUrl)
      ) {
        return cached.update;
      }
      return null;
    }
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);

  try {
    const response = await fetch(GITHUB_LATEST_RELEASE_URL, {
      method: "GET",
      headers: {
        Accept: "application/vnd.github+json",
      },
      signal: controller.signal,
    });

    if (response.status === 404) {
      writeCachedCheck({
        checkedAt: Date.now(),
        checkedFromVersion: appInfo.versionName,
        primaryAbi: appInfo.primaryAbi,
        update: null,
      });
      return null;
    }

    if (!response.ok) {
      return null;
    }

    const release = (await response.json()) as GitHubReleaseResponse;
    const tagName = typeof release.tag_name === "string" ? release.tag_name.trim() : "";

    if (!tagName || release.draft || release.prerelease || !Array.isArray(release.assets)) {
      writeCachedCheck({
        checkedAt: Date.now(),
        checkedFromVersion: appInfo.versionName,
        primaryAbi: appInfo.primaryAbi,
        update: null,
      });
      return null;
    }

    if (!isNewerVersion(tagName, appInfo.versionName)) {
      writeCachedCheck({
        checkedAt: Date.now(),
        checkedFromVersion: appInfo.versionName,
        primaryAbi: appInfo.primaryAbi,
        update: null,
      });
      return null;
    }

    const bestAsset = pickBestApkAsset(release.assets, appInfo.primaryAbi);
    if (!bestAsset) {
      writeCachedCheck({
        checkedAt: Date.now(),
        checkedFromVersion: appInfo.versionName,
        primaryAbi: appInfo.primaryAbi,
        update: null,
      });
      return null;
    }

    const available: AvailableAppUpdate = {
      tagName,
      version: tagName.replace(/^v/i, ""),
      currentVersion: appInfo.versionName,
      downloadUrl: bestAsset.browser_download_url,
      assetName: bestAsset.name,
      assetSizeBytes: typeof bestAsset.size === "number" && bestAsset.size > 0 ? bestAsset.size : 0,
      releaseUrl: typeof release.html_url === "string" ? release.html_url : undefined,
    };

    writeCachedCheck({
      checkedAt: Date.now(),
      checkedFromVersion: appInfo.versionName,
      primaryAbi: appInfo.primaryAbi,
      update: available,
    });

    return available;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

export async function triggerUpdateDownload(
  url: string,
  onProgress?: (progress: DownloadProgressEvent) => void,
): Promise<void> {
  if (!canUseAndroidUpdater()) {
    throw new Error("Android updater unavailable");
  }
  if (!isAllowedApkUrl(url)) {
    throw new Error("Disallowed update download URL");
  }

  let listenerHandle: PluginListenerHandle | null = null;
  try {
    if (onProgress) {
      listenerHandle = await ZenovaUpdater.addListener("downloadProgress", (event) => {
        onProgress({
          percent: typeof event?.percent === "number" ? event.percent : -1,
          bytesDownloaded: typeof event?.bytesDownloaded === "number" ? event.bytesDownloaded : 0,
          totalBytes: typeof event?.totalBytes === "number" ? event.totalBytes : -1,
        });
      });
    }
    await ZenovaUpdater.downloadAndInstall({ url });
  } finally {
    if (listenerHandle) {
      try {
        await listenerHandle.remove();
      } catch {
        // Ignore cleanup errors
      }
    }
  }
}
