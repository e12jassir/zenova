import type { ComponentProps, ReactNode } from "react";
import { cx } from "../lib/format";

type BtnProps = ComponentProps<"button">;

/** Shared press physics: transform-only, quick in, soft out. */
const PRESS =
  "transition-[transform,background-color,color,opacity] duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] active:scale-[0.97] active:duration-100";

export function PrimaryButton({
  className,
  children,
  type = "button",
  ...rest
}: BtnProps & { children: ReactNode }) {
  return (
    <button
      type={type}
      className={cx(
        "inline-flex h-11 items-center justify-center gap-2 rounded-full bg-fg px-6 text-[14px] font-semibold tracking-[-0.01em] text-ink hover:bg-white sm:h-12 sm:px-7 sm:text-[15px]",
        PRESS,
        className,
      )}
      {...rest}
    >
      {children}
    </button>
  );
}

export function GlassButton({
  className,
  children,
  type = "button",
  ...rest
}: BtnProps & { children: ReactNode }) {
  return (
    <button
      type={type}
      className={cx(
        "material inline-flex h-11 items-center justify-center gap-2 rounded-full px-5 text-[14px] font-medium tracking-[-0.01em] text-fg hover:bg-white/[0.14] sm:h-12 sm:px-6 sm:text-[15px]",
        PRESS,
        className,
      )}
      {...rest}
    >
      {children}
    </button>
  );
}

export function IconButton({
  className,
  children,
  label,
  active,
  size = "md",
  type = "button",
  ...rest
}: BtnProps & { children: ReactNode; label: string; active?: boolean; size?: "sm" | "md" | "lg" }) {
  return (
    <button
      type={type}
      aria-label={label}
      aria-pressed={active}
      title={label}
      className={cx(
        "relative inline-flex shrink-0 items-center justify-center rounded-full",
        PRESS,
        size === "sm" && "size-8",
        size === "md" && "size-10",
        size === "lg" && "size-11 sm:size-12",
        active ? "bg-fg text-ink hover:bg-white" : "material text-fg hover:bg-white/[0.14]",
        className,
      )}
      {...rest}
    >
      {children}
    </button>
  );
}

export function Chip({
  active,
  children,
  className,
  type = "button",
  ...rest
}: ComponentProps<"button"> & { active?: boolean }) {
  return (
    <button
      type={type}
      className={cx(
        "relative min-h-9 shrink-0 rounded-full px-4 py-1.5 text-[13px] font-medium whitespace-nowrap",
        PRESS,
        active
          ? "bg-fg text-ink"
          : "bg-white/[0.06] text-muted shadow-[inset_0_0_0_1px_rgb(255_255_255/0.06)] hover:bg-white/[0.1] hover:text-fg",
        className,
      )}
      {...rest}
    >
      {children}
    </button>
  );
}
