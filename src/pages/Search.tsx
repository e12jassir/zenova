import { Clock, Search as SearchIcon, TrendingUp, X } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { searchAll } from "../lib/cinemeta";
import { cx } from "../lib/format";
import { useCatalog, useDebounced, useKidsFilter } from "../lib/hooks";
import { navigate } from "../lib/router";
import { actions, useActiveProfile, useProfileData } from "../lib/store";
import { isTvMode } from "../lib/tv-mode";
import { ui } from "../lib/ui";
import type { MediaItem } from "../lib/types";
import { HUBS, HubTile, MediaGrid, Segmented } from "../components/PageParts";
import { GUTTER } from "../components/Rail";
import { SmartImage } from "../components/SmartImage";

type Filter = "all" | "movie" | "series" | "anime";

export function Search({ initial }: { initial?: string }) {
  const [query, setQuery] = useState(initial ?? "");
  const [filter, setFilter] = useState<Filter>("all");
  const debounced = useDebounced(query.trim(), 220);
  const [results, setResults] = useState<{ q: string; items: MediaItem[] }>({ q: "", items: [] });
  const [loading, setLoading] = useState(false);
  const kidsFilter = useKidsFilter();
  const profile = useActiveProfile();
  const data = useProfileData();
  const input = useRef<HTMLInputElement>(null);
  const popular = useCatalog(
    profile?.kids ? { type: "movie", genre: "Animation" } : { type: "movie" },
  );

  useEffect(() => {
    if (!isTvMode()) {
      input.current?.focus();
    }
  }, []);

  useEffect(() => {
    navigate({ name: "search", q: debounced || undefined }, { replace: true });
    if (debounced.length < 2) {
      setResults({ q: "", items: [] });
      return;
    }
    let alive = true;
    setLoading(true);

    searchAll(debounced)
      .catch(() => [] as MediaItem[])
      .then((cinemetaItems) => {
        if (!alive) return;
        setResults({ q: debounced, items: cinemetaItems });
        setLoading(false);
        if (cinemetaItems.length) actions.addRecentSearch(debounced);
      });

    return () => {
      alive = false;
    };
  }, [debounced]);

  const visible = useMemo(
    () =>
      kidsFilter(results.items).filter((i) => {
        if (filter === "all") return true;
        if (filter === "anime") {
          return Boolean(
            i.genres?.some(
              (g) => g.toLowerCase() === "animation" || g.toLowerCase().includes("anime"),
            ),
          );
        }
        if (filter === "movie") return i.type === "movie";
        if (filter === "series") return i.type === "series";
        return true;
      }),
    [results.items, filter, kidsFilter],
  );
  const searching = debounced.length >= 2;
  const hubs = profile?.kids
    ? HUBS.filter((h) =>
        ["Animation", "Family", "Adventure", "Comedy", "Fantasy"].includes(h.genre),
      )
    : HUBS.slice(0, 12);

  return (
    <div className="min-h-screen pb-28">
      <div className={cx("pt-24 pb-6 md:pt-28", GUTTER)}>
        <label
          className="group/search relative flex items-center gap-3.5 rounded-[18px] border border-transparent bg-white/[0.06] px-4 py-3 shadow-[inset_0_0_0_1px_rgb(255_255_255/0.06)] transition-[background-color,border-color] duration-200 focus-within:border-white/25 focus-within:bg-white/[0.09] sm:gap-4 sm:px-5 sm:py-3.5"
        >
          <SearchIcon className="size-5 shrink-0 text-fg/45 transition-colors group-focus-within/search:text-fg sm:size-6" strokeWidth={1.9} />
          <input
            ref={input}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Películas, series, géneros…"
            aria-label="Buscar"
            className="w-full bg-transparent text-lg font-medium tracking-[-0.015em] outline-none placeholder:text-fg/30 sm:text-[22px]"
          />
          {loading && (
            <span className="size-5 shrink-0 animate-spin rounded-full border-2 border-white/15 border-t-fg" />
          )}
          {query && (
            <button
              type="button"
              tabIndex={-1}
              onClick={() => setQuery("")}
              aria-label="Borrar búsqueda"
              className="shrink-0 rounded-full p-2 text-muted transition hover:bg-white/10 hover:text-fg"
            >
              <X className="size-5" />
            </button>
          )}
        </label>
      </div>

      {searching ? (
        <div>
          <div className={cx("mb-6 flex flex-wrap items-center justify-between gap-3", GUTTER)}>
            <p className="text-muted">
              {loading && results.q !== debounced
                ? "Buscando…"
                : `${visible.length} resultados para “${results.q || debounced}”`}
            </p>
            <Segmented
              id="search-filter"
              value={filter}
              onChange={setFilter}
              options={[
                { id: "all", label: "Todo" },
                { id: "movie", label: "Películas" },
                { id: "series", label: "Series" },
                { id: "anime", label: "Anime" },
              ]}
            />
          </div>
          <MediaGrid
            items={visible}
            loading={loading && results.q !== debounced}
            variant="poster"
            empty={
              <div className="py-16 text-center">
                <p className="mb-2 text-xl font-semibold">No encontramos “{debounced}”</p>
                <p className="text-muted">
                  Prueba con otro título, actor o revisa la ortografía.
                </p>
              </div>
            }
          />
        </div>
      ) : (
        <div className="space-y-12">
          {data.recentSearches.length > 0 && (
            <section className={GUTTER}>
              <div className="mb-4 flex items-center justify-between">
                <h2 className="text-lg font-semibold">Búsquedas recientes</h2>
                <button
                  type="button"
                  onClick={() => actions.clearRecentSearches()}
                  className="text-sm font-semibold text-muted hover:text-fg"
                >
                  Borrar
                </button>
              </div>
              <div className="flex flex-wrap gap-2">
                {data.recentSearches.map((q) => (
                  <button
                    key={q}
                    type="button"
                    onClick={() => setQuery(q)}
                    className="inline-flex items-center gap-2 rounded-full bg-white/[0.07] px-4 py-2 text-[13.5px] font-medium text-fg/70 shadow-[inset_0_0_0_1px_rgb(255_255_255/0.06)] transition-[background-color,color] duration-200 hover:bg-white/[0.12] hover:text-fg"
                  >
                    <Clock className="size-3.5" />
                    {q}
                  </button>
                ))}
              </div>
            </section>
          )}

          <section className={cx("grid gap-10 xl:grid-cols-[1fr_1.4fr]", GUTTER)}>
            <div>
              <h2 className="mb-4 flex items-center gap-2 text-lg font-semibold">
                <TrendingUp className="size-5 text-fg/70" />
                Búsquedas populares
              </h2>
              <ol className="space-y-1">
                {(popular.loading ? [] : popular.items.slice(0, 8)).map((item, i) => (
                  <li key={item.id}>
                    <button
                      type="button"
                      onClick={() => ui.openDetails(item)}
                      className="group/pop flex w-full items-center gap-4 rounded-xl p-2 text-left transition hover:bg-white/[0.05]"
                    >
                      <span className="w-6 text-center display text-2xl text-dim group-hover/pop:text-fg">
                        {i + 1}
                      </span>
                      <span className="relative aspect-video w-28 shrink-0 overflow-hidden rounded-lg bg-surface">
                        <SmartImage
                          src={item.background}
                          alt=""
                          className="size-full object-cover"
                        />
                      </span>
                      <span className="min-w-0">
                        <span className="block truncate font-semibold">{item.title}</span>
                        <span className="text-sm text-muted">{item.year}</span>
                      </span>
                    </button>
                  </li>
                ))}
                {popular.loading &&
                  Array.from({ length: 6 }, (_, i) => (
                    <div key={i} className="skeleton h-16 rounded-xl" />
                  ))}
              </ol>
            </div>
            <div>
              <h2 className="mb-4 text-lg font-semibold">Explorar por género</h2>
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                {hubs.map((hub, i) => (
                  <HubTile key={hub.genre} hub={hub} index={i} />
                ))}
              </div>
            </div>
          </section>
        </div>
      )}
    </div>
  );
}
