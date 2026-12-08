import { LayoutGrid, Rows3 } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { currentYear, genreLabel, type CatalogId, type CatalogQuery } from "../lib/cinemeta";
import { DedupeScope, useDedupe } from "../lib/dedupe";
import { cx } from "../lib/format";
import { useInView, usePagedCatalog } from "../lib/hooks";
import { navigate } from "../lib/router";
import { sortItems, useSource, type SortMode } from "../lib/sources";
import { useActiveProfile } from "../lib/store";
import { useTvMode } from "../lib/tv-mode";
import type { MediaType } from "../lib/types";
import { Hero } from "../components/Hero";
import { ContinueRail } from "../components/HomeRails";
import { ExploreSubnav } from "../components/ExploreSubnav";
import { MediaGrid } from "../components/PageParts";
import { GUTTER, ItemsRail, SourceRail } from "../components/Rail";
import { Top10Module } from "../components/Top10";

const GENRE_CHIPS: Array<{ id: string | null; label: string }> = [
  { id: null, label: "Todos" },
  { id: "Action", label: "Acción" },
  { id: "Sci-Fi", label: "Ciencia ficción" },
  { id: "Drama", label: "Drama" },
  { id: "Thriller", label: "Suspenso" },
  { id: "Comedy", label: "Comedia" },
  { id: "Horror", label: "Terror" },
  { id: "Animation", label: "Animación" },
];
const KIDS_CHIPS = GENRE_CHIPS.filter(
  (g) => g.id === null || ["Animation", "Comedy"].includes(g.id),
);
const SORTS: Array<{ id: SortMode; label: string }> = [
  { id: "trending", label: "Tendencias" },
  { id: "rating", label: "Mejor calificadas" },
  { id: "recent", label: "Más recientes" },
];
const CATALOG_FOR: Record<SortMode, CatalogId> = {
  trending: "top",
  rating: "imdbRating",
  recent: "year",
};
const EXTRA_GENRES = ["Crime", "Mystery", "Fantasy", "Romance", "Documentary", "Adventure"];

type View = "rails" | "grid";

function catalogQuery(
  type: MediaType,
  sort: SortMode,
  genre: string | null,
  kids: boolean,
): CatalogQuery {
  const g = genre ?? (kids ? "Animation" : undefined);
  if (sort === "recent") {
    return genre === null && !kids
      ? { type, catalog: "year", genre: String(currentYear()) }
      : { type, catalog: "top", genre: g };
  }
  return { type, catalog: CATALOG_FOR[sort], genre: g };
}

function RecentGenreRail({
  title,
  query,
  variant,
}: {
  title: string;
  query: CatalogQuery;
  variant: "landscape" | "poster";
}) {
  const ref = useRef<HTMLDivElement>(null);
  const tvMode = useTvMode();
  const effectiveLimit = tvMode ? 12 : 30;
  const visible = useInView(ref, tvMode ? "1100px 0px" : "700px", !tvMode);
  const { items, loading, error } = useSource({ kind: "catalog", query }, visible);
  const sorted = useMemo(() => sortItems(items, "recent"), [items]);
  const shown = useDedupe(1, sorted, effectiveLimit, 1);
  const tooFew = !loading && shown.length < 1;
  return (
    <div ref={ref} className="min-h-[1px]">
      {!error && !tooFew && (tvMode ? visible : visible || shown.length > 0) && (
        <ItemsRail title={title} items={shown} loading={loading || !visible} variant={variant} />
      )}
      {!visible && <div className="h-56" />}
    </div>
  );
}

