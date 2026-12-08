import {
  ArrowLeftRight,
  Check,
  ChevronDown,
  Cloud,
  Eye,
  EyeOff,
  Keyboard,
  Loader2,
  Lock,
  LogOut,
  Palette,
  Pencil,
  Plus,
  RefreshCw,
  Server,
  ShieldCheck,
  SlidersHorizontal,
  Trash2,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { canUseAndroidExoPlayer } from "../lib/android-player";
import { isNativeApp } from "../lib/api";
import { cloudActions, useCloud } from "../lib/cloud";
import { cx } from "../lib/format";
import { normalizeJellyfinUrl, testJellyfinConnection } from "../lib/jellyfin";
import { clearNativeStreamCache } from "../lib/native-stream";
import { actions, useActiveProfile, useProfiles, useSettings } from "../lib/store";
import { useTvMode } from "../lib/tv-mode";
import { ui } from "../lib/ui";
import type {
  JellyfinConfig,
  PlaybackPreferences,
  PreferredAudio,
  PreferredQuality,
  ProfileSettings,
} from "../lib/types";
import { Avatar } from "../components/Avatar";
import { AddonsSettings } from "../components/AddonsSettings";
import { THEMES, type ThemeId } from "../lib/themes";
import { resolveProfileAtmosphere } from "../lib/universes";
import { PageHeader } from "../components/PageParts";
import { Toggle } from "../components/ProfileEditor";
import { GUTTER } from "../components/Rail";

const DEFAULT_PLAYBACK_PREFS: PlaybackPreferences = {
  quality: "1080p",
  audio: "latino",
  excludeCam: true,
  autoPick: true,
};

export function Settings() {
  const s = useSettings();
  const profile = useActiveProfile();
  const profiles = useProfiles();
  const cloud = useCloud();
  const tvMode = useTvMode();
  const isAndroidNative = canUseAndroidExoPlayer();
  const isDesktopBrowser =
    !isNativeApp() &&
    !tvMode &&
    typeof window !== "undefined" &&
    !window.matchMedia("(pointer: coarse)").matches;

  const set = (patch: Partial<ProfileSettings>) => actions.updateSettings(patch);
  if (!profile) return null;

  const isKids = Boolean(profile.kids);
  const atmosphere = resolveProfileAtmosphere(profile, s);
  const prefs = s.playbackPrefs ?? DEFAULT_PLAYBACK_PREFS;
  const updatePrefs = (patch: Partial<PlaybackPreferences>) => {
    set({ playbackPrefs: { ...prefs, ...patch } });
    clearNativeStreamCache();
  };

  return (
    <div className="pb-28">
      <PageHeader
        eyebrow="Ajustes"
        title="Configuración"
        subtitle={`Preferencias personales de ${profile.name}.`}
      />

      <div className={cx("grid max-w-5xl items-start gap-5 lg:grid-cols-2", GUTTER)}>
        {/* 1. PERFIL Y SEGURIDAD */}
        <Card title="Perfil y seguridad" icon={<ShieldCheck className="size-3.5 text-fg/45" />}>
          <div className="flex flex-wrap items-center justify-between gap-4 px-5 py-4">
            <div className="flex min-w-0 items-center gap-3.5">
              <span className="rounded-full p-[2px] ring-2 ring-fg/80">
                <Avatar
                  index={profile.avatar}
                  avatarId={profile.avatarId}
                  imageUrl={profile.avatarImage}
                  universeId={profile.universeId}
                  alt={profile.name}
                  rounded="rounded-full"
                  className="size-14"
                />
              </span>
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <span className="truncate text-base font-semibold tracking-[-0.015em] text-fg">
                    {profile.name}
                  </span>
                  {isKids && (
                    <span className="rounded-full border border-white/20 bg-white/[0.08] px-2.5 py-0.5 text-[10px] font-semibold tracking-wide text-fg/70 uppercase">
                      Infantil
                    </span>
                  )}
                </div>
                <div className="mt-0.5 truncate text-xs text-muted">
                  {atmosphere.universe
                    ? `${atmosphere.universe.characterName} · ${atmosphere.universe.name}`
                    : "Tema personalizado"}
                  {profile.pin ? " · PIN activo" : ""}
                </div>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => ui.editProfile(profile.id)}
                className="inline-flex min-h-9 items-center gap-1.5 rounded-full bg-white/[0.07] px-4 py-1.5 text-[13px] font-medium text-fg shadow-[inset_0_0_0_1px_rgb(255_255_255/0.05)] transition-[background-color,border-color,transform] duration-150 ease-[cubic-bezier(0.23,1,0.32,1)] hover:bg-white/[0.1] active:scale-[0.97]"
              >
                <Pencil className="size-3.5 text-fg/70" />
                Editar
              </button>
              {profiles.length < 5 && (
                <button
                  type="button"
                  onClick={() => ui.editProfile(null)}
                  className="inline-flex min-h-9 items-center gap-1 rounded-full bg-fg px-4 py-1.5 text-[13px] font-medium text-ink transition-[background-color,transform] duration-150 ease-[cubic-bezier(0.23,1,0.32,1)] hover:bg-white active:scale-[0.97]"
                >
                  <Plus className="size-3.5" />
                  Nuevo
                </button>
              )}
            </div>
          </div>

          {profiles.length > 1 && (
            <div className="px-5 py-3.5">
              <div className="mb-2.5 text-xs font-medium text-muted">Cambiar de perfil</div>
              <div className="flex flex-wrap gap-2">
                {profiles
                  .filter((p) => p.id !== profile.id)
                  .map((p) => (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => {
                        if (p.pin) ui.requestPin(p.id, () => actions.selectProfile(p.id));
                        else actions.selectProfile(p.id);
                      }}
                      className="flex items-center gap-2 rounded-full bg-white/[0.07] py-1 pr-3 pl-1 text-[13px] font-medium text-muted shadow-[inset_0_0_0_1px_rgb(255_255_255/0.05)] transition-[color,background-color,border-color,transform] duration-150 ease-[cubic-bezier(0.23,1,0.32,1)] hover:bg-white/[0.08] hover:text-fg active:scale-[0.97]"
                    >
                      <Avatar
                        index={p.avatar}
                        avatarId={p.avatarId}
                        imageUrl={p.avatarImage}
                        universeId={p.universeId}
                        alt={p.name}
                        rounded="rounded-full"
                        className="size-6"
                      />
                      <span>{p.name}</span>
                      {p.pin && <Lock className="size-3 text-dim" />}
                    </button>
                  ))}
              </div>
            </div>
          )}
        </Card>

        {/* 2. CUENTA Y SINCRONIZACIÓN */}
        <Card title="Cuenta y sincronización" icon={<Cloud className="size-3.5 text-fg/45" />}>
          {cloud.username ? (
            <div className="flex flex-wrap items-center justify-between gap-4 px-5 py-4">
              <div className="flex items-center gap-3">
                <span className="flex size-11 items-center justify-center rounded-full border border-white/20 bg-white/[0.08] text-fg/70">
                  <Cloud className="size-5" />
                </span>
                <div>
                  <div className="text-sm font-semibold text-fg sm:text-base">@{cloud.username}</div>
                  <div className="text-xs text-muted">
                    {cloud.syncing
                      ? "Sincronizando..."
                      : cloud.error
                        ? cloud.error
                        : "Perfiles, temas y progreso sincronizados."}
                  </div>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => void cloudActions.syncNow()}
                  disabled={cloud.syncing}
                  className="inline-flex min-h-9 items-center gap-1.5 rounded-full bg-white/[0.07] shadow-[inset_0_0_0_1px_rgb(255_255_255/0.06)] px-3.5 py-1.5 text-[13px] font-medium text-fg transition-[background-color,border-color,transform] duration-150 ease-[cubic-bezier(0.23,1,0.32,1)] hover:bg-white/[0.1] active:scale-[0.97] disabled:opacity-50"
                >
                  <RefreshCw className={cx("size-3.5", cloud.syncing && "animate-spin")} />
                  Sincronizar
                </button>
                <button
                  type="button"
                  onClick={() => {
                    cloudActions.logout();
                    ui.toast("Sesión cerrada");
                  }}
                  className="inline-flex min-h-9 items-center gap-1.5 rounded-full border border-danger/25 bg-danger/12 px-3.5 py-1.5 text-[13px] font-medium text-danger transition-[background-color,transform] duration-150 ease-[cubic-bezier(0.23,1,0.32,1)] hover:bg-danger/22 active:scale-[0.97]"
                >
                  <LogOut className="size-3.5" />
                  Salir
                </button>
              </div>
            </div>
          ) : (
            <div className="flex flex-wrap items-center justify-between gap-4 px-5 py-4">
              <div className="max-w-sm">
                <div className="text-sm font-semibold text-fg">Modo local</div>
                <div className="mt-0.5 text-xs leading-relaxed text-muted">
                  Inicia sesión para llevar tus perfiles, progreso y temas entre tu teléfono y tu TV.
                </div>
              </div>
              <button
                type="button"
                onClick={() => ui.openAccountModal("login")}
                className="inline-flex min-h-9 items-center gap-2 rounded-full bg-fg px-4 py-1.5 text-[13px] font-medium text-ink transition-[background-color,transform] duration-150 ease-[cubic-bezier(0.23,1,0.32,1)] hover:bg-white active:scale-[0.97]"
              >
                <Cloud className="size-3.5" />
                Conectar cuenta
              </button>
            </div>
          )}
        </Card>

        {/* 3. TEMA Y APARIENCIA */}
        <Card
          title="Tema y apariencia"
          icon={<Palette className="size-3.5 text-fg/45" />}
          className="lg:col-span-2"
        >
          <div className="px-5 py-4">
            <div className="no-scrollbar flex gap-2.5 overflow-x-auto pb-1 sm:grid sm:grid-cols-4 lg:grid-cols-7">
              {atmosphere.universe && (
                <button
                  type="button"
                  onClick={() => {
                    set({ followUniverseTheme: true });
                    ui.toast(`Tema de ${atmosphere.universe?.characterName}`, "accent");
                  }}
                  aria-pressed={atmosphere.usingUniverseTheme}
                  className={cx(
                    "flex min-w-[136px] shrink-0 items-center gap-2.5 rounded-2xl border p-2.5 text-left shadow-[inset_0_0_0_1px_rgb(255_255_255/0.05)] transition-[background-color,border-color,transform] duration-150 ease-[cubic-bezier(0.23,1,0.32,1)] active:scale-[0.97] sm:min-w-0",
                    atmosphere.usingUniverseTheme
                      ? "border-white/20 bg-white/[0.08]"
                      : "border-white/[0.08] bg-white/[0.025] hover:border-white/[0.18] hover:bg-white/[0.05]",
                  )}
                >
                  <Avatar
                    index={profile.avatar}
                    avatarId={profile.avatarId}
                    imageUrl={profile.avatarImage}
                    universeId={atmosphere.universe.id}
                    alt={atmosphere.universe.characterName}
                    rounded="rounded-full"
                    className="size-9 shrink-0"
                  />
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-xs font-semibold text-fg">
                      {atmosphere.universe.characterName}
                    </div>
                    <div className="truncate text-[10.5px] text-muted">Tema propio</div>
                  </div>
                  {atmosphere.usingUniverseTheme && (
                    <Check className="size-3.5 shrink-0 text-fg/70" strokeWidth={3} />
                  )}
                </button>
              )}

              {(Object.keys(THEMES) as ThemeId[]).map((id) => {
                const t = THEMES[id];
                const active = !atmosphere.usingUniverseTheme && s.theme === id;
                return (
                  <button
                    key={id}
                    type="button"
                    onClick={() => {
                      set({ theme: id, followUniverseTheme: false });
                      ui.toast(`Tema ${t.name}`, "accent");
                    }}
                    aria-pressed={active}
                    className={cx(
                      "flex min-w-[124px] shrink-0 items-center gap-2.5 rounded-2xl border p-2.5 text-left shadow-[inset_0_0_0_1px_rgb(255_255_255/0.05)] transition-[background-color,border-color,transform] duration-150 ease-[cubic-bezier(0.23,1,0.32,1)] active:scale-[0.97] sm:min-w-0",
                      active
                        ? "border-white/20 bg-white/[0.09]"
                        : "border-white/[0.08] bg-white/[0.025] hover:border-white/[0.18] hover:bg-white/[0.05]",
                    )}
                  >
                    <span
                      className="size-7 shrink-0 rounded-full ring-1 ring-white/20"
                      style={{
                        background: `radial-gradient(circle at 30% 30%, ${t.palette.accent}, ${t.palette.ink} 80%)`,
                      }}
                    />
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-xs font-semibold text-fg">
                        {id === "midnight" ? "OLED" : t.name}
                      </div>
                      <div className="truncate text-[10.5px] text-muted">Consola</div>
                    </div>
                    {active && <Check className="size-3.5 shrink-0 text-fg/70" strokeWidth={3} />}
                  </button>
                );
              })}
            </div>
          </div>

          <Toggle
            label="Reducir animaciones"
            hint="Transiciones más directas y menor uso de batería."
            checked={s.reduceMotion}
            onChange={(v) => set({ reduceMotion: v })}
          />
        </Card>

        {/* 4. REPRODUCCIÓN Y AHORRO DE DATOS */}
        <Card
          title="Reproducción y ahorro de datos"
          icon={<SlidersHorizontal className="size-3.5 text-fg/45" />}
          className="lg:col-span-2"
        >
          <Row label="Audio preferido">
            <Options<PreferredAudio>
              value={prefs.audio}
              onChange={(audio) => updatePrefs({ audio })}
              options={[
                { id: "latino", label: "Latino" },
                { id: "castellano", label: "Castellano" },
                { id: "original", label: "Original" },
              ]}
            />
          </Row>
          <Row label="Subtítulos">
            <Options
              value={s.subtitles}
              onChange={(v) => set({ subtitles: v })}
              options={[
                { id: "off", label: "No" },
                { id: "es", label: "Español" },
                { id: "en", label: "English" },
              ]}
            />
          </Row>
          <Row label="Calidad de video">
            <Options<PreferredQuality>
              value={prefs.quality}
              onChange={(quality) => updatePrefs({ quality })}
              options={[
                { id: "auto", label: "Auto" },
                { id: "720p", label: "720p" },
                { id: "1080p", label: "1080p" },
                { id: "4k", label: "4K" },
              ]}
            />
          </Row>
          <Toggle
            label="Modo ahorro y carga rápida"
            hint="Prioriza archivos livianos (< 1.6 GB) para gastar menos datos, menos RAM y arrancar más rápido."
            checked={Boolean(prefs.dataSaver)}
            onChange={(dataSaver) => updatePrefs({ dataSaver })}
          />
          <Toggle
            label="Siguiente episodio automático"
            hint="Reproduce el próximo episodio al terminar el actual."
            checked={s.autoplayNext}
            onChange={(v) => set({ autoplayNext: v })}
          />
          {!isKids && (
            <Toggle
              label="Reproducción directa en 1 toque"
              hint="Elige automáticamente la mejor fuente verificada y descarta grabaciones de cine."
              checked={prefs.autoPick}
              onChange={(autoPick) => updatePrefs({ autoPick, excludeCam: true })}
            />
          )}
          {!isAndroidNative && isDesktopBrowser && (
            <Toggle
              label="Avances en portada"
              hint="Muestra tráileres silenciosos en el carrusel principal."
              checked={s.autoplayPreviews}
              onChange={(v) => set({ autoplayPreviews: v })}
            />
          )}
        </Card>

        {/* 5. FUENTES / ADDONS Y SERVIDOR — BLOQUEADO EN MODO INFANTIL */}
        {isKids ? (
          <Card
            title="Fuentes y motor de reproducción"
            icon={<Lock className="size-3.5 text-fg/45" />}
            className="lg:col-span-2"
          >
            <div className="flex flex-wrap items-center justify-between gap-4 px-5 py-5">
              <div className="flex min-w-0 items-center gap-3.5">
                <span className="flex size-11 shrink-0 items-center justify-center rounded-2xl border border-white/20 bg-white/[0.08] text-fg/70 shadow-[inset_0_0_0_1px_rgb(255_255_255/0.05)]">
                  <Lock className="size-5" />
                </span>
                <div className="min-w-0">
                  <div className="text-sm font-semibold text-fg">
                    Ajustes técnicos protegidos
                  </div>
                  <p className="mt-0.5 text-xs leading-relaxed text-muted">
                    Modo Infantil activo · Cambia a un perfil adulto para gestionar fuentes y motor
                    de reproducción
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => actions.signOut()}
                className="inline-flex min-h-10 shrink-0 items-center gap-2 rounded-full bg-fg px-4 py-2 text-[13px] font-medium text-ink transition-[background-color,transform] duration-150 ease-[cubic-bezier(0.23,1,0.32,1)] hover:bg-white active:scale-[0.97]"
              >
                <ArrowLeftRight className="size-3.5" />
                Cambiar perfil
              </button>
            </div>
          </Card>
        ) : (
          <>
            <AddonsSettings settings={s} onUpdate={set} showDesktopEngine={isDesktopBrowser} />

            {/* 6. SERVIDOR PERSONAL OPCIONAL (Colapsado por defecto si no está activo) */}
            <JellyfinCard
              key={profile.id}
              config={s.jellyfin}
              onSave={(jellyfin) => set({ jellyfin })}
              onDisconnect={() => set({ jellyfin: undefined })}
            />
          </>
        )}

        {/* 7. PRIVACIDAD Y DATOS */}
        <Card title="Datos del perfil" icon={<Trash2 className="size-3.5 text-muted" />}>
          <DangerRow
            label="Borrar historial"
            hint="Limpia Continuar viendo y episodios marcados."
            onConfirm={() => (actions.clearHistory(), ui.toast("Historial borrado"))}
          />
          <DangerRow
            label="Restablecer perfil"
            hint="Limpia lista, historial y recomendaciones."
            onConfirm={() => (actions.resetProfile(), ui.toast("Perfil restablecido"))}
          />
        </Card>

        {/* 8. ATAJOS DE TECLADO — SOLO PC CON TECLADO FÍSICO (nunca en Android ni táctil) */}
        {isDesktopBrowser && (
          <Card
            title="Atajos de teclado"
            icon={<Keyboard className="size-3.5 text-fg/45" />}
            className="hidden md:block lg:col-span-2"
          >
            <div className="grid gap-x-10 gap-y-3 px-5 py-4 text-sm sm:grid-cols-2">
              {[
                ["/", "Buscar"],
                ["G", "Abrir menú rápido"],
                ["Esc", "Cerrar ventana o reproductor"],
                ["Espacio / K", "Reproducir o pausar"],
                ["← / →", "Retroceder o adelantar 10 s"],
                ["F", "Pantalla completa"],
              ].map(([k, v]) => (
                <div
                  key={k}
                  className="flex items-center justify-between gap-4 border-b border-white/[0.06] pb-2.5"
                >
                  <span className="text-muted">{v}</span>
                  <kbd className="rounded-lg border border-white/[0.1] bg-white/[0.05] px-2.5 py-0.5 font-sans text-xs font-semibold text-fg shadow-[inset_0_0_0_1px_rgb(255_255_255/0.05)]">
                    {k}
                  </kbd>
                </div>
              ))}
            </div>
          </Card>
        )}
      </div>
    </div>
  );
}

