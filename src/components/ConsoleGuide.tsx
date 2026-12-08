import { AnimatePresence, motion } from "motion/react";
import {
  Cloud,
  CloudOff,
  Lock,
  Pencil,
  Play,
  Plus,
  Settings,
  UserRound,
  Users,
  Volume2,
  X,
} from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { useCloud } from "../lib/cloud";
import { cx } from "../lib/format";
import { useKidsFilter } from "../lib/hooks";
import { EASE_SPRING } from "../lib/motion";
import { navigate } from "../lib/router";
import { actions, useActiveProfile, useProfileData, useProfiles } from "../lib/store";
import { THEMES, type ThemeId } from "../lib/themes";
import { useTvMode } from "../lib/tv-mode";
import type { MediaItem, PreferredAudio } from "../lib/types";
import { resolveProfileAtmosphere } from "../lib/universes";
import { ui, useUi } from "../lib/ui";
import { Avatar } from "./Avatar";
import { switchToProfile } from "./Sidebar";
import { SmartImage } from "./SmartImage";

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

const AUDIO_OPTIONS: Array<{ id: PreferredAudio; label: string }> = [
  { id: "latino", label: "Latino" },
  { id: "castellano", label: "Castellano" },
  { id: "original", label: "Original" },
];

export function ConsoleGuide() {
  const open = useUi((s) => s.guideOpen);
  const profile = useActiveProfile();
  if (!profile) return null;
  return <AnimatePresence>{open && <GuidePanel />}</AnimatePresence>;
}

