import { AnimatePresence, motion } from "motion/react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import type { CatalogQuery } from "../lib/cinemeta";
import { useDedupe } from "../lib/dedupe";
import { cx } from "../lib/format";
import { useInView } from "../lib/hooks";
import { useSource, type RailSource } from "../lib/sources";
import { useTvMode } from "../lib/tv-mode";
import type { MediaItem } from "../lib/types";
import { CARD_W, CardSkeleton, LandscapeCard, PosterCard, Top10Card } from "./Cards";

export const GUTTER = "px-5 sm:px-8 lg:px-12 xl:px-14";
const SCROLL_PAD = "scroll-px-5 sm:scroll-px-8 lg:scroll-px-12 xl:scroll-px-14";

export function RailHeader({
  title,
  eyebrow,
  onSeeAll,
  aside,
}: {
  title: ReactNode;
  eyebrow?: ReactNode;
  onSeeAll?: () => void;
  aside?: ReactNode;
}) {
  return (
    <div
      className={cx(
        "relative z-[1] flex flex-wrap items-end justify-between gap-x-6 gap-y-3",
        GUTTER,
      )}
    >
      <div className="min-w-0">
        {eyebrow && <div className="eyebrow mb-1.5 text-fg/45">{eyebrow}</div>}
        <h2 className="flex items-center text-[1.2rem] font-semibold tracking-[-0.022em] text-fg sm:text-[1.35rem] lg:text-[1.5rem]">
          {onSeeAll ? (
            <button
              type="button"
              onClick={onSeeAll}
              className="group/title flex min-w-0 items-center gap-1.5 text-left transition-colors hover:text-fg/80"
            >
              <span className="truncate">{title}</span>
              <ChevronRight className="size-4 shrink-0 text-dim transition-[transform,color] duration-150 ease-[cubic-bezier(0.23,1,0.32,1)] group-hover/title:translate-x-0.5 group-hover/title:text-fg" />
            </button>
          ) : (
            <span className="truncate">{title}</span>
          )}
        </h2>
      </div>
      {aside}
    </div>
  );
}

export function Rail({
  title,
  eyebrow,
  onSeeAll,
  children,
  className,
  aside,
}: {
  title: ReactNode;
  eyebrow?: ReactNode;
  onSeeAll?: () => void;
  children: ReactNode;
  className?: string;
  aside?: ReactNode;
}) {
  const scroller = useRef<HTMLDivElement>(null);
  const rafRef = useRef<number | null>(null);
  const [edges, setEdges] = useState({ start: true, end: false });
  const [pages, setPages] = useState({ count: 1, index: 0 });

  const measureNow = useCallback(() => {
    const el = scroller.current;
    if (!el) return;
    const max = el.scrollWidth - el.clientWidth;
    const start = el.scrollLeft < 8;
    const end = el.scrollLeft > max - 8;
    setEdges((prev) => (prev.start === start && prev.end === end ? prev : { start, end }));
    const count = Math.max(1, Math.ceil(el.scrollWidth / Math.max(1, el.clientWidth)));
    const index = Math.min(count - 1, Math.round((el.scrollLeft / Math.max(1, max)) * (count - 1)));
    setPages((prev) => (prev.count === count && prev.index === index ? prev : { count, index }));
  }, []);

  const scheduleMeasure = useCallback(() => {
    if (rafRef.current !== null) return;
    rafRef.current = window.requestAnimationFrame(() => {
      rafRef.current = null;
      measureNow();
    });
  }, [measureNow]);

  useEffect(() => {
    measureNow();
    const el = scroller.current;
    if (!el) return;
    const ro = new ResizeObserver(scheduleMeasure);
    ro.observe(el);
    return () => {
      ro.disconnect();
      if (rafRef.current !== null) {
        window.cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
    };
  }, [measureNow, scheduleMeasure, children]);

  const page = (dir: 1 | -1) => {
    const el = scroller.current;
    if (el) el.scrollBy({ left: dir * el.clientWidth * 0.86, behavior: "smooth" });
  };

  return (
    <section className={cx("group/rail relative", className)}>
      <RailHeader
        title={title}
        eyebrow={eyebrow}
        onSeeAll={onSeeAll}
        aside={
          aside ??
          (pages.count > 1 && (
            <div
              className="hidden items-center gap-1 opacity-0 transition-opacity duration-500 group-hover/rail:opacity-100 md:flex"
              aria-hidden
            >
              {Array.from({ length: pages.count }, (_, i) => (
                <span key={i} className="h-[3px] w-5 overflow-hidden rounded-full bg-white/20">
                  <span
                    className="block h-full w-full origin-left rounded-full bg-fg transition-transform duration-500 ease-[var(--ease-spring)]"
                    style={{ transform: `scaleX(${i === pages.index ? 1 : 0})` }}
                  />
                </span>
              ))}
            </div>
          ))
        }
      />
      <div className="relative">
        <div
          ref={scroller}
          onScroll={scheduleMeasure}
          data-tv-row="rail"
          className={cx(
            "rail-track no-scrollbar flex snap-x snap-mandatory gap-3 overflow-x-auto scroll-smooth sm:gap-4",
            GUTTER,
            SCROLL_PAD,
          )}
        >
          {children}
        </div>
        <AnimatePresence>
          {!edges.start && <Arrow dir={-1} onClick={() => page(-1)} key="l" />}
          {!edges.end && <Arrow dir={1} onClick={() => page(1)} key="r" />}
        </AnimatePresence>
      </div>
    </section>
  );
}

function Arrow({ dir, onClick }: { dir: 1 | -1; onClick: () => void }) {
  return (
    <motion.button
      type="button"
      tabIndex={-1}
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.16 }}
      onClick={onClick}
      aria-label={dir === 1 ? "Siguiente" : "Anterior"}
      className={cx(
        "absolute top-[0.75rem] bottom-[1.25rem] z-10 hidden w-14 items-center justify-center text-fg opacity-0 transition-opacity duration-200 group-hover/rail:!opacity-100 md:flex",
        dir === 1
          ? "right-0 bg-gradient-to-l from-ink via-ink/75 to-transparent"
          : "left-0 bg-gradient-to-r from-ink via-ink/75 to-transparent",
      )}
    >
      <span className="flex size-10 items-center justify-center material rounded-full transition-transform duration-150 ease-[cubic-bezier(0.23,1,0.32,1)] hover:scale-105 active:scale-95">
        {dir === 1 ? <ChevronRight className="size-5" /> : <ChevronLeft className="size-5" />}
      </span>
    </motion.button>
  );
}

