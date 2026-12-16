import { AnimatePresence, motion } from "framer-motion";
import { AlertCircle, CheckCircle2, Info, X } from "lucide-react";
import { useAppStore } from "../stores/appStore";

export function ToastContainer() {
  const toasts = useAppStore((s) => s.toasts);
  const dismissToast = useAppStore((s) => s.dismissToast);

  return (
    <div className="fixed bottom-5 right-5 z-[100] flex flex-col gap-2.5 max-w-sm pointer-events-none">
      <AnimatePresence>
        {toasts.map((t) => {
          const Icon =
            t.type === "success"
              ? CheckCircle2
              : t.type === "error"
                ? AlertCircle
                : Info;
          const borderColor =
            t.type === "success"
              ? "border-emerald-400/40"
              : t.type === "error"
                ? "border-red-400/50"
                : "border-sky-400/40";
          const iconColor =
            t.type === "success"
              ? "text-emerald-400"
              : t.type === "error"
                ? "text-red-400"
                : "text-sky-400";

          return (
            <motion.div
              key={t.id}
              initial={{ opacity: 0, y: 14, scale: 0.96 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 8, scale: 0.96 }}
              className={`pointer-events-auto glass-panel ${borderColor} rounded-xl px-3.5 py-2.5 shadow-2xl flex items-start gap-2.5 text-sm`}
            >
              <Icon className={`w-4 h-4 shrink-0 mt-0.5 ${iconColor}`} />
              <span className="flex-1 text-white/90 leading-snug break-all">{t.message}</span>
              <button
                onClick={() => dismissToast(t.id)}
                className="text-white/45 hover:text-white cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </motion.div>
          );
        })}
      </AnimatePresence>
    </div>
  );
}