export function Browse({ type }: { type: MediaType }) {
  const kids = useActiveProfile()?.kids ?? false;
  const [genre, setGenre] = useState<string | null>(null);
  const [sort, setSort] = useState<SortMode>("trending");
  const [view, setView] = useState<View>("rails");
  const label = type === "movie" ? "Películas" : "Series";

  useEffect(() => {
    setGenre(null);
    setSort("trending");
    setView("rails");
  }, [type]);

  const main = catalogQuery(type, sort, genre, kids);
  const recentWithGenre = sort === "recent" && (genre !== null || kids);
  const heroSource = useSource({
    kind: "catalog",
    query: catalogQuery(type, sort === "recent" ? "trending" : sort, genre, kids),
  });
  const heroItems = heroSource.items.filter((i) => i.background && i.synopsis).slice(0, 6);
  const paged = usePagedCatalog(view === "grid" ? main : null);
  const gridItems = useMemo(
    () => (recentWithGenre ? sortItems(paged.items, "recent") : paged.items),
    [paged.items, recentWithGenre],
  );
  const chips = kids ? KIDS_CHIPS : GENRE_CHIPS;
  const sortLabel = SORTS.find((s) => s.id === sort)!.label;

  return (
    <div className="pb-28">
      {view === "rails" ? (
        <div className="relative">
          <ExploreSubnav floating />
          <Hero
            items={heroItems}
            loading={heroSource.loading}
            eyebrowFor={() => (
              <span className="eyebrow text-fg/80">
                {label}
                {genre ? ` · ${genreLabel(genre)}` : ""} · {sortLabel}
              </span>
            )}
          />
        </div>
      ) : (
        <div className="md:pt-20">
          <ExploreSubnav />
        </div>
      )}

      {/* Clean Console Filter Bar (sits cleanly below Hero in rails view, or at top in grid view) */}
      <div className="sticky top-[calc(3.35rem+var(--safe-top))] z-30 border-b border-white/[0.06] bg-ink/88 backdrop-blur-xl md:top-[68px]">
        <div className={cx("flex flex-wrap items-center gap-x-5 gap-y-2.5 py-3", GUTTER)}>
          <h1 className="display hidden text-2xl md:block">{label}</h1>
          <div className="no-scrollbar flex items-center gap-1 overflow-x-auto max-md:-mx-5 max-md:w-[calc(100%+2.5rem)] max-md:px-5 md:max-w-full">
            {chips.map((c) => {
              const active = genre === c.id;
              return (
                <button
                  key={c.label}
                  type="button"
                  onClick={() => setGenre(c.id)}
                  aria-pressed={active}
                  className={cx(
                    "h-8 shrink-0 whitespace-nowrap rounded-full px-3.5 text-[13px] font-medium transition-colors duration-150",
                    active ? "bg-fg text-ink shadow-sm" : "text-fg/70 hover:text-fg",
                  )}
                >
                  {c.label}
                </button>
              );
            })}
          </div>
          <div className="flex items-center gap-2 max-md:no-scrollbar max-md:-mx-5 max-md:w-[calc(100%+2.5rem)] max-md:overflow-x-auto max-md:px-5 lg:ml-auto">
            <div className="flex shrink-0 items-center gap-0.5 rounded-full bg-white/[0.06] p-1">
              {SORTS.map((s) => (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => setSort(s.id)}
                  aria-pressed={sort === s.id}
                  className={cx(
                    "h-7 shrink-0 whitespace-nowrap rounded-full px-2.5 text-[13px] font-medium transition-colors duration-150",
                    sort === s.id ? "bg-fg text-ink shadow-sm" : "text-muted hover:text-fg",
                  )}
                >
                  {s.label}
                </button>
              ))}
            </div>
            <div
              className="flex shrink-0 items-center gap-0.5 rounded-full bg-white/[0.06] p-1"
              role="group"
              aria-label="Vista"
            >
              {(
                [
                  ["rails", Rows3, "Carruseles"],
                  ["grid", LayoutGrid, "Cuadrícula"],
                ] as const
              ).map(([id, Icon, name]) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => setView(id)}
                  aria-pressed={view === id}
                  aria-label={name}
                  title={name}
                  className={cx(
                    "flex size-7 items-center justify-center rounded-full transition-colors duration-150",
                    view === id ? "bg-fg text-ink shadow-sm" : "text-muted hover:text-fg",
                  )}
                >
                  <Icon className="size-3.5" />
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>

      {view === "rails" ? (
        <div key="rails">
          <DedupeScope key={`${type}-${genre}-${sort}`}>
            <div className="relative z-10 mt-6 space-y-8 sm:space-y-11">
              {!genre && sort === "trending" && (
                <ContinueRail title={`Continuar viendo ${label.toLowerCase()}`} type={type} />
              )}
              {!genre && sort === "trending" && <Top10Module kids={kids} key={type} />}
              {recentWithGenre ? (
                <RecentGenreRail
                  title={`${genre ? genreLabel(genre) : `Todas las ${label.toLowerCase()}`} · ${sortLabel.toLowerCase()}`}
                  query={main}
                  variant={type === "series" ? "poster" : "landscape"}
                />
              ) : (
                <SourceRail
                  order={1}
                  title={`${genre ? genreLabel(genre) : `Todas las ${label.toLowerCase()}`} · ${sortLabel.toLowerCase()}`}
                  source={{ kind: "catalog", query: main }}
                  variant={type === "series" ? "poster" : "landscape"}
                  limit={30}
                  minItems={1}
                />
              )}
              {!genre &&
                !kids &&
                EXTRA_GENRES.map((g, i) => (
                  <SourceRail
                    key={g}
                    order={10 + i}
                    title={genreLabel(g)}
                    source={{
                      kind: "catalog",
                      query: {
                        type,
                        catalog: sort === "rating" ? "imdbRating" : "top",
                        genre: g,
                      },
                    }}
                    variant={i % 2 ? "landscape" : "poster"}
                    onSeeAll={() => navigate({ name: "genre", genre: g })}
                  />
                ))}
            </div>
          </DedupeScope>
        </div>
      ) : (
        <div key="grid" className="pt-6">
          <p className={cx("numeric mb-5 text-xs font-medium text-muted sm:text-sm", GUTTER)}>
            {genre ? genreLabel(genre) : "Todos los géneros"} · {sortLabel}
            {!paged.loading && ` · ${gridItems.length} títulos`}
          </p>
          <MediaGrid
            items={gridItems}
            loading={paged.loading}
            done={paged.done}
            onMore={paged.loadMore}
            variant={type === "series" ? "poster" : "landscape"}
            empty={
              <p className="py-20 text-center text-muted">
                No encontramos títulos con estos filtros.
              </p>
            }
          />
        </div>
      )}
    </div>
  );
}
