import { Search, Settings } from "lucide-react";
import { useEffect, useState } from "react";
import { cx } from "../lib/format";
import { navigate, routeHref, useRoute } from "../lib/router";
import { useActiveProfile, useSettings } from "../lib/store";
import { useTvMode } from "../lib/tv-mode";
import { getUniverse } from "../lib/universes";
import { ui } from "../lib/ui";
import { Avatar } from "./Avatar";
import { PRIMARY_NAV } from "./Sidebar";

function useClock24() {
  const format = () =>
    new Date().toLocaleTimeString("es-ES", { hour: "2-digit", minute: "2-digit", hour12: false });
  const [clock, setClock] = useState(format);
  useEffect(() => {
    const id = window.setInterval(() => setClock(format()), 20_000);
    return () => window.clearInterval(id);
  }, []);
  return clock;
}

export function TopBar() {
  const route = useRoute();
  const tvMode = useTvMode();
  const profile = useActiveProfile();
  const settings = useSettings();
  const clock = useClock24();
  const [scrolled, setScrolled] = useState(false);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 18);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  if (!profile) return null;

  const universe = getUniverse(profile.universeId);
  const followUniverse = settings.followUniverseTheme !== false;
  const subLabel = profile.kids
    ? "Infantil"
    : universe && followUniverse
      ? universe.characterName
      : null;

  return (
    <header
      className={cx(
        "pointer-events-none fixed inset-x-0 top-0 z-40 px-4 pt-[max(0.65rem,var(--safe-top))] transition-[background-color,border-color,padding] duration-300 sm:px-8 lg:px-12 md:pt-4",
        scrolled
          ? "border-b border-white/[0.06] bg-ink/88 pb-3 backdrop-blur-xl"
          : "bg-gradient-to-b from-black/85 via-black/40 to-transparent pb-5",
      )}
    >
      {/* 1. ANDROID / MOBILE HEADER (< md & !tvMode) — PS App & Xbox Minimal */}
      {!tvMode && (
        <div className="pointer-events-auto flex items-center justify-between gap-3 md:hidden">
          <button
            type="button"
            onClick={() => ui.openGuide()}
            aria-label={`Perfil y centro rápido · ${profile.name}`}
            className="group flex min-h-11 min-w-0 items-center gap-2.5 rounded-full py-1 pr-3 text-left transition active:scale-95"
          >
            <span className="relative shrink-0 rounded-full p-[2px] ring-2 ring-accent/80 transition group-hover:ring-accent">
              <Avatar
                index={profile.avatar}
                imageUrl={profile.avatarImage}
                universeId={profile.universeId}
                alt={profile.name}
                rounded="rounded-full"
                className="size-8"
              />
              <span className="absolute right-0 bottom-0 size-2.5 rounded-full bg-match ring-2 ring-ink" />
            </span>
            <span className="min-w-0 leading-tight">
              <span className="block max-w-[132px] truncate text-[13.5px] font-bold tracking-[-0.01em] text-white">
                {profile.name}
              </span>
              {subLabel && (
                <span className="block max-w-[132px] truncate text-[10.5px] font-semibold text-white/65">
                  {subLabel}
                </span>
              )}
            </span>
          </button>

          <div className="flex shrink-0 items-center gap-1.5">
            <button
              type="button"
              onClick={() => navigate({ name: "search" })}
              aria-label="Buscar"
              className={cx(
                "flex size-10 items-center justify-center rounded-full border transition active:scale-95",
                route.name === "search"
                  ? "border-accent/50 bg-accent/15 text-accent"
                  : "border-white/10 bg-black/35 text-white/85 backdrop-blur-md hover:text-white",
              )}
            >
              <Search className="size-[18px]" />
            </button>
            <button
              type="button"
              onClick={() => navigate({ name: "settings" })}
              aria-label="Ajustes"
              className={cx(
                "flex size-10 items-center justify-center rounded-full border transition active:scale-95",
                route.name === "settings"
                  ? "border-accent/50 bg-accent/15 text-accent"
                  : "border-white/10 bg-black/35 text-white/85 backdrop-blur-md hover:text-white",
              )}
            >
              <Settings className="size-[18px]" />
            </button>
          </div>
        </div>
      )}

      {/* 2. DESKTOP & SMART TV CONSOLE HUD (PS5 + Xbox Series X|S) */}
      <div
        data-tv-row="topbar"
        className={cx(
          "pointer-events-auto items-center justify-between gap-4",
          tvMode ? "flex" : "hidden md:flex",
        )}
      >
        <div className="flex min-w-0 items-center gap-6 lg:gap-8">
          <button
            type="button"
            onClick={() => ui.openGuide()}
            aria-label={`Perfil ${profile.name} · Centro rápido`}
            className="group flex shrink-0 items-center gap-2.5 rounded-full py-1 pr-3 text-left transition hover:opacity-95"
          >
            <span className="relative shrink-0 rounded-full p-[2px] ring-2 ring-accent/80 transition group-hover:ring-accent">
              <Avatar
                index={profile.avatar}
                imageUrl={profile.avatarImage}
                universeId={profile.universeId}
                alt={profile.name}
                rounded="rounded-full"
                className="size-9"
              />
              <span className="absolute right-0 bottom-0 size-2.5 rounded-full bg-match ring-2 ring-ink" />
            </span>
            <span className="min-w-0 leading-tight">
              <span className="block max-w-[120px] truncate text-xs font-bold text-white">
                {profile.name}
              </span>
              {subLabel && (
                <span className="block max-w-[120px] truncate text-[10.5px] font-medium text-white/65">
                  {subLabel}
                </span>
              )}
            </span>
          </button>

          <nav
            aria-label="Navegación principal"
            className="no-scrollbar flex items-center gap-1 overflow-x-auto rounded-full border border-white/10 bg-black/35 p-1 backdrop-blur-xl"
          >
            {PRIMARY_NAV.map((item) => {
              const active = item.match.includes(route.name);
              return (
                <a
                  key={item.label}
                  href={routeHref(item.route)}
                  aria-current={active ? "page" : undefined}
                  className={cx(
                    "relative shrink-0 rounded-full px-4 py-1.5 text-[13.5px] font-semibold tracking-[-0.01em] whitespace-nowrap transition",
                    active
                      ? "bg-white/14 text-white"
                      : "text-white/65 hover:text-white",
                  )}
                >
                  {item.label}
                </a>
              );
            })}
          </nav>
        </div>

        <div className="flex shrink-0 items-center gap-2">
          <button
            type="button"
            onClick={() => navigate({ name: "search" })}
            aria-label="Buscar (tecla /)"
            title="Buscar (/)"
            className={cx(
              "flex size-10 items-center justify-center rounded-full border transition",
              route.name === "search"
                ? "border-accent/50 bg-accent/15 text-accent"
                : "border-white/10 bg-black/35 text-white/80 backdrop-blur-md hover:border-white/25 hover:text-white",
            )}
          >
            <Search className="size-[18px]" />
          </button>
          <button
            type="button"
            onClick={() => navigate({ name: "settings" })}
            aria-label="Ajustes"
            title="Ajustes"
            className={cx(
              "flex size-10 items-center justify-center rounded-full border transition",
              route.name === "settings"
                ? "border-accent/50 bg-accent/15 text-accent"
                : "border-white/10 bg-black/35 text-white/80 backdrop-blur-md hover:border-white/25 hover:text-white",
            )}
          >
            <Settings className="size-[18px]" />
          </button>
          <span className="numeric pl-1.5 text-sm font-semibold text-white/85">
            {clock}
          </span>
        </div>
      </div>
    </header>
  );
}
