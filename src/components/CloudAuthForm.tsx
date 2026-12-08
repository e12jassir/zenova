import { Eye, EyeOff, Loader2 } from "lucide-react";
import { useId, useState } from "react";
import { cloudActions } from "../lib/cloud";
import { ui } from "../lib/ui";

export function CloudAuthForm({
  mode,
  onModeChange,
  onSuccess,
  submitLabel,
  loading,
  onLoadingChange,
}: {
  mode: "login" | "register";
  onModeChange: (next: "login" | "register") => void;
  onSuccess?: (username: string, mode: "login" | "register") => void;
  submitLabel?: string;
  loading?: boolean;
  onLoadingChange?: (loading: boolean) => void;
}) {
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [showPass, setShowPass] = useState(false);
  const [internalLoading, setInternalLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const userHintId = useId();
  const errorId = useId();

  const isBusy = loading ?? internalLoading;
  const setBusy = (next: boolean) => {
    setInternalLoading(next);
    onLoadingChange?.(next);
  };

  const cleanUser = username.trim().toLowerCase();
  const userValid = /^[a-z0-9._-]{3,24}$/.test(cleanUser);
  const passValid = password.length >= 6;
  const canSubmit = userValid && passValid && !isBusy;

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canSubmit) return;
    setBusy(true);
    setError(null);
    try {
      if (mode === "register") {
        await cloudActions.register(cleanUser, password);
        ui.toast(`Cuenta @${cleanUser} creada`, "success");
      } else {
        await cloudActions.login(cleanUser, password);
        ui.toast(`Bienvenido, @${cleanUser}`, "success");
      }
      onSuccess?.(cleanUser, mode);
    } catch (err) {
      setError(err instanceof Error ? err.message : "No se pudo conectar con el servidor.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={submit} className="space-y-4">
      <label className="block">
        <span className="eyebrow mb-2 block px-1 text-fg/45">
          Usuario
        </span>
        <input
          autoFocus
          autoComplete="username"
          value={username}
          maxLength={24}
          aria-invalid={username.length > 0 && !userValid}
          aria-describedby={username.length > 0 && !userValid ? userHintId : undefined}
          onChange={(e) => setUsername(e.target.value)}
          placeholder="Nombre de usuario"
          className="min-h-12 w-full rounded-[14px] border border-transparent bg-white/[0.06] px-4 py-3 text-[16px] text-fg shadow-[inset_0_0_0_1px_rgb(255_255_255/0.06)] placeholder:text-fg/35 outline-none transition-[background-color,border-color] duration-200 focus:border-white/30 focus:bg-white/[0.09]"
        />
        {username.length > 0 && !userValid && (
          <span id={userHintId} className="mt-1.5 block text-xs text-muted">
            3 a 24 caracteres: letras, números, punto, guion o guion bajo.
          </span>
        )}
      </label>

      <label className="block">
        <span className="eyebrow mb-2 block px-1 text-fg/45">
          Contraseña
        </span>
        <div className="relative">
          <input
            type={showPass ? "text" : "password"}
            autoComplete={mode === "register" ? "new-password" : "current-password"}
            value={password}
            maxLength={128}
            aria-invalid={Boolean(error) || (password.length > 0 && !passValid)}
            aria-describedby={error ? errorId : undefined}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="Mínimo 6 caracteres"
            className="min-h-12 w-full rounded-[14px] border border-transparent bg-white/[0.06] px-4 py-3 pr-12 text-[16px] text-fg shadow-[inset_0_0_0_1px_rgb(255_255_255/0.06)] placeholder:text-fg/35 outline-none transition-[background-color,border-color] duration-200 focus:border-white/30 focus:bg-white/[0.09]"
          />
          <button
            type="button"
            onClick={() => setShowPass((v) => !v)}
            aria-label={showPass ? "Ocultar contraseña" : "Ver contraseña"}
            className="absolute top-1/2 right-2 flex size-10 -translate-y-1/2 items-center justify-center rounded-lg text-muted transition hover:text-fg"
          >
            {showPass ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
          </button>
        </div>
      </label>

      {error && (
        <div
          id={errorId}
          role="alert"
          className="rounded-[14px] bg-danger/12 px-4 py-3 text-sm font-medium text-danger"
        >
          {error}
        </div>
      )}

      <button
        type="submit"
        disabled={!canSubmit}
        className="mt-2 inline-flex w-full items-center justify-center gap-2 rounded-full bg-fg px-6 py-3.5 text-[15px] font-semibold tracking-[-0.01em] text-ink transition-[transform,background-color,opacity] duration-200 hover:bg-white active:scale-[0.98] disabled:cursor-not-allowed disabled:bg-white/[0.1] disabled:text-fg/40"
      >
        {isBusy && <Loader2 className="size-4 animate-spin" />}
        {submitLabel ?? (mode === "login" ? "Iniciar sesión" : "Crear cuenta")}
      </button>

      <p className="pt-2 text-center text-sm text-muted">
        {mode === "login" ? "¿Primera vez en Zenova?" : "¿Ya tienes cuenta?"}{" "}
        <button
          type="button"
          disabled={isBusy}
          onClick={() => {
            onModeChange(mode === "login" ? "register" : "login");
            setError(null);
          }}
          className="font-semibold text-fg underline-offset-4 transition hover:text-white hover:underline"
        >
          {mode === "login" ? "Crear cuenta" : "Iniciar sesión"}
        </button>
      </p>
    </form>
  );
}
