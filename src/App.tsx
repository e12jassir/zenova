import { MotionConfig } from "motion/react";
import { useEffect } from "react";
import { AccountModal } from "./components/AccountModal";
import { BootSplash } from "./components/BootSplash";
import { BrandMark, Wordmark } from "./components/Brand";
import { ConsoleGuide } from "./components/ConsoleGuide";
import { DetailsModal } from "./components/DetailsModal";
import { HoverPreview } from "./components/HoverPreview";
import { Player } from "./components/Player";
import { ProfileEditor } from "./components/ProfileEditor";
import { ProfileGate } from "./components/ProfileGate";
import { GUTTER } from "./components/Rail";
import { MobileNav } from "./components/Sidebar";
import { TopBar } from "./components/TopBar";
import { PinPrompt } from "./components/PinPrompt";
import { Toasts } from "./components/Toasts";
import { UniverseBackdrop } from "./components/UniverseBackdrop";
import { UpdateBanner } from "./components/UpdateBanner";
import { useDeviceSync } from "./lib/device";
import { canUseAndroidExoPlayer } from "./lib/android-player";
import { isNativeApp } from "./lib/api";
import { hover } from "./lib/hover";
import { initCloudSync } from "./lib/cloud";
import { navigate, useRoute, type Route } from "./lib/router";
import { useActiveProfile, useSettings } from "./lib/store";
import { useTvNavigation } from "./lib/tv-nav";
import { ui, uiStore } from "./lib/ui";
import { PLATFORMS } from "./lib/platforms";
import { usePalette } from "./lib/themes";
import { resolveProfileAtmosphere } from "./lib/universes";
import { useTvMode } from "./lib/tv-mode";
import { Brand } from "./pages/Brand";
import { Browse } from "./pages/Browse";
import { Categories, Genre } from "./pages/Categories";
import { Home } from "./pages/Home";
import { Me } from "./pages/Me";
import { MyList } from "./pages/MyList";
import { NewPopular } from "./pages/NewPopular";
import { Search } from "./pages/Search";
import { Settings } from "./pages/Settings";

function renderPage(route: Route) {
  switch (route.name) {
    case "home":
      return <Home />;
    case "movies":
      return <Browse type="movie" />;
    case "series":
      return <Browse type="series" />;
    case "new":
      return <NewPopular />;
    case "search":
      return <Search initial={route.q} />;
    case "list":
      return <MyList initialTab={route.tab} />;
    case "categories":
      return <Categories />;
    case "genre":
      return <Genre genre={route.genre} />;
    case "me":
      return <Me />;
    case "brand":
      return <Brand platform={route.platform} />;
    case "settings":
      return <Settings />;
  }
}

