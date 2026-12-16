import { getCurrentWebview } from "@tauri-apps/api/webview";
import { AnimatePresence, motion } from "framer-motion";
import { UploadCloud } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useI18n } from "../lib/i18n";
import { isVideoAsset, toAssetUrl } from "../lib/tauri";
import { useAppStore } from "../stores/appStore";
import { HeroView } from "./HeroView";
import { WorkbenchView } from "./WorkbenchView";

function BackdropVideo({
  src,
  paused,
  className,
}: {
  src: string;
  paused: boolean;
  className: string;
}) {
  const ref = useRef<HTMLVideoElement>(null);

  useEffect(() => {
    const vid = ref.current;
    if (!vid) return;
    if (paused) {
      vid.pause();
    } else {
      vid.play().catch(() => {});
    }
  }, [paused, src]);

  return (
    <video
      ref={ref}
      src={src}
      autoPlay
      loop
      muted
      playsInline
      className={className}
    />
  );
}

export function GameStage() {
  const { tx, formatGameName } = useI18n();
  const games = useAppStore((s) => s.games);
  const selectedGameId = useAppStore((s) => s.selectedGameId);
  const stageView = useAppStore((s) => s.stageView);
  const setStageView = useAppStore((s) => s.setStageView);
  const importModsFromPaths = useAppStore((s) => s.importModsFromPaths);
  const openHub = useAppStore((s) => s.openHub);

  const [isDraggingOver, setIsDraggingOver] = useState(false);
  const [videoPaused, setVideoPaused] = useState(false);

  const game = games.find((g) => g.id === selectedGameId) ?? null;
  const coverUrl = toAssetUrl(game?.cover_image);
  const isVideoBg = isVideoAsset(game?.cover_image);

  useEffect(() => {
    setVideoPaused(false);
  }, [game?.id, game?.cover_image]);

  useEffect(() => {
    let unlisten: (() => void) | undefined;
    getCurrentWebview()
      .onDragDropEvent((event) => {
        if (event.payload.type === "enter" || event.payload.type === "over") {
          setIsDraggingOver(true);
        } else if (event.payload.type === "leave") {
          setIsDraggingOver(false);
        } else if (event.payload.type === "drop") {
          setIsDraggingOver(false);
          const paths = event.payload.paths;
          if (paths && paths.length > 0) {
            importModsFromPaths(paths);
          }
        }
      })
      .then((fn) => {
        unlisten = fn;
      });
    return () => {
      if (unlisten) unlisten();
    };
  }, [importModsFromPaths]);

  // Smooth wheel-down from hero to workbench
  const handleHeroWheel = (e: React.WheelEvent<HTMLDivElement>) => {
    if (stageView === "hero" && e.deltaY > 24) {
      setStageView("workbench");
    }
  };

  if (!game) {
    return (
      <div className="flex-1 h-full flex flex-col items-center justify-center gap-4 text-white/60">
        <p className="text-sm">{tx("当前还没有添加任何游戏", "No games configured yet")}</p>
        <button
          onClick={() => openHub("games")}
          className="px-5 py-2.5 rounded-full bg-[#D8FF2A] text-black font-semibold text-sm cursor-pointer"
        >
          {tx("前往 Mod 中心添加游戏", "Go to Mod Hub to Add Game")}
        </button>
      </div>
    );
  }

  const coverMediaClass = `w-full h-full object-cover transition-all duration-700 ${
    stageView === "workbench" ? "scale-110 blur-2xl opacity-30" : "scale-100 blur-0 opacity-95"
  }`;

  return (
    <div
      className="relative flex-1 h-full overflow-hidden bg-[#0b0d13]"
      onWheel={handleHeroWheel}
    >
      {/* Dynamic Hero Wallpaper Backdrop with Cinematic Crossfade */}
      <div className="absolute inset-0 pointer-events-none overflow-hidden">
        <AnimatePresence mode="sync" initial={false}>
          <motion.div
            key={`${game.id}:${coverUrl ?? "gradient"}`}
            initial={{ opacity: 0, scale: 1.04 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.42, ease: [0.22, 1, 0.36, 1] }}
            className="absolute inset-0"
          >
            {coverUrl ? (
              isVideoBg ? (
                <BackdropVideo
                  src={coverUrl}
                  paused={stageView === "workbench" || videoPaused}
                  className={coverMediaClass}
                />
              ) : (
                <img src={coverUrl} alt={game.name} className={coverMediaClass} />
              )
            ) : (
              <div
                className={`w-full h-full transition-all duration-700 ${
                  stageView === "workbench" ? "opacity-45" : "opacity-100"
                }`}
                style={{
                  background: `
                    radial-gradient(circle at 74% 34%, ${game.accent_color}2e 0%, transparent 48%),
                    radial-gradient(circle at 20% 78%, ${game.accent_color}1a 0%, transparent 45%),
                    linear-gradient(135deg, #101420 0%, #090b10 60%, #111624 100%)
                  `,
                }}
              />
            )}

            {/* Subtle geometric mesh accent when no cover wallpaper is set */}
            {!coverUrl && (
              <div
                className="absolute right-[-8%] top-[12%] w-[540px] h-[540px] rounded-full border border-white/[0.06] pointer-events-none"
                style={{
                  boxShadow: `inset 0 0 120px ${game.accent_color}14`,
                }}
              />
            )}
          </motion.div>
        </AnimatePresence>

        {/* Lighter official-site style vignette so central artwork & video stay vivid */}
        <div className="absolute inset-0 bg-gradient-to-t from-[#090b10]/90 via-transparent to-black/25" />
        <div className="absolute inset-0 bg-gradient-to-r from-[#090b10]/45 via-transparent to-transparent" />
      </div>

      {/* Sliding two-screen stage (Hero <-> Workbench) */}
      <motion.div
        animate={{ y: stageView === "hero" ? "0%" : "-50%" }}
        transition={{ type: "spring", stiffness: 260, damping: 30 }}
        className="relative w-full h-[200%]"
      >
        <div className="w-full h-1/2">
          <motion.div
            key={game.id}
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.28, delay: 0.04, ease: [0.22, 1, 0.36, 1] }}
            className="w-full h-full"
          >
            <HeroView
              game={game}
              isVideoBg={isVideoBg}
              videoPaused={videoPaused}
              onToggleVideoPaused={() => setVideoPaused((v) => !v)}
            />
          </motion.div>
        </div>
        <div className="w-full h-1/2">
          <WorkbenchView game={game} />
        </div>
      </motion.div>

      {/* Drag & Drop Overlay */}
      {isDraggingOver && (
        <div className="absolute inset-0 z-50 bg-black/70 backdrop-blur-md flex items-center justify-center p-8 pointer-events-none">
          <div
            className="w-full max-w-lg rounded-3xl border-2 border-dashed p-10 flex flex-col items-center gap-3 text-center"
            style={{ borderColor: game.accent_color }}
          >
            <UploadCloud className="w-12 h-12" style={{ color: game.accent_color }} />
            <p className="text-lg font-bold">
              {tx(`松手导入到「${game.name}」`, `Drop to import into ${formatGameName(game)}`)}
            </p>
            <p className="text-xs text-white/65">
              {tx(
                "支持 .zip / .7z / .rar / .pak 或 Mod 文件夹，自动解压剥离多余层级并提取预览图",
                "Supports .zip / .7z / .rar / .pak or folders with auto-unwrap & preview extraction"
              )}
            </p>
          </div>
        </div>
      )}
    </div>
  );
}
