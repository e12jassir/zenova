import { Play, X } from "lucide-react";
import { useId, useRef } from "react";
import { cx } from "../lib/format";
import { canHover } from "../lib/hooks";
import { hover } from "../lib/hover";
import { ui } from "../lib/ui";
import type { MediaItem } from "../lib/types";
import { SmartImage, TitleLogo } from "./SmartImage";

export const CARD_W = {
  landscape:
    "w-[72vw] max-w-[340px] sm:w-[44vw] md:w-[31vw] lg:w-[24vw] xl:w-[20vw] 2xl:w-[17vw]",
  poster:
    "w-[40vw] max-w-[220px] sm:w-[27vw] md:w-[20vw] lg:w-[15vw] xl:w-[12.5vw] 2xl:w-[11vw]",
};

function useCardHandlers(item: MediaItem, variant: "landscape" | "poster") {
  const ref = useRef<HTMLDivElement>(null);
  return {
    ref,
    onMouseEnter: () => canHover() && ref.current && hover.intent(item, ref.current, variant),
    onMouseLeave: () => hover.cancel(),
    onClick: () => {
      hover.close();
      ui.openDetails(item);
    },
  };
}

function SourceMark({ item: _item }: { item: MediaItem }) {
  return null;
}

export function LandscapeCard({
  item,
  progress,
  className,
  showSource,
}: {
  item: MediaItem;
  progress?: number;
  className?: string;
  showSource?: boolean;
}) {
  const { ref, ...handlers } = useCardHandlers(item, "landscape");
  return (
    <div
      ref={ref}
      data-card="landscape"
      className={cx("lift relative shrink-0 snap-start rounded-xl", className)}
    >
      <button
        type="button"
        {...handlers}
        className="group/card card-frame relative block aspect-video w-full overflow-hidden rounded-xl bg-surface text-left"
        aria-label={item.title}
      >
        <SmartImage
          src={item.background}
          slot="card-landscape"
          alt=""
          className="absolute inset-0 size-full object-cover"
          fallback={
            <SmartImage
              src={item.poster}
              slot="card-poster"
              alt=""
              className="absolute inset-0 size-full object-cover"
            />
          }
        />
        <div className="absolute inset-x-0 bottom-0 h-2/3 bg-gradient-to-t from-black/80 via-black/15 to-transparent" />
        <div className="absolute inset-x-0 bottom-0 flex h-[44%] items-end p-3.5 sm:p-4">
          <TitleLogo
            item={item}
            className="max-h-full max-w-[72%]"
            textClassName="text-lg sm:text-xl"
          />
        </div>
        {showSource && <SourceMark item={item} />}
        {progress !== undefined && (
          <ProgressBar value={progress} className="absolute inset-x-3.5 bottom-2.5" />
        )}
      </button>
    </div>
  );
}

export function PosterCard({
  item,
  className,
  showSource,
}: {
  item: MediaItem;
  className?: string;
  showSource?: boolean;
}) {
  const { ref, ...handlers } = useCardHandlers(item, "poster");
  return (
    <div
      ref={ref}
      data-card="poster"
      className={cx("lift relative shrink-0 snap-start rounded-xl", className)}
    >
      <button
        type="button"
        {...handlers}
        className="card-frame relative block aspect-[2/3] w-full overflow-hidden rounded-xl bg-surface text-left"
        aria-label={item.title}
      >
        <SmartImage
          src={item.poster}
          slot="card-poster"
          fallbackSrc={item.posterFallback}
          alt=""
          className="absolute inset-0 size-full object-cover"
          fallback={
            <div className="absolute inset-0 flex flex-col justify-between bg-gradient-to-br from-surface-hi via-surface to-ink p-4">
              <span className="text-[10px] font-semibold tracking-wider text-dim uppercase">
                {item.type === "movie" ? "Película" : "Serie"}
                {item.year ? ` · ${item.year}` : ""}
              </span>
              <span className="line-clamp-3 font-title text-lg leading-tight text-fg/90">
                {item.title}
              </span>
            </div>
          }
        />
        {showSource && <SourceMark item={item} />}
      </button>
    </div>
  );
}

