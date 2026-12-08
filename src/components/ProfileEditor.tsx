import { AnimatePresence, motion } from "motion/react";
import { Check, ImagePlus, Lock, Palette, Sparkles, Trash2, X } from "lucide-react";
import { useEffect, useId, useMemo, useRef, useState, type ChangeEvent } from "react";
import { cx } from "../lib/format";
import { actions, appStore, useProfiles } from "../lib/store";
import { applyPalette, THEMES } from "../lib/themes";
import { useTvMode } from "../lib/tv-mode";
import { ui, useUi } from "../lib/ui";
import { getUniverse, UNIVERSE_CATEGORIES, UNIVERSES } from "../lib/universes";
import { ART, AVATAR_COUNT, AVATAR_GROUPS, Avatar, getAvatarArt } from "./Avatar";

const MAX_AVATAR_BYTES = 48_000;

function compressImageToDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error("No se pudo leer la imagen."));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error("Formato de imagen no compatible."));
      img.onload = () => {
        const size = 160;
        const canvas = document.createElement("canvas");
        canvas.width = size;
        canvas.height = size;
        const ctx = canvas.getContext("2d");
        if (!ctx) return reject(new Error("Canvas no disponible."));
        const side = Math.min(img.width, img.height);
        const sx = (img.width - side) / 2;
        const sy = (img.height - side) / 2;
        ctx.drawImage(img, sx, sy, side, side, 0, 0, size, size);

        let dataUrl = canvas.toDataURL("image/webp", 0.8);
        if (!dataUrl.startsWith("data:image/webp") || dataUrl.length > MAX_AVATAR_BYTES) {
          dataUrl = canvas.toDataURL("image/jpeg", 0.78);
        }
        if (dataUrl.length > 48_000) {
          dataUrl = canvas.toDataURL("image/jpeg", 0.58);
        }
        if (dataUrl.length > 64_000) {
          return reject(new Error("La imagen sigue siendo demasiado pesada."));
        }
        resolve(dataUrl);
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  });
}

export function ProfileEditor() {
  const editor = useUi((s) => s.profileEditor);
  return (
    <AnimatePresence>
      {editor && <Editor key={editor.profileId ?? "new"} profileId={editor.profileId} />}
    </AnimatePresence>
  );
}

