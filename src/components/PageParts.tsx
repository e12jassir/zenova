import { useEffect, useRef, type ReactNode } from "react";
import { genreLabel } from "../lib/cinemeta";
import { cx } from "../lib/format";
import { useCatalog, useInView } from "../lib/hooks";
import { navigate } from "../lib/router";
import type { MediaItem, MediaType } from "../lib/types";
import { LandscapeCard, PosterCard } from "./Cards";
import { GUTTER } from "./Rail";
import { SmartImage } from "./SmartImage";

export function PageHeader({
  eyebrow,
  title,
  subtitle,
  children,
  className,
}: {
  eyebrow?: ReactNode;
  title: ReactNode;
  subtitle?: ReactNode;
  children?: ReactNode;
  className?: string;
}) {
  return (
    <header className={cx("pt-24 pb-8 md:pt-28", GUTTER, className)}>
      {eyebrow && (
        <div className="eyebrow mb-3 text-fg/45">
          {eyebrow}
        </div>
      )}
      <h1 className="display text-[2.3rem] leading-[1.02] text-fg sm:text-[3.1rem] lg:text-[3.8rem]">
        {title}
      </h1>
      {subtitle && (
        <p className="mt-3.5 max-w-[58ch] text-[15px] leading-relaxed text-muted sm:text-[16.5px]">
          {subtitle}
        </p>
      )}
      {children && <div className="mt-6">{children}</div>}
    </header>
  );
}

export function MediaGrid({
  items,
  loading,
  done = true,
  onMore,
  variant = "landscape",
  empty,
  renderExtra,
}: {
  items: MediaItem[];
  loading?: boolean;
  done?: boolean;
  onMore?: () => void;
  variant?: "landscape" | "poster";
  empty?: ReactNode;
  renderExtra?: (item: MediaItem) => ReactNode;
}) {
  const sentinel = useRef<HTMLDivElement>(null);
  const near = useInView(sentinel, "800px", false);
  useEffect(() => {
    if (near && !loading && !done) onMore?.();
  }, [near, loading, done, onMore]);

  if (!loading && items.length === 0) return <div className={GUTTER}>{empty}</div>;
  return (
    <div className={GUTTER}>
      <div
        className={cx(
          "grid gap-x-3 gap-y-6 sm:gap-x-4",
          variant === "landscape"
            ? "grid-cols-1 min-[480px]:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 2xl:grid-cols-5"
            : "grid-cols-2 min-[520px]:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 2xl:grid-cols-7",
        )}
      >
        {items.map((item) => (
          <div key={item.id} className="relative">
            {variant === "landscape" ? (
              <LandscapeCard item={item} className="w-full" />
            ) : (
              <PosterCard item={item} className="w-full" />
            )}
            {renderExtra?.(item)}
          </div>
        ))}
        {loading &&
          Array.from({ length: variant === "landscape" ? 8 : 12 }, (_, i) => (
            <div
              key={`s${i}`}
              className={cx(
                "skeleton rounded-xl",
                variant === "landscape" ? "aspect-video" : "aspect-[2/3]",
              )}
            />
          ))}
      </div>
      <div ref={sentinel} className="h-10" />
    </div>
  );
}

export const HUBS: Array<{ genre: string; from: string; to: string; type: MediaType }> = [
  { genre: "Action", from: "#f97316", to: "#7c2d12", type: "movie" },
  { genre: "Animation", from: "#38bdf8", to: "#1e3a8a", type: "movie" },
  { genre: "Sci-Fi", from: "#a78bfa", to: "#312e81", type: "series" },
  { genre: "Crime", from: "#f43f5e", to: "#4c0519", type: "series" },
  { genre: "Documentary", from: "#34d399", to: "#064e3b", type: "movie" },
  { genre: "Horror", from: "#dc2626", to: "#1c0505", type: "movie" },
  { genre: "Comedy", from: "#facc15", to: "#854d0e", type: "movie" },
  { genre: "Drama", from: "#fb923c", to: "#431407", type: "series" },
  { genre: "Romance", from: "#f472b6", to: "#500724", type: "movie" },
  { genre: "Fantasy", from: "#2dd4bf", to: "#134e4a", type: "series" },
  { genre: "Thriller", from: "#94a3b8", to: "#0f172a", type: "movie" },
  { genre: "Adventure", from: "#84cc16", to: "#1a2e05", type: "movie" },
  { genre: "Family", from: "#fde047", to: "#a16207", type: "movie" },
  { genre: "Mystery", from: "#818cf8", to: "#1e1b4b", type: "series" },
  { genre: "History", from: "#d6a36b", to: "#3b2412", type: "movie" },
  { genre: "War", from: "#a3a37a", to: "#1f2410", type: "movie" },
  { genre: "Biography", from: "#e9d5ff", to: "#4c1d95", type: "movie" },
  { genre: "Sport", from: "#4ade80", to: "#14532d", type: "movie" },
  { genre: "Western", from: "#f59e0b", to: "#451a03", type: "movie" },
];