function Card({
  title,
  children,
  icon,
  className,
}: {
  title: string;
  children: React.ReactNode;
  icon?: React.ReactNode;
  className?: string;
}) {
  return (
    <section className={cx("min-w-0", className)}>
      <h2 className="eyebrow mb-2.5 flex items-center gap-2 px-1 text-fg/45 [&_svg]:size-3.5">
        {icon}
        <span>{title}</span>
      </h2>
      <div className="divide-y divide-white/[0.06] overflow-hidden rounded-[22px] bg-white/[0.035] shadow-[inset_0_0_0_1px_rgb(255_255_255/0.06)]">
        {children}
      </div>
    </section>
  );
}

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5">
      <span className="text-[15px] font-medium tracking-[-0.01em] text-fg">{label}</span>
      {children}
    </div>
  );
}

function Options<T extends string | number>({
  value,
  onChange,
  options,
}: {
  value: T;
  onChange: (v: T) => void;
  options: Array<{ id: T; label: string }>;
}) {
  return (
    <div className="flex flex-wrap justify-end gap-1 rounded-full bg-white/[0.07] p-1 shadow-[inset_0_0_0_1px_rgb(255_255_255/0.05)]">
      {options.map((o) => (
        <button
          key={String(o.id)}
          type="button"
          aria-pressed={value === o.id}
          onClick={() => onChange(o.id)}
          className={cx(
            "min-h-8 rounded-full px-3.5 py-1 text-[13px] font-medium transition-[color,background-color,transform] duration-150 ease-[cubic-bezier(0.23,1,0.32,1)] active:scale-[0.97]",
            value === o.id
              ? "bg-fg text-ink"
              : "text-muted hover:text-fg",
          )}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

function JellyfinCard({
  config,
  onSave,
  onDisconnect,
}: {
  config?: JellyfinConfig;
  onSave: (jellyfin: JellyfinConfig) => void;
  onDisconnect: () => void;
}) {
  const [expanded, setExpanded] = useState(Boolean(config?.url));
  const [url, setUrl] = useState(config?.url ?? "");
  const [apiKey, setApiKey] = useState(config?.apiKey ?? "");
  const [showKey, setShowKey] = useState(false);
  const [testing, setTesting] = useState(false);
  const [saving, setSaving] = useState(false);
  const [status, setStatus] = useState<{ ok: boolean; message: string } | null>(null);
  const [tested, setTested] = useState<{ url: string; apiKey: string; userId?: string } | null>(
    null,
  );

  useEffect(() => {
    setUrl(config?.url ?? "");
    setApiKey(config?.apiKey ?? "");
    setStatus(null);
    setTested(null);
  }, [config?.url, config?.apiKey, config?.userId]);

  const busy = testing || saving;

  const handleTest = async () => {
    const normalizedUrl = normalizeJellyfinUrl(url);
    const cleanKey = apiKey.trim();
    if (!normalizedUrl || !cleanKey) {
      setStatus({ ok: false, message: "Ingresa la URL del servidor y la API key." });
      return;
    }
    setTesting(true);
    setStatus(null);
    try {
      const res = await testJellyfinConnection(normalizedUrl, cleanKey);
      if (res.ok) {
        setTested({ url: normalizedUrl, apiKey: cleanKey, userId: res.userId });
        setStatus({ ok: true, message: `Conectado a ${res.serverName ?? "Jellyfin"}` });
      } else {
        setTested(null);
        setStatus({ ok: false, message: res.error ?? "No se pudo conectar con el servidor." });
      }
    } catch (err) {
      setTested(null);
      setStatus({
        ok: false,
        message: err instanceof Error ? err.message : "Error al probar la conexión.",
      });
    } finally {
      setTesting(false);
    }
  };

  const handleSave = async () => {
    const normalizedUrl = normalizeJellyfinUrl(url);
    const cleanKey = apiKey.trim();
    if (!normalizedUrl || !cleanKey) {
      setStatus({ ok: false, message: "Ingresa la URL del servidor y la API key." });
      return;
    }
    setSaving(true);
    setStatus(null);
    try {
      let userId =
        tested && tested.url === normalizedUrl && tested.apiKey === cleanKey
          ? tested.userId
          : config?.url === normalizedUrl && config?.apiKey === cleanKey
            ? config.userId
            : undefined;

      if (!userId) {
        const res = await testJellyfinConnection(normalizedUrl, cleanKey);
        if (res.ok) {
          userId = res.userId;
          setTested({ url: normalizedUrl, apiKey: cleanKey, userId: res.userId });
          setStatus({ ok: true, message: `Conectado a ${res.serverName ?? "Jellyfin"}` });
        } else {
          setStatus({
            ok: false,
            message: res.error ?? "No se pudo verificar la conexión; guardado de todas formas.",
          });
        }
      }

      setUrl(normalizedUrl);
      setApiKey(cleanKey);
      onSave({ url: normalizedUrl, apiKey: cleanKey, userId });
      clearNativeStreamCache();
      ui.toast("Servidor Jellyfin guardado", "success");
    } catch (err) {
      setStatus({
        ok: false,
        message: err instanceof Error ? err.message : "Error al guardar la configuración.",
      });
    } finally {
      setSaving(false);
    }
  };

  const handleDisconnect = () => {
    onDisconnect();
    setUrl("");
    setApiKey("");
    setTested(null);
    setStatus(null);
    setExpanded(false);
    clearNativeStreamCache();
    ui.toast("Servidor Jellyfin desconectado");
  };

  return (
    <Card title="Servidor personal" icon={<Server className="size-3.5 text-fg/45" />}>
      <button
        type="button"
        onClick={() => setExpanded((e) => !e)}
        className="flex w-full items-center justify-between gap-3 px-5 py-4 text-left transition-[background-color] duration-150 ease-[cubic-bezier(0.23,1,0.32,1)] hover:bg-white/[0.03]"
      >
        <span className="flex min-w-0 items-center gap-3">
          <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-white/[0.07] shadow-[inset_0_0_0_1px_rgb(255_255_255/0.06)] text-muted">
            <Server className="size-4" />
          </span>
          <span className="min-w-0">
            <span className="block truncate text-sm font-semibold text-fg">
              Biblioteca Jellyfin
            </span>
            <span className="block truncate text-xs text-muted">
              {config?.url ? `Activo · ${config.url}` : "Opcional · Conecta tu servidor privado"}
            </span>
          </span>
        </span>
        <ChevronDown
          className={cx(
            "size-4 shrink-0 text-muted transition-transform duration-150 ease-[cubic-bezier(0.23,1,0.32,1)]",
            expanded && "rotate-180",
          )}
        />
      </button>

      {expanded && (
        <div className="space-y-3.5 px-5 py-4">
          <label className="block">
            <span className="mb-1.5 block text-xs font-medium text-muted">URL del servidor</span>
            <input
              type="text"
              inputMode="url"
              autoComplete="off"
              value={url}
              onChange={(e) => {
                setUrl(e.target.value);
                setStatus(null);
              }}
              placeholder="https://jellyfin.tudominio.com"
              className="w-full rounded-2xl border border-white/[0.09] bg-white/[0.03] px-4 py-2.5 text-sm text-fg shadow-[inset_0_0_0_1px_rgb(255_255_255/0.05)] placeholder:text-dim outline-none transition-[border-color,background-color] duration-150 ease-[cubic-bezier(0.23,1,0.32,1)] focus:border-white/35 focus:bg-white/[0.05]"
            />
          </label>

          <label className="block">
            <span className="mb-1.5 block text-xs font-medium text-muted">API Key</span>
            <div className="relative">
              <input
                type={showKey ? "text" : "password"}
                autoComplete="off"
                value={apiKey}
                onChange={(e) => {
                  setApiKey(e.target.value);
                  setStatus(null);
                }}
                placeholder="Clave generada en Jellyfin"
                className="w-full rounded-2xl border border-white/[0.09] bg-white/[0.03] px-4 py-2.5 pr-11 text-sm text-fg shadow-[inset_0_0_0_1px_rgb(255_255_255/0.05)] placeholder:text-dim outline-none transition-[border-color,background-color] duration-150 ease-[cubic-bezier(0.23,1,0.32,1)] focus:border-white/35 focus:bg-white/[0.05]"
              />
              <button
                type="button"
                onClick={() => setShowKey((v) => !v)}
                aria-label={showKey ? "Ocultar API Key" : "Ver API Key"}
                className="absolute top-1/2 right-2.5 -translate-y-1/2 rounded-lg p-1.5 text-muted transition-[color,transform] duration-150 ease-[cubic-bezier(0.23,1,0.32,1)] hover:text-fg active:scale-[0.94]"
              >
                {showKey ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
              </button>
            </div>
          </label>

          {status && (
            <div
              className={cx(
                "rounded-xl border px-3.5 py-2 text-xs font-medium",
                status.ok
                  ? "border-match/35 bg-match/15 text-match"
                  : "border-danger/35 bg-danger/15 text-danger",
              )}
            >
              {status.message}
            </div>
          )}

          <div className="flex flex-wrap items-center gap-2 pt-1">
            <button
              type="button"
              disabled={busy}
              onClick={() => void handleTest()}
              className="inline-flex min-h-9 items-center gap-2 rounded-full bg-white/[0.07] shadow-[inset_0_0_0_1px_rgb(255_255_255/0.06)] px-4 py-1.5 text-[13px] font-medium text-fg transition-[background-color,border-color,transform] duration-150 ease-[cubic-bezier(0.23,1,0.32,1)] hover:bg-white/[0.1] active:scale-[0.97] disabled:opacity-50"
            >
              {testing && <Loader2 className="size-3.5 animate-spin" />}
              Probar
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => void handleSave()}
              className="inline-flex min-h-9 items-center gap-2 rounded-full bg-fg px-5 py-1.5 text-[13px] font-medium text-ink transition-[background-color,transform] duration-150 ease-[cubic-bezier(0.23,1,0.32,1)] hover:bg-white active:scale-[0.97] disabled:opacity-50"
            >
              {saving && <Loader2 className="size-3.5 animate-spin" />}
              Guardar
            </button>
            {config && (
              <button
                type="button"
                disabled={busy}
                onClick={handleDisconnect}
                className="ml-auto rounded-full border border-danger/25 bg-danger/12 px-3.5 py-1.5 text-[13px] font-medium text-danger transition-[background-color,transform] duration-150 ease-[cubic-bezier(0.23,1,0.32,1)] hover:bg-danger/22 active:scale-[0.97] disabled:opacity-50"
              >
                Desconectar
              </button>
            )}
          </div>
        </div>
      )}
    </Card>
  );
}

function DangerRow({
  label,
  hint,
  onConfirm,
}: {
  label: string;
  hint: string;
  onConfirm: () => void;
}) {
  const [armed, setArmed] = useState(false);
  const timerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (timerRef.current !== null) window.clearTimeout(timerRef.current);
    };
  }, []);

  return (
    <div className="flex items-center justify-between gap-4 px-5 py-3.5">
      <span className="min-w-0">
        <span className="block text-sm font-semibold text-fg">{label}</span>
        <span className="block text-xs text-muted">{hint}</span>
      </span>
      <button
        type="button"
        onClick={() => {
          if (!armed) {
            setArmed(true);
            if (timerRef.current !== null) window.clearTimeout(timerRef.current);
            timerRef.current = window.setTimeout(() => setArmed(false), 3500);
            return;
          }
          if (timerRef.current !== null) window.clearTimeout(timerRef.current);
          setArmed(false);
          onConfirm();
        }}
        className={cx(
          "inline-flex min-h-9 shrink-0 items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-[13px] font-medium transition-[color,background-color,border-color,transform] duration-150 ease-[cubic-bezier(0.23,1,0.32,1)] active:scale-[0.97]",
          armed
            ? "border-danger bg-danger text-ink"
            : "border-white/[0.08] bg-white/[0.04] text-danger hover:border-danger/30 hover:bg-danger/15",
        )}
      >
        <Trash2 className="size-3.5" />
        {armed ? "Confirmar" : "Borrar"}
      </button>
    </div>
  );
}
