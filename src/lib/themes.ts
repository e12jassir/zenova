import { useEffect } from "react";

export interface Palette {
  ink: string;
  raised: string;
  surface: string;
  surfaceHi: string;
  fg: string;
  muted: string;
  dim: string;
  accent: string;
  accentHi: string;
  accentInk: string;
  focus?: string;
  danger?: string;
  aura1?: string;
  aura2?: string;
}

export type ThemeId = "ember" | "midnight" | "crimson" | "cobalt" | "aurora" | "jade";

export const THEMES: Record<ThemeId, { name: string; description: string; palette: Palette }> = {
  ember: {
    name: "Ámbar",
    description: "Grafito neutro con un acento ámbar discreto.",
    palette: {
      ink: "#0a0a0b",
      raised: "#141416",
      surface: "#1c1c1f",
      surfaceHi: "#2a2a2e",
      fg: "#f5f5f7",
      muted: "#a1a1a6",
      dim: "#8e8e93",
      accent: "#eaa54a",
      accentHi: "#ffc77a",
      accentInk: "#1a0f02",
      focus: "#f5f5f7",
      danger: "#ff6b6b",
      aura1: "rgba(234, 165, 74, 0.05)",
      aura2: "rgba(120, 120, 140, 0.04)",
    },
  },
  midnight: {
    name: "Medianoche OLED",
    description: "Negro puro y platino de sala oscura.",
    palette: {
      ink: "#000000",
      raised: "#0d0d0f",
      surface: "#161619",
      surfaceHi: "#222227",
      fg: "#f5f5f7",
      muted: "#b4b4bb",
      dim: "#8e8e95",
      accent: "#f5f5f7",
      accentHi: "#ffffff",
      accentInk: "#000000",
      focus: "#ffffff",
      danger: "#ff7373",
      aura1: "rgba(245, 245, 247, 0.10)",
      aura2: "rgba(140, 145, 160, 0.08)",
    },
  },
  crimson: {
    name: "Carmesí",
    description: "Rojo de sala de cine, intenso y nocturno.",
    palette: {
      ink: "#090506",
      raised: "#140b0c",
      surface: "#1e1113",
      surfaceHi: "#2c191c",
      fg: "#f7eeee",
      muted: "#c6b0b2",
      dim: "#a18486",
      accent: "#e5192c",
      accentHi: "#ff5765",
      accentInk: "#ffffff",
      focus: "#ffd6da",
      danger: "#ff8a7a",
      aura1: "rgba(229, 25, 44, 0.07)",
      aura2: "rgba(130, 18, 28, 0.05)",
    },
  },
  cobalt: {
    name: "Cobalto",
    description: "Azul eléctrico con sombras índigo.",
    palette: {
      ink: "#050711",
      raised: "#0c1021",
      surface: "#13182e",
      surfaceHi: "#1d2442",
      fg: "#eef0fb",
      muted: "#aeb3cf",
      dim: "#8a90b5",
      accent: "#6d7bff",
      accentHi: "#9aa4ff",
      accentInk: "#ffffff",
      focus: "#b8c0ff",
      danger: "#ff7373",
      aura1: "rgba(109, 123, 255, 0.07)",
      aura2: "rgba(54, 72, 175, 0.05)",
    },
  },
  aurora: {
    name: "Aurora",
    description: "Cian boreal sobre azul profundo.",
    palette: {
      ink: "#040a10",
      raised: "#0a1520",
      surface: "#10202e",
      surfaceHi: "#193142",
      fg: "#eaf6fb",
      muted: "#a9c2ce",
      dim: "#81a1b0",
      accent: "#2fd4e8",
      accentHi: "#8beef8",
      accentInk: "#031418",
      focus: "#aef3fc",
      danger: "#ff7373",
      aura1: "rgba(47, 212, 232, 0.07)",
      aura2: "rgba(22, 118, 145, 0.05)",
    },
  },
  jade: {
    name: "Jade",
    description: "Verde esmeralda, sereno y preciso.",
    palette: {
      ink: "#050a08",
      raised: "#0c1612",
      surface: "#13211b",
      surfaceHi: "#1c3128",
      fg: "#edf7f2",
      muted: "#abc2b7",
      dim: "#83a193",
      accent: "#3ddc97",
      accentHi: "#8cf2c5",
      accentInk: "#04140d",
      focus: "#a7f8d3",
      danger: "#ff7373",
      aura1: "rgba(61, 220, 151, 0.07)",
      aura2: "rgba(24, 118, 78, 0.05)",
    },
  },
};

const VAR_MAP: Record<
  "ink" | "raised" | "surface" | "surfaceHi" | "fg" | "muted" | "dim" | "accent" | "accentHi" | "accentInk",
  string
> = {
  ink: "--color-ink",
  raised: "--color-raised",
  surface: "--color-surface",
  surfaceHi: "--color-surface-hi",
  fg: "--color-fg",
  muted: "--color-muted",
  dim: "--color-dim",
  accent: "--color-accent",
  accentHi: "--color-accent-hi",
  accentInk: "--color-accent-ink",
};

export function applyPalette(p: Palette) {
  const root = document.documentElement.style;
  for (const key of Object.keys(VAR_MAP) as Array<keyof typeof VAR_MAP>) {
    root.setProperty(VAR_MAP[key], p[key]);
  }
  root.setProperty("--color-focus", p.focus ?? p.accentHi ?? p.accent);
  root.setProperty("--color-danger", p.danger ?? "#ff7373");
  root.setProperty("--zen-aura-1", p.aura1 ?? `color-mix(in oklab, ${p.accent} 16%, transparent)`);
  root.setProperty("--zen-aura-2", p.aura2 ?? `color-mix(in oklab, ${p.accent} 10%, transparent)`);
  document.querySelector('meta[name="theme-color"]')?.setAttribute("content", p.ink);
}

/** Applies the active palette to :root whenever it changes. */
export function usePalette(p: Palette) {
  useEffect(() => applyPalette(p), [p]);
}