function Editor({ profileId }: { profileId: string | null }) {
  const tvMode = useTvMode();
  const profiles = useProfiles();
  const existing = profiles.find((p) => p.id === profileId);

  const defaultUniverse = UNIVERSES[profiles.length % UNIVERSES.length];
  const initialAvatarId =
    existing?.avatarId ?? (existing?.universeId ? `uni-${existing.universeId}` : ART[0].id);
  const initialFollowUniverseTheme = existing
    ? appStore.get().data[existing.id]?.settings?.followUniverseTheme !== false
    : true;
  const existingThemeId = existing
    ? (appStore.get().data[existing.id]?.settings?.theme ?? "ember")
    : "ember";

  const [name, setName] = useState(existing?.name ?? "");
  const [avatar, setAvatar] = useState(existing?.avatar ?? profiles.length % AVATAR_COUNT);
  const [avatarId, setAvatarId] = useState<string>(initialAvatarId);
  const [avatarImage, setAvatarImage] = useState<string | undefined>(existing?.avatarImage);
  const [universeId, setUniverseId] = useState<string | undefined>(
    existing ? existing.universeId : defaultUniverse?.id,
  );
  const [followUniverseTheme, setFollowUniverseTheme] = useState<boolean>(
    initialFollowUniverseTheme,
  );
  const [tab, setTab] = useState<"munequitos" | "universos">(
    initialAvatarId.startsWith("uni-") ? "universos" : "munequitos",
  );
  const [kids, setKids] = useState(existing?.kids ?? false);
  const [lock, setLock] = useState(Boolean(existing?.pin));
  const [pin, setPin] = useState(existing?.pin ?? "");
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [photoError, setPhotoError] = useState<string | null>(null);

  const nameHintId = useId();
  const pinHintId = useId();

  const prevCssRef = useRef<Record<string, string> | null>(null);
  useEffect(() => {
    const s = getComputedStyle(document.documentElement);
    prevCssRef.current = {
      "--color-ink": s.getPropertyValue("--color-ink").trim(),
      "--color-raised": s.getPropertyValue("--color-raised").trim(),
      "--color-surface": s.getPropertyValue("--color-surface").trim(),
      "--color-surface-hi": s.getPropertyValue("--color-surface-hi").trim(),
      "--color-fg": s.getPropertyValue("--color-fg").trim(),
      "--color-muted": s.getPropertyValue("--color-muted").trim(),
      "--color-dim": s.getPropertyValue("--color-dim").trim(),
      "--color-accent": s.getPropertyValue("--color-accent").trim(),
      "--color-accent-hi": s.getPropertyValue("--color-accent-hi").trim(),
      "--color-accent-ink": s.getPropertyValue("--color-accent-ink").trim(),
      "--color-focus": s.getPropertyValue("--color-focus").trim(),
      "--color-danger": s.getPropertyValue("--color-danger").trim(),
      "--zen-aura-1": s.getPropertyValue("--zen-aura-1").trim(),
      "--zen-aura-2": s.getPropertyValue("--zen-aura-2").trim(),
    };
    return () => {
      const prev = prevCssRef.current;
      if (!prev) return;
      const root = document.documentElement.style;
      for (const [k, v] of Object.entries(prev)) {
        if (v) root.setProperty(k, v);
      }
    };
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && ui.closeProfileEditor();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const selectedUniverse = useMemo(() => getUniverse(universeId), [universeId]);
  const selectedArt = useMemo(
    () => (avatarId.startsWith("art-") ? getAvatarArt(avatarId) : undefined),
    [avatarId],
  );
  const sections = useMemo(
    () =>
      UNIVERSE_CATEGORIES.map((cat) => ({
        ...cat,
        items: UNIVERSES.filter((u) => u.category === cat.id),
      })),
    [],
  );
  const artSections = useMemo(
    () =>
      AVATAR_GROUPS.map((grp) => ({
        ...grp,
        items: ART.map((item, idx) => ({ item, idx })).filter(
          ({ item }) => item.category === grp.id,
        ),
      })),
    [],
  );

  const activePalette =
    followUniverseTheme && selectedUniverse
      ? selectedUniverse.palette
      : THEMES[existingThemeId].palette;

  useEffect(() => {
    if (followUniverseTheme && selectedUniverse) {
      applyPalette(selectedUniverse.palette);
    } else if (prevCssRef.current) {
      applyPalette(THEMES[existingThemeId].palette);
    }
  }, [followUniverseTheme, selectedUniverse, existingThemeId]);

  const nameValid = name.trim().length > 0;
  const pinValid = !lock || /^\d{4}$/.test(pin);
  const valid = nameValid && pinValid;

  const onPhotoPick = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setPhotoError(null);
    try {
      const compressed = await compressImageToDataUrl(file);
      setAvatarImage(compressed);
      ui.toast("Foto cargada", "success");
    } catch (err) {
      setPhotoError(err instanceof Error ? err.message : "No se pudo procesar la imagen.");
    } finally {
      e.target.value = "";
    }
  };

  const save = () => {
    if (!valid) return;
    const payload = {
      name: name.trim().slice(0, 20),
      avatar,
      avatarId,
      avatarImage,
      universeId: selectedUniverse?.id,
      kids,
      pin: lock ? pin : undefined,
    };
    if (existing) {
      actions.updateProfile(existing.id, payload);
      actions.setProfileUniverseTheme(existing.id, followUniverseTheme);
      ui.toast("Perfil actualizado", "success");
    } else {
      const newId = actions.addProfile(payload);
      actions.setProfileUniverseTheme(newId, followUniverseTheme);
      ui.toast(`Perfil "${payload.name}" creado`, "success");
    }
    prevCssRef.current = null;
    ui.closeProfileEditor();
  };

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.2, ease: [0.23, 1, 0.32, 1] }}
      className={cx(
        "fixed inset-0 z-[95] flex items-center justify-center overflow-y-auto p-4 max-sm:items-end max-sm:p-0",
        tvMode ? "bg-black/92" : "bg-black/75 backdrop-blur-lg",
      )}
      onClick={(e) => e.target === e.currentTarget && ui.closeProfileEditor()}
    >
      <motion.div
        initial={{ opacity: 0, y: 14, scale: 0.985 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        exit={{ opacity: 0, y: 10, scale: 0.985 }}
        transition={{ duration: 0.22, ease: [0.23, 1, 0.32, 1] }}
        className="relative flex max-h-[92dvh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-white/[0.09] bg-raised/95 p-5 pb-[calc(1.25rem+var(--safe-bottom))] shadow-[inset_0_1px_0_rgba(255,255,255,0.08),0_28px_72px_-16px_rgba(0,0,0,0.88)] sm:rounded-[24px] sm:p-6 max-sm:rounded-b-none max-sm:border-x-0 max-sm:border-b-0"
        role="dialog"
        aria-modal="true"
        aria-label={existing ? "Editar perfil" : "Nuevo perfil"}
      >
        {/* Minimalist Console Identity Header */}
        <div className="mb-3.5 flex shrink-0 items-center justify-between gap-3 border-b border-white/[0.07] pb-4">
          <div className="flex min-w-0 flex-1 items-center gap-3.5">
            <div
              className="relative shrink-0 rounded-full p-[2.5px] transition-transform duration-150 ease-[cubic-bezier(0.23,1,0.32,1)]"
              style={{
                boxShadow: "0 0 0 1px rgb(255 255 255 / 0.18), 0 18px 40px -16px rgb(0 0 0 / 0.9)",
              }}
            >
              <Avatar
                index={avatar}
                avatarId={avatarId}
                imageUrl={avatarImage}
                universeId={selectedUniverse?.id}
                alt={name || "Avatar"}
                rounded="rounded-full"
                className="size-16 sm:size-[72px]"
              />
            </div>

            <div className="min-w-0 flex-1 space-y-1.5">
              <div className="flex flex-wrap items-center gap-2">
                <span
                  className="text-xs font-semibold"
                  style={{ color: "color-mix(in oklab, var(--color-fg) 55%, transparent)" }}
                >
                  {avatarImage
                    ? "Foto personalizada"
                    : selectedArt
                      ? `${selectedArt.name}${selectedUniverse ? ` · ${selectedUniverse.name}` : ""}`
                      : selectedUniverse
                        ? `${selectedUniverse.characterName} · ${selectedUniverse.name}`
                        : "Elige un personaje"}
                </span>
                {selectedUniverse && (
                  <span className="rounded-full bg-white/[0.07] shadow-[inset_0_0_0_1px_rgb(255_255_255/0.06)] px-2 py-0.5 text-[10px] font-medium text-muted">
                    {followUniverseTheme ? "Tema propio activo" : "Tema manual"}
                  </span>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <input
                  autoFocus={!tvMode}
                  value={name}
                  maxLength={20}
                  aria-label="Nombre del perfil"
                  aria-invalid={!nameValid}
                  aria-describedby={nameHintId}
                  onChange={(e) => setName(e.target.value)}
                  onKeyDown={(e) => e.key === "Enter" && save()}
                  placeholder="Nombre del perfil"
                  className="min-h-10 min-w-[140px] flex-1 rounded-full bg-white/[0.07] px-4 py-1.5 text-sm font-semibold text-fg shadow-[inset_0_0_0_1px_rgb(255_255_255/0.05)] outline-none transition-[border-color,background-color] duration-150 ease-[cubic-bezier(0.23,1,0.32,1)] placeholder:text-dim focus:border-white/35 focus:bg-white/[0.06] sm:text-base"
                />
                {!tvMode && (
                  <label className="inline-flex min-h-10 cursor-pointer items-center gap-1.5 rounded-full bg-white/[0.07] px-3.5 py-1.5 text-[13px] font-medium text-fg shadow-[inset_0_0_0_1px_rgb(255_255_255/0.05)] transition-[background-color,border-color,transform] duration-150 ease-[cubic-bezier(0.23,1,0.32,1)] hover:bg-white/[0.09] active:scale-[0.97]">
                    <ImagePlus className="size-3.5 text-fg/70" />
                    <span>{avatarImage ? "Cambiar" : "Foto propia"}</span>
                    <input
                      type="file"
                      accept="image/png,image/jpeg,image/webp"
                      onChange={onPhotoPick}
                      className="sr-only"
                    />
                  </label>
                )}
              </div>

              {!nameValid && (
                <span id={nameHintId} className="block text-[11px] text-muted">
                  Escribe un nombre para continuar.
                </span>
              )}
              {avatarImage && (
                <button
                  type="button"
                  onClick={() => setAvatarImage(undefined)}
                  className="text-[11px] font-semibold text-fg/70 transition-opacity duration-150 hover:underline active:opacity-80"
                >
                  Usar retrato del personaje
                </button>
              )}
              {photoError && <p className="text-xs font-semibold text-danger">{photoError}</p>}
            </div>
          </div>

          <button
            type="button"
            onClick={() => ui.closeProfileEditor()}
            aria-label="Cerrar"
            className="flex size-9 shrink-0 items-center justify-center rounded-full bg-white/[0.07] text-muted shadow-[inset_0_0_0_1px_rgb(255_255_255/0.05)] transition-[color,background-color,border-color,transform] duration-150 ease-[cubic-bezier(0.23,1,0.32,1)] hover:bg-white/[0.09] hover:text-fg active:scale-[0.97]"
          >
            <X className="size-4" />
          </button>
        </div>

        {/* Gallery Tabs: Muñequitos (40) & Universos (37) */}
        <div
          data-tv-row="editor-tabs"
          className="mb-3 flex shrink-0 flex-wrap items-center justify-between gap-2"
        >
          <div className="inline-flex items-center gap-1 rounded-full bg-white/[0.07] p-1 shadow-[inset_0_0_0_1px_rgb(255_255_255/0.05)]">
            <button
              type="button"
              aria-pressed={tab === "munequitos"}
              onClick={() => setTab("munequitos")}
              className={cx(
                "inline-flex min-h-8 items-center gap-1.5 rounded-full px-3.5 text-[13px] font-medium transition-[color,background-color,transform] duration-150 ease-[cubic-bezier(0.23,1,0.32,1)] active:scale-[0.97]",
                tab === "munequitos"
                  ? "bg-fg text-ink"
                  : "text-muted hover:text-fg",
              )}
            >
              <Sparkles className="size-3.5" />
              <span>Muñequitos ({AVATAR_COUNT})</span>
            </button>
            <button
              type="button"
              aria-pressed={tab === "universos"}
              onClick={() => setTab("universos")}
              className={cx(
                "inline-flex min-h-8 items-center gap-1.5 rounded-full px-3.5 text-[13px] font-medium transition-[color,background-color,transform] duration-150 ease-[cubic-bezier(0.23,1,0.32,1)] active:scale-[0.97]",
                tab === "universos"
                  ? "bg-fg text-ink"
                  : "text-muted hover:text-fg",
              )}
            >
              <Palette className="size-3.5" />
              <span>Universos ({UNIVERSES.length})</span>
            </button>
          </div>

          {selectedUniverse && (
            <button
              type="button"
              role="switch"
              aria-checked={followUniverseTheme}
              onClick={() => setFollowUniverseTheme((v) => !v)}
              className={cx(
                "inline-flex min-h-8 items-center gap-2 rounded-full border px-3 py-1 text-[11px] font-semibold transition-[color,background-color,border-color,transform] duration-150 ease-[cubic-bezier(0.23,1,0.32,1)] active:scale-[0.97]",
                followUniverseTheme
                  ? "border-white/20 bg-white/[0.08] text-fg"
                  : "border-white/[0.09] bg-white/[0.04] text-muted hover:border-white/[0.18] hover:text-fg",
              )}
            >
              <span>Usar tema visual del universo</span>
              <span
                className={cx(
                  "rounded-full px-1.5 py-0.5 text-[10px] font-semibold",
                  followUniverseTheme ? "bg-fg text-ink" : "bg-white/10 text-dim",
                )}
              >
                {followUniverseTheme ? "Sí" : "No"}
              </span>
            </button>
          )}
        </div>

        {/* Circular Character Gallery */}
        <div className="min-h-0 flex-1 space-y-6 overflow-y-auto pr-1 pb-3">
          {tab === "munequitos" ? (
            artSections.map((sec) => (
              <section key={sec.id}>
                <h3 className="mb-3 text-[11px] font-semibold tracking-[0.08em] text-muted/90 uppercase">
                  {sec.label}
                </h3>
                <div
                  data-tv-row={`editor-art-${sec.id}`}
                  className="grid grid-cols-4 gap-3 sm:grid-cols-6"
                >
                  {sec.items.map(({ item: art, idx }) => {
                    const selected = avatarId === art.id && !avatarImage;
                    return (
                      <button
                        key={art.id}
                        type="button"
                        aria-label={art.name}
                        title={art.name}
                        aria-pressed={selected}
                        onClick={() => {
                          setAvatarId(art.id);
                          setAvatar(idx);
                          setAvatarImage(undefined);
                        }}
                        className="round-picker group/u flex flex-col items-center gap-1.5 text-center outline-none transition-transform duration-150 ease-[cubic-bezier(0.23,1,0.32,1)] active:scale-[0.97]"
                      >
                        <span
                          data-round-ring
                          className="relative block aspect-square w-full max-w-[78px] rounded-full p-[2.5px] transition-transform duration-150 ease-[cubic-bezier(0.23,1,0.32,1)] group-hover/u:scale-[1.06]"
                          style={{
                            boxShadow: selected
                              ? "0 0 0 2px var(--color-fg), 0 10px 24px -10px rgb(0 0 0 / 0.9)"
                              : "0 0 0 1px rgba(255,255,255,0.12)",
                          }}
                        >
                          <Avatar
                            index={idx}
                            avatarId={art.id}
                            alt={art.name}
                            rounded="rounded-full"
                            className="size-full"
                          />
                          {selected && (
                            <span
                              className="absolute right-0 bottom-0 flex size-5 items-center justify-center rounded-full shadow"
                              style={{
                                backgroundColor: "var(--color-fg)",
                                color: "var(--color-ink)",
                              }}
                            >
                              <Check className="size-3" strokeWidth={3} />
                            </span>
                          )}
                        </span>
                        <span
                          className={cx(
                            "w-full truncate text-[11px] font-medium leading-tight",
                            selected
                              ? "font-semibold text-fg"
                              : "text-muted group-hover/u:text-fg",
                          )}
                        >
                          {art.name}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </section>
            ))
          ) : (
            <>
              <div data-tv-row="editor-uni-options" className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  aria-pressed={!selectedUniverse}
                  onClick={() => {
                    setUniverseId(undefined);
                    if (avatarId.startsWith("uni-")) {
                      setAvatarId(ART[avatar % AVATAR_COUNT]?.id ?? ART[0].id);
                    }
                  }}
                  className={cx(
                    "inline-flex min-h-8 items-center gap-1.5 rounded-full border px-3.5 py-1 text-[13px] font-medium transition-[color,background-color,border-color,transform] duration-150 ease-[cubic-bezier(0.23,1,0.32,1)] active:scale-[0.97]",
                    !selectedUniverse
                      ? "border-white/20 bg-white/[0.08] text-fg"
                      : "border-white/[0.09] bg-white/[0.04] text-muted hover:border-white/[0.2] hover:text-fg",
                  )}
                >
                  {!selectedUniverse && <Check className="size-3 text-fg/70" strokeWidth={3} />}
                  <span>Sin universo (Tema manual)</span>
                </button>
              </div>

              {sections.map((sec) => (
                <section key={sec.id}>
                  <h3 className="mb-3 text-[11px] font-semibold tracking-[0.08em] text-muted/90 uppercase">
                    {sec.label}
                  </h3>
                  <div
                    data-tv-row={`editor-sec-${sec.id}`}
                    className="grid grid-cols-4 gap-3 sm:grid-cols-6"
                  >
                    {sec.items.map((u) => {
                      const selected =
                        avatarId === `uni-${u.id}` && selectedUniverse?.id === u.id && !avatarImage;
                      return (
                        <button
                          key={u.id}
                          type="button"
                          aria-label={`${u.characterName} (${u.name})`}
                          title={`${u.characterName} · ${u.name}`}
                          aria-pressed={selected}
                          onClick={() => {
                            setAvatarId(`uni-${u.id}`);
                            setUniverseId(u.id);
                            setAvatar(u.fallbackAvatarIndex);
                            setAvatarImage(undefined);
                          }}
                          className="round-picker group/u flex flex-col items-center gap-1.5 text-center outline-none transition-transform duration-150 ease-[cubic-bezier(0.23,1,0.32,1)] active:scale-[0.97]"
                        >
                          <span
                            data-round-ring
                            className="relative block aspect-square w-full max-w-[78px] rounded-full p-[2.5px] transition-transform duration-150 ease-[cubic-bezier(0.23,1,0.32,1)] group-hover/u:scale-[1.06]"
                            style={{
                              boxShadow: selected
                                ? `0 0 0 2.5px ${u.palette.accent}, 0 8px 22px -6px ${u.palette.accent}80`
                                : selectedUniverse?.id === u.id
                                  ? `0 0 0 1.5px ${u.palette.accent}99`
                                  : "0 0 0 1px rgba(255,255,255,0.12)",
                            }}
                          >
                            <Avatar
                              index={u.fallbackAvatarIndex}
                              avatarId={`uni-${u.id}`}
                              universeId={u.id}
                              alt={u.characterName}
                              rounded="rounded-full"
                              className="size-full"
                            />
                            {selected && (
                              <span
                                className="absolute right-0 bottom-0 flex size-5 items-center justify-center rounded-full shadow"
                                style={{
                                  backgroundColor: u.palette.accent,
                                  color: u.palette.accentInk,
                                }}
                              >
                                <Check className="size-3" strokeWidth={3} />
                              </span>
                            )}
                          </span>
                          <span
                            className={cx(
                              "w-full truncate text-[11px] font-medium leading-tight",
                              selected
                                ? "font-semibold text-fg"
                                : "text-muted group-hover/u:text-fg",
                            )}
                          >
                            {u.characterName}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </section>
              ))}
            </>
          )}
        </div>

        {/* Minimal Footer: Kids + PIN + Save */}
        <div className="mt-4 shrink-0 space-y-3 border-t border-white/[0.07] pt-3.5">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              role="switch"
              aria-checked={kids}
              onClick={() => setKids((v) => !v)}
              className={cx(
                "flex min-h-9 items-center gap-2 rounded-full border px-3.5 py-1 text-[13px] font-medium transition-[color,background-color,border-color,transform] duration-150 ease-[cubic-bezier(0.23,1,0.32,1)] active:scale-[0.97]",
                kids
                  ? "border-white/20 bg-white/[0.08] text-fg"
                  : "border-white/[0.09] bg-white/[0.04] text-muted hover:border-white/[0.18] hover:text-fg",
              )}
            >
              <span>Perfil infantil</span>
              <span
                className={cx(
                  "rounded-full px-2 py-0.5 text-[10px] font-semibold",
                  kids ? "bg-fg text-ink" : "bg-white/10 text-dim",
                )}
              >
                {kids ? "Activo" : "No"}
              </span>
            </button>

            <div className="flex min-h-9 items-center gap-2 rounded-full bg-white/[0.07] px-3.5 py-1 shadow-[inset_0_0_0_1px_rgb(255_255_255/0.05)]">
              <button
                type="button"
                role="switch"
                aria-checked={lock}
                onClick={() => setLock((v) => !v)}
                className="flex items-center gap-1.5 text-xs font-semibold text-muted transition-colors duration-150 hover:text-fg"
              >
                <Lock className={cx("size-3.5", lock ? "text-fg/70" : "text-dim")} />
                <span>PIN</span>
              </button>
              {lock && (
                <input
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  value={pin}
                  aria-invalid={!pinValid}
                  aria-describedby={pinHintId}
                  onChange={(e) => setPin(e.target.value.replace(/\D/g, "").slice(0, 4))}
                  placeholder="0000"
                  aria-label="PIN de 4 dígitos"
                  className="numeric h-7 w-18 rounded-full bg-white/[0.07] shadow-[inset_0_0_0_1px_rgb(255_255_255/0.06)] px-2 text-center text-[13px] font-medium tracking-[0.08em] text-fg outline-none transition-[border-color,background-color] duration-150 ease-[cubic-bezier(0.23,1,0.32,1)] focus:border-white/35 focus:bg-white/[0.08]"
                />
              )}
            </div>
            {lock && !pinValid && (
              <span id={pinHintId} className="text-xs font-semibold text-danger">
                4 dígitos
              </span>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={!valid}
              onClick={save}
              className="min-h-10 rounded-full bg-fg px-6 py-2 text-[13px] font-medium text-ink transition-[background-color,transform] duration-150 ease-[cubic-bezier(0.23,1,0.32,1)] hover:bg-white active:scale-[0.97] disabled:cursor-not-allowed disabled:opacity-40"
            >
              Guardar
            </button>
            <button
              type="button"
              onClick={() => ui.closeProfileEditor()}
              className="min-h-10 rounded-full bg-white/[0.07] px-5 py-2 text-[13px] font-medium text-muted shadow-[inset_0_0_0_1px_rgb(255_255_255/0.05)] transition-[color,background-color,border-color,transform] duration-150 ease-[cubic-bezier(0.23,1,0.32,1)] hover:bg-white/[0.08] hover:text-fg active:scale-[0.97]"
            >
              Cancelar
            </button>
            {existing && profiles.length > 1 && (
              <button
                type="button"
                onClick={() => {
                  if (!confirmDelete) return setConfirmDelete(true);
                  actions.deleteProfile(existing.id);
                  prevCssRef.current = null;
                  ui.toast("Perfil eliminado");
                  ui.closeProfileEditor();
                }}
                className={cx(
                  "ml-auto inline-flex min-h-10 items-center gap-1.5 rounded-full border px-4 py-2 text-[13px] font-medium transition-[color,background-color,border-color,transform] duration-150 ease-[cubic-bezier(0.23,1,0.32,1)] active:scale-[0.97]",
                  confirmDelete
                    ? "border-danger bg-danger text-ink"
                    : "border-transparent text-danger hover:border-danger/25 hover:bg-danger/12",
                )}
              >
                <Trash2 className="size-3.5" />
                {confirmDelete ? "Confirmar" : "Eliminar"}
              </button>
            )}
          </div>
        </div>
      </motion.div>
    </motion.div>
  );
}

export function Toggle({
  label,
  hint,
  checked,
  onChange,
}: {
  label: string;
  hint?: string;
  checked: boolean;
  onChange: (v: boolean) => void;
}) {
  return (
    <label className="flex min-h-14 cursor-pointer items-center justify-between gap-5 px-5 py-3.5">
      <span className="min-w-0">
        <span className="block text-sm font-semibold text-fg sm:text-[15px]">{label}</span>
        {hint && <span className="mt-0.5 block text-xs leading-relaxed text-muted">{hint}</span>}
      </span>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        aria-label={label}
        onClick={(e) => {
          e.preventDefault();
          onChange(!checked);
        }}
        className={cx(
          "relative flex h-7 w-12 shrink-0 items-center rounded-full p-1 transition-[background-color,transform] duration-150 ease-[cubic-bezier(0.23,1,0.32,1)] active:scale-[0.95]",
          checked ? "bg-fg" : "bg-white/15",
        )}
      >
        <span
          className={cx(
            "pointer-events-none block size-5 rounded-full shadow transition-transform duration-150 ease-[cubic-bezier(0.23,1,0.32,1)]",
            checked ? "translate-x-5 bg-ink" : "translate-x-0 bg-fg",
          )}
        />
      </button>
    </label>
  );
}
