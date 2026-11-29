import { motion } from "motion/react";
import {
  Bookmark,
  Clapperboard,
  Compass,
  Flame,
  House,
  LayoutGrid,
  Search,
  Tv,
  UserRound,
  type LucideIcon,
} from "lucide-react";
import { cx } from "../lib/format";
import { EASE_SPRING } from "../lib/motion";
import { navigate, routeHref, useRoute, type Route } from "../lib/router";
import { actions, useActiveProfile, useProfileData } from "../lib/store";
import type { Profile } from "../lib/types";
import { ui } from "../lib/ui";
import { Avatar } from "./Avatar";

export interface NavItem {
  route: Route;
  label: string;
  icon: LucideIcon;
  match: Route["name"][];
}

export const PRIMARY_NAV: NavItem[] = [
  { route: { name: "home" }, label: "Inicio", icon: House, match: ["home", "brand"] },
  { route: { name: "movies" }, label: "Películas", icon: Clapperboard, match: ["movies"] },
  { route: { name: "series" }, label: "Series", icon: Tv, match: ["series"] },
  { route: { name: "new" }, label: "Novedades", icon: Flame, match: ["new"] },
  {
    route: { name: "categories" },
    label: "Categorías",
    icon: LayoutGrid,
    match: ["categories", "genre"],
  },
  { route: { name: "list" }, label: "Mi lista", icon: Bookmark, match: ["list"] },
];

export function switchToProfile(p: Profile) {
  const go = () => {
    actions.selectProfile(p.id);
    navigate({ name: "home" });
    ui.toast(`Hola, ${p.name}`);
  };
  if (p.pin) ui.requestPin(p.id, go);
  else go();
}

const MOBILE_TABS: NavItem[] = [
  { route: { name: "home" }, label: "Inicio", icon: House, match: ["home", "brand"] },
  {
    route: { name: "movies" },
    label: "Explorar",
    icon: Compass,
    match: ["movies", "series", "new", "categories", "genre"],
  },
  { route: { name: "search" }, label: "Buscar", icon: Search, match: ["search"] },
  { route: { name: "list" }, label: "Mi lista", icon: Bookmark, match: ["list"] },
  { route: { name: "me" }, label: "Perfil", icon: UserRound, match: ["me", "settings"] },
];

export function MobileNav() {
  const route = useRoute();
  const profile = useActiveProfile();
  const listCount = useProfileData().list.length;

  if (!profile) return null;

  return (
    <div
      data-tv-mobile-nav
      className="pointer-events-none fixed inset-x-0 bottom-0 z-40 px-4 pb-[max(0.65rem,var(--safe-bottom))] pt-3 md:hidden"
    >
      <nav
        aria-label="Navegación móvil"
        className="pointer-events-auto mx-auto grid max-w-[392px] grid-cols-5 items-center gap-1 rounded-full border border-white/12 bg-raised/90 p-1.5 shadow-[0_14px_38px_-8px_rgba(0,0,0,0.85)] backdrop-blur-2xl"
      >
        {MOBILE_TABS.map((item) => {
          const Icon = item.icon;
          const active = item.match.includes(route.name);
          const isProfileTab = item.route.name === "me";
          const badge = item.route.name === "list" ? listCount : undefined;

          return (
            <a
              key={item.label}
              href={routeHref(item.route)}
              aria-current={active ? "page" : undefined}
              className={cx(
                "relative flex min-h-12 flex-col items-center justify-center gap-0.5 rounded-full px-1 py-1 text-[10.5px] font-semibold tracking-[-0.01em] transition active:scale-95",
                active ? "text-fg" : "text-muted hover:text-fg",
              )}
            >
              {active && (
                <motion.span
                  layoutId="mobile-pill-active"
                  transition={{ duration: 0.35, ease: EASE_SPRING }}
                  className="absolute inset-0 rounded-full bg-white/[0.10]"
                />
              )}
              {isProfileTab ? (
                <Avatar
                  index={profile.avatar}
                  imageUrl={profile.avatarImage}
                  universeId={profile.universeId}
                  alt={profile.name}
                  rounded="rounded-full"
                  className={cx(
                    "relative z-10 size-[22px] transition-transform",
                    active ? "ring-2 ring-accent scale-105" : "ring-1 ring-white/25",
                  )}
                />
              ) : (
                <Icon
                  className={cx(
                    "relative z-10 size-[19px]",
                    active && "text-accent",
                  )}
                  strokeWidth={active ? 2.25 : 1.85}
                />
              )}
              <span className="relative z-10 leading-none">{item.label}</span>
              {badge !== undefined && badge > 0 && (
                <span className="numeric absolute top-1 right-2.5 z-10 flex h-3.5 min-w-3.5 items-center justify-center rounded-full bg-accent px-1 text-[8.5px] font-extrabold text-accent-ink">
                  {badge > 9 ? "9+" : badge}
                </span>
              )}
            </a>
          );
        })}
      </nav>
    </div>
  );
}
