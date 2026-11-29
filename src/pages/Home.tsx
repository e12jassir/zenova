import { Bookmark, Clapperboard, LayoutGrid, Play, Sparkles } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { currentYear, getCatalog, isKidsSafe } from "../lib/cinemeta";
import { DedupeScope } from "../lib/dedupe";
import { cx } from "../lib/format";
import { navigate } from "../lib/router";
import { getPlatformCatalog, interleave } from "../lib/platforms";
import { useActiveProfile, useProfileData } from "../lib/store";
import { useTvMode } from "../lib/tv-mode";
import type { MediaItem, Profile } from "../lib/types";
import { ui } from "../lib/ui";
import { resolveProfileAtmosphere } from "../lib/universes";
import { BrandHubs } from "../components/BrandHubs";
import { Hero, SourceEyebrow } from "../components/Hero";
import { ContinueRail, ForYouRail, MyListRail } from "../components/HomeRails";
import { GUTTER, SourceRail } from "../components/Rail";
import { SmartImage } from "../components/SmartImage";
import { Top10Module } from "../components/Top10";

/** Hero mix: the #1s of every platform plus the global chart. */
function useHeroMix(kids: boolean) {
  const [state, setState] = useState<{ items: MediaItem[]; loading: boolean }>({
    items: [],
    loading: true,
  });
  useEffect(() => {
    let alive = true;
    const safe = (p: Promise<MediaItem[]>) => p.catch(() => [] as MediaItem[]);
    Promise.all([
      safe(getPlatformCatalog("nfx", "series")),
      safe(getPlatformCatalog("hbm", "series")),
      safe(getPlatformCatalog("dnp", "movie")),
      safe(getPlatformCatalog("atp", "series")),
      safe(getPlatformCatalog("amp", "movie")),
      safe(getCatalog(kids ? { type: "movie", genre: "Animation" } : { type: "movie" })),
    ]).then((lists) => {
      if (!alive) return;
      const pool = lists.map((l) =>
        (kids ? l.filter(isKidsSafe) : l).filter((i) => i.background && i.synopsis),
      );
      setState({ items: interleave(pool, 7), loading: false });
    });
    return () => {
      alive = false;
    };
  }, [kids]);
  return state;
}

