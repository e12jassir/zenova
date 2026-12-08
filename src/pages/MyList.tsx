import { Bell, Bookmark, Clock, Heart, Play, X } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { cx } from "../lib/format";
import { useKidsFilter } from "../lib/hooks";
import { navigate, type MyListTab } from "../lib/router";
import { actions, useProfileData } from "../lib/store";
import { ui } from "../lib/ui";
import type { MediaItem } from "../lib/types";
import { ProgressBar } from "../components/Cards";
import { DoubleThumbs } from "../components/RateButton";
import { EmptyState, MediaGrid, PageHeader, Segmented } from "../components/PageParts";
import { GUTTER } from "../components/Rail";
import { SmartImage } from "../components/SmartImage";

type Tab = MyListTab;
type Sort = "recent" | "az" | "rating";

export function MyList({ initialTab }: { initialTab?: Tab }) {
  const data = useProfileData();
  const filter = useKidsFilter();
  const [tab, setTab] = useState<Tab>(initialTab ?? "list");
  const [sort, setSort] = useState<Sort>("recent");
  const [type, setType] = useState<"all" | "movie" | "series">("all");

  useEffect(() => {
    if (initialTab) setTab(initialTab);
  }, [initialTab]);

  const resolve = (ids: string[]) =>
    filter(ids.map((id) => data.meta[id]).filter((x): x is MediaItem => Boolean(x)));

  const items = useMemo(() => {
    let ids: string[];
    switch (tab) {
      case "list":
        ids = data.list;
        break;
      case "continue":
        ids = Object.entries(data.progress)
          .filter(([, p]) => !p.completed)
          .sort((a, b) => b[1].updatedAt - a[1].updatedAt)
          .map(([id]) => id);
        break;
      case "liked":
        ids = Object.entries(data.ratings)
          .filter(([, r]) => r !== "down")
          .sort((a, b) => (a[1] === "love" ? -1 : 0) - (b[1] === "love" ? -1 : 0))
          .map(([id]) => id);
        break;
      case "reminders":
        ids = data.reminders;
        break;
      case "history":
        ids = Object.entries(data.history)
          .sort((a, b) => b[1] - a[1])
          .map(([id]) => id);
        break;
    }
    let list = resolve(ids);
    if (type !== "all") list = list.filter((i) => i.type === type);
    if (tab === "list" && sort === "az")
      list = [...list].sort((a, b) => a.title.localeCompare(b.title, "es"));
    if (tab === "list" && sort === "rating")
      list = [...list].sort((a, b) => b.imdbRating - a.imdbRating);
    return list;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tab, sort, type, data, filter]);

  const counts = {
    list: data.list.length,
    continue: Object.values(data.progress).filter((p) => !p.completed).length,
    liked: Object.values(data.ratings).filter((r) => r !== "down").length,
    reminders: data.reminders.length,
    history: Object.keys(data.history).length,
  };

  const tabLabel = (label: string, n: number) => (
    <span className="flex items-center gap-1.5">
      <span>{label}</span>
      {n > 0 && <span className="numeric text-[11px] opacity-65">{n}</span>}
    </span>
  );

  const empties: Record<Tab, { icon: React.ReactNode; title: string; message: string }> = {
    list: {
      icon: <Bookmark className="size-8" />,
      title: "Tu lista está vacía",
      message: "Agrega películas y series con el botón + para verlas cuando quieras.",
    },
    continue: {
      icon: <Play className="size-8" />,
      title: "Nada en curso",
      message: "Lo que empieces a ver aparecerá aquí para retomarlo al instante.",
    },
    liked: {
      icon: <Heart className="size-8" />,
      title: "Aún no calificas títulos",
      message: "Califica con el pulgar para afinar tus recomendaciones.",
    },
    reminders: {
      icon: <Bell className="size-8" />,
      title: "Sin recordatorios",
      message: 'Activa "Recordarme" en los próximos estrenos desde Novedades.',
    },
    history: {
      icon: <Clock className="size-8" />,
      title: "Sin historial",
      message: "Tu historial de reproducción aparecerá aquí.",
    },
  };

  const exploreAction = (
    <button
      type="button"
      onClick={() => navigate({ name: "home" })}
      className="inline-flex min-h-11 items-center justify-center rounded-full bg-fg px-6 py-2.5 text-sm font-semibold text-ink shadow-[0_12px_28px_-12px_rgba(255,255,255,0.4)] transition-[background-color,transform] duration-150 ease-[cubic-bezier(0.23,1,0.32,1)] hover:bg-white active:scale-[0.97]"
    >
      Explorar el catálogo
    </button>
  );

  return (
    <div className="pb-28">
      <PageHeader
        eyebrow="Mis cosas"
        title="Mi lista"
        subtitle="Todo lo que guardaste, empezaste y te encantó, en un solo lugar."
      >
        <div className="flex flex-col gap-3.5">
          <Segmented
            id="mylist"
            value={tab}
            onChange={setTab}
            options={[
              { id: "list", label: tabLabel("Mi lista", counts.list) },
              { id: "continue", label: tabLabel("Continuar viendo", counts.continue) },
              { id: "liked", label: tabLabel("Me gustaron", counts.liked) },
              { id: "reminders", label: tabLabel("Recordatorios", counts.reminders) },
              { id: "history", label: tabLabel("Historial", counts.history) },
            ]}
          />
          <div className="flex flex-wrap items-center gap-2">
            {(["all", "movie", "series"] as const).map((t) => (
              <button
                key={t}
                type="button"
                aria-pressed={type === t}
                onClick={() => setType(t)}
                className={cx(
                  "min-h-9 rounded-full border px-4 py-1.5 text-[13px] font-semibold transition-[color,background-color,border-color,transform] duration-150 ease-[cubic-bezier(0.23,1,0.32,1)] active:scale-[0.97]",
                  type === t
                    ? "border-white/[0.14] bg-white/[0.14] text-white shadow-[inset_0_0_0_1px_rgb(255_255_255/0.05)]"
                    : "border-white/[0.07] bg-white/[0.025] text-muted hover:border-white/[0.14] hover:text-fg",
                )}
              >
                {t === "all" ? "Todo" : t === "movie" ? "Películas" : "Series"}
              </button>
            ))}
            {tab === "list" && (
              <div
                role="group"
                aria-label="Ordenar lista"
                className="ml-auto flex flex-wrap items-center gap-1 rounded-full bg-white/[0.07] p-1 shadow-[inset_0_0_0_1px_rgb(255_255_255/0.05)]"
              >
                {(
                  [
                    ["recent", "Recientes"],
                    ["az", "A–Z"],
                    ["rating", "Valoración"],
                  ] as const
                ).map(([id, label]) => (
                  <button
                    key={id}
                    type="button"
                    aria-pressed={sort === id}
                    onClick={() => setSort(id)}
                    className={cx(
                      "min-h-8 rounded-full px-3.5 text-[13px] font-medium transition-[color,background-color,transform] duration-150 ease-[cubic-bezier(0.23,1,0.32,1)] active:scale-[0.97]",
                      sort === id
                        ? "bg-fg text-ink"
                        : "text-muted hover:text-fg",
                    )}
                  >
                    {label}
                  </button>
                ))}
              </div>
            )}
            {tab === "history" && counts.history > 0 && (
              <button
                type="button"
                onClick={() => {
                  actions.clearHistory();
                  ui.toast("Historial borrado");
                }}
                className="ml-auto inline-flex min-h-9 items-center rounded-full bg-white/[0.07] shadow-[inset_0_0_0_1px_rgb(255_255_255/0.06)] px-3.5 py-1.5 text-[13px] font-medium text-muted transition-[color,background-color,border-color,transform] duration-150 ease-[cubic-bezier(0.23,1,0.32,1)] hover:border-danger/35 hover:bg-danger/12 hover:text-danger active:scale-[0.97]"
              >
                Borrar historial
              </button>
            )}
          </div>
        </div>
      </PageHeader>

      {tab === "continue" ? (
        <div
          className={cx(
            "grid gap-4 min-[480px]:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4",
            GUTTER,
          )}
        >
          {items.map((item) => {
            const p = data.progress[item.id];
            const hasEpisode = p.season !== undefined && p.episode !== undefined;
            const remaining = Math.max(1, Math.round((p.duration - p.position) / 60));
            return (
              <div key={item.id} className="group/c lift relative rounded-2xl">
                <button
                  type="button"
                  onClick={() => ui.openDetails(item)}
                  aria-label={item.title}
                  className="card-frame relative block aspect-video w-full overflow-hidden rounded-2xl bg-surface text-left transition-shadow duration-150 ease-[cubic-bezier(0.23,1,0.32,1)] hover:ring-1 hover:ring-white/40"
                >
                  <SmartImage
                    src={item.background}
                    alt=""
                    className="absolute inset-0 size-full object-cover transition-transform duration-200 ease-[cubic-bezier(0.23,1,0.32,1)] group-hover/c:scale-[1.04]"
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-black/88 via-black/28 to-transparent" />
                  <div className="absolute inset-x-3.5 bottom-3 text-left">
                    <div className="truncate text-[15px] font-semibold tracking-[-0.015em] text-white">
                      {item.title}
                    </div>
                    <div className="mt-0.5 text-xs text-white/70">
                      {hasEpisode
                        ? p.position === 0
                          ? `Siguiente · T${p.season}:E${p.episode}`
                          : `T${p.season}:E${p.episode} · ${remaining} min restantes`
                        : `${remaining} min restantes`}
                    </div>
                    <ProgressBar
                      value={p.duration ? (p.position / p.duration) * 100 : 0}
                      className="mt-2.5"
                    />
                  </div>
                </button>
                <button
                  type="button"
                  tabIndex={-1}
                  onClick={(e) => {
                    e.stopPropagation();
                    actions.removeProgress(item.id);
                  }}
                  aria-label="Quitar"
                  title="Quitar"
                  className="absolute top-2.5 right-2.5 z-10 hidden size-8 items-center justify-center rounded-full border border-white/[0.12] bg-black/72 text-fg opacity-0 backdrop-blur-md transition-[opacity,background-color,transform] duration-150 ease-[cubic-bezier(0.23,1,0.32,1)] group-hover/c:opacity-100 hover:bg-black/90 active:scale-[0.94] md:flex"
                >
                  <X className="size-4" />
                </button>
              </div>
            );
          })}
          {!items.length && (
            <div className="col-span-full">
              <EmptyState {...empties.continue} action={exploreAction} />
            </div>
          )}
        </div>
      ) : (
        <MediaGrid
          items={items}
          variant="poster"
          empty={<EmptyState {...empties[tab]} action={exploreAction} />}
          renderExtra={(item) =>
            tab === "list" ? (
              <RemoveButton onClick={() => actions.toggleList(item)} label="Quitar de Mi lista" />
            ) : tab === "reminders" ? (
              <RemoveButton
                onClick={() => actions.toggleReminder(item)}
                label="Quitar recordatorio"
              />
            ) : tab === "liked" && data.ratings[item.id] === "love" ? (
              <span className="pointer-events-none absolute top-2.5 right-2.5 flex size-8 items-center justify-center rounded-full bg-fg text-ink shadow-[0_6px_16px_-4px_rgba(0,0,0,0.65)] ring-1 ring-white/15">
                <DoubleThumbs className="size-3.5" />
              </span>
            ) : null
          }
        />
      )}
    </div>
  );
}

function RemoveButton({ onClick, label }: { onClick: () => void; label: string }) {
  return (
    <button
      type="button"
      tabIndex={-1}
      onClick={(e) => {
        e.stopPropagation();
        onClick();
      }}
      aria-label={label}
      title={label}
      className="absolute top-2.5 right-2.5 z-10 hidden size-8 items-center justify-center rounded-full border border-white/[0.12] bg-black/72 text-fg opacity-0 backdrop-blur-md transition-[opacity,background-color,transform] duration-150 ease-[cubic-bezier(0.23,1,0.32,1)] hover:bg-black/90 active:scale-[0.94] [div:hover>&]:opacity-100 md:flex"
    >
      <X className="size-4" />
    </button>
  );
}
