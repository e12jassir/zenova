import { AnimatePresence, motion } from "motion/react";
import {
  Check,
  ChevronLeft,
  ChevronRight,
  Info,
  Play,
  Plus,
  RotateCcw,
  Star,
  Volume2,
  VolumeX,
} from "lucide-react";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { isNativeApp } from "../lib/api";
import { genreLabel } from "../lib/cinemeta";
import { useDocumentVisible } from "../lib/device";
import { cx, durationLabel, yearLabel } from "../lib/format";
import { useInView, useMeta } from "../lib/hooks";
import { maturity, MATURITY_HINT } from "../lib/maturity";
import { EASE_GLIDE, EASE_SPRING } from "../lib/motion";
import { prefetchHybridStreams } from "../lib/native-stream";
import { actions, useProfileData } from "../lib/store";
import { matchScore, useAffinities } from "../lib/taste";
import { useTvMode } from "../lib/tv-mode";
import { ui, useUi } from "../lib/ui";
import type { MediaItem } from "../lib/types";
import { prefetchWebPlayback } from "../lib/web-probe";
import { GlassButton, IconButton, PrimaryButton } from "./Buttons";
import { GUTTER } from "./Rail";
import { SmartImage, TitleLogo } from "./SmartImage";
import { YouTubeBackdrop } from "./YouTubeBackdrop";

const SLIDE_MS = 9000;
const TRAILER_DELAY_MS = 2200;

/** Default eyebrow: clean unified editorial format without third-party brand clutter. */
export function SourceEyebrow({ item, fallback }: { item: MediaItem; fallback?: ReactNode }) {
  const kind = item.type === "series" ? "Serie" : "Película";
  return <span className="eyebrow text-fg/70">{fallback ?? `Destacado · ${kind}`}</span>;
}

