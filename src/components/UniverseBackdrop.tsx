import { useEffect, useState } from "react";
import { cx } from "../lib/format";
import { useTvMode } from "../lib/tv-mode";
import type { UniverseMotif } from "../lib/universes";

function MotifVector({ motif }: { motif: UniverseMotif }) {
  switch (motif) {
    case "web":
      return (
        <svg
          aria-hidden="true"
          viewBox="0 0 800 600"
          className="absolute top-0 right-0 h-[78vh] w-auto opacity-[0.12] text-accent"
        >
          <g fill="none" stroke="currentColor" strokeWidth="1.2">
            <line x1="800" y1="0" x2="220" y2="120" />
            <line x1="800" y1="0" x2="310" y2="300" />
            <line x1="800" y1="0" x2="450" y2="460" />
            <line x1="800" y1="0" x2="640" y2="560" />
            <path d="M680 0 Q690 95 800 115" />
            <path d="M560 0 Q585 170 800 220" />
            <path d="M420 0 Q470 250 800 340" />
            <path d="M270 0 Q355 340 800 470" stroke="var(--color-focus)" opacity="0.7" />
          </g>
        </svg>
      );
    case "hyrule":
      return (
        <svg
          aria-hidden="true"
          viewBox="0 0 600 480"
          className="absolute top-4 right-6 h-[64vh] w-auto opacity-[0.11] text-accent"
        >
          <g fill="none" stroke="currentColor" strokeWidth="1.5">
            <polygon points="360,55 420,160 300,160" />
            <polygon points="300,160 360,265 240,265" />
            <polygon points="420,160 480,265 360,265" />
            <circle cx="360" cy="185" r="155" stroke="var(--color-focus)" strokeDasharray="6 10" opacity="0.7" />
            <circle cx="360" cy="185" r="210" opacity="0.35" />
          </g>
        </svg>
      );
    case "heist":
      return (
        <svg
          aria-hidden="true"
          viewBox="0 0 800 500"
          className="absolute top-0 right-0 h-[72vh] w-auto opacity-[0.11] text-accent"
        >
          <g fill="none" stroke="currentColor" strokeWidth="2">
            <line x1="480" y1="-40" x2="760" y2="520" />
            <line x1="540" y1="-40" x2="820" y2="520" stroke="var(--color-focus)" opacity="0.7" />
            <circle cx="640" cy="160" r="120" strokeWidth="1.2" />
            <circle cx="640" cy="160" r="82" strokeDasharray="10 8" strokeWidth="1.2" />
          </g>
        </svg>
      );
    case "cyber":
      return (
        <svg
          aria-hidden="true"
          viewBox="0 0 800 500"
          className="absolute top-0 right-0 h-[72vh] w-auto opacity-[0.11] text-accent"
        >
          <g fill="none" stroke="currentColor" strokeWidth="1.3">
            <path d="M320 40 H640 L720 120 V380" />
            <path d="M400 95 H610 L670 155 V340" stroke="var(--color-focus)" />
            <path d="M460 150 H580 L620 190 V290" opacity="0.6" />
            <circle cx="320" cy="40" r="4" fill="currentColor" />
            <circle cx="400" cy="95" r="4" fill="var(--color-focus)" />
          </g>
        </svg>
      );
    case "dunes":
      return (
        <svg
          aria-hidden="true"
          viewBox="0 0 1200 400"
          className="absolute inset-x-0 bottom-0 h-[44vh] w-full opacity-[0.11] text-accent"
          preserveAspectRatio="none"
        >
          <g fill="none" stroke="currentColor" strokeWidth="1.6">
            <path d="M0 300 Q340 160 720 265 T1200 220" />
            <path d="M0 340 Q420 220 820 305 T1200 275" stroke="var(--color-focus)" opacity="0.7" />
            <circle cx="960" cy="110" r="44" opacity="0.5" />
          </g>
        </svg>
      );
    case "lab":
      return (
        <svg
          aria-hidden="true"
          viewBox="0 0 600 460"
          className="absolute top-6 right-8 h-[60vh] w-auto opacity-[0.10] text-accent"
        >
          <g fill="none" stroke="currentColor" strokeWidth="1.4">
            <polygon points="340,70 400,105 400,175 340,210 280,175 280,105" />
            <polygon points="460,140 520,175 520,245 460,280 400,245 400,175" stroke="var(--color-focus)" />
            <polygon points="340,210 400,245 400,315 340,350 280,315 280,245" />
          </g>
        </svg>
      );
    case "hextech":
      return (
        <svg
          aria-hidden="true"
          viewBox="0 0 600 500"
          className="absolute top-0 right-4 h-[68vh] w-auto opacity-[0.11] text-accent"
        >
          <g fill="none" stroke="currentColor" strokeWidth="1.3">
            <circle cx="410" cy="170" r="140" />
            <circle cx="410" cy="170" r="102" stroke="var(--color-focus)" strokeDasharray="8 6" />
            <circle cx="410" cy="170" r="56" />
            <line x1="230" y1="170" x2="590" y2="170" opacity="0.45" />
            <line x1="410" y1="10" x2="410" y2="350" opacity="0.45" />
          </g>
        </svg>
      );
    case "grid":
      return (
        <svg
          aria-hidden="true"
          viewBox="0 0 800 500"
          className="absolute top-0 right-0 h-[66vh] w-auto opacity-[0.09] text-accent"
        >
          <g fill="none" stroke="currentColor" strokeWidth="1">
            <path d="M240 60 H760 M240 120 H760 M240 180 H760 M240 240 H760 M240 300 H760" />
            <path d="M320 20 V360 M440 20 V360 M560 20 V360 M680 20 V360" />
          </g>
        </svg>
      );
    case "starfield":
    case "stars":
      return (
        <svg
          aria-hidden="true"
          viewBox="0 0 800 500"
          className="absolute top-0 right-0 h-[70vh] w-auto opacity-[0.12] text-accent"
        >
          <g fill="none" stroke="currentColor" strokeWidth="1.2">
            <ellipse cx="560" cy="140" rx="220" ry="72" transform="rotate(-18 560 140)" />
            <circle cx="420" cy="95" r="2.2" fill="currentColor" />
            <circle cx="660" cy="70" r="2.5" fill="var(--color-focus)" />
            <circle cx="590" cy="240" r="1.8" fill="currentColor" />
            <circle cx="715" cy="190" r="2" fill="var(--color-focus)" />
            <circle cx="490" cy="210" r="1.5" fill="currentColor" />
          </g>
        </svg>
      );
    case "noir":
      return (
        <svg
          aria-hidden="true"
          viewBox="0 0 800 500"
          className="absolute top-0 right-0 h-[72vh] w-auto opacity-[0.11] text-accent"
        >
          <g fill="none" stroke="currentColor" strokeWidth="1.5">
            <polygon points="620,-20 790,-20 510,500 280,500" fill="currentColor" fillOpacity="0.06" stroke="none" />
            <line x1="620" y1="0" x2="280" y2="500" opacity="0.5" />
            <line x1="790" y1="0" x2="510" y2="500" stroke="var(--color-focus)" opacity="0.45" />
          </g>
        </svg>
      );
    case "runes":
    case "grace":
    case "abyss":
    case "spores":
    case "wind":
    case "vault":
      return (
        <svg
          aria-hidden="true"
          viewBox="0 0 600 500"
          className="absolute top-2 right-6 h-[64vh] w-auto opacity-[0.11] text-accent"
        >
          <g fill="none" stroke="currentColor" strokeWidth="1.4">
            <circle cx="420" cy="175" r="135" opacity="0.65" />
            <circle cx="375" cy="205" r="98" stroke="var(--color-focus)" opacity="0.65" />
            <path d="M270 175 H550 M420 30 V330" opacity="0.35" />
          </g>
        </svg>
      );
    default:
      return null;
  }
}

