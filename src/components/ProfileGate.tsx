import { motion } from "motion/react";
import {
  ArrowLeft,
  CheckCircle2,
  Cloud,
  CloudOff,
  Loader2,
  Lock,
  LogOut,
  Pencil,
  Plus,
  QrCode,
  RefreshCw,
  Tv,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { getCatalog } from "../lib/cinemeta";
import { cloudActions, useCloud } from "../lib/cloud";
import {
  buildPairUrl,
  completeDeviceLogin,
  createDeviceCode,
  encodeQrMatrix,
  formatDeviceCode,
  getPairHostLabel,
  pollDeviceCode,
  qrMatrixToSvg,
  type DeviceCodeSession,
} from "../lib/device-auth";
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
  const [manage, setManage] = useState(false);
  const [entering, setEntering] = useState<string | null>(null);
  const [previewId, setPreviewId] = useState<string | null>(null);

  const showAuthWelcome = !cloud.token && !cloud.guestMode && profiles.length === 0;
  const activePreviewId = previewId ?? profiles[0]?.id;
  const activePreviewAtm = activePreviewId ? profileAtmospheres[activePreviewId] : undefined;

  useEffect(() => {
    applyPalette(activePreviewAtm?.palette ?? THEMES.ember.palette);
  }, [activePreviewAtm]);

  useEffect(() => {
    const onGateBack = (e: Event) => {
      if (manage) {
        e.preventDefault();
        setManage(false);
      }
    };
    window.addEventListener("zenova:gate-back", onGateBack);
    return () => window.removeEventListener("zenova:gate-back", onGateBack);
  }, [manage]);

  const enter = (p: Profile) => {
    if (entering) return;
    setEntering(p.id);
    actions.selectProfile(p.id);
    window.scrollTo(0, 0);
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
    <div
      className="fixed inset-0 z-[80] flex flex-col overflow-y-auto bg-ink pt-[var(--safe-top)] pb-[var(--safe-bottom)]"
    >
      {/* Fast GPU-only theme aura wash when switching/hovering between profiles */}
      <div
        key={activePreviewAtm?.key ?? "ember"}
        className="pointer-events-none fixed inset-0 transition-opacity duration-300 ease-[cubic-bezier(0.23,1,0.32,1)]"
        style={{
          background: `radial-gradient(ellipse 74% 52% at 50% 0%, ${activePreviewAtm?.palette.aura1 ?? THEMES.ember.palette.aura1}, transparent 72%), radial-gradient(circle 48vmax at 50% 48%, ${activePreviewAtm?.palette.accent ?? THEMES.ember.palette.accent}18, transparent 70%)`,
        }}
      />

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
            <span className="inline-flex min-h-10 items-center gap-2 rounded-full bg-white/[0.07] shadow-[inset_0_0_0_1px_rgb(255_255_255/0.06)] px-3.5 py-1.5 text-[13px] font-medium text-fg backdrop-blur-md">
              {cloud.syncing ? (
                <RefreshCw className="size-3.5 animate-spin text-fg/70" />
              ) : cloud.error ? (
                <CloudOff className="size-3.5 text-danger" />
              ) : (
                <Cloud className="size-3.5 text-fg/70" />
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
              className="inline-flex min-h-10 items-center gap-1.5 rounded-full bg-white/[0.07] shadow-[inset_0_0_0_1px_rgb(255_255_255/0.06)] px-3.5 py-1.5 text-[13px] font-medium text-muted transition hover:text-fg"
            >
              <LogOut className="size-3.5" />
              <span className="hidden sm:inline">Salir</span>
            </button>
          </div>
        ) : (
          <button
            type="button"
            onClick={() => ui.openAccountModal("login")}
            className="inline-flex min-h-10 items-center gap-2 rounded-full bg-white/[0.07] shadow-[inset_0_0_0_1px_rgb(255_255_255/0.06)] px-4 py-1.5 text-[13px] font-medium text-fg backdrop-blur-md transition hover:bg-white/[0.12]"
          >
            <Cloud className="size-3.5 text-fg/70" />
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
                    "round-picker group/p flex w-full flex-col items-center text-center outline-none transition-transform duration-150 ease-[cubic-bezier(0.23,1,0.32,1)] active:scale-95",
                    entering === p.id && "scale-105",
                    entering && entering !== p.id && "opacity-25",
                  )}
                >
                  <div
                    data-round-ring
                    className="relative rounded-full p-[3.5px] transition-transform duration-200 ease-[cubic-bezier(0.23,1,0.32,1)] group-hover/p:scale-106 will-change-transform"
                    style={{
                      boxShadow: isSelected
                        ? `0 0 0 2.5px ${ringColor}, 0 14px 32px -10px ${ringColor}77`
                        : "0 0 0 1.5px rgba(255,255,255,0.14)",
                    }}
                  >
                    <Avatar
                      index={p.avatar}
                      avatarId={p.avatarId}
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
                    <span className="mt-1 rounded-full bg-white/[0.08] px-2.5 py-0.5 text-[10px] font-semibold text-fg/70">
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
                className="round-picker group/p flex w-full flex-col items-center text-center outline-none transition-transform duration-150 active:scale-95"
              >
                <span
                  data-round-ring
                  className="flex size-[102px] items-center justify-center rounded-full bg-white/[0.07] shadow-[inset_0_0_0_1px_rgb(255_255_255/0.06)] text-muted transition-all duration-300 ease-[cubic-bezier(0.23,1,0.32,1)] group-hover/p:scale-108 group-hover/p:border-white/35 group-hover/p:bg-white/[0.08] group-hover/p:text-fg sm:size-[126px]"
                >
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
              "mt-12 min-h-10 rounded-full border px-6 py-2 text-[13px] font-medium tracking-wide transition",
              manage
                ? "border-fg bg-fg text-ink"
                : "border-white/14 bg-white/[0.04] text-muted hover:border-white/30 hover:text-fg",
            )}
          >
            {manage ? "Listo" : "Editar perfiles"}
          </button>
        )}
      </div>
    </div>
  );
}