/** Netflix-style ranked tile: an outlined SVG numeral tucked behind the poster. */
export function Top10Card({
  item,
  rank,
}: {
  item: MediaItem;
  rank: number;
  index?: number;
}) {
  const { ref, ...handlers } = useCardHandlers(item, "poster");
  const uid = useId().replace(/[^a-zA-Z0-9_-]/g, "");
  const wide = rank >= 10;
  return (
    <div className="group/top relative flex shrink-0 snap-start items-end">
      <svg
        viewBox={wide ? "0 0 250 220" : "0 0 150 220"}
        className={cx(
          "relative z-0 h-[150px] w-auto shrink-0 sm:h-[190px] lg:h-[220px]",
          wide ? "-mr-7" : "-mr-5 sm:-mr-6",
        )}
        aria-hidden
      >
        <defs>
          <linearGradient id={`${uid}s`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="var(--color-fg)" stopOpacity=".34" />
            <stop offset="1" stopColor="var(--color-fg)" stopOpacity=".02" />
          </linearGradient>
          <linearGradient id={`${uid}f`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="var(--color-fg)" stopOpacity=".95" />
            <stop offset="1" stopColor="var(--color-fg)" stopOpacity=".18" />
          </linearGradient>
        </defs>
        <text
          x={wide ? 250 : 150}
          y="212"
          textAnchor="end"
          fontFamily="Inter, sans-serif"
          fontWeight="800"
          fontSize="250"
          letterSpacing={wide ? -30 : -6}
          fill={`url(#${uid}s)`}
        >
          {rank}
        </text>
        <text
          x={wide ? 250 : 150}
          y="212"
          textAnchor="end"
          fontFamily="Inter, sans-serif"
          fontWeight="800"
          fontSize="250"
          letterSpacing={wide ? -30 : -6}
          fill={`url(#${uid}f)`}
          className="opacity-0 transition-opacity duration-500 ease-[var(--ease-glide)] group-hover/top:opacity-100 group-focus-within/top:opacity-100"
        >
          {rank}
        </text>
      </svg>
      <div ref={ref} className="lift relative z-10 rounded-xl">
        <button
          type="button"
          {...handlers}
          data-card="top10"
          className="card-frame relative block aspect-[2/3] w-[28vw] overflow-hidden rounded-xl bg-surface sm:w-[19vw] md:w-[14vw] lg:w-[10.5vw] xl:w-[9.2vw] 2xl:w-[8vw]"
          aria-label={`${rank}. ${item.title}`}
        >
          <SmartImage
            src={item.poster}
            slot="card-poster"
            alt=""
            className="absolute inset-0 size-full object-cover"
          />
        </button>
      </div>
    </div>
  );
}

export function ContinueCard({
  item,
  progress,
  label,
  onResume,
  onRemove,
  onDetails,
}: {
  item: MediaItem;
  progress: number;
  label: string;
  onResume: () => void;
  onRemove: () => void;
  onDetails?: () => void;
}) {
  return (
    <div
      data-card="landscape"
      className={cx(
        "group/cont relative shrink-0 snap-start",
        CARD_W.landscape,
      )}
    >
      <div className="lift relative rounded-xl">
        <button
          type="button"
          onClick={onDetails ?? onResume}
          className="card-frame relative block aspect-video w-full overflow-hidden rounded-xl bg-surface text-left transition-shadow duration-200 "
          aria-label={`${item.title} · ${label}`}
        >
          <SmartImage
            src={item.background}
            slot="card-landscape"
            alt=""
            className="absolute inset-0 size-full object-cover"
          />
          <div className="absolute inset-x-0 bottom-0 h-1/2 bg-gradient-to-t from-black/80 via-black/20 to-transparent" />
          <span className="absolute top-1/2 left-1/2 flex size-11 -translate-x-1/2 -translate-y-1/2 items-center justify-center material rounded-full opacity-0 transition-[opacity,transform] duration-150 ease-[cubic-bezier(0.23,1,0.32,1)] group-hover/cont:opacity-100">
            <Play className="ml-0.5 size-4 fill-fg text-fg" />
          </span>
          <ProgressBar value={progress} className="absolute inset-x-3 bottom-2.5 h-[3px]" />
        </button>
        <button
          type="button"
          tabIndex={-1}
          onClick={(e) => {
            e.stopPropagation();
            onRemove();
          }}
          aria-label="Quitar de Continuar viendo"
          title="Quitar de Continuar viendo"
          className="absolute top-2 right-2 z-10 hidden size-7 items-center justify-center material rounded-full text-fg/90 opacity-0 transition-opacity duration-200 group-hover/cont:opacity-100 hover:bg-white/[0.16] md:flex"
        >
          <X className="size-3.5" />
        </button>
      </div>
      <div className="mt-2.5 px-0.5 text-left">
        <div className="truncate text-[14px] font-medium tracking-[-0.01em] text-fg">
          {item.title}
        </div>
        <div className="numeric mt-0.5 truncate text-[12px] text-fg/55">
          {label}
        </div>
      </div>
    </div>
  );
}

export function ProgressBar({ value, className }: { value: number; className?: string }) {
  const v = Math.max(0.03, Math.min(1, value / 100));
  return (
    <div className={cx("h-[3px] overflow-hidden rounded-full bg-white/20", className)}>
      <div
        className="h-full w-full origin-left rounded-full bg-accent"
        style={{ transform: `scaleX(${v})` }}
      />
    </div>
  );
}

export function CardSkeleton({ variant }: { variant: "landscape" | "poster" }) {
  return (
    <div
      className={cx(
        "skeleton shrink-0 rounded-xl",
        variant === "landscape"
          ? `aspect-video ${CARD_W.landscape}`
          : `aspect-[2/3] ${CARD_W.poster}`,
      )}
    />
  );
}
