import { motion } from "motion/react";
import type { ComponentProps, ReactNode } from "react";
import { cx } from "../lib/format";

type BtnProps = ComponentProps<typeof motion.button>;
const press = {
  whileTap: { scale: 0.96 },
  transition: { duration: 0.25, ease: [0.23, 1, 0.32, 1] as const },
};

export function PrimaryButton({
  className,
  children,
  ...rest
}: BtnProps & { children: ReactNode }) {
  return (
    <motion.button
      {...press}
      className={cx(
        "inline-flex h-11 items-center justify-center gap-2 rounded-full bg-fg px-6 text-[13px] font-bold tracking-[-0.01em] text-ink transition-[transform,background-color] duration-200 hover:scale-[1.02] hover:bg-white sm:h-12 sm:px-7 sm:text-sm",
        className,
      )}
      {...rest}
    >
      {children}
    </motion.button>
  );
}

export function GlassButton({ className, children, ...rest }: BtnProps & { children: ReactNode }) {
  return (
    <motion.button
      {...press}
      className={cx(
        "inline-flex h-11 items-center justify-center gap-2 rounded-full border border-white/14 bg-white/[0.08] px-5 text-[13px] font-semibold tracking-[-0.01em] text-fg backdrop-blur-xl transition-[transform,border-color,background-color] duration-200 hover:scale-[1.02] hover:border-white/30 hover:bg-white/[0.14] sm:h-12 sm:px-6 sm:text-sm",
        className,
      )}
      {...rest}
    >
      {children}
    </motion.button>
  );
}

export function IconButton({
  className,
  children,
  label,
  active,
  size = "md",
  ...rest
}: BtnProps & { children: ReactNode; label: string; active?: boolean; size?: "sm" | "md" | "lg" }) {
  return (
    <motion.button
      {...press}
      aria-label={label}
      aria-pressed={active}
      title={label}
      className={cx(
        "relative inline-flex shrink-0 items-center justify-center rounded-full border transition-[transform,border-color,background-color] duration-200 hover:scale-[1.05]",
        size === "sm" && "size-8",
        size === "md" && "size-10",
        size === "lg" && "size-11 sm:size-12",
        active
          ? "border-accent bg-accent text-accent-ink"
          : "border-white/14 bg-white/[0.08] text-fg backdrop-blur-xl hover:border-white/30 hover:bg-white/[0.14]",
        className,
      )}
      {...rest}
    >
      {children}
    </motion.button>
  );
}

export function Chip({
  active,
  children,
  className,
  ...rest
}: ComponentProps<"button"> & { active?: boolean }) {
  return (
    <button
      className={cx(
        "relative min-h-9 shrink-0 rounded-full border px-4 py-1.5 text-xs font-semibold whitespace-nowrap transition-[transform,border-color,background-color] duration-200 active:scale-95",
        active
          ? "border-accent bg-accent text-accent-ink"
          : "border-white/12 bg-white/[0.05] text-muted hover:border-white/25 hover:text-fg",
        className,
      )}
      {...rest}
    >
      {children}
    </button>
  );
}