export default function App() {
  useTvNavigation();
  const tvMode = useTvMode();
  const profile = useActiveProfile();
  const settings = useSettings();
  useDeviceSync(settings.reduceMotion);
  const route = useRoute();
  const atmosphere = resolveProfileAtmosphere(profile, settings);
  // Brand pages borrow the platform's palette; everywhere else uses the profile's universe or theme.
  usePalette(
    profile && route.name === "brand"
      ? PLATFORMS[route.platform].palette
      : atmosphere.palette,
  );
  const paletteKey =
    profile && route.name === "brand" ? route.platform : atmosphere.key;
  const pageKey =
    route.name === "genre"
      ? `genre-${route.genre}`
      : route.name === "brand"
        ? `brand-${route.platform}`
        : route.name;

  useEffect(() => {
    initCloudSync();
  }, []);

  useEffect(() => {
    if (canUseAndroidExoPlayer()) return;

    const countModals = () => {
      const s = uiStore.get();
      return [
        s.details,
        s.profileEditor,
        s.pinRequest,
        s.accountModal,
        s.guideOpen,
        s.player,
      ].filter(Boolean).length;
    };

    let prevCount = countModals();
    let pushedCount = 0;
    let ignorePopCount = 0;
    let scheduledCleanup = false;

    const syncHistory = () => {
      const nextCount = countModals();
      if (nextCount === prevCount) return;

      if (nextCount > prevCount) {
        const delta = nextCount - prevCount;
        prevCount = nextCount;
        for (let i = 0; i < delta; i++) {
          history.pushState({ zenovaModal: true }, "", window.location.href);
          pushedCount++;
        }
        return;
      }

      const delta = prevCount - nextCount;
      prevCount = nextCount;

      if (ignorePopCount > 0) {
        ignorePopCount = Math.max(0, ignorePopCount - delta);
        return;
      }

      if (pushedCount > 0 && !scheduledCleanup) {
        const hashAtClose = window.location.hash;
        scheduledCleanup = true;
        queueMicrotask(() => {
          scheduledCleanup = false;
          if (window.location.hash !== hashAtClose) {
            pushedCount = 0;
            return;
          }
          const toPop = Math.min(pushedCount, Math.max(0, pushedCount - countModals()));
          if (toPop > 0 && (history.state as { zenovaModal?: boolean } | null)?.zenovaModal) {
            pushedCount -= toPop;
            ignorePopCount += toPop;
            history.go(-toPop);
          } else {
            pushedCount = Math.min(pushedCount, countModals());
          }
        });
      }
    };

    const onPopState = () => {
      if (ignorePopCount > 0) {
        ignorePopCount--;
        return;
      }
      const s = uiStore.get();
      const openCount = countModals();
      if (openCount === 0) {
        pushedCount = 0;
        return;
      }
      if (pushedCount > 0) pushedCount--;
      ignorePopCount++;
      if (s.player) ui.closePlayer();
      else if (s.pinRequest) ui.resolvePin(false);
      else if (s.guideOpen) ui.closeGuide();
      else if (s.accountModal) ui.closeAccountModal();
      else if (s.profileEditor) ui.closeProfileEditor();
      else if (s.details) ui.closeDetails();
      else ignorePopCount--;
    };

    const unsub = uiStore.subscribe(syncHistory);
    window.addEventListener("popstate", onPopState);
    return () => {
      unsub();
      window.removeEventListener("popstate", onPopState);
    };
  }, []);

  useEffect(() => {
    hover.close();
    window.scrollTo({ top: 0, behavior: "instant" as ScrollBehavior });
  }, [pageKey, profile?.id]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target instanceof Element ? e.target : null;
      if (target?.closest('input, textarea, select, [contenteditable="true"]')) return;
      const { details, player, profileEditor, pinRequest, accountModal } = uiStore.get();
      if (!profile || details || player || profileEditor || pinRequest || accountModal) return;
      if (e.key === "/") {
        e.preventDefault();
        navigate({ name: "search" });
      } else if (e.key === "g" || e.key === "G") {
        e.preventDefault();
        ui.toggleGuide();
      }
    };
    const onGuideEvent = () => {
      const { player, pinRequest, accountModal, profileEditor } = uiStore.get();
      if (!profile || player || pinRequest || accountModal || profileEditor) return;
      ui.toggleGuide();
    };
    window.addEventListener("keydown", onKey);
    window.addEventListener("zenova:toggle-guide", onGuideEvent);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("zenova:toggle-guide", onGuideEvent);
    };
  }, [profile]);

  return (
    <MotionConfig reducedMotion={settings.reduceMotion || tvMode ? "always" : "user"}>
      <BootSplash reduceMotion={settings.reduceMotion} />
      {!profile && <ProfileGate />}

      {profile && (
        <div
          key={profile.id}
          className="relative min-h-screen bg-ink"
        >
          <UniverseBackdrop
            bannerUrl={route.name === "brand" ? undefined : atmosphere.bannerUrl}
            motif={route.name === "brand" ? "default" : atmosphere.motif}
          />
          {/* Fast 120fps GPU radial theme transition wave when switching profiles or themes */}
          {!tvMode && (
            <div
              key={`${profile.id}-${paletteKey}`}
              className="theme-wash pointer-events-none fixed inset-0 z-[55] will-change-[transform,opacity]"
              style={{
                background: `radial-gradient(circle at 50% 42%, ${atmosphere.palette.accent}45 0%, ${atmosphere.palette.ink}e6 58%, ${atmosphere.palette.ink} 100%)`,
              }}
            />
          )}
          <MobileNav />
          <TopBar />
          <main className="relative z-[1] overflow-x-clip">
            <div key={pageKey} className={tvMode ? undefined : "page-enter"}>
              {renderPage(route)}
            </div>
            {!tvMode && !isNativeApp() && (
              <footer
                className={`hidden border-t border-line py-10 text-sm text-dim md:block ${GUTTER}`}
              >
                <div className="flex items-center justify-between gap-6">
                  <div className="flex items-center gap-3">
                    <BrandMark className="size-5" />
                    <Wordmark className="text-base text-fg" />
                    <span className="text-xs text-dim">· Streaming de alta fidelidad</span>
                  </div>
                  <nav
                    aria-label="Enlaces del pie de página"
                    className="flex items-center gap-5 text-xs font-medium text-muted"
                  >
                    {(
                      [
                        ["home", "Inicio"],
                        ["movies", "Películas"],
                        ["series", "Series"],
                        ["new", "Novedades"],
                        ["list", "Mi lista"],
                      ] as const
                    ).map(([name, text]) => (
                      <button
                        key={name}
                        type="button"
                        onClick={() => navigate({ name })}
                        className="transition hover:text-fg"
                      >
                        {text}
                      </button>
                    ))}
                  </nav>
                </div>
              </footer>
            )}
          </main>
          {!tvMode && <HoverPreview />}
          <DetailsModal />
          <Player />
        </div>
      )}

      <ProfileEditor />
      <PinPrompt />
      <ConsoleGuide />
      <AccountModal />
      <UpdateBanner />
      <Toasts />
    </MotionConfig>
  );
}
