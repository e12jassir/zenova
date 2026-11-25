import { Capacitor, registerPlugin } from "@capacitor/core";
import { isNativeApp } from "./api";

export interface AndroidPlaybackResult {
  currentTime: number;
  duration: number;
  completed: boolean;
  hadError: boolean;
  errorMessage?: string;
}

export interface AndroidPlayOptions {
  url: string;
  title: string;
  subtitleText?: string;
  kind?: "hls" | "mp4";
  headers?: Record<string, string>;
  subtitles?: Array<{ url: string; label: string; lang: string }>;
  initialTimeSec?: number;
}

export interface ZenovaNativePlayerPlugin {
  play(options: AndroidPlayOptions): Promise<AndroidPlaybackResult>;
  isTv(): Promise<{ isTv: boolean }>;
  exitApp(): Promise<void>;
}

const ZenovaNativePlayer = registerPlugin<ZenovaNativePlayerPlugin>("ZenovaNativePlayer");

export function canUseAndroidExoPlayer(): boolean {
  return isNativeApp() && Capacitor.getPlatform() === "android";
}

export function playInAndroidExoPlayer(
  options: AndroidPlayOptions,
): Promise<AndroidPlaybackResult> {
  return ZenovaNativePlayer.play(options);
}

export async function isAndroidTv(): Promise<boolean> {
  if (!canUseAndroidExoPlayer()) return false;
  try {
    const res = await ZenovaNativePlayer.isTv();
    return Boolean(res?.isTv);
  } catch {
    return false;
  }
}

export async function exitAndroidApp(): Promise<void> {
  try {
    await ZenovaNativePlayer.exitApp();
  } catch {
    // Ignore when running outside native Android runtime
  }
}