function ConsoleQuickDeck({
  profile,
  fallbackBgs,
}: {
  profile: Profile | null;
  fallbackBgs: string[];
}) {
  const data = useProfileData();
  const atmosphere = resolveProfileAtmosphere(profile, data.settings);

  const latestResume = useMemo(() => {
    const entries = Object.entries(data.progress)
      .filter(([id, p]) => !p.completed && data.meta[id] && p.position > 15)
      .sort((a, b) => b[1].updatedAt - a[1].updatedAt);
    if (!entries.length) return null;
    const [id, prog] = entries[0];
    return { item: data.meta[id] as MediaItem, prog };
  }, [data.progress, data.meta]);

  const listFirstBg = useMemo(() => {
    for (const id of data.list) {
      const m = data.meta[id];
      if (m?.background) return m.background;
    }
    return undefined;
  }, [data.list, data.meta]);

  const cards = [
    latestResume
      ? {
          id: "resume",
          label: "Reanudar",
          title: latestResume.item.title,
          icon: <Play className="size-4 fill-accent text-accent" />,
          bg: latestResume.item.background,
          onClick: () =>
            ui.play(
              latestResume.item,
              latestResume.prog.season && latestResume.prog.episode
                ? { season: latestResume.prog.season, episode: latestResume.prog.episode }
                : undefined,
            ),
        }
      : {
          id: "movies",
          label: "Explorar",
          title: "Explorar catálogo",
          icon: <Clapperboard className="size-4 text-accent" />,
          bg: fallbackBgs[0],
          onClick: () => navigate({ name: "movies" }),
        },
    {
      id: "profile",
      label: atmosphere.universe ? atmosphere.universe.worldLabel : "Tu perfil",
      title: "Personalizar perfil",
      icon: <Sparkles className="size-4 text-accent" />,
      bg: atmosphere.bannerUrl ?? fallbackBgs[1],
      onClick: () => profile && ui.editProfile(profile.id),
    },
    {
      id: "categories",
      label: "Géneros",
      title: "Explorar categorías",
      icon: <LayoutGrid className="size-4 text-accent" />,
      bg: fallbackBgs[2],
      onClick: () => navigate({ name: "categories" }),
    },
    {
      id: "list",
      label: `${data.list.length} ${data.list.length === 1 ? "título" : "títulos"}`,
      title: "Mi lista",
      icon: <Bookmark className="size-4 text-accent" />,
      bg: listFirstBg ?? fallbackBgs[3],
      onClick: () => navigate({ name: "list" }),
    },
  ];

  return (
    <section className={GUTTER}>
      <div
        data-tv-row="console-quick"
        className="no-scrollbar flex snap-x gap-3 overflow-x-auto py-1 md:grid md:grid-cols-4 md:overflow-visible"
      >
        {cards.map((c) => (
          <button
            key={c.id}
            type="button"
            onClick={c.onClick}
            className="group/q lift relative aspect-[16/9] w-[62vw] shrink-0 snap-start overflow-hidden rounded-2xl border border-white/15 bg-raised text-left transition hover:border-focus sm:w-[40vw] md:w-auto"
          >
            {c.bg && (
              <SmartImage
                src={c.bg}
                slot="card-landscape"
                alt=""
                className="absolute inset-0 size-full object-cover opacity-55 transition-transform duration-500 ease-[var(--ease-spring)] group-hover/q:scale-105 group-hover/q:opacity-75"
              />
            )}
            <div className="absolute inset-0 bg-gradient-to-t from-black/95 via-black/45 to-black/15" />
            <div className="relative z-10 flex h-full flex-col justify-between p-3.5 sm:p-4">
              <span className="inline-flex w-fit items-center gap-1.5 rounded-lg bg-black/60 px-2 py-1 text-[10px] font-extrabold tracking-wider text-white/90 uppercase">
                {c.icon}
                <span>{c.label}</span>
              </span>
              <span className="truncate text-sm font-extrabold tracking-tight text-white sm:text-base">
                {c.title}
              </span>
            </div>
          </button>
        ))}
      </div>
    </section>
  );
}

