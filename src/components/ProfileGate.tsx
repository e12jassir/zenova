import { motion } from "motion/react";
import {
  Cloud,
  CloudOff,
  Lock,
  LogOut,
  Pencil,
  Plus,
  RefreshCw,
} from "lucide-react";
import { useEffect, useState } from "react";
import { getCatalog } from "../lib/cinemeta";
import { cloudActions, useCloud } from "../lib/cloud";
import { cx } from "../lib/format";
import { actions, useProfileAtmospheres, useProfiles } from "../lib/store";
import { applyPalette, THEMES } from "../lib/themes";
import { useTvMode } from "../lib/tv-mode";
import { ui } from "../lib/ui";
import type { Profile } from "../lib/types";
import { Avatar } from "./Avatar";
import { BrandMark, Wordmark } from "./Brand";
import { CloudAuthForm } from "./CloudAuthForm";
import { UniverseBackdrop } from "./UniverseBackdrop";

const MAX_PROFILES = 5;

export function ProfileGate() {
  const profiles = useProfiles();
  const profileAtmospheres = useProfileAtmospheres();
  const cloud = useCloud();
  const tvMode = useTvMode();
  const [manage, setManage] = useState(false);
  const [entering, setEntering] = useState<string | null>(null);
  const [previewId, setPreviewId] = useState<string | null>(null);

  const showAuthWelcome = !cloud.token && !cloud.guestMode && profiles.length === 0;
  const activePreviewId = previewId ?? profiles[0]?.id;
  const activePreviewAtm = activePreviewId ? profileAtmospheres[activePreviewId] : undefined;

  useEffect(() => {
    applyPalette(activePreviewAtm?.palette ?? THEMES.ember.palette);
  }, [activePreviewAtm]);

  const enter = (p: Profile) => {
    if (entering) return;
    setEntering(p.id);
    window.setTimeout(() => {
      actions.selectProfile(p.id);
      window.scrollTo(0, 0);
    }, tvMode ? 60 : 200);
  };

  const pick = (p: Profile) => {
    if (manage) return ui.editProfile(p.id);
    if (p.pin) return ui.requestPin(p.id, () => enter(p));
    enter(p);
  };

  if (showAuthWelcome) {
    return <AuthWelcome />;
  }

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0, scale: 1.03 }}
      transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
      className="fixed inset-0 z-[80] flex flex-col overflow-y-auto bg-ink pt-[var(--safe-top)] pb-[var(--safe-bottom)]"
      style={{
        backgroundImage:
          "radial-gradient(ellipse 68% 42% at 50% 0%, var(--zen-aura-1), transparent 72%)",
      }}
    >
      <UniverseBackdrop
        bannerUrl={activePreviewAtm?.bannerUrl}
        motif={activePreviewAtm?.motif ?? "default"}
        intensity="gate"
      />

      <header className="relative z-10 flex flex-wrap items-center justify-between gap-4 px-5 py-5 sm:px-12">
        <div className="flex items-center gap-2.5">
          <BrandMark className="size-8" />
          <Wordmark className="text-xl sm:text-2xl" />
        </div>

        {cloud.username ? (
          <div className="flex items-center gap-2">
            <span className="inline-flex min-h-10 items-center gap-2 rounded-full border border-white/10 bg-white/[0.05] px-3.5 py-1.5 text-xs font-semibold text-fg backdrop-blur-md">
              {cloud.syncing ? (
                <RefreshCw className="size-3.5 animate-spin text-accent" />
              ) : cloud.error ? (
                <CloudOff className="size-3.5 text-danger" />
              ) : (
                <Cloud className="size-3.5 text-accent" />
              )}
              <span>@{cloud.username}</span>
            </span>
            <button
              type="button"
              onClick={() => {
                cloudActions.logout();
                setManage(false);
                ui.toast("Sesión cerrada en este dispositivo");
              }}
              title="Cerrar sesión de cuenta"
              className="inline-flex min-h-10 items-center gap-1.5 rounded-full border border-white/10 bg-white/[0.04] px-3.5 py-1.5 text-xs font-semibold text-muted transition hover:border-white/25 hover:text-fg"
            >
              <LogOut className="size-3.5" />
              <span className="hidden sm:inline">Salir</span>
            </button>
          </div>
        ) : (
          <button
            type="button"
            onClick={() => ui.openAccountModal("login")}
            className="inline-flex min-h-10 items-center gap-2 rounded-full border border-white/12 bg-white/[0.06] px-4 py-1.5 text-xs font-semibold text-fg backdrop-blur-md transition hover:bg-white/[0.12]"
          >
            <Cloud className="size-3.5 text-accent" />
            <span>Iniciar sesión</span>
          </button>
        )}
      </header>

      {/* Pure Minimalist Console Login — Circular Character Portraits (PS5 / Xbox / Disney+ / Netflix) */}
      <div className="relative z-10 flex flex-1 flex-col items-center justify-center px-6 pb-14">
        <motion.h1
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.55, ease: [0.22, 1, 0.36, 1] }}
          className="display mb-2.5 text-center text-[2rem] tracking-[-0.03em] sm:text-[3rem]"
        >
          {profiles.length === 0
            ? "Crea tu perfil"
            : manage
              ? "Editar perfiles"
              : "¿Quién está viendo?"}
        </motion.h1>
        <p className="mb-11 max-w-md text-center text-[13.5px] text-muted sm:text-sm">
          {profiles.length === 0
            ? cloud.username
              ? `Bienvenido, @${cloud.username}. Elige tu personaje para comenzar.`
              : "Elige un personaje o conecta tu cuenta para sincronizar progreso y temas."
            : manage
              ? "Toca un perfil para cambiar su personaje, nombre o PIN."
              : activePreviewAtm?.universe
                ? `${activePreviewAtm.universe.characterName} · ${activePreviewAtm.universe.name}`
                : "Selecciona tu perfil para entrar"}
        </p>

        <ul
          data-tv-row="profile-gate"
          className="flex max-w-4xl flex-wrap items-start justify-center gap-7 sm:gap-10"
        >
          {profiles.map((p) => {
            const atm = profileAtmospheres[p.id];
            const isSelected = activePreviewId === p.id;
            const ringColor = atm?.palette.accent ?? THEMES.ember.palette.accent;

            return (
              <li key={p.id} className="w-[108px] sm:w-[132px]">
                <button
                  type="button"
                  onClick={() => pick(p)}
                  onMouseEnter={() => setPreviewId(p.id)}
                  onFocus={() => setPreviewId(p.id)}
                  className={cx(
                    "group/p flex w-full flex-col items-center text-center outline-none transition duration-300",
                    entering === p.id && "scale-105",
                    entering && entering !== p.id && "opacity-25",
                  )}
                >
                  <div
                    className={cx(
                      "relative rounded-full p-[3px] transition-transform duration-300 ease-[var(--ease-spring)] group-hover/p:scale-108 group-focus-visible/p:scale-108",
                    )}
                    style={{
                      boxShadow: isSelected
                        ? `0 0 0 2.5px ${ringColor}, 0 18px 38px -12px ${ringColor}66`
                        : "0 0 0 1.5px rgba(255,255,255,0.14)",
                    }}
                  >
                    <Avatar
                      index={p.avatar}
                      imageUrl={p.avatarImage}
                      universeId={p.universeId}
                      alt={p.name}
                      rounded="rounded-full"
                      className="size-[96px] sm:size-[120px]"
                    />

                    {manage && (
                      <span className="absolute inset-0 flex items-center justify-center rounded-full bg-black/55 text-white backdrop-blur-[2px]">
                        <Pencil className="size-6" />
                      </span>
                    )}

                    {p.pin && !manage && (
                      <span
                        title="Protegido con PIN"
                        className="absolute right-0.5 bottom-0.5 flex size-7 items-center justify-center rounded-full border border-white/15 bg-ink text-fg shadow-lg"
                      >
                        <Lock className="size-3.5" />
                      </span>
                    )}
                  </div>

                  <span
                    className={cx(
                      "mt-3.5 block max-w-full truncate text-sm font-semibold tracking-[-0.01em] transition-colors sm:text-base",
                      isSelected ? "text-fg" : "text-muted group-hover/p:text-fg",
                    )}
                  >
                    {p.name}
                  </span>

                  {p.kids ? (
                    <span className="mt-1 rounded-full bg-accent/20 px-2.5 py-0.5 text-[10px] font-bold text-accent">
                      Infantil
                    </span>
                  ) : atm?.universe ? (
                    <span className="mt-0.5 block max-w-full truncate text-[11px] font-medium text-dim">
                      {atm.universe.characterName}
                    </span>
                  ) : null}
                </button>
              </li>
            );
          })}

          {profiles.length < MAX_PROFILES && !entering && (
            <li className="w-[108px] sm:w-[132px]">
              <button
                type="button"
                onClick={() => ui.editProfile(null)}
                className="group/p flex w-full flex-col items-center text-center outline-none"
              >
                <span className="flex size-[102px] items-center justify-center rounded-full border border-white/15 bg-white/[0.04] text-muted transition duration-300 ease-[var(--ease-spring)] group-hover/p:scale-108 group-hover/p:border-white/35 group-hover/p:bg-white/[0.08] group-hover/p:text-fg sm:size-[126px]">
                  <Plus className="size-8" strokeWidth={1.75} />
                </span>
                <span className="mt-3.5 block text-sm font-semibold text-muted transition group-hover/p:text-fg sm:text-base">
                  Agregar
                </span>
              </button>
            </li>
          )}
        </ul>

        {profiles.length > 0 && (
          <button
            type="button"
            onClick={() => setManage((m) => !m)}
            className={cx(
              "mt-12 min-h-10 rounded-full border px-6 py-2 text-xs font-semibold tracking-wide transition",
              manage
                ? "border-fg bg-fg text-ink"
                : "border-white/14 bg-white/[0.04] text-muted hover:border-white/30 hover:text-fg",
            )}
          >
            {manage ? "Listo" : "Editar perfiles"}
          </button>
        )}
      </div>
    </motion.div>
  );
}