export function Hero({
  items,
  eyebrowFor,
  loading,
}: {
  items: MediaItem[];
  eyebrowFor?: (item: MediaItem, index: number) => ReactNode;
  loading?: boolean;
}) {
  const tvMode = useTvMode();
  const docVisible = useDocumentVisible();
  const data = useProfileData();
  const aff = useAffinities(data);
  const { autoplayPreviews, heroAutoAdvance, previewSound, reduceMotion } = data.settings;
  const overlayOpen = useUi((s) => Boolean(s.details || s.player || s.guideOpen));
  const root = useRef<HTMLElement>(null);
  const onScreen = useInView(root, "-35% 0px", false);

  const [index, setIndex] = useState(0);
  const [dir, setDir] = useState(1);
  const [videoOn, setVideoOn] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [ended, setEnded] = useState(false);
  const [muted, setMuted] = useState(!previewSound);
  const [hovered, setHovered] = useState(false);
  const baseItem = items[index % Math.max(1, items.length)];
  const { details } = useMeta(
    baseItem && (!baseItem.trailers || !baseItem.trailers.length) ? baseItem : null,
  );
  const item = details?.item ? { ...baseItem, ...details.item } : baseItem;
  const trailer = item?.trailers[0];
  const isMobileViewport = typeof window !== "undefined" && window.innerWidth < 768;
  const canPlayVideo =
    !tvMode &&
    !isMobileViewport &&
    docVisible &&
    autoplayPreviews &&
    !overlayOpen &&
    onScreen &&
    Boolean(trailer);

  const go = (next: number) => {
    if (!items.length) return;
    setDir(next > index ? 1 : -1);
    setIndex((next + items.length) % items.length);
  };

  useEffect(() => {
    setVideoOn(false);
    setPlaying(false);
    setEnded(false);
  }, [item?.id]);

  // Pre-resolve playback sources for the active Hero banner title so pressing Reproducir starts in 0ms
  useEffect(() => {
    if (!item || overlayOpen || !docVisible) return;
    const saved = data.progress[item.id];
    const pointer =
      item.type === "series"
        ? { season: saved?.season ?? 1, episode: saved?.episode ?? 1 }
        : undefined;
    const t = window.setTimeout(() => {
      if (isNativeApp()) {
        prefetchHybridStreams(item, pointer);
      } else {
        prefetchWebPlayback(item, pointer);
      }
    }, 450);
    return () => window.clearTimeout(t);
  }, [item?.id, overlayOpen, docVisible]);

  useEffect(() => {
    if (!canPlayVideo || ended) {
      setVideoOn(false);
      setPlaying(false);
      return;
    }
    const t = window.setTimeout(() => setVideoOn(true), TRAILER_DELAY_MS);
    return () => window.clearTimeout(t);
  }, [canPlayVideo, ended, item?.id]);

  const autoAdvancing =
    heroAutoAdvance &&
    docVisible &&
    !reduceMotion &&
    items.length > 1 &&
    !hovered &&
    !playing &&
    !overlayOpen &&
    !(canPlayVideo && !ended);

  useEffect(() => {
    if (!autoAdvancing) return;
    const t = window.setTimeout(() => go(index + 1), SLIDE_MS);
    return () => window.clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [index, autoAdvancing]);

  const frame = tvMode
    ? "relative h-[84vh] min-h-[560px] w-full overflow-hidden bg-ink"
    : "relative h-[68dvh] max-h-[640px] min-h-[460px] w-full overflow-hidden bg-ink md:h-[86vh] md:max-h-[920px] md:min-h-[580px]";

  if (!item) {
    return (
      <section className={frame}>
        <div className="skeleton absolute inset-0 opacity-45" />
        <div className={cx("absolute bottom-12 left-0 space-y-4 md:bottom-[198px]", GUTTER)}>
          <div className="skeleton h-3 w-32 rounded-full" />
          <div className="skeleton h-20 w-[min(340px,72vw)] rounded-2xl md:h-28" />
          <div className="skeleton h-3.5 w-60 rounded-full" />
          <div className="skeleton h-11 w-56 rounded-full" />
        </div>
        {!loading && (
          <div className="absolute inset-0 grid place-items-center text-muted">
            No se pudo cargar el contenido destacado.
          </div>
        )}
      </section>
    );
  }

  const inList = data.list.includes(item.id);
  const progress = data.progress[item.id];
  const resumable = progress && !progress.completed && progress.position > 20;
  const meta = [
    yearLabel(item),
    durationLabel(item),
    ...item.genres.slice(0, 2).map(genreLabel),
  ].filter(Boolean);

  return (
    <section
      ref={root}
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      className={cx("group/hero", frame)}
      aria-roledescription="carrusel"
      aria-label="Destacados"
    >
      <AnimatePresence initial={false} custom={dir}>
        <motion.div
          key={item.id}
          custom={dir}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.38, ease: EASE_SPRING }}
          className="absolute inset-0"
        >
          <div
            className="absolute inset-0 transition-opacity duration-500"
            style={{ opacity: playing ? 0 : 1 }}
          >
            <SmartImage
              src={item.background || item.poster}
              fallbackSrc={item.poster || item.posterFallback}
              slot="hero"
              alt=""
              loading="eager"
              className="animate-kenburns absolute inset-0 size-full object-cover object-top md:object-center"
            />
          </div>
          {videoOn && trailer && (
            <div
              className="absolute inset-0 transition-opacity duration-500"
              style={{ opacity: playing ? 1 : 0 }}
            >
              <YouTubeBackdrop
                videoId={trailer}
                muted={muted}
                onPlaying={() => setPlaying(true)}
                onEnded={() => {
                  setPlaying(false);
                  setEnded(true);
                  setVideoOn(false);
                }}
                onError={() => {
                  setEnded(true);
                  setVideoOn(false);
                }}
              />
            </div>
          )}
        </motion.div>
      </AnimatePresence>

      {/* Cinematic scrims — soft left read zone, deep bottom merge into canvas */}
      <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_80%_90%_at_0%_100%,var(--color-ink)_0%,color-mix(in_oklab,var(--color-ink)_55%,transparent)_45%,transparent_75%)]" />
      <div className="pointer-events-none absolute inset-0 bg-gradient-to-r from-ink/70 via-ink/20 to-transparent" />
      <div className="pointer-events-none absolute inset-x-0 top-0 h-36 bg-gradient-to-b from-ink/70 to-transparent" />
      <div className="pointer-events-none absolute inset-x-0 bottom-0 h-[55%] bg-gradient-to-t from-ink via-ink/60 to-transparent" />

      <div
        className={cx(
          "absolute inset-x-0",
          tvMode ? "bottom-[168px]" : "bottom-11 md:bottom-[168px]",
          GUTTER,
        )}
      >
        <div key={item.id} className="page-enter max-w-[min(580px,92vw)]">
          <div className="mb-3 flex flex-wrap items-center gap-2.5">
            {eyebrowFor ? eyebrowFor(item, index) : <SourceEyebrow item={item} />}
            {item.imdbRating > 0 && (
              <span className="numeric inline-flex items-center gap-1 text-[12px] font-semibold text-fg/80">
                <Star className="size-3 fill-current" />
                {item.imdbRating.toFixed(1)}
              </span>
            )}
          </div>

          <div
            style={{
              transformOrigin: "left bottom",
              transform: playing ? "translate3d(0, 14px, 0) scale(0.84)" : "translate3d(0, 0, 0) scale(1)",
            }}
            className="mb-4 flex h-[72px] w-[min(360px,80vw)] items-end transition-transform duration-700 ease-[var(--ease-glide)] sm:h-[96px] md:h-[120px] md:w-[min(460px,76vw)]"
          >
            <TitleLogo
              item={item}
              className="max-h-full max-w-full"
              textClassName="text-[1.95rem] sm:text-[2.75rem] lg:text-[3.4rem]"
            />
          </div>

          <p className="numeric mb-3 flex flex-wrap items-center gap-x-2 text-[13px] font-medium text-fg/70 sm:text-[14px]">
            <span className="font-semibold text-match">{matchScore(item, aff)}% para ti</span>
            {meta.map((m) => (
              <span key={m} className="flex items-center gap-2">
                <span className="text-fg/25">·</span>
                {m}
              </span>
            ))}
            <span className="text-fg/25">·</span>
            <span
              title={MATURITY_HINT}
              className="rounded-[5px] px-1.5 py-px text-[11px] font-semibold text-fg/75 shadow-[inset_0_0_0_1px_rgb(255_255_255/0.28)]"
            >
              {maturity(item)}
            </span>
          </p>

          <p
            style={{
              opacity: playing ? 0 : 1,
              transform: playing ? "translate3d(0, 6px, 0)" : "translate3d(0, 0, 0)",
            }}
            className="mb-6 line-clamp-2 max-w-[48ch] text-[13px] leading-[1.55] text-fg/70 transition-[opacity,transform] duration-500 ease-[var(--ease-glide)] sm:text-[15px]"
          >
            {item.synopsis}
          </p>

          <div data-tv-row="hero" className="flex flex-wrap items-center gap-3">
            <PrimaryButton
              onClick={() => {
                if (item.type === "series" && !resumable) {
                  ui.openDetails(item);
                } else {
                  ui.play(
                    item,
                    progress?.season !== undefined && progress?.episode !== undefined
                      ? { season: progress.season, episode: progress.episode }
                      : undefined,
                  );
                }
              }}
            >
              <Play className="size-4 fill-ink" />
              {resumable ? "Reanudar" : "Reproducir"}
            </PrimaryButton>
            <GlassButton onClick={() => ui.openDetails(item)}>
              <Info className="size-4" />
              Detalles
            </GlassButton>
            <IconButton
              size="lg"
              active={inList}
              label={inList ? "Quitar de Mi lista" : "Agregar a Mi lista"}
              onClick={() =>
                ui.toast(
                  actions.toggleList(item) ? "Agregado a Mi lista" : "Eliminado de Mi lista",
                  "success",
                )
              }
            >
              {inList ? <Check className="size-5" /> : <Plus className="size-5" />}
            </IconButton>
            {tvMode && items.length > 1 && (
              <>
                <IconButton
                  size="lg"
                  label="Título destacado anterior"
                  onClick={() => go(index - 1)}
                >
                  <ChevronLeft className="size-5" />
                </IconButton>
                <IconButton
                  size="lg"
                  label="Siguiente título destacado"
                  onClick={() => go(index + 1)}
                >
                  <ChevronRight className="size-5" />
                </IconButton>
              </>
            )}
          </div>
        </div>
      </div>

      {/* Mobile segmented slide indicators (< md) */}
      {!tvMode && items.length > 1 && (
        <div
          className={cx(
            "absolute inset-x-0 bottom-2 z-20 flex items-center gap-1 md:hidden",
            GUTTER,
          )}
        >
          {items.map((it, i) => {
            const active = i === index;
            return (
              <button
                key={it.id}
                type="button"
                onClick={() => go(i)}
                aria-label={`Ver destacado ${i + 1}: ${it.title}`}
                aria-current={active ? "true" : undefined}
                className="flex h-6 w-6 items-center"
              >
                <span className="relative block h-[3px] w-full overflow-hidden rounded-full bg-white/20">
                  {active && (
                    <motion.span
                      key={`${it.id}-${autoAdvancing}`}
                      className="absolute inset-0 origin-left rounded-full bg-fg"
                      initial={{ scaleX: autoAdvancing ? 0 : 1 }}
                      animate={{ scaleX: 1 }}
                      transition={{ duration: autoAdvancing ? SLIDE_MS / 1000 : 0, ease: "linear" }}
                    />
                  )}
                </span>
              </button>
            );
          })}
        </div>
      )}

      {/* Right edge: audio control (Desktop) */}
      <div className="absolute right-8 bottom-[176px] hidden items-center gap-3 md:flex lg:right-12">
        <AnimatePresence>
          {(playing || ended) && trailer && (
            <motion.div
              initial={{ opacity: 0, x: 10 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: 10 }}
              transition={{ duration: 0.22, ease: EASE_GLIDE }}
            >
              {playing ? (
                <IconButton
                  size="lg"
                  label={muted ? "Activar sonido" : "Silenciar"}
                  onClick={() => setMuted((m) => !m)}
                >
                  {muted ? <VolumeX className="size-5" /> : <Volume2 className="size-5" />}
                </IconButton>
              ) : (
                <IconButton size="lg" label="Ver tráiler de nuevo" onClick={() => setEnded(false)}>
                  <RotateCcw className="size-5" />
                </IconButton>
              )}
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      {/* Desktop & TV "Up Next" dock — uniform 16:9 stills with a segmented timeline underneath */}
      {items.length > 1 && (
        <div
          data-tv-row="hero-dock"
          className={cx(
            "no-scrollbar absolute inset-x-0 bottom-6 z-20 items-start gap-3 overflow-x-auto pt-2 pb-1",
            tvMode ? "flex" : "hidden md:flex",
            GUTTER,
          )}
        >
          {items.map((it, i) => {
            const active = i === index;
            return (
              <button
                key={it.id}
                type="button"
                onClick={() => (active ? ui.openDetails(it) : go(i))}
                onMouseEnter={() => go(i)}
                onFocus={() => go(i)}
                aria-label={`${it.title}${active ? " (seleccionado)" : ""}`}
                aria-current={active ? "true" : undefined}
                className="group/tile flex w-[132px] shrink-0 flex-col gap-2.5 text-left outline-offset-4 lg:w-[148px]"
              >
                <span
                  className={cx(
                    "card-frame relative block aspect-video w-full overflow-hidden rounded-[10px] bg-surface transition-[opacity,transform] duration-500 ease-[var(--ease-glide)] group-active/tile:scale-[0.97]",
                    active ? "opacity-100" : "opacity-45 group-hover/tile:opacity-80",
                  )}
                >
                  <SmartImage
                    src={it.background || it.poster}
                    slot="card-landscape"
                    fallbackSrc={it.poster || it.posterFallback}
                    alt=""
                    className="size-full object-cover object-center"
                  />
                  <span className="absolute inset-0 bg-gradient-to-t from-black/75 via-black/5 to-transparent" />
                  <span className="absolute inset-x-2.5 bottom-2 truncate text-[11px] font-medium tracking-[-0.005em] text-white/90">
                    {it.title}
                  </span>
                  {active && (
                    <span className="pointer-events-none absolute inset-0 rounded-[10px] shadow-[inset_0_0_0_1.5px_rgb(255_255_255/0.85)]" />
                  )}
                </span>
                <span className="relative block h-[2px] w-full overflow-hidden rounded-full bg-white/15">
                  {active && (
                    <motion.span
                      key={`${it.id}-${autoAdvancing}`}
                      className="absolute inset-0 origin-left rounded-full bg-fg"
                      initial={{ scaleX: autoAdvancing ? 0 : 1 }}
                      animate={{ scaleX: 1 }}
                      transition={{ duration: autoAdvancing ? SLIDE_MS / 1000 : 0, ease: "linear" }}
                    />
                  )}
                </span>
              </button>
            );
          })}
        </div>
      )}
    </section>
  );
}