export function UniverseBackdrop({
  bannerUrl,
  motif = "default",
  intensity = "ambient",
}: {
  bannerUrl?: string;
  motif?: UniverseMotif;
  intensity?: "ambient" | "gate";
}) {
  const tvMode = useTvMode();
  const [imgFailed, setImgFailed] = useState(false);

  useEffect(() => {
    setImgFailed(false);
  }, [bannerUrl]);

  if (!bannerUrl && motif === "default") return null;

  const imgOpacityClass =
    intensity === "gate"
      ? tvMode
        ? "opacity-[0.22]"
        : "opacity-[0.34]"
      : tvMode
        ? "opacity-[0.14]"
        : "opacity-[0.20]";

  return (
    <div className="pointer-events-none fixed inset-0 z-0 overflow-hidden select-none">
      {bannerUrl && !imgFailed && (
        <img
          src={bannerUrl}
          alt=""
          referrerPolicy="no-referrer"
          decoding="async"
          loading="eager"
          onError={() => setImgFailed(true)}
          className={cx(
            "absolute inset-x-0 top-0 h-[70vh] w-full object-cover object-top transition-opacity duration-500",
            imgOpacityClass,
          )}
          style={{
            WebkitMaskImage:
              "linear-gradient(to bottom, rgba(0,0,0,0.95) 0%, rgba(0,0,0,0.45) 48%, transparent 100%)",
            maskImage:
              "linear-gradient(to bottom, rgba(0,0,0,0.95) 0%, rgba(0,0,0,0.45) 48%, transparent 100%)",
          }}
        />
      )}
      <MotifVector motif={motif} />
    </div>
  );
}
