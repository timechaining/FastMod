import { getCurrentWindow } from "@tauri-apps/api/window";
import { Minus, Settings, Square, X } from "lucide-react";
import { useI18n } from "../lib/i18n";
import { useAppStore } from "../stores/appStore";

export function TitleBar() {
  const { tx } = useI18n();
  const win = getCurrentWindow();
  const openHub = useAppStore((s) => s.openHub);

  return (
    <div
      data-tauri-drag-region
      className="fixed top-0 left-[72px] right-0 h-11 z-40 flex items-center justify-end px-3 gap-1.5 pointer-events-auto"
    >
      <div data-tauri-drag-region className="flex-1 h-full" />
      <button
        onClick={() => openHub("settings")}
        title={tx("全局设置", "Global Settings")}
        className="w-8 h-8 rounded-full flex items-center justify-center text-white/70 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
      >
        <Settings className="w-4 h-4" />
      </button>
      <button
        onClick={() => win.minimize()}
        title={tx("最小化", "Minimize")}
        className="w-8 h-8 rounded-full flex items-center justify-center text-white/70 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
      >
        <Minus className="w-4 h-4" />
      </button>
      <button
        onClick={() => win.toggleMaximize()}
        title={tx("最大化 / 还原", "Maximize / Restore")}
        className="w-8 h-8 rounded-full flex items-center justify-center text-white/70 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
      >
        <Square className="w-3.5 h-3.5" />
      </button>
      <button
        onClick={() => win.close()}
        title={tx("关闭", "Close")}
        className="w-8 h-8 rounded-full flex items-center justify-center text-white/70 hover:text-white hover:bg-red-500/80 transition-colors cursor-pointer"
      >
        <X className="w-4 h-4" />
      </button>
    </div>
  );
}
