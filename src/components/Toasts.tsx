import { AnimatePresence, motion } from "motion/react";
import { CheckCircle2, Sparkles } from "lucide-react";
import { useUi } from "../lib/ui";

export function Toasts() {
  const toasts = useUi((s) => s.toasts);
  return (
    <div
      aria-live="polite"
      aria-atomic="true"
      className="pointer-events-none fixed inset-x-0 bottom-[calc(5.6rem+var(--safe-bottom))] z-[100] flex flex-col items-center gap-2 px-4 md:bottom-8"
    >
      <AnimatePresence>
        {toasts.map((t) => (
          <motion.div
            key={t.id}
            layout
            initial={{ opacity: 0, y: 16, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 12, scale: 0.95, transition: { duration: 0.2 } }}
            transition={{ duration: 0.42, ease: [0.22, 1, 0.36, 1] }}
            className="material-thick flex items-center gap-2.5 rounded-full py-2.5 pr-5 pl-3.5 text-[13.5px] font-medium tracking-[-0.01em] text-fg shadow-[0_18px_40px_-16px_rgb(0_0_0/0.9)]"
            role="status"
          >
            {t.tone === "success" ? (
              <CheckCircle2 className="size-[18px] text-match" strokeWidth={2} />
            ) : t.tone === "accent" ? (
              <Sparkles className="size-[18px] text-fg/80" strokeWidth={1.8} />
            ) : (
              <span className="mx-1 size-1.5 rounded-full bg-fg/70" />
            )}
            {t.message}
          </motion.div>
        ))}
      </AnimatePresence>
    </div>
  );
}