function AuthWelcome() {
  const tvMode = useTvMode();
  const [mode, setMode] = useState<"login" | "register">("login");
  const [loading, setLoading] = useState(false);
  const [posters, setPosters] = useState<string[]>([]);

  useEffect(() => {
    if (tvMode) return;
    let alive = true;
    getCatalog({ type: "movie", catalog: "top" })
      .then((items) => {
        if (!alive) return;
        setPosters(items.map((x) => x.poster).filter(Boolean).slice(0, 18));
      })
      .catch(() => {
        /* fallback to ambient gradient if offline */
      });
    return () => {
      alive = false;
    };
  }, [tvMode]);

  return (
    <div className="fixed inset-0 z-[80] flex flex-col overflow-y-auto bg-ink pt-[var(--safe-top)] pb-[var(--safe-bottom)]">
      <div className="pointer-events-none fixed inset-0 overflow-hidden select-none">
        {!tvMode && posters.length > 0 && (
          <div className="grid h-full w-full -rotate-6 scale-110 grid-cols-3 gap-3 opacity-25 sm:grid-cols-5 md:grid-cols-6">
            {posters.map((src, i) => (
              <div key={i} className="aspect-[2/3] overflow-hidden rounded-xl bg-surface">
                <img src={src} alt="" loading="lazy" className="size-full object-cover opacity-80" />
              </div>
            ))}
          </div>
        )}
        <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_center,rgba(9,8,7,0.55)_0%,rgba(9,8,7,0.94)_72%,var(--color-ink)_100%)]" />
        <div className="absolute inset-0 bg-gradient-to-b from-ink/85 via-ink/45 to-ink" />
      </div>

      <header className="relative flex items-center justify-between px-5 py-5 sm:px-12">
        <div className="flex items-center gap-2.5">
          <BrandMark className="size-8" />
          <Wordmark className="text-xl sm:text-2xl" />
        </div>
        <button
          type="button"
          disabled={loading}
          onClick={() => {
            cloudActions.enterGuest();
            ui.toast("Modo invitado");
          }}
          className="min-h-10 rounded-full border border-white/14 bg-white/[0.06] px-4 py-2 text-xs font-semibold text-fg backdrop-blur-md transition hover:bg-white/[0.12]"
        >
          Entrar sin cuenta
        </button>
      </header>

      <div className="relative flex flex-1 items-center justify-center px-4 pb-12">
        <div className="w-full max-w-[410px] rounded-3xl border border-white/10 bg-raised/95 p-6 shadow-2xl backdrop-blur-xl sm:p-9">
          <h1 className="mb-6 display text-center text-2xl tracking-tight sm:text-3xl">
            {mode === "login" ? "Iniciar sesión" : "Crear cuenta"}
          </h1>

          <CloudAuthForm
            mode={mode}
            onModeChange={setMode}
            loading={loading}
            onLoadingChange={setLoading}
            submitLabel={mode === "login" ? "Entrar" : "Crear cuenta"}
          />

          <div className="mt-6 border-t border-line pt-5">
            <button
              type="button"
              disabled={loading}
              onClick={() => {
                cloudActions.enterGuest();
                ui.toast("Modo invitado");
              }}
              className="min-h-11 w-full rounded-full border border-white/12 bg-white/[0.04] py-2.5 text-center text-xs font-semibold text-muted transition hover:bg-white/[0.08] hover:text-fg"
            >
              Continuar como invitado
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
