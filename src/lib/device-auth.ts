import { API_BASE, apiUrl, DEFAULT_NATIVE_API_BASE, isNativeApp } from "./api";
import { cloudStore } from "./cloud";
import { actions, type CloudState } from "./store";

const ACCOUNT_KEY = "zenova:account";
const GUEST_KEY = "zenova:guest";

export const DEVICE_CODE_LENGTH = 6;
const VALID_CHAR_RE = /[^ABCDEFGHJKLMNPQRSTUVWXYZ23456789]/g;
const COMPLETE_CODE_RE = /^[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{6}$/;

export interface DeviceCodeSession {
  code: string;
  pollToken: string;
  expiresInSec: number;
}

export type DevicePollResult =
  | { status: "pending" }
  | { status: "expired" }
  | {
      status: "approved";
      token: string;
      username: string;
      user: { id: string; username: string };
      state: CloudState;
      updatedAt: number;
    };

export function normalizeDeviceCodeInput(raw: string): string {
  return raw.toUpperCase().replace(VALID_CHAR_RE, "").slice(0, DEVICE_CODE_LENGTH);
}

export function isValidDeviceCode(code: string): boolean {
  return COMPLETE_CODE_RE.test(code);
}

export function formatDeviceCode(code: string): string {
  const clean = normalizeDeviceCodeInput(code);
  if (clean.length <= 3) return clean;
  return `${clean.slice(0, 3)} · ${clean.slice(3)}`;
}

export function buildPairUrl(code: string): string {
  const clean = normalizeDeviceCodeInput(code);
  const origin = isNativeApp()
    ? API_BASE || DEFAULT_NATIVE_API_BASE
    : typeof window !== "undefined" && window.location?.origin
      ? window.location.origin
      : DEFAULT_NATIVE_API_BASE;
  return `${origin.replace(/\/+$/, "")}/?pair=${encodeURIComponent(clean)}#/me`;
}

export function getPairHostLabel(url: string): string {
  try {
    return new URL(url).host;
  } catch {
    return "zenovaplus.vercel.app";
  }
}

export function readPendingPairCode(): string | null {
  if (typeof window === "undefined") return null;

  const searchParams = new URLSearchParams(window.location.search);
  const fromSearch = searchParams.get("pair");
  if (fromSearch) {
    const clean = normalizeDeviceCodeInput(fromSearch);
    if (isValidDeviceCode(clean)) return clean;
  }

  const hashQuery = window.location.hash.split("?")[1];
  if (hashQuery) {
    const hashParams = new URLSearchParams(hashQuery);
    const fromHash = hashParams.get("pair");
    if (fromHash) {
      const clean = normalizeDeviceCodeInput(fromHash);
      if (isValidDeviceCode(clean)) return clean;
    }
  }

  return null;
}

export function clearPairCodeFromUrl(): void {
  if (typeof window === "undefined") return;
  try {
    const url = new URL(window.location.href);
    let changed = false;
    if (url.searchParams.has("pair")) {
      url.searchParams.delete("pair");
      changed = true;
    }
    if (url.hash.includes("pair=")) {
      const [hashPath, hashQuery = ""] = url.hash.split("?");
      const hp = new URLSearchParams(hashQuery);
      if (hp.has("pair")) {
        hp.delete("pair");
        const nextQ = hp.toString();
        url.hash = nextQ ? `${hashPath}?${nextQ}` : hashPath;
        changed = true;
      }
    }
    if (changed) {
      window.history.replaceState(window.history.state, "", url.pathname + url.search + url.hash);
    }
  } catch {
    /* ignore history errors */
  }
}

async function deviceFetch<T>(
  path: string,
  options: {
    method?: "GET" | "POST" | "PUT";
    body?: unknown;
    token?: string | null;
    signal?: AbortSignal;
  } = {},
): Promise<T> {
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  if (options.token) headers.Authorization = `Bearer ${options.token}`;

  const res = await fetch(apiUrl(path), {
    method: options.method ?? "GET",
    headers,
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
    signal: options.signal,
  });

  const data = (await res.json().catch(() => ({}))) as { error?: string } & T;
  if (!res.ok) {
    throw new Error(data.error || `Error ${res.status}`);
  }
  return data;
}

export async function createDeviceCode(signal?: AbortSignal): Promise<DeviceCodeSession> {
  return deviceFetch<DeviceCodeSession>("/api/auth/device", {
    method: "POST",
    signal,
  });
}

export async function pollDeviceCode(
  code: string,
  pollToken: string,
  signal?: AbortSignal,
): Promise<DevicePollResult> {
  const qs = new URLSearchParams({
    code: normalizeDeviceCodeInput(code),
    token: pollToken,
  });
  return deviceFetch<DevicePollResult>(`/api/auth/device?${qs.toString()}`, {
    method: "GET",
    signal,
  });
}

export async function approveDeviceCode(code: string): Promise<{ ok: true; code: string }> {
  const token = cloudStore.get().token;
  if (!token) {
    throw new Error("Inicia sesión en tu cuenta antes de autorizar un televisor.");
  }
  const clean = normalizeDeviceCodeInput(code);
  if (!isValidDeviceCode(clean)) {
    throw new Error("Ingresa los 6 caracteres que aparecen en tu televisor.");
  }
  return deviceFetch<{ ok: true; code: string }>("/api/auth/device", {
    method: "PUT",
    token,
    body: { code: clean },
  });
}

export function completeDeviceLogin(
  approved: Extract<DevicePollResult, { status: "approved" }>,
): void {
  try {
    localStorage.removeItem(GUEST_KEY);
    localStorage.setItem(
      ACCOUNT_KEY,
      JSON.stringify({
        token: approved.token,
        username: approved.username,
        updatedAt: approved.updatedAt,
      }),
    );
  } catch {
    /* ignore storage errors */
  }
  actions.hydrateFromCloud(approved.state);
  cloudStore.set(() => ({
    token: approved.token,
    username: approved.username,
    guestMode: false,
    syncing: false,
    lastSyncedAt: approved.updatedAt,
    error: null,
  }));
}

/* -------------------------------------------------------------------------- */
/* Pure TypeScript ISO/IEC 18004 QR Code Generator (Byte mode, EC Level M)    */
/* Supports Versions 1–6 (up to 106 UTF-8 bytes) with zero external deps.     */
/* -------------------------------------------------------------------------- */

interface QrVersionSpec {
  version: number;
  size: number;
  dataCodewords: number;
  ecPerBlock: number;
  blocks: number;
  align: readonly number[];
}

const QR_VERSIONS_M: readonly QrVersionSpec[] = [
  { version: 1, size: 21, dataCodewords: 16, ecPerBlock: 10, blocks: 1, align: [] },
  { version: 2, size: 25, dataCodewords: 28, ecPerBlock: 16, blocks: 1, align: [6, 18] },
  { version: 3, size: 29, dataCodewords: 44, ecPerBlock: 26, blocks: 1, align: [6, 22] },
  { version: 4, size: 33, dataCodewords: 64, ecPerBlock: 18, blocks: 2, align: [6, 26] },
  { version: 5, size: 37, dataCodewords: 86, ecPerBlock: 24, blocks: 2, align: [6, 30] },
  { version: 6, size: 41, dataCodewords: 108, ecPerBlock: 16, blocks: 4, align: [6, 34] },
];

const GF_EXP = new Uint8Array(512);
const GF_LOG = new Uint8Array(256);
(() => {
  let x = 1;
  for (let i = 0; i < 255; i++) {
    GF_EXP[i] = x;
    GF_LOG[x] = i;
    x <<= 1;
    if (x & 0x100) x ^= 0x11d;
  }
  for (let i = 255; i < 512; i++) {
    GF_EXP[i] = GF_EXP[i - 255];
  }
})();

function gfMul(a: number, b: number): number {
  if (a === 0 || b === 0) return 0;
  return GF_EXP[GF_LOG[a] + GF_LOG[b]];
}

function rsGeneratorPoly(degree: number): Uint8Array {
  let poly = new Uint8Array([1]);
  for (let i = 0; i < degree; i++) {
    const next = new Uint8Array(poly.length + 1);
    const root = GF_EXP[i];
    for (let j = 0; j < poly.length; j++) {
      next[j] ^= poly[j];
      next[j + 1] ^= gfMul(poly[j], root);
    }
    poly = next;
  }
  return poly;
}

function rsRemainder(data: Uint8Array, ecCount: number): Uint8Array {
  const gen = rsGeneratorPoly(ecCount);
  const rem = new Uint8Array(ecCount);
  for (let i = 0; i < data.length; i++) {
    const factor = data[i] ^ rem[0];
    rem.copyWithin(0, 1);
    rem[ecCount - 1] = 0;
    if (factor !== 0) {
      for (let j = 0; j < ecCount; j++) {
        rem[j] ^= gfMul(gen[j + 1], factor);
      }
    }
  }
  return rem;
}

function encodeDataCodewords(bytes: Uint8Array, spec: QrVersionSpec): Uint8Array {
  const bits: number[] = [];
  const pushBits = (val: number, len: number) => {
    for (let i = len - 1; i >= 0; i--) {
      bits.push((val >>> i) & 1);
    }
  };

  // Byte mode indicator (0100) + 8-bit length (for Versions 1–9)
  pushBits(0b0100, 4);
  pushBits(bytes.length, 8);
  for (let i = 0; i < bytes.length; i++) {
    pushBits(bytes[i], 8);
  }

  const capacityBits = spec.dataCodewords * 8;
  const terminatorLen = Math.min(4, capacityBits - bits.length);
  pushBits(0, terminatorLen);

  while (bits.length % 8 !== 0) {
    bits.push(0);
  }

  const codewords = new Uint8Array(spec.dataCodewords);
  const byteCount = bits.length / 8;
  for (let i = 0; i < byteCount; i++) {
    let b = 0;
    for (let j = 0; j < 8; j++) {
      b = (b << 1) | bits[i * 8 + j];
    }
    codewords[i] = b;
  }

  let padToggle = false;
  for (let i = byteCount; i < spec.dataCodewords; i++) {
    codewords[i] = padToggle ? 0x11 : 0xec;
    padToggle = !padToggle;
  }

  return codewords;
}

function interleaveBlocks(data: Uint8Array, spec: QrVersionSpec): Uint8Array {
  const dataPerBlock = spec.dataCodewords / spec.blocks;
  const dataBlocks: Uint8Array[] = [];
  const ecBlocks: Uint8Array[] = [];

  for (let b = 0; b < spec.blocks; b++) {
    const slice = data.subarray(b * dataPerBlock, (b + 1) * dataPerBlock);
    dataBlocks.push(slice);
    ecBlocks.push(rsRemainder(slice, spec.ecPerBlock));
  }

  const total = spec.dataCodewords + spec.blocks * spec.ecPerBlock;
  const out = new Uint8Array(total);
  let idx = 0;
  for (let i = 0; i < dataPerBlock; i++) {
    for (let b = 0; b < spec.blocks; b++) {
      out[idx++] = dataBlocks[b][i];
    }
  }
  for (let i = 0; i < spec.ecPerBlock; i++) {
    for (let b = 0; b < spec.blocks; b++) {
      out[idx++] = ecBlocks[b][i];
    }
  }
  return out;
}

function applyMaskBit(mask: number, r: number, c: number): boolean {
  switch (mask) {
    case 0:
      return (r + c) % 2 === 0;
    case 1:
      return r % 2 === 0;
    case 2:
      return c % 3 === 0;
    case 3:
      return (r + c) % 3 === 0;
    case 4:
      return (Math.floor(r / 2) + Math.floor(c / 3)) % 2 === 0;
    case 5:
      return ((r * c) % 2) + ((r * c) % 3) === 0;
    case 6:
      return (((r * c) % 2) + ((r * c) % 3)) % 2 === 0;
    default:
      return (((r + c) % 2) + ((r * c) % 3)) % 2 === 0;
  }
}

function writeFormatBits(modules: boolean[][], size: number, mask: number): void {
  // EC Level M = 0b00
  const data = (0b00 << 3) | (mask & 0b111);
  let rem = data << 10;
  for (let i = 14; i >= 10; i--) {
    if ((rem >>> i) & 1) {
      rem ^= 0x537 << (i - 10);
    }
  }
  const bits = ((data << 10) | rem) ^ 0x5412;
  const bit = (k: number) => ((bits >>> k) & 1) === 1;

  // Copy 1 (around top-left finder)
  for (let i = 0; i <= 5; i++) modules[i][8] = bit(i);
  modules[7][8] = bit(6);
  modules[8][8] = bit(7);
  modules[8][7] = bit(8);
  for (let i = 9; i < 15; i++) modules[8][14 - i] = bit(i);

  // Copy 2 (top-right + bottom-left)
  for (let i = 0; i < 8; i++) modules[8][size - 1 - i] = bit(i);
  for (let i = 8; i < 15; i++) modules[size - 15 + i][8] = bit(i);
}

function penaltyScore(modules: boolean[][], size: number): number {
  let score = 0;

  // Rule 1: adjacent modules of same color in row/col
  for (let r = 0; r < size; r++) {
    let runColor = modules[r][0];
    let runLen = 1;
    for (let c = 1; c < size; c++) {
      if (modules[r][c] === runColor) {
        runLen++;
      } else {
        if (runLen >= 5) score += 3 + (runLen - 5);
        runColor = modules[r][c];
        runLen = 1;
      }
    }
    if (runLen >= 5) score += 3 + (runLen - 5);
  }
  for (let c = 0; c < size; c++) {
    let runColor = modules[0][c];
    let runLen = 1;
    for (let r = 1; r < size; r++) {
      if (modules[r][c] === runColor) {
        runLen++;
      } else {
        if (runLen >= 5) score += 3 + (runLen - 5);
        runColor = modules[r][c];
        runLen = 1;
      }
    }
    if (runLen >= 5) score += 3 + (runLen - 5);
  }

  // Rule 2: 2x2 blocks of same color
  for (let r = 0; r < size - 1; r++) {
    for (let c = 0; c < size - 1; c++) {
      const color = modules[r][c];
      if (
        color === modules[r][c + 1] &&
        color === modules[r + 1][c] &&
        color === modules[r + 1][c + 1]
      ) {
        score += 3;
      }
    }
  }

  // Rule 4: dark/light balance
  let dark = 0;
  for (let r = 0; r < size; r++) {
    for (let c = 0; c < size; c++) {
      if (modules[r][c]) dark++;
    }
  }
  const percent = (dark * 100) / (size * size);
  score += Math.floor(Math.abs(percent - 50) / 5) * 10;

  return score;
}

export interface QrMatrix {
  size: number;
  modules: boolean[][];
}

export function encodeQrMatrix(text: string): QrMatrix {
  const bytes = new TextEncoder().encode(text);
  // Byte mode needs 4 mode bits + 8 length bits = 12 bits (+ up to 4 terminator bits, 2 bytes overhead).
  const spec = QR_VERSIONS_M.find((v) => bytes.length <= v.dataCodewords - 2);
  if (!spec) {
    throw new Error("QR_PAYLOAD_TOO_LONG");
  }

  const size = spec.size;
  const base: boolean[][] = Array.from({ length: size }, () => Array<boolean>(size).fill(false));
  const isFn: boolean[][] = Array.from({ length: size }, () => Array<boolean>(size).fill(false));

  const setFn = (r: number, c: number, dark: boolean) => {
    if (r >= 0 && r < size && c >= 0 && c < size) {
      base[r][c] = dark;
      isFn[r][c] = true;
    }
  };

  // Finder patterns + 1-module white separators
  const placeFinder = (top: number, left: number) => {
    for (let dr = -1; dr <= 7; dr++) {
      for (let dc = -1; dc <= 7; dc++) {
        const r = top + dr;
        const c = left + dc;
        if (r < 0 || r >= size || c < 0 || c >= size) continue;
        const inOuter = dr >= 0 && dr <= 6 && dc >= 0 && dc <= 6;
        const dark =
          inOuter &&
          (dr === 0 ||
            dr === 6 ||
            dc === 0 ||
            dc === 6 ||
            (dr >= 2 && dr <= 4 && dc >= 2 && dc <= 4));
        setFn(r, c, dark);
      }
    }
  };

  placeFinder(0, 0);
  placeFinder(0, size - 7);
  placeFinder(size - 7, 0);

  // Alignment patterns
  for (const r of spec.align) {
    for (const c of spec.align) {
      if ((r <= 8 && c <= 8) || (r <= 8 && c >= size - 9) || (r >= size - 9 && c <= 8)) {
        continue;
      }
      for (let dr = -2; dr <= 2; dr++) {
        for (let dc = -2; dc <= 2; dc++) {
          const dist = Math.max(Math.abs(dr), Math.abs(dc));
          setFn(r + dr, c + dc, dist !== 1);
        }
      }
    }
  }

  // Timing patterns
  for (let i = 8; i < size - 8; i++) {
    setFn(6, i, i % 2 === 0);
    setFn(i, 6, i % 2 === 0);
  }

  // Reserve format info cells (written after mask selection)
  for (let i = 0; i <= 8; i++) {
    if (!isFn[8][i]) setFn(8, i, false);
    if (!isFn[i][8]) setFn(i, 8, false);
  }
  for (let i = size - 8; i < size; i++) {
    setFn(8, i, false);
    if (i > size - 8) setFn(i, 8, false);
  }
  // Always-dark module at (4*version + 9, 8) === (size - 8, 8)
  setFn(size - 8, 8, true);

  // Encode & interleave data + Reed-Solomon EC codewords
  const dataCodewords = encodeDataCodewords(bytes, spec);
  const stream = interleaveBlocks(dataCodewords, spec);

  // Place data bits in upward/downward 2-column zigzag
  let bitIdx = 0;
  const totalBits = stream.length * 8;
  let upward = true;
  for (let col = size - 1; col >= 1; col -= 2) {
    if (col === 6) col = 5;
    for (let step = 0; step < size; step++) {
      const row = upward ? size - 1 - step : step;
      for (let dx = 0; dx < 2; dx++) {
        const c = col - dx;
        if (isFn[row][c]) continue;
        let dark = false;
        if (bitIdx < totalBits) {
          dark = ((stream[bitIdx >>> 3] >>> (7 - (bitIdx & 7))) & 1) === 1;
          bitIdx++;
        }
        base[row][c] = dark;
      }
    }
    upward = !upward;
  }

  // Evaluate all 8 masks and select lowest penalty
  let bestModules = base;
  let bestScore = Number.POSITIVE_INFINITY;
  for (let mask = 0; mask < 8; mask++) {
    const candidate = base.map((row, r) =>
      row.map((val, c) => (isFn[r][c] ? val : applyMaskBit(mask, r, c) ? !val : val)),
    );
    writeFormatBits(candidate, size, mask);
    const s = penaltyScore(candidate, size);
    if (s < bestScore) {
      bestScore = s;
      bestModules = candidate;
    }
  }

  return { size, modules: bestModules };
}

/**
 * Converts a QR matrix into a single compact SVG path (1 path element for fast GPU rendering)
 * with a standard 4-module quiet zone around the code.
 */
export function qrMatrixToSvg(matrix: QrMatrix, quietZone = 4): {
  viewBoxSize: number;
  path: string;
} {
  const { size, modules } = matrix;
  const parts: string[] = [];
  for (let r = 0; r < size; r++) {
    let c = 0;
    while (c < size) {
      if (!modules[r][c]) {
        c++;
        continue;
      }
      let run = 1;
      while (c + run < size && modules[r][c + run]) {
        run++;
      }
      parts.push(`M${c + quietZone} ${r + quietZone}h${run}v1h-${run}z`);
      c += run;
    }
  }
  return {
    viewBoxSize: size + quietZone * 2,
    path: parts.join(""),
  };
}
