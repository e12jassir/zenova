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
import { motion } from "motion/react";
import { cx } from "../lib/format";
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
      className="pointer-events-none fixed inset-x-0 bottom-0 z-40 px-5 pb-[max(0.75rem,var(--safe-bottom))] pt-6 md:hidden"
    >
      {/* Soft floor fade so content never collides visually with the dock. */}
      <div
        aria-hidden
        className="absolute inset-x-0 bottom-0 -z-10 h-28 bg-gradient-to-t from-ink via-ink/70 to-transparent"
      />
      <nav
        aria-label="Navegación móvil"
        className="material-thick pointer-events-auto mx-auto grid max-w-[380px] grid-cols-5 items-center rounded-[26px] p-1.5 shadow-[0_18px_40px_-14px_rgb(0_0_0/0.9)]"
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
                "relative flex min-h-[52px] flex-col items-center justify-center gap-1 rounded-[20px] px-1 text-[10.5px] font-medium tracking-[-0.005em] transition-[transform,color] duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] active:scale-[0.94]",
                active ? "text-fg" : "text-fg/50 hover:text-fg/80",
              )}
            >
              {active && (
                <motion.span
                  layoutId="mobile-tab-active"
                  aria-hidden
                  transition={{ type: "spring", stiffness: 520, damping: 42, mass: 0.8 }}
                  className="absolute inset-0 rounded-[20px] bg-white/[0.1] shadow-[inset_0_1px_0_rgb(255_255_255/0.08)]"
                />
              )}
              {isProfileTab ? (
                <Avatar
                  index={profile.avatar}
                  avatarId={profile.avatarId}
                  imageUrl={profile.avatarImage}
                  universeId={profile.universeId}
                  alt={profile.name}
                  rounded="rounded-full"
                  className={cx(
                    "relative z-10 size-[22px] transition-[opacity,box-shadow] duration-200",
                    active
                      ? "shadow-[0_0_0_1.5px_var(--color-fg)]"
                      : "opacity-75 shadow-[0_0_0_1px_rgb(255_255_255/0.2)]",
                  )}
                />
              ) : (
                <Icon className="relative z-10 size-[21px]" strokeWidth={active ? 2.1 : 1.7} />
              )}
              <span className="relative z-10 leading-none">{item.label}</span>
              {badge !== undefined && badge > 0 && (
                <span className="numeric absolute top-1.5 right-[22%] z-10 flex h-[15px] min-w-[15px] items-center justify-center rounded-full bg-fg px-1 text-[9px] font-semibold text-ink">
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