function GuidePanel() {
  const tvMode = useTvMode();
  const profile = useActiveProfile();
  const profiles = useProfiles();
  const data = useProfileData();
  const cloud = useCloud();
  const kidsFilter = useKidsFilter();
  const clock = useClock24();

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") ui.closeGuide();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const quickResume = useMemo(() => {
    const items = Object.entries(data.progress)
      .filter(([id, p]) => !p.completed && data.meta[id] && p.position > 15)
      .sort((a, b) => b[1].updatedAt - a[1].updatedAt)
      .map(([id, prog]) => ({ item: data.meta[id] as MediaItem, prog }));
    const allowed = new Set(kidsFilter(items.map((x) => x.item)).map((i) => i.id));
    return items.filter((x) => allowed.has(x.item.id)).slice(0, 3);
  }, [data.progress, data.meta, kidsFilter]);

  if (!profile) return null;

  const atmosphere = resolveProfileAtmosphere(profile, data.settings);
  const activeTheme = data.settings.theme ?? "ember";
  const activeAudio = data.settings.playbackPrefs.audio;

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.2 }}
      className={cx(
        "fixed inset-0 z-[105] flex justify-start",
        tvMode ? "bg-black/85 p-5" : "bg-black/65 backdrop-blur-md sm:p-4",
      )}
      onClick={(e) => e.target === e.currentTarget && ui.closeGuide()}
      role="dialog"
      aria-modal="true"
      aria-label="Centro rápido de Zenova"
    >
      <motion.aside
        initial={{ x: -28, opacity: 0 }}
        animate={{ x: 0, opacity: 1 }}
        exit={{ x: -24, opacity: 0 }}
        transition={{ duration: 0.28, ease: EASE_SPRING }}
        className="material-thick flex h-full w-full max-w-[380px] flex-col overflow-y-auto p-5 pb-[calc(1.25rem+var(--safe-bottom))] pt-[max(1.25rem,var(--safe-top))] shadow-[0_30px_80px_-20px_rgb(0_0_0/0.95)] sm:rounded-[28px]"
      >
        {/* Header: Circular Character Identity + Clock + Close */}
        <div
          data-tv-row="guide-head"
          className="flex items-center justify-between gap-3 pb-4"
        >
          <div className="flex min-w-0 items-center gap-3">
            <span className="rounded-full shadow-[0_0_0_1px_rgb(255_255_255/0.18)]">
              <Avatar
                index={profile.avatar}
                avatarId={profile.avatarId}
                imageUrl={profile.avatarImage}
                universeId={profile.universeId}
                alt={profile.name}
                rounded="rounded-full"
                className="size-12"
              />
            </span>
            <div className="min-w-0">
              <div className="truncate text-[17px] font-semibold tracking-[-0.02em] text-fg">{profile.name}</div>
              {atmosphere.universe && (
                <div className="truncate text-xs font-medium text-fg/60">
                  {atmosphere.universe.characterName} · {atmosphere.universe.name}
                </div>
              )}
              <div className="mt-0.5 flex items-center gap-1.5 text-[11px] text-muted">
                {cloud.username ? (
                  <>
                    {cloud.error ? (
                      <CloudOff className="size-3 text-danger" />
                    ) : (
                      <Cloud className="size-3 text-fg/60" />
                    )}
                    <span className="truncate">@{cloud.username}</span>
                  </>
                ) : (
                  <span>Local</span>
                )}
                <span>·</span>
                <span className="numeric font-semibold text-fg/85">{clock}</span>
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={() => ui.closeGuide()}
            aria-label="Cerrar menú"
            className="flex size-9 shrink-0 items-center justify-center rounded-full bg-white/[0.08] text-fg/70 transition-[background-color,color,transform] duration-200 hover:bg-white/[0.14] hover:text-fg active:scale-95"
          >
            <X className="size-4" />
          </button>
        </div>

        {/* Quick Actions */}
        <div data-tv-row="guide-actions" className="grid grid-cols-2 gap-2 pt-2">
          <button
            type="button"
            onClick={() => {
              ui.closeGuide();
              navigate({ name: "me" });
            }}
            className="flex min-h-10 items-center justify-center gap-2 rounded-2xl bg-white/[0.06] px-3 py-2 text-[13px] font-medium text-fg transition-[background-color,transform] duration-200 hover:bg-white/[0.1] active:scale-[0.98]"
          >
            <UserRound className="size-3.5 text-fg/60" />
            <span>Mi perfil</span>
          </button>
          <button
            type="button"
            onClick={() => {
              ui.closeGuide();
              navigate({ name: "settings" });
            }}
            className="flex min-h-10 items-center justify-center gap-2 rounded-2xl bg-white/[0.06] px-3 py-2 text-[13px] font-medium text-fg transition-[background-color,transform] duration-200 hover:bg-white/[0.1] active:scale-[0.98]"
          >
            <Settings className="size-3.5 text-fg/60" />
            <span>Ajustes</span>
          </button>
        </div>

        {/* Quick Resume (Xbox Series X|S style) */}
        {quickResume.length > 0 && (
          <section className="mt-6">
            <h3 className="eyebrow mb-3 text-fg/45">Quick Resume</h3>
            <div className="space-y-2">
              {quickResume.map(({ item, prog }) => {
                const pct = prog.duration
                  ? Math.max(4, Math.min(100, Math.round((prog.position / prog.duration) * 100)))
                  : 0;
                const mins = Math.max(1, Math.round((prog.duration - prog.position) / 60));
                return (
                  <div key={item.id} data-tv-row={`guide-qr-${item.id}`}>
                    <button
                      type="button"
                      onClick={() => {
                        ui.closeGuide();
                        ui.play(
                          item,
                          prog.season && prog.episode
                            ? { season: prog.season, episode: prog.episode }
                            : undefined,
                        );
                      }}
                      className="flex w-full items-center gap-3 rounded-2xl bg-white/[0.05] p-2 text-left transition-[background-color] duration-200 hover:bg-white/[0.09]"
                    >
                      <span className="relative h-12 w-20 shrink-0 overflow-hidden rounded-xl bg-surface">
                        <SmartImage
                          src={item.background}
                          slot="card-landscape"
                          alt=""
                          className="size-full object-cover"
                        />
                        <span className="absolute inset-0 flex items-center justify-center bg-black/35">
                          <Play className="size-4 fill-fg text-fg" />
                        </span>
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-[13.5px] font-medium text-fg">
                          {item.title}
                        </span>
                        <span className="numeric block text-[11px] text-muted">
                          {prog.season ? `T${prog.season}:E${prog.episode} · ` : ""}
                          {mins} min restantes
                        </span>
                        <span className="mt-1.5 block h-1 w-full overflow-hidden rounded-full bg-white/15">
                          <span
                            className="block h-full origin-left bg-accent"
                            style={{ transform: `scaleX(${pct / 100})` }}
                          />
                        </span>
                      </span>
                    </button>
                  </div>
                );
              })}
            </div>
          </section>
        )}

        {/* Audio Priority */}
        <section className="mt-6">
          <div className="eyebrow mb-3 flex items-center gap-1.5 text-fg/45">
            <Volume2 className="size-3 text-fg/45" />
            <span>Audio preferido</span>
          </div>
          <div data-tv-row="guide-audio" className="grid grid-cols-3 gap-1 rounded-full bg-white/[0.06] p-1">
            {AUDIO_OPTIONS.map((opt) => {
              const selected = activeAudio === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  aria-pressed={selected}
                  onClick={() => {
                    actions.updateSettings({
                      playbackPrefs: { ...data.settings.playbackPrefs, audio: opt.id },
                    });
                    ui.toast(`Audio: ${opt.label}`, "accent");
                  }}
                  className={cx(
                    "min-h-9 rounded-full px-2 text-[13px] font-medium transition-[background-color,color] duration-200",
                    selected
                      ? "bg-fg text-ink"
                      : "text-muted hover:text-fg",
                  )}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>
        </section>

        {/* Character Atmosphere & Preset Themes */}
        <section className="mt-6">
          <h3 className="eyebrow mb-3 text-fg/45">Tema visual</h3>
          {atmosphere.universe && (
            <div data-tv-row="guide-universe-theme" className="mb-2">
              <button
                type="button"
                aria-pressed={atmosphere.usingUniverseTheme}
                onClick={() => {
                  actions.updateSettings({ followUniverseTheme: true });
                  ui.toast(`Tema de ${atmosphere.universe?.characterName}`, "accent");
                }}
                className={cx(
                  "flex min-h-10 w-full items-center justify-between gap-2.5 rounded-2xl px-3.5 text-[13px] font-medium transition-[background-color,color,box-shadow] duration-200",
                  atmosphere.usingUniverseTheme
                    ? "bg-white/[0.12] text-fg shadow-[inset_0_0_0_1px_rgb(255_255_255/0.22)]"
                    : "bg-white/[0.05] text-fg/65 hover:text-fg",
                )}
              >
                <span className="flex min-w-0 items-center gap-2">
                  <span
                    className="size-3 shrink-0 rounded-full"
                    style={{ background: atmosphere.universe.palette.accent }}
                  />
                  <span className="truncate">
                    Personaje: {atmosphere.universe.characterName}
                  </span>
                </span>
                <span className="shrink-0 text-[11px] font-medium text-fg/55">
                  {atmosphere.usingUniverseTheme ? "Activo" : "Usar"}
                </span>
              </button>
            </div>
          )}
          <div data-tv-row="guide-themes" className="grid grid-cols-3 gap-1.5">
            {(Object.keys(THEMES) as ThemeId[]).map((tid) => {
              const t = THEMES[tid];
              const active = !atmosphere.usingUniverseTheme && activeTheme === tid;
              return (
                <button
                  key={tid}
                  type="button"
                  aria-pressed={active}
                  onClick={() => {
                    actions.updateSettings({ theme: tid, followUniverseTheme: false });
                    ui.toast(`Tema ${t.name}`, "accent");
                  }}
                  className={cx(
                    "flex min-h-10 items-center gap-2 rounded-2xl px-3 text-[13px] font-medium transition-[background-color,color,box-shadow] duration-200",
                    active
                      ? "bg-white/[0.12] text-fg shadow-[inset_0_0_0_1px_rgb(255_255_255/0.22)]"
                      : "bg-white/[0.05] text-fg/65 hover:text-fg",
                  )}
                >
                  <span
                    className="size-2.5 shrink-0 rounded-full"
                    style={{ background: t.palette.accent }}
                  />
                  <span className="truncate">
                    {tid === "midnight" ? "OLED" : t.name.split(" ")[0]}
                  </span>
                </button>
              );
            })}
          </div>
        </section>

        {/* Circular Profile Switcher */}
        <section className="mt-6">
          <h3 className="eyebrow mb-3 text-fg/45">Cambiar perfil</h3>
          {profiles.filter((p) => p.id !== profile.id).length > 0 && (
            <div data-tv-row="guide-profiles" className="mb-3 flex flex-wrap gap-3">
              {profiles
                .filter((p) => p.id !== profile.id)
                .map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => {
                      ui.closeGuide();
                      switchToProfile(p);
                    }}
                    className="round-picker group flex flex-col items-center gap-1.5 text-center transition-transform duration-150 active:scale-95"
                  >
                    <span
                      data-round-ring
                      className="relative rounded-full p-[2px] ring-1 ring-white/20 transition-all duration-300 ease-[var(--ease-spring)] group-hover:scale-105 group-hover:ring-white/50"
                    >
                      <Avatar
                        index={p.avatar}
                        avatarId={p.avatarId}
                        imageUrl={p.avatarImage}
                        universeId={p.universeId}
                        alt={p.name}
                        rounded="rounded-full"
                        className="size-11"
                      />
                      {p.pin && (
                        <span className="absolute right-0 bottom-0 flex size-4 items-center justify-center rounded-full bg-ink text-dim ring-1 ring-white/15">
                          <Lock className="size-2.5" />
                        </span>
                      )}
                    </span>
                    <span className="max-w-[64px] truncate text-[11px] font-medium text-muted group-hover:text-fg">
                      {p.name}
                    </span>
                  </button>
                ))}
            </div>
          )}

          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => {
                ui.closeGuide();
                ui.editProfile(profile.id);
              }}
              className="flex min-h-10 items-center justify-center gap-1.5 rounded-2xl bg-white/[0.06] px-3 text-[13px] font-medium text-fg transition-[background-color,transform] duration-200 hover:bg-white/[0.1] active:scale-[0.98]"
            >
              <Pencil className="size-3.5 text-fg/60" />
              <span>Personaje</span>
            </button>
            <button
              type="button"
              onClick={() => {
                ui.closeGuide();
                actions.signOut();
              }}
              className="flex min-h-10 items-center justify-center gap-1.5 rounded-2xl bg-white/[0.06] px-3 text-[13px] font-medium text-fg/70 transition-[background-color,color,transform] duration-200 hover:bg-white/[0.1] hover:text-fg active:scale-[0.98]"
            >
              <Users className="size-3.5" />
              <span>Todos</span>
            </button>
          </div>

          {profiles.length < 5 && (
            <button
              type="button"
              onClick={() => {
                ui.closeGuide();
                ui.editProfile(null);
              }}
              className="mt-2 flex min-h-10 w-full items-center justify-center gap-1.5 rounded-2xl border border-dashed border-white/15 px-3 text-[13px] font-medium text-fg/75 transition-[background-color,color] duration-200 hover:bg-white/[0.05] hover:text-fg"
            >
              <Plus className="size-3.5" />
              <span>Nuevo perfil</span>
            </button>
          )}
        </section>
      </motion.aside>
    </motion.div>
  );
}
