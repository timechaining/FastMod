import { listen } from "@tauri-apps/api/event";
import { AnimatePresence, motion } from "framer-motion";
import { useEffect } from "react";
import { DownloadToastBar } from "./components/DownloadToastBar";
import { GameSettingsModal } from "./components/GameSettingsModal";
import { GameStage } from "./components/GameStage";
import { LeftRail } from "./components/LeftRail";
import { ModDetailDrawer } from "./components/ModDetailDrawer";
import { ModHubView } from "./components/ModHubView";
import { TitleBar } from "./components/TitleBar";
import { ToastContainer } from "./components/ToastContainer";
import { useI18n } from "./lib/i18n";
import { api } from "./lib/tauri";
import { useAppStore } from "./stores/appStore";
import type { DownloadProgressPayload } from "./types";

export default function App() {
  const { tx } = useI18n();
  const initialized = useAppStore((s) => s.initialized);
  const bootstrap = useAppStore((s) => s.bootstrap);
  const activeSurface = useAppStore((s) => s.activeSurface);
  const games = useAppStore((s) => s.games);
  const selectedGameId = useAppStore((s) => s.selectedGameId);
  const updateDownloadTask = useAppStore((s) => s.updateDownloadTask);
  const refreshRunningGames = useAppStore((s) => s.refreshRunningGames);

  useEffect(() => {
    bootstrap();
  }, [bootstrap]);

  useEffect(() => {
    const onError = (ev: ErrorEvent) => {
      api.appendFrontendLog("ERROR", "window", ev.message || "Uncaught error").catch(() => {});
    };
    const onRejection = (ev: PromiseRejectionEvent) => {
      const msg = ev.reason instanceof Error ? ev.reason.message : String(ev.reason);
      api.appendFrontendLog("ERROR", "promise", msg).catch(() => {});
    };
    window.addEventListener("error", onError);
    window.addEventListener("unhandledrejection", onRejection);
    return () => {
      window.removeEventListener("error", onError);
      window.removeEventListener("unhandledrejection", onRejection);
    };
  }, []);

  useEffect(() => {
    refreshRunningGames();
    const timer = setInterval(() => {
      refreshRunningGames();
    }, 3000);
    return () => clearInterval(timer);
  }, [refreshRunningGames]);

  useEffect(() => {
    let unlisten: (() => void) | undefined;
    listen<DownloadProgressPayload>("gb-download-progress", (ev) => {
      updateDownloadTask(ev.payload);
    }).then((fn) => {
      unlisten = fn;
    });
    return () => {
      if (unlisten) unlisten();
    };
  }, [updateDownloadTask]);

  const activeGame = games.find((g) => g.id === selectedGameId);
  useEffect(() => {
    if (activeGame?.accent_color) {
      document.documentElement.style.setProperty("--game-accent", activeGame.accent_color);
    }
  }, [activeGame?.accent_color]);

  if (!initialized) {
    return (
      <div className="w-screen h-screen bg-[#0b0d12] flex items-center justify-center text-sm text-white/60">
        {tx("正在加载 FastMOD...", "Loading FastMOD...")}
      </div>
    );
  }

  return (
    <div className="w-screen h-screen bg-[#0b0d12] text-white flex overflow-hidden relative">
      <LeftRail />
      <TitleBar />

      <AnimatePresence mode="wait" initial={false}>
        <motion.div
          key={activeSurface}
          initial={{ opacity: 0, scale: 0.992 }}
          animate={{ opacity: 1, scale: 1 }}
          exit={{ opacity: 0, scale: 0.992 }}
          transition={{ duration: 0.16, ease: "easeOut" }}
          className="flex-1 h-full min-w-0 flex overflow-hidden"
        >
          {activeSurface === "game" ? <GameStage /> : <ModHubView />}
        </motion.div>
      </AnimatePresence>

      <ModDetailDrawer />
      <GameSettingsModal />
      <DownloadToastBar />
      <ToastContainer />
    </div>
  );
}
