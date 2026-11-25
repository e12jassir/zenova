import { motion } from "motion/react";
import { HardDrive, Loader2, Plus, Puzzle, Sparkles, Trash2 } from "lucide-react";
import { useEffect, useState } from "react";
import {
  fetchAddonManifest,
  normalizeEngineUrl,
  testLocalEngine,
} from "../core/addons/stremio.client";
import { canUseAndroidExoPlayer } from "../lib/android-player";
import { cx } from "../lib/format";
import { clearNativeStreamCache, getDefaultBuildAddons } from "../lib/native-stream";
import type {
  LocalEngineConfig,
  LocalEngineKind,
  PlaybackPreferences,
  PreferredAudio,
  PreferredQuality,
  ProfileSettings,
  StremioAddonConfig,
} from "../lib/types";
import { ui } from "../lib/ui";
import { Toggle } from "./ProfileEditor";

interface AddonsSettingsProps {
  settings: ProfileSettings;
  onUpdate: (patch: Partial<ProfileSettings>) => void;
}

const DEFAULT_PLAYBACK_PREFS: PlaybackPreferences = {
  quality: "1080p",
  audio: "latino",
  excludeCam: true,
  autoPick: true,
};

const ENGINE_DEFAULTS: Record<Exclude<LocalEngineKind, "none">, string> = {
  "stremio-service": "http://127.0.0.1:11470",
  torrserver: "http://127.0.0.1:8090",
};

const DEFAULT_ENGINE: LocalEngineConfig = {
  kind: "none",
  url: ENGINE_DEFAULTS["stremio-service"],
};

