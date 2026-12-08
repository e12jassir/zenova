import { useEffect, useId, useState, type ReactNode } from "react";
import { cx } from "../lib/format";
import { getUniverse } from "../lib/universes";

export type AvatarCategory = "clasicos" | "gaming" | "anime" | "fantasia" | "cine";

/** Original illustrated avatar characters. Each is drawn on a 100×100 stage. */
export interface AvatarArt {
  id: string;
  name: string;
  category: AvatarCategory;
  bg: [string, string];
  draw: (id: string) => ReactNode;
}

export const AVATAR_GROUPS: Array<{ id: AvatarCategory; label: string }> = [
  { id: "clasicos", label: "Clásicos y Mascotas" },
  { id: "gaming", label: "Gaming y Consola" },
  { id: "anime", label: "Anime y Acción" },
  { id: "fantasia", label: "Criaturas y Fantasía" },
  { id: "cine", label: "Cine, Héroes y Sci-Fi" },
];

export const ART: AvatarArt[] = [
  {
    id: "art-astronauta",
    name: "Astronauta",
    category: "cine",
    bg: ["#1e3a8a", "#0b1026"],
    draw: (id) => (
      <>
        <circle cx="18" cy="20" r="1.2" fill="#fff" opacity=".8" />
        <circle cx="82" cy="14" r="1" fill="#fff" opacity=".6" />
        <circle cx="76" cy="34" r=".8" fill="#fff" opacity=".7" />
        <path d="M22 100c2-18 14-26 28-26s26 8 28 26z" fill="#e5e7eb" />
        <circle cx="50" cy="48" r="27" fill="#f3f4f6" />
        <circle cx="50" cy="48" r="27" fill={`url(#${id}shade)`} />
        <rect x="29" y="34" width="42" height="28" rx="14" fill="#0f172a" />
        <path
          d="M35 40c6-4 14-5 22-2"
          stroke="#7dd3fc"
          strokeWidth="3"
          fill="none"
          strokeLinecap="round"
          opacity=".9"
        />
        <circle cx="62" cy="52" r="3" fill="#38bdf8" opacity=".7" />
        <rect x="44" y="80" width="12" height="7" rx="2" fill="#f0a640" />
      </>
    ),
  },
  {
    id: "art-robot",
    name: "Robot",
    category: "cine",
    bg: ["#0f766e", "#042f2e"],
    draw: () => (
      <>
        <line x1="50" y1="12" x2="50" y2="24" stroke="#cbd5e1" strokeWidth="3" />
        <circle cx="50" cy="11" r="4" fill="#f87171" />
        <rect x="22" y="24" width="56" height="46" rx="14" fill="#e2e8f0" />
        <rect x="29" y="33" width="42" height="24" rx="9" fill="#0f172a" />
        <circle cx="40" cy="45" r="5" fill="#5eead4" />
        <circle cx="60" cy="45" r="5" fill="#5eead4" />
        <rect x="40" y="61" width="20" height="3" rx="1.5" fill="#94a3b8" />
        <rect x="16" y="40" width="6" height="14" rx="3" fill="#94a3b8" />
        <rect x="78" y="40" width="6" height="14" rx="3" fill="#94a3b8" />
        <path d="M28 100c0-14 10-22 22-22s22 8 22 22z" fill="#cbd5e1" />
      </>
    ),
  },
  {
    id: "art-zorro",
    name: "Zorro",
    category: "clasicos",
    bg: ["#f97316", "#7c2d12"],
    draw: () => (
      <>
        <path d="M20 22l14 22-18 6zM80 22L66 44l18 6z" fill="#fb923c" />
        <path d="M24 30l8 13-9 3zM76 30l-8 13 9 3z" fill="#fde68a" />
        <path
          d="M50 86c-20 0-34-14-34-32 0-6 3-11 8-14 8-5 17-6 26-6s18 1 26 6c5 3 8 8 8 14 0 18-14 32-34 32z"
          fill="#fb923c"
        />
        <path
          d="M50 86c-12 0-22-8-24-18 8 2 16-2 24-12 8 10 16 14 24 12-2 10-12 18-24 18z"
          fill="#fff7ed"
        />
        <ellipse cx="38" cy="52" rx="3.5" ry="4.5" fill="#1c1917" />
        <ellipse cx="62" cy="52" rx="3.5" ry="4.5" fill="#1c1917" />
        <path d="M46 66h8l-4 5z" fill="#1c1917" />
      </>
    ),
  },
  {
    id: "art-gato",
    name: "Gato",
    category: "clasicos",
    bg: ["#a78bfa", "#3b0764"],
    draw: () => (
      <>
        <path d="M22 30l6 24 16-12zM78 30l-6 24-16-12z" fill="#334155" />
        <path d="M26 36l3 12 8-6zM74 36l-3 12-8-6z" fill="#f9a8d4" />
        <ellipse cx="50" cy="60" rx="30" ry="27" fill="#475569" />
        <ellipse cx="39" cy="56" rx="6" ry="7" fill="#fde047" />
        <ellipse cx="61" cy="56" rx="6" ry="7" fill="#fde047" />
        <ellipse cx="39" cy="57" rx="2" ry="5" fill="#111827" />
        <ellipse cx="61" cy="57" rx="2" ry="5" fill="#111827" />
        <path d="M47 67h6l-3 3z" fill="#f9a8d4" />
        <g stroke="#cbd5e1" strokeWidth="1.4" strokeLinecap="round">
          <path d="M30 68l-12-2M30 72l-12 2M70 68l12-2M70 72l12 2" />
        </g>
      </>
    ),
  },
  {
    id: "art-panda",
    name: "Panda",
    category: "clasicos",
    bg: ["#4ade80", "#14532d"],
    draw: () => (
      <>
        <circle cx="26" cy="30" r="11" fill="#111827" />
        <circle cx="74" cy="30" r="11" fill="#111827" />
        <circle cx="50" cy="56" r="31" fill="#f8fafc" />
        <ellipse cx="38" cy="52" rx="8" ry="10" fill="#111827" transform="rotate(-18 38 52)" />
        <ellipse cx="62" cy="52" rx="8" ry="10" fill="#111827" transform="rotate(18 62 52)" />
        <circle cx="39" cy="51" r="2.6" fill="#fff" />
        <circle cx="61" cy="51" r="2.6" fill="#fff" />
        <ellipse cx="50" cy="66" rx="5" ry="3.5" fill="#111827" />
        <path
          d="M44 74c4 3 8 3 12 0"
          stroke="#111827"
          strokeWidth="2.2"
          fill="none"
          strokeLinecap="round"
        />
      </>
    ),
  },
  {
    id: "art-fantasma",
    name: "Fantasma",
    category: "fantasia",
    bg: ["#6366f1", "#1e1b4b"],
    draw: () => (
      <>
        <path d="M24 92V48c0-16 12-28 26-28s26 12 26 28v44l-8-6-9 6-9-6-9 6-9-6z" fill="#f8fafc" />
        <ellipse cx="41" cy="50" rx="5" ry="7" fill="#1e1b4b" />
        <ellipse cx="59" cy="50" rx="5" ry="7" fill="#1e1b4b" />
        <ellipse cx="50" cy="66" rx="5" ry="6" fill="#1e1b4b" />
        <ellipse cx="33" cy="62" rx="4" ry="2.5" fill="#f9a8d4" opacity=".7" />
        <ellipse cx="67" cy="62" rx="4" ry="2.5" fill="#f9a8d4" opacity=".7" />
      </>
    ),
  },
  {
    id: "art-alien",
    name: "Alien",
    category: "fantasia",
    bg: ["#22d3ee", "#083344"],
    draw: () => (
      <>
        <line
          x1="34"
          y1="24"
          x2="28"
          y2="10"
          stroke="#86efac"
          strokeWidth="3"
          strokeLinecap="round"
        />
        <line
          x1="66"
          y1="24"
          x2="72"
          y2="10"
          stroke="#86efac"
          strokeWidth="3"
          strokeLinecap="round"
        />
        <circle cx="28" cy="10" r="4" fill="#bbf7d0" />
        <circle cx="72" cy="10" r="4" fill="#bbf7d0" />
        <path
          d="M50 88c-18 0-30-18-30-38 0-18 13-28 30-28s30 10 30 28c0 20-12 38-30 38z"
          fill="#4ade80"
        />
        <ellipse cx="38" cy="50" rx="9" ry="12" fill="#052e16" transform="rotate(-20 38 50)" />
        <ellipse cx="62" cy="50" rx="9" ry="12" fill="#052e16" transform="rotate(20 62 50)" />
        <circle cx="36" cy="46" r="2.5" fill="#fff" />
        <circle cx="60" cy="46" r="2.5" fill="#fff" />
        <path
          d="M44 74c4 2 8 2 12 0"
          stroke="#052e16"
          strokeWidth="2.4"
          fill="none"
          strokeLinecap="round"
        />
      </>
    ),
  },
  {
    id: "art-buho",
    name: "Búho",
    category: "clasicos",
    bg: ["#d6a36b", "#3b2412"],
    draw: () => (
      <>
        <path d="M26 24l10 10M74 24L64 34" stroke="#78350f" strokeWidth="5" strokeLinecap="round" />
        <ellipse cx="50" cy="58" rx="30" ry="32" fill="#92400e" />
        <ellipse cx="50" cy="68" rx="18" ry="20" fill="#fde68a" opacity=".9" />
        <circle cx="38" cy="46" r="11" fill="#fef3c7" />
        <circle cx="62" cy="46" r="11" fill="#fef3c7" />
        <circle cx="38" cy="46" r="6" fill="#1c1917" />
        <circle cx="62" cy="46" r="6" fill="#1c1917" />
        <circle cx="40" cy="44" r="2" fill="#fff" />
        <circle cx="64" cy="44" r="2" fill="#fff" />
        <path d="M46 56h8l-4 7z" fill="#f59e0b" />
      </>
    ),
  },
  {
    id: "art-oso",
    name: "Oso",
    category: "clasicos",
    bg: ["#fb7185", "#4c0519"],
    draw: () => (
      <>
        <circle cx="25" cy="30" r="11" fill="#78350f" />
        <circle cx="75" cy="30" r="11" fill="#78350f" />
        <circle cx="25" cy="30" r="5" fill="#d97706" />
        <circle cx="75" cy="30" r="5" fill="#d97706" />
        <circle cx="50" cy="56" r="30" fill="#92400e" />
        <ellipse cx="50" cy="66" rx="14" ry="11" fill="#fcd34d" />
        <circle cx="39" cy="50" r="3.6" fill="#1c1917" />
        <circle cx="61" cy="50" r="3.6" fill="#1c1917" />
        <ellipse cx="50" cy="62" rx="5" ry="3.6" fill="#1c1917" />
        <path
          d="M45 69c3 3 7 3 10 0"
          stroke="#1c1917"
          strokeWidth="2"
          fill="none"
          strokeLinecap="round"
        />
      </>
    ),
  },
  {
    id: "art-ninja",
    name: "Ninja",
    category: "anime",
    bg: ["#f43f5e", "#1c0508"],
    draw: () => (
      <>
        <circle cx="50" cy="54" r="31" fill="#111827" />
        <rect x="18" y="42" width="64" height="18" rx="9" fill="#fde2c7" />
        <path d="M80 44l14-6-6 10 8 4-16 0z" fill="#ef4444" />
        <rect x="18" y="38" width="64" height="5" fill="#ef4444" />
        <path
          d="M32 51c3-3 8-3 11 0M57 51c3-3 8-3 11 0"
          stroke="#111827"
          strokeWidth="3.2"
          fill="none"
          strokeLinecap="round"
        />
      </>
    ),
  },
  {
    id: "art-monstruo",
    name: "Monstruo",
    category: "fantasia",
    bg: ["#facc15", "#713f12"],
    draw: () => (
      <>
        <path d="M30 26l6 12M70 26l-6 12" stroke="#7c3aed" strokeWidth="6" strokeLinecap="round" />
        <rect x="18" y="32" width="64" height="58" rx="28" fill="#8b5cf6" />
        <circle cx="50" cy="54" r="15" fill="#fff" />
        <circle cx="52" cy="55" r="7" fill="#1e1b4b" />
        <circle cx="54" cy="52" r="2.4" fill="#fff" />
        <path d="M34 76h32l-4 6-4-5-4 5-4-5-4 5-4-5-4 5z" fill="#fff" />
      </>
    ),
  },
  {
    id: "art-clasico",
    name: "Clásico",
    category: "clasicos",
    bg: ["#f0a640", "#c2410c"],
    draw: () => (
      <g fill="#1a0f02">
        <rect x="30" y="34" width="9" height="15" rx="4.5" />
        <rect x="61" y="34" width="9" height="15" rx="4.5" />
        <path
          d="M28 60c6 10 14 15 22 15s16-5 22-15"
          stroke="#1a0f02"
          strokeWidth="6"
          fill="none"
          strokeLinecap="round"
        />
      </g>
    ),
  },
  {
    id: "art-piloto-orbital",
    name: "Piloto Orbital",
    category: "gaming",
    bg: ["#0e7490", "#082032"],
    draw: () => (
      <>
        <path d="M22 100c3-17 15-25 28-25s25 8 28 25z" fill="#1e293b" />
        <circle cx="50" cy="48" r="24" fill="#cbd5e1" />
        <path d="M26 42h48v14c0 7-10 12-24 12s-24-5-24-12z" fill="#090d16" />
        <path d="M32 48h36" stroke="#22d3ee" strokeWidth="4" strokeLinecap="round" />
      </>
    ),
  },
  {
    id: "art-shinobi-carmesi",
    name: "Shinobi Carmesí",
    category: "anime",
    bg: ["#b91c1c", "#180608"],
    draw: () => (
      <>
        <path d="M20 34l30-16 30 16-8 10H28z" fill="#18181b" />
        <path d="M44 22l6-8 6 8" fill="#fbbf24" />
        <circle cx="50" cy="54" r="22" fill="#fde2c7" />
        <rect x="28" y="54" width="44" height="24" rx="8" fill="#18181b" />
        <path d="M37 48h9M54 48h9" stroke="#18181b" strokeWidth="3.5" strokeLinecap="round" />
      </>
    ),
  },
  {
    id: "art-centinela",
    name: "Centinela",
    category: "cine",
    bg: ["#15803d", "#052e16"],
    draw: () => (
      <>
        <rect x="24" y="24" width="52" height="52" rx="14" fill="#e2e8f0" />
        <rect x="31" y="37" width="38" height="20" rx="8" fill="#090d16" />
        <circle cx="42" cy="47" r="4.5" fill="#4ade80" />
        <circle cx="58" cy="47" r="4.5" fill="#4ade80" />
        <rect x="40" y="64" width="20" height="4" rx="2" fill="#64748b" />
      </>
    ),
  },
  {
    id: "art-prisma-z",
    name: "Prisma Z",
    category: "gaming",
    bg: ["#29221d", "#090807"],
    draw: () => (
      <>
        <path d="M26 26h40l-8 10H26z" fill="#f5ede2" />
        <path d="M42 64h32v10H34z" fill="#f5ede2" />
        <path d="M58 26h16L42 74H26z" fill="#f0a640" />
      </>
    ),
  },

  /* ===================== 24 NUEVOS MUÑEQUITOS ===================== */

  // --- Clásicos y Mascotas ---
  {
    id: "art-shiba",
    name: "Cachorro Shiba",
    category: "clasicos",
    bg: ["#f59e0b", "#78350f"],
    draw: (id) => (
      <>
        <defs>
          <linearGradient id={`${id}fur`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#fbbf24" />
            <stop offset="1" stopColor="#d97706" />
          </linearGradient>
        </defs>
        <path d="M20 20l16 18-16 12zM80 20L64 38l16 12z" fill="#d97706" />
        <path d="M24 26l9 10-9 7zM76 26l-9 10 9 7z" fill="#fef3c7" />
        <ellipse cx="50" cy="58" rx="31" ry="27" fill={`url(#${id}fur)`} />
        <path d="M24 61c6-6 16-3 26 2 10-5 20-8 26-2-2 15-13 24-26 24S26 76 24 61z" fill="#fffbeb" />
        <circle cx="38" cy="48" r="2.8" fill="#fef3c7" />
        <circle cx="62" cy="48" r="2.8" fill="#fef3c7" />
        <circle cx="38" cy="55" r="3.8" fill="#1c1917" />
        <circle cx="62" cy="55" r="3.8" fill="#1c1917" />
        <circle cx="39" cy="53.5" r="1.3" fill="#fff" />
        <circle cx="63" cy="53.5" r="1.3" fill="#fff" />
        <ellipse cx="50" cy="64" rx="4.5" ry="3.2" fill="#1c1917" />
        <path d="M44 71c3 3 9 3 12 0" stroke="#1c1917" strokeWidth="2.2" fill="none" strokeLinecap="round" />
        <rect x="33" y="83" width="34" height="6" rx="3" fill="#ef4444" />
        <circle cx="50" cy="87" r="3.5" fill="#fde047" />
      </>
    ),
  },
  {
    id: "art-conejo-cyber",
    name: "Conejo Cyber",
    category: "clasicos",
    bg: ["#ec4899", "#3b0764"],
    draw: (id) => (
      <>
        <defs>
          <linearGradient id={`${id}visor`} x1="0" y1="0" x2="1" y2="0">
            <stop offset="0" stopColor="#22d3ee" />
            <stop offset="1" stopColor="#f472b6" />
          </linearGradient>
        </defs>
        <rect x="28" y="10" width="13" height="32" rx="6.5" fill="#f8fafc" />
        <rect x="59" y="10" width="13" height="32" rx="6.5" fill="#f8fafc" />
        <rect x="32" y="15" width="5" height="20" rx="2.5" fill="#f472b6" />
        <rect x="63" y="15" width="5" height="20" rx="2.5" fill="#22d3ee" />
        <ellipse cx="50" cy="62" rx="28" ry="25" fill="#f8fafc" />
        <rect x="25" y="49" width="50" height="17" rx="8.5" fill="#0f172a" />
        <rect x="30" y="53" width="40" height="9" rx="4.5" fill={`url(#${id}visor)`} />
        <path d="M47 71h6l-3 3z" fill="#ec4899" />
        <path d="M45 77c2.5 2 7.5 2 10 0" stroke="#334155" strokeWidth="2" fill="none" strokeLinecap="round" />
      </>
    ),
  },
  {
    id: "art-dragon-chibi",
    name: "Dragón Chibi",
    category: "clasicos",
    bg: ["#10b981", "#064e3b"],
    draw: () => (
      <>
        <path d="M26 24l10 12-12 4zM74 24L64 36l12 4z" fill="#fbbf24" />
        <path d="M20 56c-5 0-8-4-7-9 4 0 8 2 10 6zM80 56c5 0 8-4 7-9-4 0-8 2-10 6z" fill="#34d399" />
        <ellipse cx="50" cy="59" rx="29" ry="27" fill="#059669" />
        <ellipse cx="50" cy="70" rx="18" ry="15" fill="#a7f3d0" />
        <ellipse cx="38" cy="52" rx="5.5" ry="7" fill="#fef08a" />
        <ellipse cx="62" cy="52" rx="5.5" ry="7" fill="#fef08a" />
        <ellipse cx="38" cy="53" rx="2.2" ry="5" fill="#064e3b" />
        <ellipse cx="62" cy="53" rx="2.2" ry="5" fill="#064e3b" />
        <circle cx="44" cy="65" r="1.8" fill="#064e3b" />
        <circle cx="56" cy="65" r="1.8" fill="#064e3b" />
        <path d="M43 74l3 4 4-3 4 3 3-4" stroke="#064e3b" strokeWidth="2" fill="none" strokeLinecap="round" />
      </>
    ),
  },
  {
    id: "art-pinguino-rey",
    name: "Pingüino Rey",
    category: "clasicos",
    bg: ["#0284c7", "#0c4a6e"],
    draw: () => (
      <>
        <path d="M36 20l6-7 8 5 8-5 6 7z" fill="#fbbf24" />
        <ellipse cx="50" cy="59" rx="29" ry="30" fill="#0f172a" />
        <path d="M50 38c-9 0-17 7-17 16 0 4 1 7 3 10-4 4-6 10-5 17 3 5 11 8 19 8s16-3 19-8c1-7-1-13-5-17 2-3 3-6 3-10 0-9-8-16-17-16z" fill="#f8fafc" />
        <circle cx="41" cy="52" r="3.6" fill="#0f172a" />
        <circle cx="59" cy="52" r="3.6" fill="#0f172a" />
        <circle cx="42" cy="50.8" r="1.2" fill="#fff" />
        <circle cx="60" cy="50.8" r="1.2" fill="#fff" />
        <path d="M44 60h12l-6 8z" fill="#f97316" />
        <ellipse cx="34" cy="59" rx="3.5" ry="2" fill="#fb7185" opacity=".7" />
        <ellipse cx="66" cy="59" rx="3.5" ry="2" fill="#fb7185" opacity=".7" />
      </>
    ),
  },
  {
    id: "art-capibara-chill",
    name: "Capibara Chill",
    category: "clasicos",
    bg: ["#84cc16", "#365314"],
    draw: () => (
      <>
        <circle cx="26" cy="36" r="7" fill="#78350f" />
        <circle cx="74" cy="36" r="7" fill="#78350f" />
        <rect x="20" y="34" width="60" height="50" rx="25" fill="#92400e" />
        <ellipse cx="50" cy="68" rx="18" ry="13" fill="#b45309" />
        <circle cx="50" cy="28" r="9" fill="#f97316" />
        <path d="M50 19l3-4" stroke="#15803d" strokeWidth="2.5" strokeLinecap="round" />
        <path d="M33 52h10M57 52h10" stroke="#1c1917" strokeWidth="3" strokeLinecap="round" />
        <ellipse cx="44" cy="64" rx="2" ry="3" fill="#1c1917" />
        <ellipse cx="56" cy="64" rx="2" ry="3" fill="#1c1917" />
        <path d="M50 67v5M46 73c2 2 6 2 8 0" stroke="#1c1917" strokeWidth="2" fill="none" strokeLinecap="round" />
      </>
    ),
  },
  {
    id: "art-tigre-neon",
    name: "Tigre Neon",
    category: "clasicos",
    bg: ["#ea580c", "#1e1b4b"],
    draw: () => (
      <>
        <circle cx="25" cy="31" r="10" fill="#fb923c" />
        <circle cx="75" cy="31" r="10" fill="#fb923c" />
        <circle cx="25" cy="31" r="5" fill="#22d3ee" />
        <circle cx="75" cy="31" r="5" fill="#22d3ee" />
        <circle cx="50" cy="56" r="30" fill="#f97316" />
        <path d="M45 27l5 9 5-9M22 50h10M24 58h8M78 50H68M76 58h-8" stroke="#1e1b4b" strokeWidth="3.5" strokeLinecap="round" />
        <ellipse cx="50" cy="69" rx="14" ry="10" fill="#fff7ed" />
        <circle cx="38" cy="52" r="4.5" fill="#22d3ee" />
        <circle cx="62" cy="52" r="4.5" fill="#22d3ee" />
        <circle cx="38" cy="52" r="2" fill="#0f172a" />
        <circle cx="62" cy="52" r="2" fill="#0f172a" />
        <path d="M46 65h8l-4 4z" fill="#1e1b4b" />
      </>
    ),
  },

  // --- Gaming y Consola ---
  {
    id: "art-mecha-dorado",
    name: "Mecha Dorado",
    category: "gaming",
    bg: ["#eab308", "#422006"],
    draw: (id) => (
      <>
        <defs>
          <linearGradient id={`${id}gold`} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor="#fde047" />
            <stop offset="1" stopColor="#ca8a04" />
          </linearGradient>
        </defs>
        <path d="M50 14l10 16H40z" fill="#fef08a" />
        <path d="M24 22l14 14H24zM76 22L62 36h14z" fill="#ef4444" />
        <path d="M24 34h52l-6 44-20 10-20-10z" fill={`url(#${id}gold)`} />
        <path d="M30 46h40v14H30z" fill="#0f172a" />
        <path d="M34 52l12 2M66 52l-12 2" stroke="#38bdf8" strokeWidth="4" strokeLinecap="round" />
        <path d="M42 70h16l-8 8z" fill="#ef4444" />
      </>
    ),
  },
  {
    id: "art-caballero-pixel",
    name: "Caballero Pixel",
    category: "gaming",
    bg: ["#64748b", "#0f172a"],
    draw: () => (
      <>
        <rect x="44" y="12" width="12" height="12" fill="#ef4444" />
        <rect x="24" y="24" width="52" height="54" rx="6" fill="#cbd5e1" />
        <rect x="24" y="54" width="52" height="24" rx="4" fill="#94a3b8" />
        <rect x="30" y="38" width="40" height="14" fill="#090d16" />
        <rect x="36" y="42" width="8" height="6" fill="#fde047" />
        <rect x="56" y="42" width="8" height="6" fill="#fde047" />
        <rect x="40" y="62" width="4" height="10" fill="#475569" />
        <rect x="48" y="62" width="4" height="10" fill="#475569" />
        <rect x="56" y="62" width="4" height="10" fill="#475569" />
      </>
    ),
  },
  {
    id: "art-heroe-esmeralda",
    name: "Héroe Esmeralda",
    category: "gaming",
    bg: ["#16a34a", "#052e16"],
    draw: () => (
      <>
        <path d="M20 50c0-20 14-32 30-32s30 12 30 32l8-16-24-4-14-14-14 14-24 4z" fill="#15803d" />
        <circle cx="50" cy="56" r="24" fill="#fde2c7" />
        <path d="M28 48l12-10 10 8 10-8 12 10c-2-14-10-20-22-20s-20 6-22 20z" fill="#facc15" />
        <ellipse cx="41" cy="57" rx="3.2" ry="4.2" fill="#1e3a8a" />
        <ellipse cx="59" cy="57" rx="3.2" ry="4.2" fill="#1e3a8a" />
        <path d="M44 69c4 2.5 8 2.5 12 0" stroke="#92400e" strokeWidth="2.2" fill="none" strokeLinecap="round" />
      </>
    ),
  },
  {
    id: "art-piloto-kart",
    name: "Piloto Kart",
    category: "gaming",
    bg: ["#dc2626", "#450a0a"],
    draw: () => (
      <>
        <circle cx="50" cy="52" r="28" fill="#ef4444" />
        <circle cx="50" cy="34" r="11" fill="#fff" />
        <path d="M46 39v-10l8 10v-10" stroke="#dc2626" strokeWidth="2.8" fill="none" strokeLinecap="round" strokeLinejoin="round" />
        <rect x="28" y="45" width="44" height="20" rx="10" fill="#0f172a" />
        <rect x="33" y="49" width="34" height="12" rx="6" fill="#38bdf8" opacity=".85" />
        <path d="M37 53h12" stroke="#fff" strokeWidth="2.5" strokeLinecap="round" opacity=".8" />
        <path d="M24 88c6-10 15-14 26-14s20 4 26 14z" fill="#f8fafc" />
      </>
    ),
  },
  {
    id: "art-cazador-cosmico",
    name: "Cazador Cósmico",
    category: "gaming",
    bg: ["#9333ea", "#1e1b4b"],
    draw: (id) => (
      <>
        <defs>
          <linearGradient id={`${id}helm`} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor="#fb923c" />
            <stop offset="1" stopColor="#dc2626" />
          </linearGradient>
        </defs>
        <path d="M20 96c4-18 14-24 30-24s26 6 30 24z" fill="#dc2626" />
        <circle cx="50" cy="48" r="26" fill={`url(#${id}helm)`} />
        <path d="M30 41h40l-4 15-16 6-16-6z" fill="#4ade80" />
        <path d="M35 45h30" stroke="#bbf7d0" strokeWidth="2.5" strokeLinecap="round" />
        <rect x="46" y="23" width="8" height="15" rx="2" fill="#fbbf24" />
      </>
    ),
  },

  // --- Anime y Acción ---
  {
    id: "art-guerrero-saiyan",
    name: "Guerrero Saiyan Aura",
    category: "anime",
    bg: ["#facc15", "#0c4a6e"],
    draw: (id) => (
      <>
        <defs>
          <radialGradient id={`${id}aura`} cx="0.5" cy="0.5" r="0.5">
            <stop offset="0" stopColor="#fef08a" stopOpacity=".9" />
            <stop offset="1" stopColor="#f59e0b" stopOpacity="0" />
          </radialGradient>
        </defs>
        <circle cx="50" cy="52" r="44" fill={`url(#${id}aura)`} />
        <path d="M22 46l-6-18 16 6 4-20 14 14 14-14 4 20 16-6-6 18z" fill="#fde047" />
        <circle cx="50" cy="58" r="22" fill="#fde2c7" />
        <path d="M36 53l10 3M64 53l-10 3" stroke="#18181b" strokeWidth="3" strokeLinecap="round" />
        <circle cx="41" cy="58" r="2.6" fill="#06b6d4" />
        <circle cx="59" cy="58" r="2.6" fill="#06b6d4" />
        <path d="M44 70h12" stroke="#92400e" strokeWidth="2.2" strokeLinecap="round" />
      </>
    ),
  },
  {
    id: "art-espiritu-kitsune",
    name: "Espíritu Kitsune",
    category: "anime",
    bg: ["#f43f5e", "#31102f"],
    draw: () => (
      <>
        <path d="M20 20l18 20-16 8zM80 20L62 40l16 8z" fill="#f8fafc" />
        <path d="M25 27l9 10-8 4zM75 27l-9 10 8 4z" fill="#ef4444" />
        <path d="M50 86c-18 0-30-16-30-34 0-12 12-20 30-20s30 8 30 20c0 18-12 34-30 34z" fill="#f8fafc" />
        <path d="M28 47l14 4-8 6zM72 47l-14 4 8 6z" fill="#ef4444" />
        <path d="M33 56l10 2M67 56l-10 2" stroke="#18181b" strokeWidth="3" strokeLinecap="round" />
        <path d="M44 71c4 3 8 3 12 0" stroke="#ef4444" strokeWidth="2.4" fill="none" strokeLinecap="round" />
        <circle cx="50" cy="40" r="2.5" fill="#ef4444" />
      </>
    ),
  },
  {
    id: "art-samurai-lunar",
    name: "Samurái Lunar",
    category: "anime",
    bg: ["#312e81", "#090a1a"],
    draw: () => (
      <>
        <circle cx="50" cy="36" r="26" fill="#fef08a" opacity=".2" />
        <path d="M36 22c4 10 24 10 28 0-4 6-24 6-28 0z" fill="#fde047" />
        <path d="M16 42l34-14 34 14-8 10H24z" fill="#1e293b" />
        <circle cx="50" cy="58" r="21" fill="#fde2c7" />
        <path d="M29 56h42v16c0 6-9 11-21 11s-21-5-21-11z" fill="#0f172a" />
        <path d="M36 50h10M54 50h10" stroke="#0f172a" strokeWidth="3" strokeLinecap="round" />
      </>
    ),
  },
  {
    id: "art-mago-estelar",
    name: "Mago Estelar",
    category: "anime",
    bg: ["#4f46e5", "#0f0728"],
    draw: () => (
      <>
        <path d="M50 10l22 30H28z" fill="#312e81" />
        <ellipse cx="50" cy="41" rx="34" ry="7" fill="#4338ca" />
        <circle cx="50" cy="27" r="3" fill="#fde047" />
        <circle cx="50" cy="60" r="22" fill="#090d16" />
        <circle cx="42" cy="58" r="4" fill="#fde047" />
        <circle cx="58" cy="58" r="4" fill="#fde047" />
        <circle cx="24" cy="26" r="1.5" fill="#fff" />
        <circle cx="78" cy="22" r="1.8" fill="#fde047" />
      </>
    ),
  },
  {
    id: "art-pirata-sombrero",
    name: "Pirata Sombrero",
    category: "anime",
    bg: ["#0ea5e9", "#0c4a6e"],
    draw: () => (
      <>
        <path d="M22 44c2-16 14-24 28-24s26 8 28 24z" fill="#fde047" />
        <rect x="22" y="38" width="56" height="6" fill="#dc2626" />
        <ellipse cx="50" cy="45" rx="38" ry="7" fill="#facc15" />
        <circle cx="50" cy="61" r="22" fill="#fde2c7" />
        <circle cx="41" cy="58" r="3.4" fill="#111827" />
        <circle cx="59" cy="58" r="3.4" fill="#111827" />
        <path d="M38 68c6 7 18 7 24 0z" fill="#fff" stroke="#111827" strokeWidth="1.5" />
      </>
    ),
  },

  // --- Criaturas y Fantasía ---
  {
    id: "art-slime-arcoiris",
    name: "Slime Arcoíris",
    category: "fantasia",
    bg: ["#06b6d4", "#1e1b4b"],
    draw: (id) => (
      <>
        <defs>
          <linearGradient id={`${id}slime`} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor="#f472b6" />
            <stop offset=".5" stopColor="#a78bfa" />
            <stop offset="1" stopColor="#22d3ee" />
          </linearGradient>
        </defs>
        <path
          d="M50 22c-16 0-32 16-32 38 0 15 11 24 32 24s32-9 32-24c0-22-16-38-32-38z"
          fill={`url(#${id}slime)`}
        />
        <ellipse cx="38" cy="40" rx="6" ry="3.5" fill="#fff" opacity=".6" transform="rotate(-25 38 40)" />
        <circle cx="40" cy="56" r="4.5" fill="#0f172a" />
        <circle cx="60" cy="56" r="4.5" fill="#0f172a" />
        <circle cx="41.5" cy="54.2" r="1.5" fill="#fff" />
        <circle cx="61.5" cy="54.2" r="1.5" fill="#fff" />
        <path d="M44 66c3 3.5 9 3.5 12 0" stroke="#0f172a" strokeWidth="2.4" fill="none" strokeLinecap="round" />
      </>
    ),
  },
  {
    id: "art-golem-cristal",
    name: "Golem Cristal",
    category: "fantasia",
    bg: ["#0d9488", "#042f2e"],
    draw: (id) => (
      <>
        <defs>
          <linearGradient id={`${id}crys`} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor="#67e8f9" />
            <stop offset="1" stopColor="#0891b2" />
          </linearGradient>
        </defs>
        <path d="M34 26l8-14 8 14 8-14 8 14z" fill="#a5f3fc" />
        <path d="M22 36l14-12h28l14 12-6 40-22 12-22-12z" fill={`url(#${id}crys)`} />
        <path d="M30 46h40v14H30z" fill="#083344" />
        <circle cx="40" cy="53" r="4" fill="#fde047" />
        <circle cx="60" cy="53" r="4" fill="#fde047" />
        <path d="M38 69h24" stroke="#083344" strokeWidth="3" strokeLinecap="round" />
      </>
    ),
  },
  {
    id: "art-vampiro-chibi",
    name: "Vampiro Chibi",
    category: "fantasia",
    bg: ["#7f1d1d", "#09040a"],
    draw: () => (
      <>
        <path d="M18 64l10-20 44 0 10 20v36H18z" fill="#991b1b" />
        <circle cx="50" cy="52" r="24" fill="#f1f5f9" />
        <path d="M26 46c2-16 12-24 24-24s22 8 24 24l-14-8-10 8-10-8z" fill="#0f172a" />
        <circle cx="41" cy="53" r="3.6" fill="#dc2626" />
        <circle cx="59" cy="53" r="3.6" fill="#dc2626" />
        <path d="M42 66h16" stroke="#0f172a" strokeWidth="2" strokeLinecap="round" />
        <path d="M44 66l2 4 2-4M52 66l2 4 2-4" fill="#fff" />
      </>
    ),
  },

  // --- Cine, Héroes y Sci-Fi ---
  {
    id: "art-agente-noir",
    name: "Agente Noir",
    category: "cine",
    bg: ["#334155", "#020617"],
    draw: () => (
      <>
        <path d="M24 100l10-24h32l10 24z" fill="#0f172a" />
        <path d="M44 76l6 14 6-14z" fill="#f8fafc" />
        <path d="M48 79l2 14 2-14z" fill="#ef4444" />
        <circle cx="50" cy="53" r="22" fill="#e2e8f0" />
        <path d="M26 36l6-16h36l6 16z" fill="#0f172a" />
        <ellipse cx="50" cy="37" rx="34" ry="5" fill="#1e293b" />
        <rect x="33" y="47" width="14" height="9" rx="2" fill="#020617" />
        <rect x="53" y="47" width="14" height="9" rx="2" fill="#020617" />
        <line x1="47" y1="50" x2="53" y2="50" stroke="#020617" strokeWidth="2" />
      </>
    ),
  },
  {
    id: "art-detective-lupa",
    name: "Detective Lupa",
    category: "cine",
    bg: ["#b45309", "#1c1917"],
    draw: () => (
      <>
        <path d="M24 38c2-14 12-22 26-22s24 8 26 22z" fill="#78350f" />
        <ellipse cx="50" cy="39" rx="30" ry="5" fill="#92400e" />
        <circle cx="50" cy="58" r="22" fill="#fde2c7" />
        <circle cx="40" cy="55" r="3.2" fill="#1c1917" />
        <circle cx="62" cy="55" r="8" fill="#bae6fd" stroke="#fbbf24" strokeWidth="3" />
        <circle cx="62" cy="55" r="3.6" fill="#1c1917" />
        <line x1="68" y1="61" x2="78" y2="73" stroke="#92400e" strokeWidth="4" strokeLinecap="round" />
        <path d="M44 69c4 2 8 2 12 0" stroke="#78350f" strokeWidth="2.2" fill="none" strokeLinecap="round" />
      </>
    ),
  },
  {
    id: "art-bruja-cosmica",
    name: "Bruja Cósmica",
    category: "cine",
    bg: ["#7c3aed", "#1e1b4b"],
    draw: () => (
      <>
        <circle cx="20" cy="24" r="1.5" fill="#fde047" />
        <circle cx="80" cy="20" r="1.5" fill="#fde047" />
        <path d="M50 10l18 28H32z" fill="#4c1d95" />
        <ellipse cx="50" cy="39" rx="32" ry="6" fill="#5b21b6" />
        <path d="M32 39h36v-4H32z" fill="#f472b6" />
        <circle cx="50" cy="60" r="22" fill="#fde2c7" />
        <ellipse cx="42" cy="58" rx="3.4" ry="4.5" fill="#4c1d95" />
        <ellipse cx="58" cy="58" rx="3.4" ry="4.5" fill="#4c1d95" />
        <path d="M45 69c3 2.5 7 2.5 10 0" stroke="#be185d" strokeWidth="2.2" fill="none" strokeLinecap="round" />
      </>
    ),
  },
  {
    id: "art-astronauta-dorado",
    name: "Astronauta Dorado",
    category: "cine",
    bg: ["#0f172a", "#020617"],
    draw: (id) => (
      <>
        <defs>
          <linearGradient id={`${id}goldvisor`} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor="#fef08a" />
            <stop offset="1" stopColor="#d97706" />
          </linearGradient>
        </defs>
        <circle cx="20" cy="18" r="1.2" fill="#fde047" />
        <circle cx="84" cy="28" r="1.2" fill="#fde047" />
        <path d="M22 100c3-18 14-26 28-26s25 8 28 26z" fill="#f8fafc" />
        <circle cx="50" cy="48" r="27" fill="#f8fafc" />
        <rect x="28" y="33" width="44" height="30" rx="15" fill={`url(#${id}goldvisor)`} />
        <path d="M35 40c6-4 14-4 20-2" stroke="#fff" strokeWidth="3" fill="none" strokeLinecap="round" opacity=".85" />
        <rect x="44" y="80" width="12" height="6" rx="2" fill="#f59e0b" />
      </>
    ),
  },
  {
    id: "art-dron-k9",
    name: "Dron K9",
    category: "cine",
    bg: ["#38bdf8", "#0f172a"],
    draw: () => (
      <>
        <rect x="18" y="28" width="12" height="24" rx="6" fill="#0284c7" />
        <rect x="70" y="28" width="12" height="24" rx="6" fill="#0284c7" />
        <rect x="24" y="26" width="52" height="50" rx="18" fill="#f1f5f9" />
        <rect x="30" y="36" width="40" height="20" rx="10" fill="#0f172a" />
        <circle cx="41" cy="46" r="4" fill="#38bdf8" />
        <circle cx="59" cy="46" r="4" fill="#38bdf8" />
        <ellipse cx="50" cy="64" rx="5" ry="3.5" fill="#0f172a" />
        <path d="M44 71c3 2.5 9 2.5 12 0" stroke="#0f172a" strokeWidth="2" fill="none" strokeLinecap="round" />
      </>
    ),
  },
];

export const AVATAR_COUNT = ART.length;

export const avatarName = (index: number) =>
  ART[((index % AVATAR_COUNT) + AVATAR_COUNT) % AVATAR_COUNT].name;

export function getAvatarArt(avatarId?: string | null): AvatarArt | undefined {
  if (!avatarId) return undefined;
  return ART.find((a) => a.id === avatarId);
}

export function Avatar({
  index,
  avatarId,
  imageUrl,
  universeId,
  alt,
  className,
  rounded = "rounded-full",
}: {
  index: number;
  avatarId?: string | null;
  imageUrl?: string | null;
  universeId?: string | null;
  alt?: string;
  className?: string;
  rounded?: string;
}) {
  const isExplicitArt = Boolean(avatarId?.startsWith("art-"));
  const isExplicitUni = Boolean(avatarId?.startsWith("uni-"));
  const resolvedUniverse = isExplicitArt
    ? undefined
    : getUniverse(isExplicitUni ? avatarId!.slice(4) : universeId);

  const explicitArt = isExplicitArt ? getAvatarArt(avatarId) : undefined;
  const fallbackIndex = resolvedUniverse ? resolvedUniverse.fallbackAvatarIndex : index;
  const art = explicitArt ?? ART[((fallbackIndex % AVATAR_COUNT) + AVATAR_COUNT) % AVATAR_COUNT];

  const id = `av${useId().replace(/[^a-zA-Z0-9_-]/g, "")}`;
  const [imgFailed, setImgFailed] = useState(false);

  // Precedence: 1. imageUrl, 2. art- SVG, 3. uni- webp, 4. legacy universe?.avatarUrl, 5. ART[index]
  const resolvedSrc = imageUrl || (isExplicitArt ? null : resolvedUniverse?.avatarUrl ?? null);

  useEffect(() => {
    setImgFailed(false);
  }, [resolvedSrc]);

  if (resolvedSrc && !imgFailed) {
    return (
      <span
        className={cx(
          "relative block shrink-0 overflow-hidden bg-surface ring-1 ring-inset ring-white/15",
          rounded,
          className,
        )}
      >
        <img
          src={resolvedSrc}
          alt={alt ?? resolvedUniverse?.characterName ?? resolvedUniverse?.name ?? art.name}
          referrerPolicy="no-referrer"
          decoding="async"
          draggable={false}
          onError={() => setImgFailed(true)}
          className="size-full object-cover object-center"
        />
      </span>
    );
  }

  return (
    <svg
      viewBox="0 0 100 100"
      className={cx("block shrink-0 overflow-hidden", rounded, className)}
      role="img"
      aria-label={alt ?? art.name}
    >
      <defs>
        <linearGradient id={`${id}bg`} x1="0" y1="0" x2="0.4" y2="1">
          <stop offset="0" stopColor={art.bg[0]} />
          <stop offset="1" stopColor={art.bg[1]} />
        </linearGradient>
        <radialGradient id={`${id}light`} cx="0.3" cy="0.12" r="0.85">
          <stop offset="0" stopColor="#fff" stopOpacity=".32" />
          <stop offset=".55" stopColor="#fff" stopOpacity="0" />
        </radialGradient>
        <radialGradient id={`${id}shade`} cx="0.35" cy="0.3" r="0.8">
          <stop offset=".6" stopColor="#000" stopOpacity="0" />
          <stop offset="1" stopColor="#000" stopOpacity=".22" />
        </radialGradient>
      </defs>
      <rect width="100" height="100" fill={`url(#${id}bg)`} />
      {art.draw(id)}
      <rect width="100" height="100" fill={`url(#${id}light)`} />
    </svg>
  );
}
