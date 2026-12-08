import { motion } from "motion/react";
import { ArrowLeft } from "lucide-react";
import { useState } from "react";
import { genreLabel } from "../lib/cinemeta";
import { cx } from "../lib/format";
import { useCatalog, usePagedCatalog } from "../lib/hooks";
import { navigate } from "../lib/router";
import { useActiveProfile } from "../lib/store";
import type { MediaType } from "../lib/types";
import { ExploreSubnav } from "../components/ExploreSubnav";
import { HUBS, HubTile, MediaGrid, PageHeader, Segmented } from "../components/PageParts";
import { GUTTER } from "../components/Rail";
import { SmartImage } from "../components/SmartImage";

const KIDS_HUBS = ["Animation", "Family", "Adventure", "Comedy", "Fantasy"];

export function Categories() {
  const profile = useActiveProfile();
  const hubs = profile?.kids ? HUBS.filter((h) => KIDS_HUBS.includes(h.genre)) : HUBS;
  return (
    <div className="pb-28">
      <ExploreSubnav />
      <PageHeader
        eyebrow="Explorar"
        title="Categorías"
        subtitle="Universos, géneros y colecciones para encontrar exactamente lo que te apetece."
        className="max-md:pt-6"
      />
      <div
        className={cx(
          "grid grid-cols-2 gap-3.5 sm:gap-4 md:grid-cols-3 lg:grid-cols-4 2xl:grid-cols-5",
          GUTTER,
        )}
      >
        {hubs.map((hub, i) => (
          <HubTile key={hub.genre} hub={hub} index={i} />
        ))}
      </div>
    </div>
  );
}

export function Genre({ genre }: { genre: string }) {
  const hub = HUBS.find((h) => h.genre === genre);
  const [type, setType] = useState<MediaType>(hub?.type ?? "movie");
  const [sort, setSort] = useState<"top" | "imdbRating">("top");
  const profile = useActiveProfile();
  const blocked = profile?.kids && !KIDS_HUBS.includes(genre);
  const cover = useCatalog({ type, genre });
  const paged = usePagedCatalog(blocked ? null : { type, genre, catalog: sort });
  const banner = cover.items.find((i) => i.background);

  return (
    <div className="pb-28">
      <section className="relative flex min-h-[380px] items-end overflow-hidden pt-24 pb-10 md:min-h-[430px] md:pt-28">
        {banner && (
          <motion.div
            key={banner.id}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={{ duration: 0.22, ease: [0.23, 1, 0.32, 1] }}
            className="absolute inset-0"
          >
            <SmartImage
              src={banner.background}
              alt=""
              loading="eager"
              className="animate-kenburns size-full object-cover"
            />
          </motion.div>
        )}
        <div
          className="absolute inset-0 mix-blend-multiply"
          style={{
            background: `linear-gradient(120deg, ${hub?.from ?? "#f0a640"}aa, ${hub?.to ?? "#2a1003"}ee)`,
          }}
        />
        <div className="absolute inset-0 bg-gradient-to-t from-ink via-ink/45 to-ink/20" />
        <div className={cx("relative z-10 w-full", GUTTER)}>
          <button
            type="button"
            onClick={() => navigate({ name: "categories" })}
            className="mb-5 inline-flex min-h-9 items-center gap-2 rounded-full bg-white/[0.07] px-3.5 py-1.5 text-[13px] font-medium text-fg/85 shadow-[inset_0_0_0_1px_rgb(255_255_255/0.05)] backdrop-blur-md transition-[color,background-color,transform] duration-150 ease-[cubic-bezier(0.23,1,0.32,1)] hover:bg-white/[0.1] hover:text-fg active:scale-[0.97]"
          >
            <ArrowLeft className="size-3.5" />
            <span>Categorías</span>
          </button>
          <motion.h1
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.22, ease: [0.23, 1, 0.32, 1] }}
            className="mb-6 display text-[2.9rem] leading-[0.98] tracking-[-0.028em] text-fg sm:text-[4.5rem] lg:text-[5.25rem]"
          >
            {genreLabel(genre)}
          </motion.h1>
          <div className="flex flex-wrap gap-2.5">
            <Segmented
              id="genre-type"
              value={type}
              onChange={setType}
              options={[
                { id: "movie", label: "Películas" },
                { id: "series", label: "Series" },
              ]}
            />
            <Segmented
              id="genre-sort"
              value={sort}
              onChange={setSort}
              options={[
                { id: "top", label: "Populares" },
                { id: "imdbRating", label: "Mejor valoradas" },
              ]}
            />
          </div>
        </div>
      </section>
      <div className="pt-8">
        <MediaGrid
          items={paged.items}
          loading={paged.loading && !blocked}
          done={paged.done}
          onMore={paged.loadMore}
          variant={type === "series" ? "poster" : "landscape"}
          empty={
            <div className="mx-auto max-w-md rounded-2xl border border-white/[0.07] bg-white/[0.025] px-6 py-12 text-center shadow-[inset_0_0_0_1px_rgb(255_255_255/0.05)]">
              <p className="text-sm leading-relaxed text-muted">
                {blocked
                  ? "Esta categoría no está disponible en perfiles infantiles."
                  : "No hay títulos en esta categoría."}
              </p>
            </div>
          }
        />
      </div>
    </div>
  );
}
