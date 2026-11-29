import { motion } from "motion/react";
import {
  Check,
  ChevronDown,
  Cloud,
  Eye,
  EyeOff,
  Keyboard,
  Loader2,
  LogOut,
  Pencil,
  Plus,
  RefreshCw,
  Server,
  Trash2,
} from "lucide-react";
import { useEffect, useState } from "react";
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
        {/* 1. PERFIL Y PERSONAJE */}
        <Card title="Perfil e identidad">
          <div className="flex flex-wrap items-center justify-between gap-4 px-5 py-4">
            <div className="flex min-w-0 items-center gap-3.5">
              <span className="rounded-full p-[2px] ring-2 ring-accent">
                <Avatar
                  index={profile.avatar}
                  imageUrl={profile.avatarImage}
                  universeId={profile.universeId}
                  alt={profile.name}
                  rounded="rounded-full"
                  className="size-14"
                />
              </span>
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <span className="truncate text-base font-bold">{profile.name}</span>
                  {profile.kids && (
                    <span className="rounded-full bg-accent/20 px-2 py-0.5 text-[10px] font-bold text-accent">
                      Infantil
                    </span>
                  )}
                </div>
                <div className="truncate text-xs text-muted">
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
                className="inline-flex min-h-9 items-center gap-1.5 rounded-full border border-white/12 bg-white/[0.06] px-4 py-1.5 text-xs font-semibold text-fg transition hover:bg-white/[0.12]"
              >
                <Pencil className="size-3.5 text-accent" />
                Editar
              </button>
              {profiles.length < 5 && (
                <button
                  type="button"
                  onClick={() => ui.editProfile(null)}
                  className="inline-flex min-h-9 items-center gap-1 rounded-full bg-fg px-4 py-1.5 text-xs font-bold text-ink transition hover:bg-white"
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
                      className="flex items-center gap-2 rounded-full border border-white/10 bg-white/[0.04] py-1 pr-3 pl-1 text-xs font-semibold text-muted transition hover:border-white/25 hover:text-fg"
                    >
                      <Avatar
                        index={p.avatar}
                        imageUrl={p.avatarImage}
                        universeId={p.universeId}
                        alt={p.name}
                        rounded="rounded-full"
                        className="size-6"
                      />
                      <span>{p.name}</span>
                    </button>
                  ))}
              </div>
            </div>
          )}
        </Card>

        {/* 2. CUENTA Y NUBE */}
        <Card title="Cuenta y sincronización">
          {cloud.username ? (
            <div className="flex flex-wrap items-center justify-between gap-4 px-5 py-4">
              <div className="flex items-center gap-3">
                <span className="flex size-11 items-center justify-center rounded-full bg-accent/15 text-accent">
                  <Cloud className="size-5" />
                </span>
                <div>
                  <div className="text-sm font-bold sm:text-base">@{cloud.username}</div>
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
                  className="inline-flex min-h-9 items-center gap-1.5 rounded-full border border-white/12 bg-white/[0.06] px-3.5 py-1.5 text-xs font-semibold hover:bg-white/[0.12] disabled:opacity-50"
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
                  className="inline-flex min-h-9 items-center gap-1.5 rounded-full bg-danger/15 px-3.5 py-1.5 text-xs font-semibold text-danger hover:bg-danger/25"
                >
                  <LogOut className="size-3.5" />
                  Salir
                </button>
              </div>
            </div>
          ) : (
            <div className="flex flex-wrap items-center justify-between gap-4 px-5 py-4">
              <div className="max-w-sm">
                <div className="text-sm font-bold">Modo local</div>
                <div className="mt-0.5 text-xs leading-relaxed text-muted">
                  Inicia sesión para llevar tus perfiles, progreso y temas entre tu teléfono y tu TV.
                </div>
              </div>
              <button
                type="button"
                onClick={() => ui.openAccountModal("login")}
                className="inline-flex min-h-9 items-center gap-2 rounded-full bg-fg px-4 py-1.5 text-xs font-bold text-ink transition hover:bg-white"
              >
                <Cloud className="size-3.5" />
                Conectar cuenta
              </button>
            </div>
          )}
        </Card>

        {/* 3. TEMA E INTERFAZ ÚNICA */}
        <Card title="Tema y apariencia" className="lg:col-span-2">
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
                    "flex min-w-[132px] shrink-0 items-center gap-2.5 rounded-2xl border p-2.5 text-left transition sm:min-w-0",
                    atmosphere.usingUniverseTheme
                      ? "border-accent bg-accent/12"
                      : "border-white/10 bg-white/[0.03] hover:border-white/25",
                  )}
                >
                  <Avatar
                    index={profile.avatar}
                    universeId={atmosphere.universe.id}
                    alt={atmosphere.universe.characterName}
                    rounded="rounded-full"
                    className="size-9 shrink-0"
                  />
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-xs font-bold text-fg">
                      {atmosphere.universe.characterName}
                    </div>
                    <div className="truncate text-[10.5px] text-muted">Tema propio</div>
                  </div>
                  {atmosphere.usingUniverseTheme && (
                    <Check className="size-3.5 shrink-0 text-accent" strokeWidth={3} />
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
                      "flex min-w-[120px] shrink-0 items-center gap-2.5 rounded-2xl border p-2.5 text-left transition sm:min-w-0",
                      active
                        ? "border-accent bg-white/[0.08]"
                        : "border-white/10 bg-white/[0.03] hover:border-white/25",
                    )}
                  >
                    <span
                      className="size-7 shrink-0 rounded-full ring-1 ring-white/20"
                      style={{
                        background: `radial-gradient(circle at 30% 30%, ${t.palette.accent}, ${t.palette.ink} 80%)`,
                      }}
                    />
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-xs font-bold text-fg">
                        {id === "midnight" ? "OLED" : t.name}
                      </div>
                      <div className="truncate text-[10.5px] text-muted"> Consola</div>
                    </div>
                    {active && <Check className="size-3.5 shrink-0 text-accent" strokeWidth={3} />}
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

        {/* 4. REPRODUCCIÓN E IDIOMA (Unificado y limpio para Android y TV) */}
        <Card title="Reproducción e idioma" className="lg:col-span-2">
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
            label="Siguiente episodio automático"
            hint="Reproduce el próximo episodio al terminar el actual."
            checked={s.autoplayNext}
            onChange={(v) => set({ autoplayNext: v })}
          />
          <Toggle
            label="Reproducción directa en 1 toque"
            hint="Elige automáticamente la mejor fuente verificada y descarta grabaciones de cine."
            checked={prefs.autoPick}
            onChange={(autoPick) => updatePrefs({ autoPick, excludeCam: true })}
          />
          {!isAndroidNative && isDesktopBrowser && (
            <Toggle
              label="Avances en portada"
              hint="Muestra tráileres silenciosos en el carrusel principal."
              checked={s.autoplayPreviews}
              onChange={(v) => set({ autoplayPreviews: v })}
            />
          )}
        </Card>

        {/* 5. FUENTES / ADDONS (Limpio en móvil, sin basura de PC) */}
        <AddonsSettings settings={s} onUpdate={set} showDesktopEngine={isDesktopBrowser} />

        {/* 6. SERVIDOR PERSONAL OPCIONAL (Colapsado por defecto si no está activo) */}
        <JellyfinCard
          key={profile.id}
          config={s.jellyfin}
          onSave={(jellyfin) => set({ jellyfin })}
          onDisconnect={() => set({ jellyfin: undefined })}
        />

        {/* 7. PRIVACIDAD Y DATOS */}
        <Card title="Datos del perfil">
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
            icon={<Keyboard className="size-4" />}
            className="hidden lg:col-span-2 md:block"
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
                  className="flex items-center justify-between gap-4 border-b border-line pb-2.5"
                >
                  <span className="text-muted">{v}</span>
                  <kbd className="rounded-md border border-white/10 bg-white/[0.06] px-2 py-0.5 font-sans text-xs font-bold">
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
    <motion.section
      initial={{ opacity: 0, y: 14 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true }}
      transition={{ duration: 0.4, ease: [0.22, 1, 0.36, 1] }}
      className={cx(
        "overflow-hidden rounded-3xl border border-white/[0.07] bg-white/[0.03]",
        className,
      )}
    >
      <h2 className="flex items-center gap-2 border-b border-white/[0.06] px-5 py-3.5 text-xs font-semibold tracking-wide text-muted">
        {icon}
        {title}
      </h2>
      <div className="divide-y divide-white/[0.06]">{children}</div>
    </motion.section>
  );
}

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5">
      <span className="text-sm font-semibold sm:text-[15px]">{label}</span>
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
    <div className="flex flex-wrap justify-end gap-1 rounded-full bg-white/[0.06] p-1">
      {options.map((o) => (
        <button
          key={String(o.id)}
          type="button"
          onClick={() => onChange(o.id)}
          className={cx(
            "min-h-8 rounded-full px-3.5 py-1 text-xs font-semibold transition",
            value === o.id ? "bg-fg text-ink" : "text-muted hover:text-fg",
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
    <Card title="Servidor personal">
      <button
        type="button"
        onClick={() => setExpanded((e) => !e)}
        className="flex w-full items-center justify-between gap-3 px-5 py-4 text-left transition hover:bg-white/[0.02]"
      >
        <span className="flex min-w-0 items-center gap-3">
          <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-white/[0.06] text-muted">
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
            "size-4 shrink-0 text-muted transition-transform duration-200",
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
              className="w-full rounded-2xl border border-white/10 bg-black/35 px-4 py-2.5 text-sm text-fg placeholder:text-dim outline-none transition focus:border-accent"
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
                className="w-full rounded-2xl border border-white/10 bg-black/35 px-4 py-2.5 pr-11 text-sm text-fg placeholder:text-dim outline-none transition focus:border-accent"
              />
              <button
                type="button"
                onClick={() => setShowKey((v) => !v)}
                aria-label={showKey ? "Ocultar API Key" : "Ver API Key"}
                className="absolute top-1/2 right-2.5 -translate-y-1/2 rounded-lg p-1.5 text-muted transition hover:text-fg"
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
              className="inline-flex min-h-9 items-center gap-2 rounded-full border border-white/12 bg-white/[0.06] px-4 py-1.5 text-xs font-semibold transition hover:bg-white/[0.12] disabled:opacity-50"
            >
              {testing && <Loader2 className="size-3.5 animate-spin" />}
              Probar
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => void handleSave()}
              className="inline-flex min-h-9 items-center gap-2 rounded-full bg-fg px-5 py-1.5 text-xs font-bold text-ink transition hover:bg-white disabled:opacity-50"
            >
              {saving && <Loader2 className="size-3.5 animate-spin" />}
              Guardar
            </button>
            {config && (
              <button
                type="button"
                disabled={busy}
                onClick={handleDisconnect}
                className="ml-auto rounded-full bg-danger/15 px-3.5 py-1.5 text-xs font-semibold text-danger transition hover:bg-danger/25 disabled:opacity-50"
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
  return (
    <div className="flex items-center justify-between gap-4 px-5 py-3.5">
      <span className="min-w-0">
        <span className="block text-sm font-semibold">{label}</span>
        <span className="block text-xs text-muted">{hint}</span>
      </span>
      <button
        type="button"
        onClick={() => {
          if (!armed) {
            setArmed(true);
            window.setTimeout(() => setArmed(false), 3500);
            return;
          }
          setArmed(false);
          onConfirm();
        }}
        className={cx(
          "inline-flex min-h-9 shrink-0 items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-semibold transition",
          armed ? "bg-danger text-ink" : "bg-white/[0.06] text-danger hover:bg-danger/15",
        )}
      >
        <Trash2 className="size-3.5" />
        {armed ? "Confirmar" : "Borrar"}
      </button>
    </div>
  );
}
