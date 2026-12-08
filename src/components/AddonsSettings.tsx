import { motion } from "motion/react";
import {
  Check,
  ChevronDown,
  HardDrive,
  Loader2,
  Plus,
  Puzzle,
  Sparkles,
  Trash2,
  Zap,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
import {
  fetchAddonManifest,
  normalizeEngineUrl,
  normalizeManifestUrl,
  testLocalEngine,
} from "../core/addons/stremio.client";
import { canUseAndroidExoPlayer } from "../lib/android-player";
import { cx } from "../lib/format";
import { clearNativeStreamCache, getDefaultBuildAddons } from "../lib/native-stream";
import type {
  LocalEngineConfig,
  LocalEngineKind,
  ProfileSettings,
  StremioAddonConfig,
} from "../lib/types";
import { ui } from "../lib/ui";

interface AddonsSettingsProps {
  settings: ProfileSettings;
  onUpdate: (patch: Partial<ProfileSettings>) => void;
  showDesktopEngine?: boolean;
}

interface RecommendedAddonPreset {
  readonly id: string;
  readonly label: string;
  readonly badge: string;
  readonly manifestUrl: string;
  readonly host: string;
}

const RECOMMENDED_ADDONS: readonly RecommendedAddonPreset[] = [
  {
    id: "com.stremio.torrentio.addon",
    label: "Torrentio",
    badge: "Latino + Español",
    manifestUrl: "https://torrentio.strem.fun/language=latino,spanish/manifest.json",
    host: "torrentio.strem.fun",
  },
  {
    id: "com.torrentsdb.addon",
    label: "TorrentsDB",
    badge: "Respaldo P2P",
    manifestUrl: "https://torrentsdb.com/language=latino,spanish/manifest.json",
    host: "torrentsdb.com",
  },
  {
    id: "stremio.addons.mediafusion|elfhosted",
    label: "MediaFusion",
    badge: "Multi-fuente",
    manifestUrl: "https://mediafusion.elfhosted.com/manifest.json",
    host: "mediafusion.elfhosted.com",
  },
  {
    id: "comet.elfhosted.com",
    label: "Comet",
    badge: "Rápido · Debrid",
    manifestUrl: "https://comet.elfhosted.com/manifest.json",
    host: "comet.elfhosted.com",
  },
] as const;

function urlHost(url: string): string {
  try {
    return new URL(url).hostname.toLowerCase();
  } catch {
    return "";
  }
}

const ENGINE_DEFAULTS: Record<Exclude<LocalEngineKind, "none">, string> = {
  "stremio-service": "http://127.0.0.1:11470",
  torrserver: "http://127.0.0.1:8090",
};

const DEFAULT_ENGINE: LocalEngineConfig = {
  kind: "none",
  url: ENGINE_DEFAULTS["stremio-service"],
};

export function AddonsSettings({
  settings,
  onUpdate,
  showDesktopEngine = false,
}: AddonsSettingsProps) {
  const addons = settings.addons ?? [];
  const defaultAddons = addons.length === 0 ? getDefaultBuildAddons() : [];
  const engine = settings.localEngine ?? DEFAULT_ENGINE;
  const isAndroid = canUseAndroidExoPlayer();

  const [showAddInput, setShowAddInput] = useState(false);
  const [addonUrl, setAddonUrl] = useState("");
  const [addingAddon, setAddingAddon] = useState(false);
  const [installingPresetId, setInstallingPresetId] = useState<string | null>(null);
  const [addonError, setAddonError] = useState<string | null>(null);
  const [debridHelpOpen, setDebridHelpOpen] = useState(false);
  const addonInputRef = useRef<HTMLInputElement>(null);

  const [pcAdvancedOpen, setPcAdvancedOpen] = useState(false);
  const [engineUrl, setEngineUrl] = useState(engine.url);
  const [testingEngine, setTestingEngine] = useState(false);
  const [engineStatus, setEngineStatus] = useState<{ ok: boolean; detail: string } | null>(null);
  const [proxyUrl, setProxyUrl] = useState(settings.streamProxyUrl ?? "");

  const effectiveAddons =
    addons.length === 0 && defaultAddons.length > 0 ? defaultAddons : addons;

  useEffect(() => {
    setEngineUrl(engine.url);
  }, [engine.url]);

  useEffect(() => {
    setProxyUrl(settings.streamProxyUrl ?? "");
  }, [settings.streamProxyUrl]);

  const isPresetInstalled = (preset: RecommendedAddonPreset): boolean => {
    const presetNormalized = normalizeManifestUrl(preset.manifestUrl);
    return effectiveAddons.some((addon) => {
      if (addon.id === preset.id) return true;
      if (normalizeManifestUrl(addon.manifestUrl) === presetNormalized) return true;
      return addon.id.startsWith("default-addon-") && urlHost(addon.manifestUrl) === preset.host;
    });
  };

  const handleFocusAddonInput = () => {
    setShowAddInput(true);
    setAddonError(null);
    window.requestAnimationFrame(() => {
      addonInputRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
      addonInputRef.current?.focus();
    });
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
      const baseAddons = effectiveAddons;
      const normalizedNew = normalizeManifestUrl(manifest.manifestUrl);
      const exactDuplicate = baseAddons.some(
        (a) => normalizeManifestUrl(a.manifestUrl) === normalizedNew,
      );
      if (exactDuplicate) {
        const msg = `El addon "${manifest.name}" ya está instalado.`;
        setAddonError(msg);
        ui.toast(msg);
        return;
      }

      const newHost = urlHost(manifest.manifestUrl);
      const existingMatchIndex = baseAddons.findIndex(
        (a) =>
          a.id === manifest.id ||
          (a.id.startsWith("default-addon-") && newHost !== "" && urlHost(a.manifestUrl) === newHost),
      );

      if (existingMatchIndex >= 0) {
        const updated = baseAddons.map((a, idx) => (idx === existingMatchIndex ? manifest : a));
        onUpdate({ addons: updated });
        clearNativeStreamCache();
        setAddonUrl("");
        setShowAddInput(false);
        ui.toast(`Configuración de "${manifest.name}" actualizada`, "success");
        return;
      }

      onUpdate({ addons: [...baseAddons, manifest] });
      clearNativeStreamCache();
      setAddonUrl("");
      setShowAddInput(false);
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

  const handleQuickInstallPreset = async (preset: RecommendedAddonPreset) => {
    if (installingPresetId !== null || addingAddon || isPresetInstalled(preset)) return;

    setInstallingPresetId(preset.id);
    setAddonError(null);
    try {
      const manifest = await fetchAddonManifest(preset.manifestUrl);
      const baseAddons = effectiveAddons;
      const duplicate = baseAddons.some(
        (a) =>
          a.id === manifest.id ||
          normalizeManifestUrl(a.manifestUrl) === normalizeManifestUrl(manifest.manifestUrl),
      );
      if (duplicate) {
        ui.toast(`"${manifest.name}" ya está instalado.`);
        return;
      }

      onUpdate({ addons: [...baseAddons, manifest] });
      clearNativeStreamCache();
      ui.toast(`Fuente "${preset.label}" instalada`, "success");
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : `No se pudo instalar "${preset.label}" en este momento.`;
      setAddonError(msg);
      ui.toast(`No se pudo instalar "${preset.label}"`);
    } finally {
      setInstallingPresetId(null);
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
      nextEnabled ? `"${target.name}" activado` : `"${target.name}" desactivado`,
    );
  };

  const handleRemoveAddon = (addon: StremioAddonConfig) => {
    onUpdate({ addons: addons.filter((a) => a.id !== addon.id) });
    clearNativeStreamCache();
    ui.toast(`"${addon.name}" eliminado`);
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
      ui.toast("Proxy eliminado");
      return;
    }
    setProxyUrl(trimmed);
    onUpdate({ streamProxyUrl: trimmed });
    clearNativeStreamCache();
    ui.toast("Proxy guardado", "success");
  };

  return (
    <div id="addons-settings" className="contents">
      <SectionCard
        title="Fuentes de catálogo y video"
        className="lg:col-span-2"
        action={
          <button
            type="button"
            onClick={() => setShowAddInput((v) => !v)}
            className="inline-flex min-h-8 items-center gap-1.5 rounded-full bg-white/[0.07] shadow-[inset_0_0_0_1px_rgb(255_255_255/0.06)] px-3 py-1 text-[13px] font-medium text-fg transition-[transform,background-color] duration-150 ease-[cubic-bezier(0.23,1,0.32,1)] hover:bg-white/[0.12] active:scale-[0.97]"
          >
            <Plus className="size-3.5 text-fg/70" />
            <span>Agregar fuente</span>
          </button>
        }
      >
        {isAndroid && (
          <div className="flex items-center justify-between gap-3 px-5 py-3 text-xs">
            <span className="font-medium text-muted">Motor de reproducción directa</span>
            <span className="rounded-full bg-match/15 px-2.5 py-0.5 font-semibold text-match">
              Integrado · Sin anuncios
            </span>
          </div>
        )}

        {showAddInput && (
          <div className="space-y-3 px-5 py-4">
            <div className="flex flex-col gap-2 sm:flex-row">
              <input
                ref={addonInputRef}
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
                className="w-full rounded-full border border-white/12 bg-black/35 px-4 py-2 text-sm text-fg placeholder:text-dim outline-none transition-colors duration-150 focus:border-white/35 disabled:opacity-50"
              />
              <button
                type="button"
                disabled={addingAddon}
                onClick={() => void handleAddAddon()}
                className="inline-flex min-h-10 shrink-0 items-center justify-center gap-2 rounded-full bg-fg px-5 py-2 text-[13px] font-medium text-ink transition-[transform,background-color,opacity] duration-150 ease-[cubic-bezier(0.23,1,0.32,1)] hover:bg-white active:scale-[0.97] disabled:opacity-50"
              >
                {addingAddon ? (
                  <Loader2 className="size-3.5 animate-spin" />
                ) : (
                  <Plus className="size-3.5" />
                )}
                Instalar
              </button>
            </div>

            {addonError && (
              <div className="rounded-xl border border-danger/35 bg-danger/15 px-3.5 py-2 text-xs font-medium text-danger">
                {addonError}
              </div>
            )}
          </div>
        )}

        {addons.length === 0 ? (
          defaultAddons.length > 0 ? (
            <div className="divide-y divide-white/[0.06]">
              {defaultAddons.map((addon) => (
                <div
                  key={addon.id}
                  className="flex items-center justify-between gap-4 px-5 py-3.5"
                >
                  <div className="flex min-w-0 flex-1 items-center gap-3">
                    <AddonLogo logo={addon.logo} name={addon.name} />
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="truncate text-sm font-semibold text-fg">{addon.name}</span>
                        <span className="rounded-full bg-match/15 px-2 py-0.5 text-[10.5px] font-semibold text-match">
                          Activa
                        </span>
                      </div>
                      <p className="mt-0.5 truncate text-xs text-muted">
                        {addon.description || "Fuente integrada lista para reproducir."}
                      </p>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div className="px-5 py-4 text-xs leading-relaxed text-muted">
              Usa el botón «Agregar fuente» o elige una fuente recomendada abajo para comenzar a
              reproducir.
            </div>
          )
        ) : (
          <div className="divide-y divide-white/[0.06]">
            {addons.map((addon) => (
              <div
                key={addon.id}
                className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5"
              >
                <div className="flex min-w-0 flex-1 items-center gap-3">
                  <AddonLogo logo={addon.logo} name={addon.name} />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <span className="truncate text-sm font-semibold text-fg">{addon.name}</span>
                      {!addon.enabled && (
                        <span className="rounded-full bg-white/[0.06] px-2 py-0.5 text-[10px] font-medium text-dim">
                          Pausado
                        </span>
                      )}
                    </div>
                    {addon.description && (
                      <p className="mt-0.5 truncate text-xs text-muted">{addon.description}</p>
                    )}
                  </div>
                </div>

                <div className="flex shrink-0 items-center gap-1.5">
                  <button
                    type="button"
                    aria-pressed={addon.enabled}
                    onClick={() => handleToggleAddon(addon.id)}
                    className={cx(
                      "min-h-8 rounded-full px-3 py-1 text-[13px] font-medium transition-[transform,background-color,color] duration-150 ease-[cubic-bezier(0.23,1,0.32,1)] active:scale-[0.97]",
                      addon.enabled
                        ? "bg-white/[0.08] text-fg/70"
                        : "bg-white/[0.06] text-muted hover:text-fg",
                    )}
                  >
                    {addon.enabled ? "Activa" : "Activar"}
                  </button>
                  <button
                    type="button"
                    onClick={() => handleRemoveAddon(addon)}
                    aria-label={`Eliminar ${addon.name}`}
                    className="flex size-8 items-center justify-center rounded-full bg-white/[0.05] text-danger transition-[transform,background-color] duration-150 ease-[cubic-bezier(0.23,1,0.32,1)] hover:bg-danger/15 active:scale-[0.97]"
                  >
                    <Trash2 className="size-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}

        {/* Recommended multi-addon presets & Debrid HTTP Direct helper */}
        <div className="space-y-3.5 px-5 py-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Sparkles className="size-3.5 text-fg/70" />
              <h3 className="text-xs font-semibold tracking-wide text-fg/90">
                Fuentes recomendadas y modo instantáneo
              </h3>
            </div>
            <span className="text-[11px] text-dim">Respaldo multi-fuente en un toque</span>
          </div>

          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            {RECOMMENDED_ADDONS.map((preset) => {
              const installed = isPresetInstalled(preset);
              const installing = installingPresetId === preset.id;
              return (
                <button
                  key={preset.id}
                  type="button"
                  disabled={
                    installed || installing || addingAddon || installingPresetId !== null
                  }
                  onClick={() => void handleQuickInstallPreset(preset)}
                  className={cx(
                    "group flex min-h-12 items-center justify-between gap-3 rounded-2xl border px-3.5 py-2.5 text-left transition-[transform,background-color,border-color,opacity] duration-150 ease-[cubic-bezier(0.23,1,0.32,1)]",
                    installed
                      ? "cursor-default border-match/20 bg-match/[0.06]"
                      : "border-white/[0.07] bg-white/[0.025] hover:border-white/15 hover:bg-white/[0.055] active:scale-[0.97] disabled:opacity-50",
                  )}
                >
                  <div className="min-w-0">
                    <div className="truncate text-xs font-semibold text-fg">{preset.label}</div>
                    <div className="truncate text-[11px] text-muted">{preset.badge}</div>
                  </div>

                  {installed ? (
                    <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-match/15 px-2.5 py-1 text-[10.5px] font-semibold text-match">
                      <Check className="size-3" />
                      Instalado
                    </span>
                  ) : installing ? (
                    <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-white/[0.08] px-2.5 py-1 text-[10.5px] font-semibold text-fg">
                      <Loader2 className="size-3 animate-spin" />
                      Agregando
                    </span>
                  ) : (
                    <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-white/[0.07] shadow-[inset_0_0_0_1px_rgb(255_255_255/0.06)] px-2.5 py-1 text-[10.5px] font-semibold text-fg/90 transition-[background-color,border-color,color] duration-150 ease-[cubic-bezier(0.23,1,0.32,1)] group-hover:bg-white/[0.12] group-hover:text-fg">
                      <Plus className="size-3" />
                      Agregar
                    </span>
                  )}
                </button>
              );
            })}
          </div>

          {addonError && !showAddInput && (
            <div className="rounded-xl border border-danger/35 bg-danger/15 px-3.5 py-2 text-xs font-medium text-danger">
              {addonError}
            </div>
          )}

          <div className="overflow-hidden rounded-2xl border border-white/[0.07] bg-white/[0.025]">
            <button
              type="button"
              aria-expanded={debridHelpOpen}
              onClick={() => setDebridHelpOpen((v) => !v)}
              className="flex w-full items-center justify-between gap-3 px-3.5 py-2.5 text-left transition-[transform,background-color] duration-150 ease-[cubic-bezier(0.23,1,0.32,1)] hover:bg-white/[0.03] active:scale-[0.99]"
            >
              <span className="flex min-w-0 items-center gap-2.5">
                <span className="flex size-7 shrink-0 items-center justify-center rounded-xl bg-white/[0.08] text-fg/70">
                  <Zap className="size-3.5" />
                </span>
                <span className="min-w-0">
                  <span className="block truncate text-xs font-semibold text-fg">
                    Modo instantáneo · HTTP Directo (Debrid)
                  </span>
                  <span className="block truncate text-[11px] text-muted">
                    Reproducción en 1 segundo en cualquier Wi-Fi o hotspot
                  </span>
                </span>
              </span>
              <ChevronDown
                className={cx(
                  "size-4 shrink-0 text-muted transition-transform duration-150 ease-[cubic-bezier(0.23,1,0.32,1)]",
                  debridHelpOpen && "rotate-180",
                )}
              />
            </button>

            {debridHelpOpen && (
              <div className="space-y-3 border-t border-white/[0.06] px-3.5 py-3">
                <p className="text-xs leading-relaxed text-muted">
                  Pega una URL de Torrentio o Comet configurada con{" "}
                  <span className="font-medium text-fg">Real-Debrid</span> o{" "}
                  <span className="font-medium text-fg">TorBox</span> para reproducir por HTTP
                  directo en 1 segundo en cualquier red Wi-Fi o hotspot, incluso si el tráfico P2P
                  está bloqueado.
                </p>
                <button
                  type="button"
                  onClick={handleFocusAddonInput}
                  className="inline-flex min-h-8 items-center gap-1.5 rounded-full bg-fg px-3.5 py-1.5 text-[13px] font-medium text-ink transition-[transform,background-color] duration-150 ease-[cubic-bezier(0.23,1,0.32,1)] hover:bg-white active:scale-[0.97]"
                >
                  <Zap className="size-3.5" />
                  Pegar URL con Debrid
                </button>
              </div>
            )}
          </div>
        </div>

        {/* Desktop-only advanced local engine & proxy (NEVER shown on Android or mobile) */}
        {showDesktopEngine && !isAndroid && (
          <div className="hidden md:block">
            <button
              type="button"
              onClick={() => setPcAdvancedOpen((v) => !v)}
              className="flex w-full items-center justify-between px-5 py-3 text-left text-xs font-medium text-muted transition hover:text-fg"
            >
              <span className="flex items-center gap-2">
                <HardDrive className="size-3.5" />
                Opciones avanzadas de red (PC)
              </span>
              <ChevronDown
                className={cx("size-4 transition-transform", pcAdvancedOpen && "rotate-180")}
              />
            </button>

            {pcAdvancedOpen && (
              <div className="space-y-4 border-t border-white/[0.06] px-5 py-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <span className="text-xs font-semibold text-muted">Motor P2P en escritorio</span>
                  <div className="flex gap-1 rounded-full bg-white/[0.06] p-1">
                    {(
                      [
                        { id: "none", label: "Desactivado" },
                        { id: "stremio-service", label: "Stremio Service" },
                        { id: "torrserver", label: "TorrServer" },
                      ] as const
                    ).map((o) => (
                      <button
                        key={o.id}
                        type="button"
                        onClick={() => handleEngineKindChange(o.id)}
                        className={cx(
                          "rounded-full px-3 py-1 text-[13px] font-medium transition",
                          engine.kind === o.id ? "bg-fg text-ink" : "text-muted hover:text-fg",
                        )}
                      >
                        {o.label}
                      </button>
                    ))}
                  </div>
                </div>

                {engine.kind !== "none" && (
                  <div className="flex flex-wrap items-center gap-2">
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
                      className="min-w-[220px] flex-1 rounded-full border border-white/10 bg-black/35 px-4 py-2 text-xs text-fg outline-none focus:border-white/35"
                    />
                    <button
                      type="button"
                      disabled={testingEngine}
                      onClick={() => void handleTestEngine()}
                      className="rounded-full bg-white/[0.07] shadow-[inset_0_0_0_1px_rgb(255_255_255/0.06)] px-3.5 py-2 text-[13px] font-medium"
                    >
                      Probar
                    </button>
                    <button
                      type="button"
                      disabled={testingEngine}
                      onClick={handleSaveEngine}
                      className="rounded-full bg-fg px-4 py-2 text-[13px] font-medium text-ink"
                    >
                      Guardar
                    </button>
                    {engineStatus && (
                      <p
                        className={cx(
                          "w-full text-xs",
                          engineStatus.ok ? "text-match" : "text-danger",
                        )}
                      >
                        {engineStatus.detail}
                      </p>
                    )}
                  </div>
                )}

                <div className="flex flex-wrap items-center gap-2">
                  <input
                    type="text"
                    inputMode="url"
                    autoComplete="off"
                    value={proxyUrl}
                    onChange={(e) => setProxyUrl(e.target.value)}
                    placeholder="Proxy HLS opcional (https://...)"
                    className="min-w-[220px] flex-1 rounded-full border border-white/10 bg-black/35 px-4 py-2 text-xs text-fg outline-none focus:border-white/35"
                  />
                  <button
                    type="button"
                    onClick={handleSaveProxy}
                    className="rounded-full bg-fg px-4 py-2 text-[13px] font-medium text-ink"
                  >
                    Guardar proxy
                  </button>
                </div>
              </div>
            )}
          </div>
        )}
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
      <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-white/[0.06] text-muted">
        <Puzzle className="size-4" />
      </span>
    );
  }

  return (
    <img
      src={logo}
      alt={name}
      onError={() => setFailed(true)}
      className="size-9 shrink-0 rounded-full bg-white/[0.06] object-cover"
    />
  );
}

function SectionCard({
  title,
  action,
  children,
  className,
}: {
  title: string;
  action?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <motion.section
      initial={{ opacity: 0, y: 14 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true }}
      transition={{ duration: 0.4, ease: [0.22, 1, 0.36, 1] }}
      className={cx(
        "overflow-hidden rounded-[24px] border border-white/[0.07] bg-white/[0.03]",
        className,
      )}
    >
      <div className="flex items-center justify-between gap-3 border-b border-white/[0.06] px-5 py-3">
        <h2 className="text-xs font-semibold tracking-wide text-muted">{title}</h2>
        {action}
      </div>
      <div className="divide-y divide-white/[0.06]">{children}</div>
    </motion.section>
  );
}
