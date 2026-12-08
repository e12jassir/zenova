import { useEffect, useState } from "react";
import { isNativeApp } from "../lib/api";

let hasPlayedBootSplash = false;

interface BootSplashProps {
  reduceMotion?: boolean;
}

/**
 * 100% GPU-composited (transform + opacity only) Google Stadia-inspired boot splash.
 * On native Android, MainActivity renders a 120Hz RenderThread native intro directly
 * over the WebView so this component returns null to avoid any double splash or jank.
 */
export function BootSplash({ reduceMotion = false }: BootSplashProps) {
  const native = isNativeApp();
  const [phase, setPhase] = useState<"show" | "exit" | "done">(() =>
    native || hasPlayedBootSplash ? "done" : "show",
  );

  useEffect(() => {
    if (phase === "done") return;
    hasPlayedBootSplash = true;

    const prefersReduced =
      reduceMotion ||
      (typeof window !== "undefined" &&
        window.matchMedia?.("(prefers-reduced-motion: reduce)").matches);

    const exitAt = prefersReduced ? 220 : 880;
    const doneAt = prefersReduced ? 380 : 1140;

    const t1 = window.setTimeout(() => setPhase("exit"), exitAt);
    const t2 = window.setTimeout(() => setPhase("done"), doneAt);

    const skip = () => setPhase("done");
    window.addEventListener("keydown", skip, { once: true });

    return () => {
      window.clearTimeout(t1);
      window.clearTimeout(t2);
      window.removeEventListener("keydown", skip);
    };
  }, [reduceMotion]);

  if (phase === "done") return null;

  return (
    <div
      role="presentation"
      onClick={() => setPhase("done")}
      className={`fixed inset-0 z-[200] flex cursor-pointer items-center justify-center overflow-hidden bg-[#070606] select-none transition-[opacity,transform] duration-[260ms] ease-[cubic-bezier(0.23,1,0.32,1)] will-change-[opacity,transform] ${
        phase === "exit" ? "pointer-events-none scale-[1.03] opacity-0" : "scale-100 opacity-100"
      }`}
    >
      {/* Pure radial-gradient luminous wave (zero CSS blur filter = 120fps on mobile GPU) */}
      <div
        className="boot-wave pointer-events-none absolute size-[min(92vw,540px)] rounded-full will-change-[transform,opacity]"
        style={{
          background:
            "radial-gradient(circle at 50% 48%, rgba(240,166,64,0.42) 0%, rgba(225,29,72,0.26) 34%, rgba(225,29,72,0.06) 56%, rgba(7,6,6,0) 72%)",
        }}
      />

      {/* Crisp expanding shockwave ring */}
      <div
        className="boot-ring pointer-events-none absolute size-[176px] rounded-full border border-[#f0a640]/45 will-change-[transform,opacity]"
      />

      <div className="relative flex flex-col items-center gap-5">
        {/* Zenova Z emblem — exact match with Android 12+ native splash icon */}
        <div className="boot-badge relative overflow-hidden rounded-[24px] will-change-[transform,opacity]">
          <svg
            viewBox="0 0 96 96"
            fill="none"
            className="size-24 sm:size-28"
            aria-hidden
          >
            <defs>
              <linearGradient id="bootBg" x1="8" y1="8" x2="88" y2="88" gradientUnits="userSpaceOnUse">
                <stop offset="0" stopColor="#231614" />
                <stop offset="1" stopColor="#0c0908" />
              </linearGradient>
              <linearGradient id="bootRim" x1="0" y1="0" x2="96" y2="96" gradientUnits="userSpaceOnUse">
                <stop offset="0" stopColor="#ffe0ad" stopOpacity="0.45" />
                <stop offset="0.5" stopColor="#e11d48" stopOpacity="0.35" />
                <stop offset="1" stopColor="#f0a640" stopOpacity="0.12" />
              </linearGradient>
              <linearGradient id="bootBeam" x1="72" y1="24" x2="24" y2="72" gradientUnits="userSpaceOnUse">
                <stop offset="0" stopColor="#fff1d6" />
                <stop offset="0.45" stopColor="#f0a640" />
                <stop offset="1" stopColor="#e11d48" />
              </linearGradient>
            </defs>
            <rect
              x="2"
              y="2"
              width="92"
              height="92"
              rx="24"
              fill="url(#bootBg)"
              stroke="url(#bootRim)"
              strokeWidth="2"
            />
            <path d="M25.5 25.5H63.6L56.4 35.1H25.5V25.5Z" fill="#f5ede2" fillOpacity="0.96" />
            <path d="M39.6 60.9H70.5V70.5H32.4L39.6 60.9Z" fill="#f5ede2" fillOpacity="0.96" />
            <path d="M57.9 25.5H70.5L38.1 70.5H25.5L57.9 25.5Z" fill="url(#bootBeam)" />
          </svg>

          {/* GPU-only specular light sweep */}
          <div className="boot-sheen pointer-events-none absolute inset-0 will-change-transform">
            <div className="h-full w-1/2 -skew-x-12 bg-gradient-to-r from-transparent via-white/35 to-transparent" />
          </div>
        </div>

        {/* Wordmark reveal using transform + opacity only (no letter-spacing reflow) */}
        <div className="boot-wordmark pl-[0.28em] font-[var(--font-title)] text-2xl font-normal tracking-[0.28em] uppercase text-[#f5ede2] will-change-[transform,opacity] sm:text-3xl">
          ZENOVA
        </div>
      </div>
    </div>
  );
}
