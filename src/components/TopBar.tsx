import { Search, Settings } from "lucide-react";
import { motion } from "motion/react";
import { useEffect, useState, type ReactNode } from "react";
import { cx } from "../lib/format";
import { navigate, routeHref, useRoute } from "../lib/router";
import { useActiveProfile, useSettings } from "../lib/store";
import { useTvMode } from "../lib/tv-mode";
import type { Profile } from "../lib/types";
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
    // Hysteresis band (enter > 28px, exit < 8px) + rAF coalescing: prevents the
    // bar from flickering on/off with elastic scroll or sub-pixel jitter.
    let frame = 0;
    const update = () => {
      frame = 0;
      const y = window.scrollY;
      setScrolled((prev) => (prev ? y > 8 : y > 28));
    };
    const onScroll = () => {
      if (!frame) frame = window.requestAnimationFrame(update);
    };
    update();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      window.removeEventListener("scroll", onScroll);
      if (frame) window.cancelAnimationFrame(frame);
    };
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
    <header className="pointer-events-none fixed inset-x-0 top-0 z-40 px-4 pt-[max(0.65rem,var(--safe-top))] pb-3 sm:px-8 md:pt-4 lg:px-12">
      {/* Background layers: fixed geometry, cross-faded with opacity only (GPU-composited, no layout). */}
      <div
        aria-hidden
        className={cx(
          "absolute inset-x-0 top-0 -bottom-10 -z-10 bg-gradient-to-b from-black/80 via-black/35 to-transparent transition-opacity duration-300 ease-[var(--ease-glide)]",
          scrolled ? "opacity-0" : "opacity-100",
        )}
      />
      <div
        aria-hidden
        className={cx(
          "absolute inset-0 -z-10 bg-ink/85 backdrop-blur-xl backdrop-saturate-150 transition-opacity duration-300 ease-[var(--ease-glide)]",
          scrolled ? "opacity-100" : "opacity-0",
        )}
      >
        {/* Soft hairline that fades at the edges instead of a hard full-width border. */}
        <span className="absolute inset-x-0 bottom-0 h-px bg-gradient-to-r from-transparent via-white/[0.07] to-transparent" />
      </div>

      {/* 1. MOBILE HEADER (< md & !tvMode) */}
      {!tvMode && (
        <div className="pointer-events-auto flex items-center justify-between gap-3 md:hidden">
          <ProfileChip profile={profile} subLabel={subLabel} size="sm" />
          <div className="flex shrink-0 items-center gap-2">
            <RoundAction
              label="Buscar"
              active={route.name === "search"}
              onClick={() => navigate({ name: "search" })}
            >
              <Search className="size-[18px]" strokeWidth={1.9} />
            </RoundAction>
            <RoundAction
              label="Ajustes"
              active={route.name === "settings"}
              onClick={() => navigate({ name: "settings" })}
            >
              <Settings className="size-[18px]" strokeWidth={1.9} />
            </RoundAction>
          </div>
        </div>
      )}

      {/* 2. DESKTOP & SMART TV HEADER */}
      <div
        data-tv-row="topbar"
        className={cx(
          "pointer-events-auto items-center justify-between gap-4",
          tvMode ? "flex" : "hidden md:flex",
        )}
      >
        <div className="flex min-w-0 items-center gap-5 lg:gap-7">
          <ProfileChip profile={profile} subLabel={subLabel} size="md" />

          <nav
            aria-label="Navegación principal"
            className="material no-scrollbar flex items-center gap-0.5 overflow-x-auto rounded-full p-1"
          >
            {PRIMARY_NAV.map((item) => {
              const active = item.match.includes(route.name);
              return (
                <a
                  key={item.label}
                  href={routeHref(item.route)}
                  aria-current={active ? "page" : undefined}
                  className={cx(
                    "relative shrink-0 rounded-full px-4 py-[7px] text-[13.5px] font-medium tracking-[-0.01em] whitespace-nowrap transition-colors duration-200",
                    active ? "text-fg" : "text-fg/60 hover:text-fg",
                  )}
                >
                  {active && (
                    <motion.span
                      layoutId="topbar-active"
                      aria-hidden
                      transition={{ type: "spring", stiffness: 520, damping: 42, mass: 0.8 }}
                      className="absolute inset-0 rounded-full bg-white/[0.14] shadow-[inset_0_1px_0_rgb(255_255_255/0.1)]"
                    />
                  )}
                  <span className="relative">{item.label}</span>
                </a>
              );
            })}
          </nav>
        </div>

        <div className="flex shrink-0 items-center gap-2">
          <RoundAction
            label="Buscar (tecla /)"
            active={route.name === "search"}
            onClick={() => navigate({ name: "search" })}
          >
            <Search className="size-[18px]" strokeWidth={1.9} />
          </RoundAction>
          <RoundAction
            label="Ajustes"
            active={route.name === "settings"}
            onClick={() => navigate({ name: "settings" })}
          >
            <Settings className="size-[18px]" strokeWidth={1.9} />
          </RoundAction>
          <span className="numeric pl-2 text-[14px] font-medium tracking-[-0.01em] text-fg/70">
            {clock}
          </span>
        </div>
      </div>
    </header>
  );
}

function ProfileChip({
  profile,
  subLabel,
  size,
}: {
  profile: Profile;
  subLabel: string | null;
  size: "sm" | "md";
}) {
  return (
    <button
      type="button"
      onClick={() => ui.openGuide()}
      aria-label={`Perfil ${profile.name} · Centro rápido`}
      className="group flex min-h-11 min-w-0 shrink-0 items-center gap-2.5 rounded-full py-1 pr-3 text-left transition-transform duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] active:scale-[0.97]"
    >
      <span className="relative shrink-0 rounded-full shadow-[0_0_0_1px_rgb(255_255_255/0.16)] transition-shadow duration-200 group-hover:shadow-[0_0_0_1px_rgb(255_255_255/0.4)]">
        <Avatar
          index={profile.avatar}
          avatarId={profile.avatarId}
          imageUrl={profile.avatarImage}
          universeId={profile.universeId}
          alt={profile.name}
          rounded="rounded-full"
          className={size === "sm" ? "size-8" : "size-9"}
        />
      </span>
      <span className="min-w-0 leading-tight">
        <span className="block max-w-[132px] truncate text-[13.5px] font-semibold tracking-[-0.01em] text-fg">
          {profile.name}
        </span>
        {subLabel && (
          <span className="mt-0.5 block max-w-[132px] truncate text-[11px] font-medium text-fg/55">
            {subLabel}
          </span>
        )}
      </span>
    </button>
  );
}

function RoundAction({
  label,
  active,
  onClick,
  children,
}: {
  label: string;
  active: boolean;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={label}
      title={label}
      aria-current={active ? "page" : undefined}
      className={cx(
        "flex size-10 items-center justify-center rounded-full transition-[transform,background-color,color] duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] active:scale-95",
        active ? "bg-fg text-ink" : "material text-fg/85 hover:bg-white/[0.14] hover:text-fg",
      )}
    >
      {children}
    </button>
  );
}
