import { cx } from "../lib/format";
import { navigate, useRoute, type Route } from "../lib/router";

const TABS: Array<{ id: Route["name"]; label: string; route: Route }> = [
  { id: "movies", label: "Películas", route: { name: "movies" } },
  { id: "series", label: "Series", route: { name: "series" } },
  { id: "new", label: "Novedades", route: { name: "new" } },
  { id: "categories", label: "Categorías", route: { name: "categories" } },
];

/** Mobile-only horizontal strip inside the "Explorar" tab so all 4 catalog surfaces are 1 tap away. */
export function ExploreSubnav({
  className,
  floating = false,
}: {
  className?: string;
  floating?: boolean;
}) {
  const route = useRoute();
  return (
    <div
      className={cx(
        "no-scrollbar flex items-center gap-1.5 overflow-x-auto px-4 md:hidden",
        floating
          ? "pointer-events-auto absolute inset-x-0 top-[calc(3.75rem+var(--safe-top))] z-30 py-1.5"
          : "pt-[calc(4.25rem+var(--safe-top))] pb-1",
        className,
      )}
    >
      {TABS.map((t) => {
        const active = route.name === t.id || (t.id === "categories" && route.name === "genre");
        return (
          <button
            key={t.id}
            type="button"
            onClick={() => navigate(t.route)}
            aria-current={active ? "page" : undefined}
            className={cx(
              "min-h-9 shrink-0 rounded-full border px-4 py-1.5 text-xs font-semibold whitespace-nowrap backdrop-blur-md transition active:scale-95",
              active
                ? "border-accent bg-accent text-accent-ink"
                : "border-white/12 bg-black/45 text-white/80 hover:text-white",
            )}
          >
            {t.label}
          </button>
        );
      })}
    </div>
  );
}
