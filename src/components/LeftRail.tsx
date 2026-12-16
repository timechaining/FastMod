import { AnimatePresence, motion } from "framer-motion";
import { LayoutGrid, Zap } from "lucide-react";
import { useI18n } from "../lib/i18n";
import { toAssetUrl } from "../lib/tauri";
import { useAppStore } from "../stores/appStore";

function formatCompactSpeed(bps: number): string {
  if (!bps || bps <= 0) return "";
  const mb = bps / (1024 * 1024);
  if (mb >= 1) return `${mb.toFixed(1)} MB/s`;
  return `${Math.max(1, Math.round(bps / 1024))} KB/s`;
}

export function LeftRail() {
  const { tx, formatGameName } = useI18n();
  const games = useAppStore((s) => s.games);
  const selectedGameId = useAppStore((s) => s.selectedGameId);
  const activeSurface = useAppStore((s) => s.activeSurface);
  const runningGames = useAppStore((s) => s.runningGames);
  const downloadTasks = useAppStore((s) => s.downloadTasks);
  const downloadPanelOpen = useAppStore((s) => s.downloadPanelOpen);
  const toggleDownloadPanel = useAppStore((s) => s.toggleDownloadPanel);
  const selectGame = useAppStore((s) => s.selectGame);
  const openHub = useAppStore((s) => s.openHub);

  const activeGame = games.find((g) => g.id === selectedGameId) ?? null;
  const accent = activeGame?.accent_color ?? "#D8FF2A";

  const tasks = Object.values(downloadTasks);
  const activeTasks = tasks.filter(
    (t) =>
      t.stage === "fetching" ||
      t.stage === "downloading" ||
      t.stage === "paused" ||
      t.stage === "extracting" ||
      t.stage === "fetching_media"
  );
  const hasActive = activeTasks.length > 0;
  const allPaused = hasActive && activeTasks.every((t) => t.stage === "paused");
  const isDownloadingNow = activeTasks.some(
    (t) => t.stage === "downloading" || t.stage === "fetching" || t.stage === "extracting" || t.stage === "fetching_media"
  );
  const hasDone = tasks.some((t) => t.stage === "done");

  const totalSpeed = activeTasks.reduce(
    (acc, t) => acc + (t.stage === "downloading" ? t.speed_bytes_per_sec || 0 : 0),
    0
  );
  const aggregatePercent = hasActive
    ? activeTasks.reduce((acc, t) => acc + Math.max(0, Math.min(100, t.percent || 0)), 0) /
      activeTasks.length
    : 0;

  const ringRadius = 21;
  const ringCircumference = 2 * Math.PI * ringRadius;
  const ringOffset = ringCircumference * (1 - aggregatePercent / 100);
  const ringStroke = allPaused ? "#FBBF24" : accent;

  const orbTitle = hasActive
    ? `${activeTasks.length} ${tx("个下载任务", "active downloads")}${
        allPaused
          ? tx("（已暂停）", " (Paused)")
          : totalSpeed > 0
            ? ` · ${formatCompactSpeed(totalSpeed)}`
            : ""
      }${tx(" · 点击展开详情", " · Click to expand")}`
    : tx("FastMOD 下载中心（点击展开）", "FastMOD Downloads (Click to expand)");

  return (
    <aside className="w-[72px] shrink-0 h-full bg-[#0d1017]/90 backdrop-blur-2xl border-r border-white/[0.08] flex flex-col items-center py-3.5 z-50 relative">
      {/* Interactive Circular Lightning Logo + Download Orb */}
      <button
        type="button"
        data-download-orb="true"
        onClick={toggleDownloadPanel}
        title={orbTitle}
        className={`relative w-12 h-12 rounded-full flex items-center justify-center mb-3.5 cursor-pointer transition-all duration-200 border ${
          downloadPanelOpen
            ? "bg-white/[0.16] border-white/30 shadow-[0_0_24px_rgba(216,255,42,0.22)]"
            : hasActive
              ? "bg-white/[0.1] border-white/15 hover:bg-white/[0.15]"
              : "bg-white/[0.06] border-white/12 hover:bg-white/[0.12] hover:border-white/25"
        }`}
      >
        {/* Outer Circular SVG Progress Ring */}
        {hasActive && (
          <svg
            className="absolute inset-0 w-full h-full -rotate-90 pointer-events-none"
            viewBox="0 0 48 48"
          >
            <circle
              cx="24"
              cy="24"
              r={ringRadius}
              fill="none"
              stroke="rgba(255,255,255,0.12)"
              strokeWidth="2.5"
            />
            <circle
              cx="24"
              cy="24"
              r={ringRadius}
              fill="none"
              stroke={ringStroke}
              strokeWidth="2.5"
              strokeLinecap="round"
              strokeDasharray={ringCircumference}
              strokeDashoffset={ringOffset}
              className="transition-[stroke-dashoffset] duration-200 ease-out"
            />
          </svg>
        )}

        {/* Active ambient glow behind lightning while downloading */}
        {isDownloadingNow && (
          <span
            className="absolute inset-2 rounded-full opacity-25 animate-ping pointer-events-none"
            style={{ backgroundColor: accent }}
          />
        )}

        {/* Lightning icon doubling as dynamic download indicator */}
        <Zap
          className={`w-5 h-5 relative z-10 transition-transform ${
            isDownloadingNow ? "animate-pulse scale-105" : ""
          }`}
          style={{
            color: allPaused ? "#FBBF24" : "#D8FF2A",
          }}
          fill={allPaused ? "#FBBF24" : "#D8FF2A"}
        />

        {/* Top-right Active Download Count Badge */}
        {hasActive ? (
          <span
            className={`absolute -top-0.5 -right-0.5 min-w-[18px] h-[18px] px-1 rounded-full text-[10px] font-bold flex items-center justify-center shadow-md border border-[#0d1017] ${
              allPaused ? "bg-amber-400 text-black" : "text-black"
            }`}
            style={!allPaused ? { backgroundColor: accent } : undefined}
          >
            {activeTasks.length}
          </span>
        ) : (
          hasDone && (
            <span
              className="absolute top-0.5 right-0.5 w-2.5 h-2.5 rounded-full bg-emerald-400 border-2 border-[#0d1017]"
              title={tx("有已完成的下载", "Completed downloads available")}
            />
          )
        )}
      </button>

      <div className="w-7 h-px bg-white/10 mb-3" />

      {/* Game list pushed toward bottom-middle like HoYoPlay */}
      <div className="flex-1 w-full flex flex-col items-center justify-end gap-3.5 pt-2 pb-3 overflow-y-auto">
        {games.map((game) => {
          const isActive = activeSurface === "game" && selectedGameId === game.id;
          const isRunning = Boolean(runningGames[game.id]);
          const iconUrl = toAssetUrl(game.icon_image);
          return (
            <button
              key={game.id}
              onClick={() => selectGame(game.id)}
              title={isRunning ? `${formatGameName(game)} (${tx("运行中", "Running")})` : formatGameName(game)}
              className="group relative w-12 h-12 rounded-2xl flex items-center justify-center cursor-pointer shrink-0"
            >
              {/* Magnetic sliding soft-glow outer ring with breathing gap */}
              {isActive && (
                <motion.span
                  layoutId="active-game-ring"
                  transition={{ type: "spring", stiffness: 420, damping: 32 }}
                  className="absolute -inset-[3.5px] rounded-[19px] pointer-events-none"
                  style={{
                    border: `1.5px solid ${game.accent_color}b8`,
                    boxShadow: `0 0 14px -2px ${game.accent_color}55, inset 0 0 6px ${game.accent_color}22`,
                  }}
                />
              )}

              <AnimatePresence initial={false}>
                {isActive && (
                  <motion.svg
                    key="active-indicator"
                    initial={{ x: -10, opacity: 0 }}
                    animate={{
                      x: 0,
                      opacity: 1,
                      transition: { duration: 0.2, delay: 0.1, ease: [0.22, 1, 0.36, 1] },
                    }}
                    exit={{
                      x: -10,
                      opacity: 0,
                      transition: { duration: 0.13, ease: "easeIn" },
                    }}
                    viewBox="0 0 16 84"
                    className="absolute -left-[10px] top-1/2 -translate-y-1/2 w-[5px] h-[30px] pointer-events-none"
                    style={{ filter: `drop-shadow(0 0 4px ${game.accent_color}55)` }}
                  >
                    <path
                      d="M 0 6 Q 0 0 5.5 2.4 L 12.5 5.5 Q 16 7.1 16 11.2 L 16 72.8 Q 16 76.9 12.5 78.5 L 5.5 81.6 Q 0 84 0 78 L 0 58.5 Q 0 55 2.8 55 Q 5.6 55 5.6 51.8 L 5.6 32.2 Q 5.6 29 2.8 29 Q 0 29 0 25.5 Z"
                      fill={game.accent_color}
                    />
                  </motion.svg>
                )}
              </AnimatePresence>

              <div
                className={`w-full h-full rounded-2xl overflow-hidden flex items-center justify-center border transition-all duration-200 ${
                  isActive
                    ? "border-white/15 opacity-100 scale-100"
                    : "border-white/12 opacity-70 group-hover:opacity-100 group-hover:scale-[1.03]"
                }`}
                style={{
                  background: iconUrl
                    ? "#141824"
                    : `linear-gradient(135deg, ${game.accent_color}33 0%, #151924 100%)`,
                }}
              >
                {iconUrl ? (
                  <img
                    src={iconUrl}
                    alt={game.name}
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <span
                    className="text-base font-bold tracking-tight"
                    style={{ color: game.accent_color }}
                  >
                    {game.name.slice(0, 2)}
                  </span>
                )}
              </div>
              {isRunning && (
                <span
                  className="absolute -bottom-0.5 -right-0.5 w-3.5 h-3.5 rounded-full bg-emerald-400 border-2 border-[#0d1017] shadow"
                  title={tx("游戏运行中", "Game running")}
                />
              )}
            </button>
          );
        })}
      </div>

      <div className="w-7 h-px bg-white/10 my-2" />

      {/* Bottom 4-grid Mod Center button */}
      <button
        onClick={() => openHub("games")}
        title={tx("Mod 中心 / 游戏库", "Mod Hub / Library")}
        className={`relative w-12 h-12 rounded-2xl flex items-center justify-center transition-all duration-200 cursor-pointer border ${
          activeSurface === "hub"
            ? "bg-white/15 border-white/35 text-white shadow-lg"
            : "bg-white/[0.05] border-white/10 text-white/70 hover:text-white hover:bg-white/10"
        }`}
      >
        <LayoutGrid className="w-5 h-5" />
      </button>
    </aside>
  );
}