export function Home() {
  const profile = useActiveProfile();
  const kids = profile?.kids ?? false;
  const tvMode = useTvMode();
  const hero = useHeroMix(kids);
  const year = String(currentYear());
  const quickBgs = hero.items.map((i) => i.background).filter(Boolean);

  return (
    <div className="pb-28">
      <Hero
        items={hero.items}
        loading={hero.loading}
        eyebrowFor={(item) =>
          item.source ? (
            <SourceEyebrow item={item} />
          ) : (
            <span className="eyebrow text-fg/80">N.º 1 en películas hoy</span>
          )
        }
      />
      <DedupeScope>
        <div className="relative z-10 mt-2 space-y-8 sm:mt-4 sm:space-y-11">
          {tvMode && <ConsoleQuickDeck profile={profile} fallbackBgs={quickBgs} />}
          <ContinueRail />
          <Top10Module kids={kids} />
          <BrandHubs />
          {kids ? (
            <>
              <SourceRail
                order={1}
                title="Disney+ para toda la familia"
                source={{ kind: "platform", platform: "dnp", type: "movie" }}
              />
              <SourceRail
                order={2}
                title="Series animadas"
                source={{ kind: "catalog", query: { type: "series", genre: "Animation" } }}
                variant="poster"
              />
              <ForYouRail order={3} />
              <SourceRail
                order={4}
                title="Aventuras en Netflix"
                source={{ kind: "platform", platform: "nfx" }}
              />
              <SourceRail
                order={5}
                title="Para ver en familia"
                source={{ kind: "catalog", query: { type: "movie", genre: "Family" } }}
              />
              <MyListRail />
              <SourceRail
                order={6}
                title="Fantasía y magia"
                source={{ kind: "catalog", query: { type: "movie", genre: "Fantasy" } }}
                variant="poster"
              />
              <SourceRail
                order={7}
                title="Las mejor valoradas"
                source={{
                  kind: "catalog",
                  query: { type: "movie", catalog: "imdbRating", genre: "Animation" },
                }}
              />
            </>
          ) : (
            <>
              <SourceRail
                order={1}
                eyebrow="Netflix"
                title="Las series de las que todos hablan"
                source={{ kind: "platform", platform: "nfx", type: "series" }}
                onSeeAll={() => navigate({ name: "brand", platform: "nfx" })}
              />
              <ForYouRail order={2} />
              <SourceRail
                order={3}
                eyebrow="HBO Max"
                title="Prestigio HBO"
                source={{ kind: "platform", platform: "hbm", type: "series" }}
                variant="poster"
                onSeeAll={() => navigate({ name: "brand", platform: "hbm" })}
              />
              <SourceRail
                order={4}
                eyebrow="Disney+"
                title="Marvel, Pixar y la magia de Disney"
                source={{ kind: "platform", platform: "dnp", type: "movie" }}
                onSeeAll={() => navigate({ name: "brand", platform: "dnp" })}
              />
              <SourceRail
                order={5}
                eyebrow="Apple TV+"
                title="Apple Originals"
                source={{ kind: "platform", platform: "atp", type: "series" }}
                onSeeAll={() => navigate({ name: "brand", platform: "atp" })}
              />
              <SourceRail
                order={6}
                eyebrow="Prime Video"
                title="Cine del momento en Prime Video"
                source={{ kind: "platform", platform: "amp", type: "movie" }}
                variant="poster"
                onSeeAll={() => navigate({ name: "brand", platform: "amp" })}
              />
              <SourceRail
                order={7}
                eyebrow="Recién llegados"
                title={`Estrenos ${year}`}
                source={{ kind: "catalog", query: { type: "movie", catalog: "year", genre: year } }}
              />
              <MyListRail />
              <SourceRail
                order={8}
                title="Películas taquilleras en Netflix"
                source={{ kind: "platform", platform: "nfx", type: "movie" }}
                variant="poster"
              />
              {!tvMode && (
                <>
                  <SourceRail
                    order={9}
                    title="Joyas de la crítica en HBO Max"
                    source={{ kind: "platform", platform: "hbm", sort: "rating" }}
                  />
                  <SourceRail
                    order={10}
                    title="Acción y adrenalina"
                    source={{ kind: "catalog", query: { type: "movie", genre: "Action" } }}
                    onSeeAll={() => navigate({ name: "genre", genre: "Action" })}
                  />
                  <SourceRail
                    order={11}
                    title="Series de ciencia ficción"
                    source={{ kind: "catalog", query: { type: "series", genre: "Sci-Fi" } }}
                  />
                  <SourceRail
                    order={12}
                    title="Comedias para desconectar"
                    source={{ kind: "platform", platform: "amp", genres: ["Comedy"] }}
                  />
                  <SourceRail
                    order={13}
                    title="Crimen y misterio"
                    source={{ kind: "catalog", query: { type: "series", genre: "Crime" } }}
                    variant="poster"
                  />
                  <SourceRail
                    order={14}
                    title={`Series nuevas de ${year}`}
                    source={{
                      kind: "catalog",
                      query: { type: "series", catalog: "year", genre: year },
                    }}
                  />
                  <SourceRail
                    order={15}
                    title="Suspenso que no te deja respirar"
                    source={{ kind: "catalog", query: { type: "movie", genre: "Thriller" } }}
                  />
                  <SourceRail
                    order={16}
                    title="Animación para todas las edades"
                    source={{ kind: "platform", platform: "dnp", genres: ["Animation"] }}
                    variant="poster"
                  />
                  <SourceRail
                    order={17}
                    title="Documentales fascinantes"
                    source={{ kind: "catalog", query: { type: "movie", genre: "Documentary" } }}
                  />
                  <SourceRail
                    order={18}
                    title="Noches de terror"
                    source={{ kind: "catalog", query: { type: "movie", genre: "Horror" } }}
                  />
                  <SourceRail
                    order={19}
                    title="Clásicos mejor valorados"
                    source={{ kind: "catalog", query: { type: "movie", catalog: "imdbRating" } }}
                    variant="poster"
                  />
                </>
              )}
            </>
          )}
        </div>
      </DedupeScope>
    </div>
  );
}