export function AddonsSettings({ settings, onUpdate }: AddonsSettingsProps) {
  const addons = settings.addons ?? [];
  const defaultAddons = addons.length === 0 ? getDefaultBuildAddons() : [];
  const prefs = settings.playbackPrefs ?? DEFAULT_PLAYBACK_PREFS;
  const engine = settings.localEngine ?? DEFAULT_ENGINE;

  const [addonUrl, setAddonUrl] = useState("");
  const [addingAddon, setAddingAddon] = useState(false);
  const [addonError, setAddonError] = useState<string | null>(null);

  const [engineUrl, setEngineUrl] = useState(engine.url);
  const [testingEngine, setTestingEngine] = useState(false);
  const [engineStatus, setEngineStatus] = useState<{ ok: boolean; detail: string } | null>(null);

  const [proxyUrl, setProxyUrl] = useState(settings.streamProxyUrl ?? "");

  useEffect(() => {
    setEngineUrl(engine.url);
  }, [engine.url]);

  useEffect(() => {
    setProxyUrl(settings.streamProxyUrl ?? "");
  }, [settings.streamProxyUrl]);

  const updatePrefs = (patch: Partial<PlaybackPreferences>) => {
    onUpdate({ playbackPrefs: { ...prefs, ...patch } });
    clearNativeStreamCache();
  };

  const handleAddAddon = async () => {
    const raw = addonUrl.trim();
    if (!raw) {
      setAddonError("Ingresa la URL del manifest.json del addon.");
      return;
    }

    setAddingAddon(true);
    setAddonError(null);
    try {
      const manifest = await fetchAddonManifest(raw);
      const duplicate = addons.some(
        (a) => a.id === manifest.id || a.manifestUrl === manifest.manifestUrl,
      );
      if (duplicate) {
        const msg = `El addon "${manifest.name}" ya está instalado.`;
        setAddonError(msg);
        ui.toast(msg);
        return;
      }

      onUpdate({ addons: [...addons, manifest] });
      clearNativeStreamCache();
      setAddonUrl("");
      ui.toast(`Addon "${manifest.name}" agregado`, "success");
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : "No se pudo validar el manifest.json del addon.";
      setAddonError(msg);
      ui.toast("No se pudo agregar el addon");
    } finally {
      setAddingAddon(false);
    }
  };

  const handleToggleAddon = (id: string) => {
    const target = addons.find((a) => a.id === id);
    if (!target) return;
    const nextEnabled = !target.enabled;
    onUpdate({
      addons: addons.map((a) => (a.id === id ? { ...a, enabled: nextEnabled } : a)),
    });
    clearNativeStreamCache();
    ui.toast(
      nextEnabled ? `Addon "${target.name}" activado` : `Addon "${target.name}" desactivado`,
    );
  };

  const handleRemoveAddon = (addon: StremioAddonConfig) => {
    onUpdate({ addons: addons.filter((a) => a.id !== addon.id) });
    clearNativeStreamCache();
    ui.toast(`Addon "${addon.name}" eliminado`);
  };

  const handleEngineKindChange = (kind: LocalEngineKind) => {
    setEngineStatus(null);
    if (kind === "none") {
      onUpdate({ localEngine: { kind: "none", url: engineUrl.trim() || engine.url } });
      clearNativeStreamCache();
      return;
    }

    const currentTrimmed = engineUrl.trim();
    const isOtherDefault =
      currentTrimmed === "" ||
      currentTrimmed === ENGINE_DEFAULTS["stremio-service"] ||
      currentTrimmed === ENGINE_DEFAULTS.torrserver;
    const nextUrl = isOtherDefault ? ENGINE_DEFAULTS[kind] : currentTrimmed;

    setEngineUrl(nextUrl);
    onUpdate({ localEngine: { kind, url: nextUrl } });
    clearNativeStreamCache();
  };

  const handleTestEngine = async () => {
    if (engine.kind === "none") return;
    const raw = engineUrl.trim() || ENGINE_DEFAULTS[engine.kind];
    const normalized = normalizeEngineUrl(raw);
    setEngineUrl(normalized);
    setTestingEngine(true);
    setEngineStatus(null);
    try {
      const res = await testLocalEngine({ kind: engine.kind, url: normalized });
      setEngineStatus(res);
    } catch (err) {
      setEngineStatus({
        ok: false,
        detail: err instanceof Error ? err.message : "Error al probar el motor local.",
      });
    } finally {
      setTestingEngine(false);
    }
  };

  const handleSaveEngine = () => {
    if (engine.kind === "none") return;
    const raw = engineUrl.trim() || ENGINE_DEFAULTS[engine.kind];
    const normalized = normalizeEngineUrl(raw);
    setEngineUrl(normalized);
    onUpdate({ localEngine: { kind: engine.kind, url: normalized } });
    clearNativeStreamCache();
    ui.toast("Motor local guardado", "success");
  };

  const handleSaveProxy = () => {
    const trimmed = proxyUrl.trim();
    if (!trimmed) {
      setProxyUrl("");
      onUpdate({ streamProxyUrl: undefined });
      clearNativeStreamCache();
      ui.toast("Proxy HLS eliminado");
      return;
    }
    setProxyUrl(trimmed);
    onUpdate({ streamProxyUrl: trimmed });
    clearNativeStreamCache();
    ui.toast("Proxy HLS guardado", "success");
  };

  const handleClearProxy = () => {
    setProxyUrl("");
    onUpdate({ streamProxyUrl: undefined });
    clearNativeStreamCache();
    ui.toast("Proxy HLS eliminado");
  };

  return (
    <div id="addons-settings" className="contents">
      <SectionCard
        title="Addons de Streaming (Protocolo Stremio)"
        icon={<Puzzle className="size-4" />}
        className="lg:col-span-2"
      >
        <div className="space-y-4 px-5 py-5">
          <div className="flex flex-col gap-2.5 sm:flex-row">
            <input
              type="text"
              inputMode="url"
              autoComplete="off"
              disabled={addingAddon}
              value={addonUrl}
              onChange={(e) => {
                setAddonUrl(e.target.value);
                if (addonError) setAddonError(null);
              }}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  void handleAddAddon();
                }
              }}
              placeholder="https://.../manifest.json o stremio://..."
              aria-label="URL de manifest.json del addon"
              className="w-full rounded-xl bg-white/[0.06] refract px-4 py-2.5 text-sm font-medium text-fg placeholder:text-dim outline-none transition focus:border-accent disabled:opacity-50"
            />
            <button
              type="button"
              disabled={addingAddon}
              onClick={() => void handleAddAddon()}
              className="inline-flex shrink-0 items-center justify-center gap-2 rounded-full bg-fg px-5 py-2.5 text-sm font-bold text-ink transition hover:bg-white disabled:opacity-50"
            >
              {addingAddon ? (
                <Loader2 className="size-4 animate-spin" />
              ) : (
                <Plus className="size-4" />
              )}
              Agregar addon
            </button>
          </div>

          {addonError && (
            <div className="rounded-xl border border-danger/35 bg-danger/15 px-3.5 py-2.5 text-sm font-medium text-danger">
              {addonError}
            </div>
          )}
        </div>

        {addons.length === 0 ? (
          defaultAddons.length > 0 ? (
            <div className="divide-y divide-line">
              {defaultAddons.map((addon) => (
                <div
                  key={addon.id}
                  className="flex flex-wrap items-center justify-between gap-4 px-5 py-4"
                >
                  <div className="flex min-w-0 flex-1 items-center gap-3.5">
                    <AddonLogo logo={addon.logo} name={addon.name} />
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="truncate font-bold text-fg">{addon.name}</span>
                        <span className="rounded-full bg-match/20 px-2.5 py-0.5 text-[11px] font-bold text-match">
                          Integrado · Activo
                        </span>
                      </div>
                      <p className="mt-0.5 line-clamp-2 text-sm text-muted">
                        {addon.description || addon.manifestUrl}
                      </p>
                    </div>
                  </div>
                </div>
              ))}
              <div className="px-5 py-3 text-xs leading-relaxed text-muted">
                Activo automáticamente en esta APK sin configuración adicional. Si agregas addons
                propios arriba, tus addons personalizados pasarán a usarse en su lugar.
              </div>
            </div>
          ) : (
            <div className="px-5 py-6 text-sm leading-relaxed text-muted">
              No hay addons instalados todavía. Pega cualquier URL de addon compatible con Stremio (
              <code className="rounded bg-white/[0.08] px-1.5 py-0.5 text-xs text-fg">
                manifest.json
              </code>
              ) para habilitar fuentes externas y se sincronizará en todos tus dispositivos a través
              de tu cuenta de Zenova.
            </div>
          )
        ) : (
          <div className="divide-y divide-line">
            {addons.map((addon) => (
              <div
                key={addon.id}
                className="flex flex-wrap items-center justify-between gap-4 px-5 py-4"
              >
                <div className="flex min-w-0 flex-1 items-center gap-3.5">
                  <AddonLogo logo={addon.logo} name={addon.name} />
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="truncate font-bold text-fg">{addon.name}</span>
                      {addon.version && (
                        <span className="rounded-full bg-white/[0.08] px-2.5 py-0.5 text-[11px] font-bold text-muted">
                          v{addon.version}
                        </span>
                      )}
                      {!addon.enabled && (
                        <span className="rounded-full bg-white/[0.06] px-2.5 py-0.5 text-[11px] font-semibold text-dim">
                          Desactivado
                        </span>
                      )}
                    </div>
                    <p className="mt-0.5 line-clamp-2 text-sm text-muted">
                      {addon.description || addon.manifestUrl}
                    </p>
                  </div>
                </div>

                <div className="flex shrink-0 items-center gap-2">
                  <button
                    type="button"
                    aria-pressed={addon.enabled}
                    onClick={() => handleToggleAddon(addon.id)}
                    className={cx(
                      "rounded-full px-3.5 py-1.5 text-xs font-bold transition",
                      addon.enabled
                        ? "bg-accent/20 text-accent hover:bg-accent/30"
                        : "bg-white/10 text-muted hover:bg-white/20 hover:text-fg",
                    )}
                  >
                    {addon.enabled ? "Activo" : "Desactivado"}
                  </button>
                  <button
                    type="button"
                    onClick={() => handleRemoveAddon(addon)}
                    aria-label={`Eliminar ${addon.name}`}
                    className="inline-flex items-center gap-1.5 rounded-full bg-white/10 px-3.5 py-1.5 text-xs font-bold text-danger transition hover:bg-danger/15"
                  >
                    <Trash2 className="size-3.5" />
                    Eliminar
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </SectionCard>

      <SectionCard title="Smart Auto-Pick (1-Click Play)" icon={<Sparkles className="size-4" />}>
        <Toggle
          label="Elegir automáticamente la mejor fuente"
          hint="Arranca la mejor fuente al instante sin mostrar listas técnicas."
          checked={prefs.autoPick}
          onChange={(autoPick) => updatePrefs({ autoPick })}
        />
        <Row label="Calidad objetivo">
          <Options<PreferredQuality>
            value={prefs.quality}
            onChange={(quality) => updatePrefs({ quality })}
            options={[
              { id: "4k", label: "4K" },
              { id: "1080p", label: "1080p" },
              { id: "720p", label: "720p" },
              { id: "auto", label: "Auto" },
            ]}
          />
        </Row>
        <Row label="Idioma preferido">
          <Options<PreferredAudio>
            value={prefs.audio}
            onChange={(audio) => updatePrefs({ audio })}
            options={[
              { id: "latino", label: "Latino" },
              { id: "castellano", label: "Castellano" },
              { id: "original", label: "Original" },
              { id: "any", label: "Cualquiera" },
            ]}
          />
        </Row>
        <Toggle
          label="Ocultar grabaciones de cine (CAM / TS)"
          checked={prefs.excludeCam}
          onChange={(excludeCam) => updatePrefs({ excludeCam })}
        />
      </SectionCard>

      <SectionCard
        title="Motor P2P Local (4K Gratis) y Proxy"
        icon={<HardDrive className="size-4" />}
      >
        <Row label="Motor local">
          <Options<LocalEngineKind>
            value={engine.kind}
            onChange={handleEngineKindChange}
            options={[
              { id: "none", label: "Desactivado" },
              { id: "stremio-service", label: "Stremio Service" },
              { id: "torrserver", label: "TorrServer" },
            ]}
          />
        </Row>

        {canUseAndroidExoPlayer() && engine.kind === "none" && (
          <div className="px-5 py-4">
            <div className="rounded-xl border border-match/35 bg-match/15 px-3.5 py-2.5 text-sm font-medium text-match">
              Motor TorrServer integrado activo en esta APK (127.0.0.1:8090)
            </div>
          </div>
        )}

        {engine.kind !== "none" && (
          <div className="space-y-3.5 px-5 py-4">
            <label className="block">
              <span className="mb-1.5 block text-xs font-bold tracking-wider text-dim uppercase">
                URL del motor local
              </span>
              <input
                type="text"
                inputMode="url"
                autoComplete="off"
                value={engineUrl}
                onChange={(e) => {
                  setEngineUrl(e.target.value);
                  if (engineStatus) setEngineStatus(null);
                }}
                placeholder={ENGINE_DEFAULTS[engine.kind]}
                className="w-full rounded-xl bg-white/[0.06] refract px-4 py-2.5 text-sm font-medium text-fg placeholder:text-dim outline-none transition focus:border-accent"
              />
            </label>

            {engineStatus && (
              <div
                className={cx(
                  "rounded-xl border px-3.5 py-2.5 text-sm font-medium",
                  engineStatus.ok
                    ? "border-match/35 bg-match/15 text-match"
                    : "border-danger/35 bg-danger/15 text-danger",
                )}
              >
                {engineStatus.detail}
              </div>
            )}

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={testingEngine}
                onClick={() => void handleTestEngine()}
                className="inline-flex items-center gap-2 rounded-full bg-white/10 px-4 py-2 text-sm font-bold transition hover:bg-white/20 disabled:opacity-50"
              >
                {testingEngine && <Loader2 className="size-3.5 animate-spin" />}
                Probar conexión
              </button>
              <button
                type="button"
                disabled={testingEngine}
                onClick={handleSaveEngine}
                className="inline-flex items-center gap-2 rounded-full bg-fg px-5 py-2 text-sm font-bold text-ink transition hover:bg-white disabled:opacity-50"
              >
                Guardar
              </button>
            </div>
          </div>
        )}

        <div className="space-y-3.5 px-5 py-4">
          <label className="block">
            <span className="mb-1.5 block text-xs font-bold tracking-wider text-dim uppercase">
              Proxy HLS personal (Cloudflare Worker / MediaFlow)
            </span>
            <input
              type="text"
              inputMode="url"
              autoComplete="off"
              value={proxyUrl}
              onChange={(e) => setProxyUrl(e.target.value)}
              placeholder="https://mi-proxy.workers.dev/?url="
              className="w-full rounded-xl bg-white/[0.06] refract px-4 py-2.5 text-sm font-medium text-fg placeholder:text-dim outline-none transition focus:border-accent"
            />
          </label>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleSaveProxy}
              className="rounded-full bg-fg px-5 py-2 text-sm font-bold text-ink transition hover:bg-white"
            >
              Guardar
            </button>
            {(proxyUrl.trim().length > 0 || Boolean(settings.streamProxyUrl)) && (
              <button
                type="button"
                onClick={handleClearProxy}
                className="rounded-full bg-white/10 px-4 py-2 text-sm font-bold text-muted transition hover:bg-white/20 hover:text-fg"
              >
                Limpiar
              </button>
            )}
          </div>
        </div>
      </SectionCard>
    </div>
  );
}

function AddonLogo({ logo, name }: { logo?: string; name: string }) {
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [logo]);

  if (!logo || failed) {
    return (
      <span className="flex size-11 shrink-0 items-center justify-center rounded-2xl bg-white/[0.06] refract text-muted">
        <Puzzle className="size-5" />
      </span>
    );
  }

  return (
    <img
      src={logo}
      alt={name}
      onError={() => setFailed(true)}
      className="size-11 shrink-0 rounded-2xl bg-white/[0.06] object-cover refract"
    />
  );
}

function SectionCard({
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
      initial={{ opacity: 0, y: 20 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true }}
      transition={{ duration: 0.6, ease: [0.22, 1, 0.36, 1] }}
      className={cx("overflow-hidden rounded-3xl bg-white/[0.03] refract", className)}
    >
      <h2 className="flex items-center gap-2 border-b border-line px-5 py-4 text-xs font-bold tracking-[0.16em] text-dim uppercase">
        {icon}
        {title}
      </h2>
      <div className="divide-y divide-line">{children}</div>
    </motion.section>
  );
}

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-4">
      <span className="font-semibold">{label}</span>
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
    <div className="flex flex-wrap justify-end gap-1 rounded-2xl bg-white/[0.06] p-1.5">
      {options.map((o) => (
        <button
          key={String(o.id)}
          type="button"
          onClick={() => onChange(o.id)}
          className={cx(
            "rounded-full px-3 py-1.5 text-sm font-semibold transition",
            value === o.id ? "bg-fg text-ink" : "text-muted hover:text-fg",
          )}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}