export function HubTile({
  hub,
  className,
}: {
  hub: (typeof HUBS)[number];
  className?: string;
  index?: number;
}) {
  const ref = useRef<HTMLButtonElement>(null);
  const visible = useInView(ref, "400px");
  const { items } = useCatalog({ type: hub.type, genre: hub.genre }, visible);
  const cover = items.find((i) => i.background);
  return (
    <button
      ref={ref}
      type="button"
      onClick={() => navigate({ name: "genre", genre: hub.genre })}
      className={cx(
        "group/hub lift card-frame relative block w-full shrink-0 snap-start overflow-hidden rounded-xl bg-surface text-left",
        className,
      )}
    >
      <div className="relative aspect-[16/9] w-full overflow-hidden">
        {cover && (
          <SmartImage
            src={cover.background}
            alt=""
            className="absolute inset-0 size-full object-cover transition-transform duration-700 ease-[var(--ease-glide)] group-hover/hub:scale-[1.04]"
          />
        )}
        <div
          className="pointer-events-none absolute inset-0 opacity-40 transition-opacity duration-150 ease-[cubic-bezier(0.23,1,0.32,1)] group-hover/hub:opacity-100 group-focus-visible/hub:opacity-100"
          style={{
            background: `radial-gradient(ellipse 92% 82% at 14% 100%, ${hub.from}44 0%, ${hub.to}52 54%, transparent 100%)`,
          }}
        />
        <div
          className="pointer-events-none absolute inset-0 opacity-0 transition-opacity duration-150 ease-[cubic-bezier(0.23,1,0.32,1)] group-hover/hub:opacity-100 group-focus-visible/hub:opacity-100"
          style={{
            background: `radial-gradient(circle at 86% 14%, ${hub.from}2b, transparent 62%)`,
          }}
        />
        <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/85 via-black/25 to-black/5" />
        <span
          className="absolute bottom-3.5 left-4 h-[3px] w-6 origin-left rounded-full transition-transform duration-150 ease-[cubic-bezier(0.23,1,0.32,1)] group-hover/hub:scale-x-[2] group-focus-visible/hub:scale-x-[2]"
          style={{ background: hub.from }}
        />
        <span className="absolute bottom-6 left-4 right-4 truncate text-[1.28rem] font-semibold tracking-[-0.024em] text-white drop-shadow-[0_2px_10px_rgba(0,0,0,0.65)] sm:text-[1.45rem]">
          {genreLabel(hub.genre)}
        </span>
      </div>
    </button>
  );
}

export function EmptyState({
  icon,
  title,
  message,
  action,
}: {
  icon: ReactNode;
  title: string;
  message: string;
  action?: ReactNode;
}) {
  return (
    <div className="mx-auto flex max-w-md flex-col items-center py-20 text-center">
      <div className="material mb-6 flex size-16 items-center justify-center rounded-[20px] text-fg/70">
        {icon}
      </div>
      <h3 className="mb-2 text-2xl font-semibold tracking-[-0.024em] text-fg">{title}</h3>
      <p className="mb-7 max-w-[38ch] text-sm leading-relaxed text-muted sm:text-[15px]">
        {message}
      </p>
      {action}
    </div>
  );
}

export function Segmented<T extends string>({
  value,
  options,
  onChange,
}: {
  value: T;
  options: Array<{ id: T; label: ReactNode }>;
  onChange: (v: T) => void;
  id: string;
}) {
  return (
    <div className="material no-scrollbar inline-flex max-w-full gap-0.5 overflow-x-auto rounded-full p-1">
      {options.map((o) => (
        <button
          key={o.id}
          type="button"
          onClick={() => onChange(o.id)}
          className={cx(
            "h-9 shrink-0 rounded-full px-4 text-[13.5px] font-medium tracking-[-0.01em] whitespace-nowrap transition-[color,background-color,transform] duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] active:scale-[0.97]",
            value === o.id
              ? "bg-fg text-ink"
              : "text-fg/60 hover:text-fg",
          )}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}
