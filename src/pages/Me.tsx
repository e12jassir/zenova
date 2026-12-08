import { motion, useInView, animate } from "motion/react";
import {
  Bookmark,
  CheckCircle2,
  Clapperboard,
  Clock,
  Cloud,
  Heart,
  ListVideo,
  Loader2,
  LogOut,
  Pencil,
  Plus,
  QrCode,
  RefreshCw,
  Repeat,
  Tv,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { genreLabel } from "../lib/cinemeta";
import { cloudActions, useCloud } from "../lib/cloud";
import {
  approveDeviceCode,
  clearPairCodeFromUrl,
  formatDeviceCode,
  isValidDeviceCode,
  normalizeDeviceCodeInput,
  readPendingPairCode,
} from "../lib/device-auth";
import { cx } from "../lib/format";
import { navigate } from "../lib/router";
import { actions, useActiveProfile, useProfileData } from "../lib/store";
import { statistics } from "../lib/taste";
import { resolveProfileAtmosphere } from "../lib/universes";
import { ui } from "../lib/ui";
import type { MediaItem } from "../lib/types";
import { Avatar } from "../components/Avatar";
import { ContinueRail } from "../components/HomeRails";
import { ItemsRail, GUTTER } from "../components/Rail";

export function Me() {
  const profile = useActiveProfile();
  const data = useProfileData();
  const cloud = useCloud();
  const stats = statistics(data);
  if (!profile) return null;
  const atmosphere = resolveProfileAtmosphere(profile, data.settings);
  const hours = Math.floor(stats.watchedMinutes / 60);
  const resolve = (ids: string[]) =>
    ids.map((id) => data.meta[id]).filter((x): x is MediaItem => Boolean(x));
  const loved = resolve(
    Object.entries(data.ratings)
      .filter(([, r]) => r !== "down")
      .map(([id]) => id),
  );
  const reminders = resolve(data.reminders);
  const maxGenre = stats.topGenres[0]?.weight ?? 1;

  return (
    <div className="pb-28">
      <section className="relative pt-28 pb-12 md:pt-16">
        {atmosphere.bannerUrl && (
          <div className="pointer-events-none absolute inset-x-0 top-0 h-72 overflow-hidden">
            <img
              src={atmosphere.bannerUrl}
              alt=""
              referrerPolicy="no-referrer"
              decoding="async"
              className="size-full object-cover object-top opacity-25"
            />
            <div className="absolute inset-0 bg-gradient-to-b from-ink/40 via-ink/75 to-ink" />
          </div>
        )}
        <div
          className="pointer-events-none absolute -top-40 -left-20 size-[640px] rounded-full"
          style={{
            background: "radial-gradient(closest-side, var(--zen-aura-1), transparent)",
          }}
        />
        <div className={cx("relative flex flex-col gap-6 sm:flex-row sm:items-end", GUTTER)}>
          <motion.div
            initial={{ scale: 0.9, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            transition={{ duration: 0.45, ease: [0.23, 1, 0.32, 1] }}
            className="w-fit rounded-full shadow-[0_0_0_1px_rgb(255_255_255/0.16),0_24px_50px_-18px_rgb(0_0_0/0.9)]"
          >
            <Avatar
              index={profile.avatar}
              avatarId={profile.avatarId}
              imageUrl={profile.avatarImage}
              universeId={profile.universeId}
              alt={profile.name}
              rounded="rounded-full"
              className="size-24 sm:size-32"
            />
          </motion.div>
          <div className="flex-1">
            <div className="mb-1.5 flex flex-wrap items-center gap-2 text-xs font-semibold text-fg/70">
              <span>{profile.kids ? "Perfil infantil" : "Perfil"}</span>
              {atmosphere.universe && (
                <span className="rounded-full bg-white/[0.07] shadow-[inset_0_0_0_1px_rgb(255_255_255/0.06)] px-2.5 py-0.5 text-[11px] font-medium text-fg">
                  {atmosphere.universe.characterName} · {atmosphere.universe.name}
                </span>
              )}
            </div>
            <h1 className="mb-2 display text-4xl tracking-tight sm:text-6xl">{profile.name}</h1>
            <p className="text-xs text-muted sm:text-sm">
              {stats.watched} títulos vistos · {stats.list} en tu lista · {stats.rated} calificados
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              onClick={() => ui.editProfile(profile.id)}
              className="inline-flex min-h-10 items-center gap-2 rounded-full bg-fg px-5 py-2 text-[13px] font-medium text-ink transition hover:bg-white sm:text-sm"
            >
              <Pencil className="size-3.5" /> Personaje y perfil
            </button>
            <button
              onClick={() => actions.signOut()}
              className="inline-flex min-h-10 items-center gap-2 rounded-full bg-white/[0.07] shadow-[inset_0_0_0_1px_rgb(255_255_255/0.06)] px-4 py-2 text-[13px] font-medium transition hover:bg-white/[0.12] sm:text-sm"
            >
              <Repeat className="size-3.5" /> Cambiar
            </button>
            <button
              onClick={() => ui.editProfile(null)}
              className="inline-flex min-h-10 items-center gap-1.5 rounded-full bg-white/[0.07] shadow-[inset_0_0_0_1px_rgb(255_255_255/0.06)] px-4 py-2 text-[13px] font-medium transition hover:bg-white/[0.12] sm:text-sm"
            >
              <Plus className="size-3.5" /> Nuevo
            </button>
          </div>
        </div>
      </section>

      <section className={cx("mb-8 space-y-4", GUTTER)}>
        <div className="glass flex flex-wrap items-center justify-between gap-4 rounded-2xl p-5">
          {cloud.username ? (
            <>
              <div className="flex items-center gap-3.5">
                <span className="flex size-11 items-center justify-center rounded-xl bg-white/[0.08] text-fg/70">
                  <Cloud className="size-5" />
                </span>
                <div>
                  <div className="flex items-center gap-2 font-semibold">
                    <span>Cuenta @{cloud.username}</span>
                    <span className="rounded-full bg-white/[0.08] px-2.5 py-0.5 text-[11px] font-semibold text-fg/70">
                      {cloud.syncing ? "Sincronizando..." : "En la nube"}
                    </span>
                  </div>
                  <p className="text-sm text-muted">
                    {cloud.error
                      ? cloud.error
                      : "Tus perfiles, progreso y temas están sincronizados entre dispositivos."}
                  </p>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  onClick={() => void cloudActions.syncNow()}
                  disabled={cloud.syncing}
                  className="inline-flex items-center gap-1.5 rounded-full bg-white/10 px-4 py-2 text-[13px] font-medium transition hover:bg-white/20 disabled:opacity-50"
                >
                  <RefreshCw className={cx("size-3.5", cloud.syncing && "animate-spin")} />
                  Sincronizar
                </button>
                <button
                  onClick={() => {
                    cloudActions.logout();
                    ui.toast("Sesión cerrada");
                  }}
                  className="inline-flex items-center gap-1.5 rounded-full bg-danger/15 px-4 py-2 text-[13px] font-medium text-danger transition hover:bg-danger/25"
                >
                  <LogOut className="size-3.5" />
                  Cerrar sesión
                </button>
              </div>
            </>
          ) : (
            <>
              <div className="flex items-center gap-3.5">
                <span className="flex size-11 items-center justify-center rounded-xl bg-white/[0.06] text-muted">
                  <Cloud className="size-5" />
                </span>
                <div>
                  <div className="font-semibold">Estás mirando como invitado</div>
                  <p className="text-sm text-muted">
                    Inicia sesión o crea una cuenta con usuario y contraseña para no perder tu progreso ni tu tema en otros dispositivos.
                  </p>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  onClick={() => ui.openAccountModal("login")}
                  className="rounded-full bg-fg px-5 py-2 text-[13px] font-medium text-ink transition hover:bg-white"
                >
                  Iniciar sesión
                </button>
                <button
                  onClick={() => ui.openAccountModal("register")}
                  className="rounded-full bg-white/10 px-5 py-2 text-[13px] font-medium transition hover:bg-white/20"
                >
                  Crear cuenta
                </button>
              </div>
            </>
          )}
        </div>

        <LinkTvCard username={cloud.username} />
      </section>

      <section className={cx("mb-14 grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4", GUTTER)}>
        <Stat
          icon={<Clock className="size-5" />}
          label="Tiempo viendo"
          value={hours}
          suffix={hours === 1 ? " hora" : " horas"}
          extra={`${stats.watchedMinutes % 60} min`}
        />
        <Stat
          icon={<Clapperboard className="size-5" />}
          label="Películas vistas"
          value={stats.movies}
        />
        <Stat
          icon={<Tv className="size-5" />}
          label="Series empezadas"
          value={stats.series}
          extra={`${stats.episodes} episodios`}
        />
        <Stat
          icon={<Heart className="size-5" />}
          label="Te encantaron"
          value={stats.loved}
          extra={`${stats.rated} calificados`}
        />
      </section>

      <section className={cx("mb-14 grid gap-6 lg:grid-cols-[1.2fr_1fr]", GUTTER)}>
        <div className="rounded-[24px] bg-white/[0.03] refract p-6 sm:p-8">
          <h2 className="mb-1 text-xl font-semibold">Tu ADN de géneros</h2>
          <p className="mb-6 text-sm text-muted">
            Calculado a partir de tus calificaciones, tu lista y lo que ves.
          </p>
          {stats.topGenres.length ? (
            <div className="space-y-4">
              {stats.topGenres.map((g, i) => (
                <button
                  key={g.genre}
                  onClick={() => navigate({ name: "genre", genre: g.genre })}
                  className="group/g block w-full text-left"
                >
                  <div className="mb-1.5 flex justify-between text-sm font-semibold">
                    <span className="group-hover/g:text-fg">{genreLabel(g.genre)}</span>
                    <span className="text-dim">{Math.round((g.weight / maxGenre) * 100)}%</span>
                  </div>
                  <div className="h-2.5 overflow-hidden rounded-full bg-white/[0.07]">
                    <motion.div
                      style={{ originX: 0 }}
                      initial={{ scaleX: 0 }}
                      whileInView={{ scaleX: g.weight / maxGenre }}
                      viewport={{ once: true }}
                      transition={{ duration: 1.2, delay: i * 0.08, ease: [0.22, 1, 0.36, 1] }}
                      className="h-full w-full rounded-full bg-accent"
                    />
                  </div>
                </button>
              ))}
            </div>
          ) : (
            <p className="py-8 text-center text-muted">
              Califica o agrega títulos a tu lista para descubrir tu perfil de gustos.
            </p>
          )}
        </div>
        <div className="grid grid-cols-2 gap-3 sm:gap-4">
          <Shortcut
            icon={<Bookmark className="size-6" />}
            title="Mi lista"
            value={`${stats.list} títulos`}
            onClick={() => navigate({ name: "list" })}
          />
          <Shortcut
            icon={<ListVideo className="size-6" />}
            title="Historial"
            value={`${stats.watched} vistos`}
            onClick={() => navigate({ name: "list", tab: "history" })}
          />
          <Shortcut
            icon={<Heart className="size-6" />}
            title="Recordatorios"
            value={`${reminders.length} activos`}
            onClick={() => navigate({ name: "list", tab: "reminders" })}
          />
          <Shortcut
            icon={<Pencil className="size-6" />}
            title="Ajustes"
            value="Reproducción y perfil"
            onClick={() => navigate({ name: "settings" })}
          />
        </div>
      </section>

      <div className="space-y-12">
        <ContinueRail />
        {loved.length > 0 && (
          <ItemsRail title="Títulos que te gustaron" items={loved} variant="poster" />
        )}
        {reminders.length > 0 && <ItemsRail title="Tus recordatorios" items={reminders} />}
      </div>
    </div>
  );
}

function Stat({
  icon,
  label,
  value,
  suffix = "",
  extra,
}: {
  icon: React.ReactNode;
  label: string;
  value: number;
  suffix?: string;
  extra?: string;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const inView = useInView(ref, { once: true });
  const [shown, setShown] = useState(0);
  useEffect(() => {
    if (!inView) return;
    const controls = animate(0, value, {
      duration: 1.2,
      ease: [0.22, 1, 0.36, 1],
      onUpdate: (v) => setShown(Math.round(v)),
    });
    return () => controls.stop();
  }, [inView, value]);
  return (
    <motion.div
      ref={ref}
      initial={{ opacity: 0, y: 20 }}
      animate={inView ? { opacity: 1, y: 0 } : {}}
      className="rounded-[24px] bg-white/[0.04] refract p-5 sm:p-6"
    >
      <div className="mb-6 flex size-10 items-center justify-center rounded-xl bg-white/[0.08] text-fg/70">
        {icon}
      </div>
      <div className="display text-4xl tabular-nums sm:text-5xl">
        {shown}
        <span className="font-sans text-base font-semibold text-muted">{suffix}</span>
      </div>
      <div className="mt-1 text-sm font-semibold text-muted">{label}</div>
      {extra && <div className="mt-0.5 text-xs text-dim">{extra}</div>}
    </motion.div>
  );
}

function Shortcut({
  icon,
  title,
  value,
  onClick,
}: {
  icon: React.ReactNode;
  title: string;
  value: string;
  onClick: () => void;
}) {
  return (
    <motion.button
      whileHover={{ y: -4 }}
      onClick={onClick}
      className="flex flex-col justify-between rounded-[24px] bg-white/[0.03] refract p-5 text-left transition-colors hover:border-white/20 hover:bg-white/[0.06]"
    >
      <span className="mb-8 text-fg/70">{icon}</span>
      <span>
        <span className="block font-semibold">{title}</span>
        <span className="text-sm text-muted">{value}</span>
      </span>
    </motion.button>
  );
}

function LinkTvCard({ username }: { username: string | null }) {
  const initialPair = readPendingPairCode();
  const [code, setCode] = useState(() => initialPair ?? "");
  const [fromQr, setFromQr] = useState(() => Boolean(initialPair));
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [approvedCode, setApprovedCode] = useState<string | null>(null);
  const cardRef = useRef<HTMLDivElement>(null);
  const authorizeBtnRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    const syncFromUrl = () => {
      const pending = readPendingPairCode();
      if (!pending) return;
      setCode(pending);
      setFromQr(true);
      setError(null);
      setApprovedCode(null);
    };
    window.addEventListener("hashchange", syncFromUrl);
    window.addEventListener("popstate", syncFromUrl);
    return () => {
      window.removeEventListener("hashchange", syncFromUrl);
      window.removeEventListener("popstate", syncFromUrl);
    };
  }, []);

  useEffect(() => {
    if (!fromQr) return;
    cardRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
    if (username && isValidDeviceCode(code)) {
      authorizeBtnRef.current?.focus();
    }
  }, [fromQr, username]);

  // Keep guest view clean unless the user arrived by scanning a TV QR (?pair=XXXXXX).
  if (!username && !fromQr) {
    return null;
  }

  const valid = isValidDeviceCode(code);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!valid || submitting || !username) return;
    setSubmitting(true);
    setError(null);
    try {
      const res = await approveDeviceCode(code);
      clearPairCodeFromUrl();
      setApprovedCode(res.code);
      setCode("");
      setFromQr(false);
      ui.toast("Smart TV autorizado correctamente", "success");
    } catch (err) {
      setError(err instanceof Error ? err.message : "No se pudo autorizar el televisor.");
    } finally {
      setSubmitting(false);
    }
  };

  if (!username) {
    return (
      <div
        ref={cardRef}
        className="glass flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-white/20 p-5"
      >
        <div className="flex items-center gap-3.5">
          <span className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-white/[0.08] text-fg/70">
            <QrCode className="size-5" />
          </span>
          <div>
            <div className="flex flex-wrap items-center gap-2 font-semibold">
              <span>Vincular Smart TV</span>
              {code && (
                <span className="numeric rounded-full bg-white/[0.08] px-2.5 py-0.5 font-mono text-[11px] font-semibold tracking-wider text-fg/70">
                  {formatDeviceCode(code)}
                </span>
              )}
            </div>
            <p className="text-sm text-muted">
              Inicia sesión en tu cuenta para autorizar tu televisor con un solo toque.
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => ui.openAccountModal("login")}
          className="inline-flex min-h-10 items-center gap-2 rounded-full bg-fg px-5 py-2 text-[13px] font-medium text-ink transition-[transform,background-color] duration-150 ease-[cubic-bezier(0.23,1,0.32,1)] hover:bg-white active:scale-[0.97]"
        >
          Iniciar sesión
        </button>
      </div>
    );
  }

  return (
    <div
      ref={cardRef}
      className={cx(
        "glass rounded-2xl p-5 transition-[border-color,background-color] duration-200 ease-[cubic-bezier(0.23,1,0.32,1)]",
        fromQr && !approvedCode && "border border-white/20 bg-white/[0.08]",
      )}
    >
      <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex items-start gap-3.5">
          <span className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-white/[0.08] text-fg/70">
            <Tv className="size-5" />
          </span>
          <div>
            <div className="flex flex-wrap items-center gap-2 font-semibold">
              <span>Vincular Smart TV</span>
              {fromQr && !approvedCode && (
                <span className="rounded-full bg-white/[0.08] px-2.5 py-0.5 text-[11px] font-semibold text-fg/70">
                  Código detectado
                </span>
              )}
            </div>
            <p className="text-sm text-muted">
              Escribe el código de 6 caracteres que aparece en tu televisor para iniciar sesión como{" "}
              <span className="font-semibold text-fg">@{username}</span>.
            </p>
          </div>
        </div>

        <form
          onSubmit={handleSubmit}
          className="flex flex-col gap-2.5 sm:flex-row sm:items-center"
        >
          <div className="relative">
            <input
              type="text"
              value={code}
              onChange={(e) => {
                setCode(normalizeDeviceCodeInput(e.target.value));
                setError(null);
                if (approvedCode) setApprovedCode(null);
              }}
              maxLength={9}
              autoCapitalize="characters"
              autoCorrect="off"
              autoComplete="off"
              spellCheck={false}
              placeholder="ABC123"
              aria-label="Código de 6 caracteres del televisor"
              className="numeric min-h-11 w-full rounded-xl border border-white/14 bg-surface/90 px-4 py-2.5 font-mono text-base font-semibold tracking-[0.08em] text-fg uppercase placeholder:tracking-[0.08em] placeholder:text-dim outline-none transition-[border-color,background-color] duration-150 ease-[cubic-bezier(0.23,1,0.32,1)] focus:border-white/35 focus:bg-surface-hi sm:w-44"
            />
            {code.length > 0 && (
              <span className="pointer-events-none absolute top-1/2 right-3 -translate-y-1/2 text-[11px] font-semibold text-dim numeric">
                {code.length}/6
              </span>
            )}
          </div>

          <button
            ref={authorizeBtnRef}
            type="submit"
            disabled={!valid || submitting}
            className="inline-flex min-h-11 shrink-0 items-center justify-center gap-2 rounded-xl bg-fg px-5 py-2.5 text-xs font-semibold text-ink transition-[transform,background-color,opacity] duration-150 ease-[cubic-bezier(0.23,1,0.32,1)] hover:bg-white active:scale-[0.97] disabled:cursor-not-allowed disabled:opacity-40 sm:text-sm"
          >
            {submitting && <Loader2 className="size-4 animate-spin" />}
            <span>Autorizar TV</span>
          </button>
        </form>
      </div>

      {error && (
        <div
          role="alert"
          className="mt-3.5 rounded-xl border border-danger/35 bg-danger/12 px-4 py-2.5 text-xs font-medium text-danger sm:text-sm"
        >
          {error}
        </div>
      )}

      {approvedCode && (
        <div
          role="status"
          className="mt-3.5 flex items-center gap-2.5 rounded-xl border border-match/30 bg-match/12 px-4 py-2.5 text-xs font-medium text-match sm:text-sm"
        >
          <CheckCircle2 className="size-4 shrink-0" />
          <span>
            Smart TV autorizado ({formatDeviceCode(approvedCode)}). La sesión se abrirá en tu
            televisor en unos segundos.
          </span>
        </div>
      )}
    </div>
  );
}
