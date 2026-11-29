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
import { genreLabel } from "../lib/cinemeta";
import { useDocumentVisible } from "../lib/device";
import { cx, durationLabel, yearLabel } from "../lib/format";
import { useInView, useMeta } from "../lib/hooks";
import { maturity, MATURITY_HINT } from "../lib/maturity";
import { EASE_GLIDE, EASE_SPRING } from "../lib/motion";
import { actions, useProfileData } from "../lib/store";
import { matchScore, useAffinities } from "../lib/taste";
import { useTvMode } from "../lib/tv-mode";
import { ui, useUi } from "../lib/ui";
import type { MediaItem } from "../lib/types";
import { GlassButton, IconButton, PrimaryButton } from "./Buttons";
import { GUTTER } from "./Rail";
import { SmartImage, TitleLogo } from "./SmartImage";
import { PlatformWordmark } from "./Wordmarks";
import { YouTubeBackdrop } from "./YouTubeBackdrop";

const SLIDE_MS = 9000;
const TRAILER_DELAY_MS = 2200;
const rise = {
  hidden: { opacity: 0, y: 18 },
  show: { opacity: 1, y: 0, transition: { duration: 0.75, ease: EASE_GLIDE } },
};

/** Default eyebrow: platform wordmark + format, in tracked small caps. */
export function SourceEyebrow({ item, fallback }: { item: MediaItem; fallback?: ReactNode }) {
  const kind = item.type === "series" ? "Serie" : "Película";
  if (!item.source) return <span className="eyebrow text-fg/80">{fallback ?? kind}</span>;
  return (
    <span className="flex items-center gap-3">
      <span className="h-[16px] text-fg sm:h-[18px]">
        <PlatformWordmark id={item.source} mono />
      </span>
      <span className="eyebrow text-fg/70">{kind}</span>
    </span>
  );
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
          transition={{ duration: 0.9, ease: EASE_SPRING }}
          className="absolute inset-0"
        >
          <div
            className="absolute inset-0 transition-opacity duration-1000"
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
              className="absolute inset-0 transition-opacity duration-1000"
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

      {/* Clean console scrims */}
      <div className="pointer-events-none absolute inset-0 bg-gradient-to-r from-ink/85 via-ink/30 to-transparent" />
      <div className="pointer-events-none absolute inset-x-0 top-0 h-28 bg-gradient-to-b from-ink/65 to-transparent" />
      <div className="pointer-events-none absolute inset-x-0 bottom-0 h-[62%] bg-gradient-to-t from-ink via-ink/70 to-transparent" />

      <div
        className={cx(
          "absolute inset-x-0",
          tvMode ? "bottom-[190px]" : "bottom-11 md:bottom-[194px]",
          GUTTER,
        )}
      >
        <AnimatePresence mode="wait">
          <motion.div
            key={item.id}
            initial="hidden"
            animate="show"
            exit={{ opacity: 0, y: -6, transition: { duration: 0.2 } }}
            variants={{
              hidden: {},
              show: { transition: { staggerChildren: 0.06, delayChildren: 0.08 } },
            }}
            className="max-w-[min(560px,92vw)]"
          >
            <motion.div variants={rise} className="mb-2 flex flex-wrap items-center gap-2.5">
              {eyebrowFor ? eyebrowFor(item, index) : <SourceEyebrow item={item} />}
              {item.imdbRating > 0 && (
                <span className="numeric inline-flex items-center gap-1 text-xs font-bold text-accent">
                  <Star className="size-3.5 fill-accent" />
                  {item.imdbRating.toFixed(1)}
                </span>
              )}
            </motion.div>

            <motion.div variants={rise}>
              <motion.div
                animate={{ scale: playing ? 0.84 : 1, y: playing ? 14 : 0 }}
                transition={{ duration: 1, ease: EASE_SPRING }}
                style={{ transformOrigin: "left bottom" }}
                className="mb-2.5 h-[68px] w-[min(340px,78vw)] sm:h-[96px] md:mb-3 md:h-[116px] md:w-[min(420px,76vw)]"
              >
                <TitleLogo
                  item={item}
                  className="size-full"
                  textClassName="text-[2.1rem] sm:text-[3.2rem] lg:text-[4.1rem]"
                />
              </motion.div>
            </motion.div>

            <motion.p
              variants={rise}
              className="numeric mb-2.5 flex flex-wrap items-center gap-x-2 text-xs font-semibold text-white/80 sm:text-[13px]"
            >
              <span className="font-bold text-match">{matchScore(item, aff)}% para ti</span>
              {meta.map((m) => (
                <span key={m} className="flex items-center gap-2">
                  <span className="text-white/35">·</span>
                  {m}
                </span>
              ))}
              <span className="text-white/35">·</span>
              <span title={MATURITY_HINT} className="text-white/70">
                {maturity(item)}
              </span>
            </motion.p>

            <motion.div variants={rise}>
              <motion.p
                animate={{ opacity: playing ? 0 : 1, y: playing ? 8 : 0 }}
                transition={{ duration: 0.7, ease: EASE_SPRING }}
                className="mb-4 line-clamp-2 max-w-[50ch] text-xs leading-relaxed text-white/72 sm:text-sm"
              >
                {item.synopsis}
              </motion.p>
            </motion.div>

            <motion.div variants={rise} data-tv-row="hero" className="flex flex-wrap items-center gap-2.5">
              <PrimaryButton onClick={() => ui.play(item)}>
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
            </motion.div>
          </motion.div>
        </AnimatePresence>
      </div>

      {/* Mobile minimal slide indicators (< md) */}
      {!tvMode && items.length > 1 && (
        <div
          className={cx(
            "absolute inset-x-0 bottom-3.5 z-20 flex items-center gap-1.5 md:hidden",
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
                className={cx(
                  "h-1.5 rounded-full transition-all duration-300",
                  active ? "w-6 bg-accent" : "w-1.5 bg-white/30",
                )}
              />
            );
          })}
        </div>
      )}

      {/* Right edge: audio control (Desktop) */}
      <div className=" absolute right-8 bottom-[202px] hidden items-center gap-3 md:flex lg:right-12">
        <AnimatePresence>
          {(playing || ended) && trailer && (
            <motion.div
              initial={{ opacity: 0, x: 12 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: 12 }}
              transition={{ duration: 0.4, ease: EASE_GLIDE }}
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

      {/* Desktop & TV Console Square Media Tile Dock (PS5 + Xbox Series X|S Signature) */}
      {items.length > 1 && (
        <div
          data-tv-row="hero-dock"
          className={cx(
            "no-scrollbar absolute inset-x-0 bottom-5 z-20 items-end gap-3 overflow-x-auto pt-3 pb-1",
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
                onClick={() => (active ? ui.play(it) : go(i))}
                onMouseEnter={() => go(i)}
                onFocus={() => go(i)}
                aria-label={`${it.title}${active ? " (seleccionado)" : ""}`}
                aria-current={active ? "true" : undefined}
                className={cx(
                  "group/tile relative aspect-square shrink-0 overflow-hidden rounded-2xl border text-left transition-all duration-300 ease-[var(--ease-spring)]",
                  active
                    ? "w-[132px] border-2 border-focus shadow-[0_14px_34px_-10px_rgba(0,0,0,0.9)] lg:w-[146px]"
                    : "w-[96px] border-white/12 opacity-70 hover:border-white/40 hover:opacity-100 lg:w-[104px]",
                )}
              >
                <SmartImage
                  src={it.poster || it.background}
                  slot="card-poster"
                  fallbackSrc={it.posterFallback}
                  alt=""
                  className="size-full object-cover object-top"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-black/90 via-black/15 to-transparent" />
                {active && (
                  <motion.span
                    key={`${it.id}-${autoAdvancing}`}
                    className="absolute inset-x-0 top-0 h-[2.5px] origin-left bg-accent"
                    initial={{ scaleX: autoAdvancing ? 0 : 1 }}
                    animate={{ scaleX: 1 }}
                    transition={{ duration: autoAdvancing ? SLIDE_MS / 1000 : 0, ease: "linear" }}
                  />
                )}
                <span
                  className={cx(
                    "absolute inset-x-2.5 bottom-2 truncate font-semibold tracking-tight text-white",
                    active ? "text-xs" : "text-[10.5px]",
                  )}
                >
                  {it.title}
                </span>
              </button>
            );
          })}
        </div>
      )}
    </section>
  );
}