function AuthWelcome() {
  const tvMode = useTvMode();
  const [mode, setMode] = useState<"login" | "register">("login");
  const [loading, setLoading] = useState(false);
  const [tvLoginOpen, setTvLoginOpen] = useState(false);
  const [posters, setPosters] = useState<string[]>([]);

  useEffect(() => {
    if (!tvLoginOpen) return;
    const onGateBack = (e: Event) => {
      e.preventDefault();
      setTvLoginOpen(false);
    };
    window.addEventListener("zenova:gate-back", onGateBack);
    return () => window.removeEventListener("zenova:gate-back", onGateBack);
  }, [tvLoginOpen]);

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

  const tvCodeTrigger = (
    <button
      type="button"
      disabled={loading}
      autoFocus={tvMode && !tvLoginOpen}
      onClick={() => setTvLoginOpen(true)}
      className={cx(
        "inline-flex min-h-12 w-full items-center justify-center gap-2.5 rounded-2xl border px-4 py-3 text-sm font-semibold backdrop-blur-md transition-[transform,background-color,border-color,color] duration-180 ease-[cubic-bezier(0.23,1,0.32,1)] active:scale-[0.97] disabled:opacity-40",
        tvMode
          ? "border-white/20 bg-white/[0.08] text-fg shadow-[0_16px_36px_-14px_rgb(0_0_0/0.85)] hover:border-white/30 hover:bg-white/[0.12]"
          : "border-white/12 bg-white/[0.05] text-fg hover:border-white/24 hover:bg-white/[0.09]",
      )}
    >
      <QrCode className="size-4 text-fg/70" />
      <span>Entrar con TV / Código QR</span>
    </button>
  );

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
          className="min-h-10 rounded-full bg-white/[0.07] shadow-[inset_0_0_0_1px_rgb(255_255_255/0.06)] px-4 py-2 text-[13px] font-medium text-fg backdrop-blur-md transition-[transform,background-color] duration-150 ease-[cubic-bezier(0.23,1,0.32,1)] hover:bg-white/[0.12] active:scale-[0.97]"
        >
          Entrar sin cuenta
        </button>
      </header>

      <div className="relative flex flex-1 items-center justify-center px-4 pb-12">
        <div
          className={cx(
            "material-thick w-full rounded-[28px] p-7 shadow-[0_40px_100px_-30px_rgb(0_0_0/0.95)] sm:p-10",
            tvLoginOpen ? "max-w-[460px]" : "max-w-[410px]",
          )}
        >
          {tvLoginOpen ? (
            <TvDeviceLoginPanel onBack={() => setTvLoginOpen(false)} />
          ) : (
            <>
              <h1 className="mb-6 display text-center text-2xl tracking-tight sm:text-3xl">
                {mode === "login" ? "Iniciar sesión" : "Crear cuenta"}
              </h1>

              {tvMode && (
                <div className="mb-6">
                  {tvCodeTrigger}
                  <div className="mt-5 flex items-center gap-3 text-[11px] font-semibold tracking-wider text-dim uppercase">
                    <span className="h-px flex-1 bg-line" />
                    <span>o con usuario</span>
                    <span className="h-px flex-1 bg-line" />
                  </div>
                </div>
              )}

              <CloudAuthForm
                mode={mode}
                onModeChange={setMode}
                loading={loading}
                onLoadingChange={setLoading}
                submitLabel={mode === "login" ? "Entrar" : "Crear cuenta"}
              />

              <div className="mt-6 space-y-2.5 border-t border-line pt-5">
                {!tvMode && tvCodeTrigger}
                <button
                  type="button"
                  disabled={loading}
                  onClick={() => {
                    cloudActions.enterGuest();
                    ui.toast("Modo invitado");
                  }}
                  className="min-h-11 w-full rounded-full bg-white/[0.07] shadow-[inset_0_0_0_1px_rgb(255_255_255/0.06)] py-2.5 text-center text-[13px] font-medium text-muted transition-[transform,background-color,color] duration-150 ease-[cubic-bezier(0.23,1,0.32,1)] hover:bg-white/[0.08] hover:text-fg active:scale-[0.97]"
                >
                  Continuar como invitado
                </button>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}

type DevicePanelStatus = "loading" | "pending" | "approved" | "expired" | "error";

function formatCountdown(sec: number): string {
  const safe = Math.max(0, sec);
  const mins = Math.floor(safe / 60);
  const rem = safe % 60;
  return `${String(mins).padStart(2, "0")}:${String(rem).padStart(2, "0")}`;
}

function TvDeviceLoginPanel({ onBack }: { onBack: () => void }) {
  const [session, setSession] = useState<DeviceCodeSession | null>(null);
  const [status, setStatus] = useState<DevicePanelStatus>("loading");
  const [remainingSec, setRemainingSec] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [approvedUser, setApprovedUser] = useState<string | null>(null);

  const createAbortRef = useRef<AbortController | null>(null);
  const inFlightPollRef = useRef(false);

  const requestNewCode = useCallback(async () => {
    createAbortRef.current?.abort();
    const controller = new AbortController();
    createAbortRef.current = controller;

    setStatus("loading");
    setError(null);
    setSession(null);
    setApprovedUser(null);

    try {
      const next = await createDeviceCode(controller.signal);
      if (controller.signal.aborted) return;
      setSession(next);
      setRemainingSec(next.expiresInSec);
      setStatus("pending");
    } catch (err) {
      if (controller.signal.aborted) return;
      setError(err instanceof Error ? err.message : "No se pudo generar el código.");
      setStatus("error");
    }
  }, []);

  useEffect(() => {
    void requestNewCode();
    return () => {
      createAbortRef.current?.abort();
    };
  }, [requestNewCode]);

  // Local 1-second countdown while code is pending
  useEffect(() => {
    if (status !== "pending" || !session) return;
    const timer = window.setInterval(() => {
      setRemainingSec((prev) => {
        if (prev <= 1) {
          setStatus("expired");
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(timer);
  }, [status, session]);

  // Poll /api/auth/device every 3000ms ONLY while panel is open & pending
  useEffect(() => {
    if (status !== "pending" || !session) return;
    const controller = new AbortController();
    inFlightPollRef.current = false;

    const tick = async () => {
      if (inFlightPollRef.current || controller.signal.aborted) return;
      inFlightPollRef.current = true;
      try {
        const res = await pollDeviceCode(session.code, session.pollToken, controller.signal);
        if (controller.signal.aborted) return;
        if (res.status === "expired") {
          setRemainingSec(0);
          setStatus("expired");
          return;
        }
        if (res.status === "approved") {
          setApprovedUser(res.username);
          setStatus("approved");
          completeDeviceLogin(res);
          ui.toast(`Bienvenido, @${res.username}`, "success");
        }
      } catch {
        /* transient network hiccup — next 3s tick retries while pending */
      } finally {
        inFlightPollRef.current = false;
      }
    };

    const interval = window.setInterval(() => {
      void tick();
    }, 3000);

    return () => {
      controller.abort();
      window.clearInterval(interval);
    };
  }, [status, session]);

  const pairUrl = useMemo(() => (session ? buildPairUrl(session.code) : ""), [session]);
  const pairHost = useMemo(() => (pairUrl ? getPairHostLabel(pairUrl) : ""), [pairUrl]);
  const qrSvg = useMemo(() => {
    if (!pairUrl) return null;
    try {
      return qrMatrixToSvg(encodeQrMatrix(pairUrl), 4);
    } catch {
      return null;
    }
  }, [pairUrl]);

  return (
    <motion.div
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.2, ease: [0.23, 1, 0.32, 1] }}
      className="flex flex-col items-center text-center"
    >
      <div className="mb-2 inline-flex items-center gap-2 rounded-full bg-white/[0.07] shadow-[inset_0_0_0_1px_rgb(255_255_255/0.06)] px-3 py-1 text-[11px] font-semibold tracking-wider text-fg/70 uppercase">
        <Tv className="size-3.5" />
        <span>Vinculación Smart TV</span>
      </div>

      <h1 className="display text-2xl tracking-tight sm:text-3xl">Escanea con tu teléfono</h1>
      <p className="mt-2 max-w-xs text-xs leading-relaxed text-muted sm:text-sm">
        Inicia sesión sin escribir tu contraseña en el televisor.
      </p>

      {status === "loading" && (
        <div className="my-10 flex flex-col items-center gap-3 text-muted">
          <Loader2 className="size-7 animate-spin text-fg/70" />
          <span className="text-xs font-medium">Generando código seguro...</span>
        </div>
      )}

      {status === "error" && (
        <div className="my-7 w-full rounded-2xl border border-danger/35 bg-danger/12 p-4 text-sm text-danger">
          {error ?? "No se pudo conectar con el servidor."}
        </div>
      )}

      {status === "approved" && (
        <div className="my-8 flex flex-col items-center gap-3">
          <span className="flex size-14 items-center justify-center rounded-2xl bg-match/15 text-match">
            <CheckCircle2 className="size-8" />
          </span>
          <p className="text-base font-semibold text-fg">
            ¡Sesión autorizada{approvedUser ? ` (@${approvedUser})` : ""}!
          </p>
          <p className="text-xs text-muted">Cargando tus perfiles...</p>
        </div>
      )}

      {(status === "pending" || status === "expired") && session && (
        <div className="mt-5 flex w-full flex-col items-center">
          {qrSvg && (
            <div
              className={cx(
                "relative rounded-2xl bg-white p-3 shadow-[0_18px_40px_-14px_rgba(0,0,0,0.85)] transition-opacity duration-200 ease-[cubic-bezier(0.23,1,0.32,1)]",
                status === "expired" && "opacity-30",
              )}
            >
              <svg
                viewBox={`0 0 ${qrSvg.viewBoxSize} ${qrSvg.viewBoxSize}`}
                className="size-44 sm:size-48"
                role="img"
                aria-label={`Código QR de vinculación para ${session.code}`}
                shapeRendering="crispEdges"
              >
                <rect width={qrSvg.viewBoxSize} height={qrSvg.viewBoxSize} fill="#ffffff" />
                <path d={qrSvg.path} fill="#090807" />
              </svg>
              {status === "expired" && (
                <div className="absolute inset-0 flex items-center justify-center rounded-2xl bg-ink/55 backdrop-blur-[2px]">
                  <span className="rounded-full bg-ink px-3.5 py-1.5 text-[13px] font-medium text-fg">
                    Código expirado
                  </span>
                </div>
              )}
            </div>
          )}

          <div
            className={cx(
              "mt-5 w-full rounded-2xl border border-white/12 bg-white/[0.04] px-4 py-3.5 backdrop-blur-md",
              status === "expired" && "opacity-55",
            )}
          >
            <div className="text-[11px] font-semibold tracking-widest text-dim uppercase">
              Código de 6 caracteres
            </div>
            <div
              aria-live="polite"
              className="numeric mt-1 font-mono text-3xl font-semibold tracking-[0.08em] text-fg sm:text-4xl"
            >
              {formatDeviceCode(session.code)}
            </div>
            <div className="mt-2 flex items-center justify-center gap-2 text-xs text-muted">
              {status === "pending" ? (
                <>
                  <span className="size-2 animate-pulse rounded-full bg-fg" />
                  <span className="numeric">Expira en {formatCountdown(remainingSec)}</span>
                </>
              ) : (
                <span className="font-semibold text-danger">Este código venció</span>
              )}
            </div>
          </div>

          <p className="mt-4 text-xs leading-relaxed text-muted">
            Escanea el QR o entra a <span className="font-semibold text-fg">{pairHost}</span> en tu
            teléfono, abre <span className="font-semibold text-fg">Yo → Vincular Smart TV</span> e
            ingresa el código.
          </p>
        </div>
      )}

      <div className="mt-6 flex w-full flex-col gap-2.5 border-t border-line pt-5">
        <button
          type="button"
          onClick={() => void requestNewCode()}
          disabled={status === "loading" || status === "approved"}
          className={cx(
            "inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-sm font-semibold transition-[transform,background-color,border-color,color] duration-150 ease-[cubic-bezier(0.23,1,0.32,1)] active:scale-[0.97] disabled:opacity-45",
            status === "expired" || status === "error"
              ? "bg-fg text-ink hover:bg-white"
              : "border border-white/14 bg-white/[0.06] text-fg hover:bg-white/[0.12]",
          )}
        >
          <RefreshCw className={cx("size-4", status === "loading" && "animate-spin")} />
          <span>Generar nuevo código</span>
        </button>

        <button
          type="button"
          onClick={onBack}
          className="inline-flex min-h-10 w-full items-center justify-center gap-1.5 rounded-full bg-white/[0.07] shadow-[inset_0_0_0_1px_rgb(255_255_255/0.06)] px-4 py-2 text-[13px] font-medium text-muted transition-[transform,background-color,color] duration-150 ease-[cubic-bezier(0.23,1,0.32,1)] hover:bg-white/[0.08] hover:text-fg active:scale-[0.97]"
        >
          <ArrowLeft className="size-3.5" />
          <span>Usar usuario y contraseña</span>
        </button>
      </div>
    </motion.div>
  );
}