export function ItemsRail({
  title,
  eyebrow,
  items,
  loading,
  variant = "landscape",
  ranked,
  onSeeAll,
  showSource,
}: {
  title: ReactNode;
  eyebrow?: ReactNode;
  items: MediaItem[];
  loading?: boolean;
  variant?: "landscape" | "poster";
  ranked?: boolean;
  onSeeAll?: () => void;
  showSource?: boolean;
}) {
  if (!loading && items.length === 0) return null;
  return (
    <Rail title={title} eyebrow={eyebrow} onSeeAll={onSeeAll}>
      {loading && items.length === 0
        ? Array.from({ length: 8 }, (_, i) => (
            <CardSkeleton key={i} variant={ranked ? "poster" : variant} />
          ))
        : items.map((item, i) =>
            ranked ? (
              <Top10Card key={item.id} item={item} rank={i + 1} index={i} />
            ) : variant === "poster" ? (
              <PosterCard
                key={item.id}
                item={item}
                className={CARD_W.poster}
                showSource={showSource}
              />
            ) : (
              <LandscapeCard
                key={item.id}
                item={item}
                className={CARD_W.landscape}
                showSource={showSource}
              />
            ),
          )}
    </Rail>
  );
}

/**
 * Lazily-loaded rail. With `order` inside a DedupeScope it never repeats titles
 * already shown by earlier rails, and hides itself when too few remain.
 */
export function SourceRail({
  source,
  order,
  limit = 20,
  minItems = 6,
  exclude,
  ...rest
}: Omit<Parameters<typeof ItemsRail>[0], "items" | "loading"> & {
  source: RailSource;
  order?: number;
  limit?: number;
  minItems?: number;
  exclude?: (item: MediaItem) => boolean;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const tvMode = useTvMode();
  const effectiveLimit = tvMode ? Math.min(limit, 12) : limit;
  const visible = useInView(ref, tvMode ? "1100px 0px" : "700px", !tvMode);
  const { items, loading, error } = useSource(source, visible);
  const pool = exclude ? items.filter((i) => !exclude(i)) : items;
  const shown = useDedupe(
    rest.ranked ? undefined : order,
    pool,
    rest.ranked ? 10 : effectiveLimit,
    minItems,
  );
  const tooFew = !loading && shown.length < (rest.ranked ? 1 : minItems);
  return (
    <div ref={ref} className="min-h-[1px]">
      {!error && !tooFew && (tvMode ? visible : visible || shown.length > 0) && (
        <ItemsRail {...rest} items={shown} loading={loading || !visible} />
      )}
      {!visible && <div className="h-56" />}
    </div>
  );
}

/** Back-compat helper for Cinemeta catalog queries. */
export function CatalogRail({
  query,
  ...rest
}: Omit<Parameters<typeof SourceRail>[0], "source"> & { query: CatalogQuery }) {
  return <SourceRail source={{ kind: "catalog", query }} {...rest} />;
}
