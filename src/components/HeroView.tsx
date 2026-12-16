import { motion } from "framer-motion";
import {
  AlertTriangle,
  ChevronDown,
  FolderDown,
  FolderOpen,
  Globe,
  Image as ImageIcon,
  Layers,
  MoreHorizontal,
  Pause,
  Play,
  Plus,
  PowerOff,
  Settings2,
  SlidersHorizontal,
} from "lucide-react";
import { useState } from "react";
import { useI18n } from "../lib/i18n";
import { api, pickHeroMediaFile, pickModArchives, toAssetUrl } from "../lib/tauri";
import { useAppStore } from "../stores/appStore";
import type { Game } from "../types";
import { LaunchButton } from "./LaunchButton";

interface HeroViewProps {
  game: Game;
  isVideoBg: boolean;
  videoPaused: boolean;
  onToggleVideoPaused: () => void;
}

export function HeroView({
  game,
  isVideoBg,
  videoPaused,
  onToggleVideoPaused,
}: HeroViewProps) {
  const { tx, formatGameName, formatGameSubtitle } = useI18n();
  const mods = useAppStore((s) => s.mods);
  const presets = useAppStore((s) => s.presets);
  const unmanagedModNames = useAppStore((s) => s.unmanagedModNames);
  const runningGames = useAppStore((s) => s.runningGames);
  const setStageView = useAppStore((s) => s.setStageView);
  const setSelectedModId = useAppStore((s) => s.setSelectedModId);
  const openGameModal = useAppStore((s) => s.openGameModal);
  const openHub = useAppStore((s) => s.openHub);
  const launchActiveGame = useAppStore((s) => s.launchActiveGame);
  const importModsFromPaths = useAppStore((s) => s.importModsFromPaths);
  const takeoverExistingModsDir = useAppStore((s) => s.takeoverExistingModsDir);
  const disableAllMods = useAppStore((s) => s.disableAllMods);
  const applyPreset = useAppStore((s) => s.applyPreset);
  const saveGame = useAppStore((s) => s.saveGame);
  const pushToast = useAppStore((s) => s.pushToast);

  const [menuOpen, setMenuOpen] = useState(false);

  const enabledMods = mods.filter((m) => m.enabled);
  const enabledWithCover = enabledMods.filter((m) => Boolean(m.cover_image));
  const previewCovers = [
    ...enabledWithCover,
    ...enabledMods.filter((m) => !m.cover_image),
  ].slice(0, 4);
  const extraEnabledCount = Math.max(0, enabledMods.length - 4);
  const isRunning = Boolean(runningGames[game.id]);
  const needsSetup = !game.mods_target_dir || !game.launcher_exe_path;
  const brandLogoUrl = toAssetUrl(game.brand_logo_image);
  const titleLogoUrl = toAssetUrl(game.title_logo_image);
  const isBottomCenterLogo = Boolean(titleLogoUrl && game.logo_position !== "top-left");

  const handleQuickCoverChange = async () => {
    const media = await pickHeroMediaFile(
      tx(`更换「${game.name}」启动页壁纸 / 动态视频`, `Change wallpaper / video for ${game.name}`)
    );
    if (!media) return;
    await saveGame(game.id, {
      name: game.name,
      slug: game.slug,
      deployer_type: game.deployer_type,
      deploy_mode: game.deploy_mode,
      mods_target_dir: game.mods_target_dir,
      launcher_exe_path: game.launcher_exe_path,
      gamebanana_game_id: game.gamebanana_game_id,
      accent_color: game.accent_color,
      cover_image: media,
      icon_image: game.icon_image,
      title_logo_image: game.title_logo_image,
      logo_position: game.logo_position,
      brand_logo_image: game.brand_logo_image,
      button_style: game.button_style,
      game_process_name: game.game_process_name,
      subtitle: game.subtitle,
    });
  };

  return (
    <div className="relative w-full h-full flex flex-col justify-between p-8 pt-14 overflow-hidden">
      {/* Top-Left Game Title / Compact Official-Site Header */}
      <div className="max-w-xl z-10 space-y-3">
        <div className="flex items-center gap-2 flex-wrap">
          <span
            className="px-3 py-1 rounded-full text-xs font-semibold text-black tracking-wide shadow"
            style={{ backgroundColor: game.accent_color }}
          >
            {game.deployer_type === "xxmi" ? "XXMI / 3DMigoto" : "UE ~mods"}
          </span>
          <span className="px-3 py-1 rounded-full text-xs bg-black/45 backdrop-blur-md border border-white/15 text-white/90">
            {game.subtitle ? formatGameSubtitle(game.subtitle) : tx("隔离部署模式", "Isolated Mode")}
          </span>
          {isVideoBg && (
            <button
              onClick={onToggleVideoPaused}
              title={videoPaused ? tx("继续播放动态背景", "Play video background") : tx("暂停动态背景", "Pause video background")}
              className="w-7 h-7 rounded-full bg-black/45 hover:bg-white/20 backdrop-blur-md border border-white/15 flex items-center justify-center text-white/85 cursor-pointer transition-colors"
            >
              {videoPaused ? <Play className="w-3 h-3 fill-white" /> : <Pause className="w-3 h-3" />}
            </button>
          )}
          {isRunning && (
            <span className="px-3 py-1 rounded-full text-xs bg-emerald-500/20 backdrop-blur-md border border-emerald-400/40 text-emerald-200 flex items-center gap-1.5">
              <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
              {tx("游戏运行中", "Game Running")}
            </span>
          )}
          {needsSetup && (
            <button
              onClick={() => openGameModal(game)}
              className="px-3 py-1 rounded-full text-xs bg-amber-400/20 hover:bg-amber-400/30 border border-amber-400/40 text-amber-200 flex items-center gap-1.5 cursor-pointer transition-colors"
            >
              <AlertTriangle className="w-3.5 h-3.5" />
              {tx("请完善游戏与 Mods 目录路径", "Configure Game & Mods Path")}
            </button>
          )}
          {unmanagedModNames.length > 0 && (
            <button
              onClick={takeoverExistingModsDir}
              className="px-3 py-1 rounded-full text-xs bg-emerald-400/20 hover:bg-emerald-400/30 border border-emerald-400/45 text-emerald-200 flex items-center gap-1.5 cursor-pointer transition-colors"
            >
              <FolderDown className="w-3.5 h-3.5" />
              {tx(
                `发现 ${unmanagedModNames.length} 个已有 Mod · 一键识别入库`,
                `Found ${unmanagedModNames.length} existing mods · Import`
              )}
            </button>
          )}
        </div>

        {brandLogoUrl ? (
          <img
            src={brandLogoUrl}
            alt={game.name}
            className="max-h-[72px] max-w-[300px] w-auto object-contain drop-shadow-[0_6px_22px_rgba(0,0,0,0.8)]"
          />
        ) : titleLogoUrl && game.logo_position === "top-left" ? (
          <motion.img
            key={titleLogoUrl}
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            src={titleLogoUrl}
            alt={game.name}
            className="w-[400px] max-w-[460px] max-h-[230px] -ml-4 -my-3 object-contain drop-shadow-[0_10px_28px_rgba(0,0,0,0.75)]"
          />
        ) : (
          <h1
            className={`${
              isBottomCenterLogo ? "text-3xl" : "text-5xl"
            } font-black tracking-tight text-white drop-shadow-[0_6px_28px_rgba(0,0,0,0.75)]`}
          >
            {formatGameName(game)}
          </h1>
        )}

        {brandLogoUrl && titleLogoUrl && game.logo_position === "top-left" && (
          <motion.img
            key={titleLogoUrl}
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            src={titleLogoUrl}
            alt={tx(`${game.name} 赛季 Logo`, `${formatGameName(game)} Season Logo`)}
            className="w-[380px] max-w-[440px] max-h-[220px] -ml-4 -my-3 object-contain drop-shadow-[0_10px_28px_rgba(0,0,0,0.75)]"
          />
        )}

        <p className="text-sm text-white/80 max-w-md leading-relaxed drop-shadow-[0_2px_10px_rgba(0,0,0,0.85)]">
          {tx("已托管", "Managed")} <strong className="text-white">{mods.length}</strong>{" "}
          {tx("个 Mod · 当前已启用", "Mods · Active")}{" "}
          <strong style={{ color: game.accent_color }}>{enabledMods.length}</strong>{" "}
          {tx("个", "")}
        </p>

        <div className="flex items-center gap-2.5 pt-0.5">
          <button
            onClick={() => setStageView("workbench")}
            className="px-4 py-2 rounded-full bg-white/14 hover:bg-white/24 backdrop-blur-md border border-white/20 text-xs font-medium flex items-center gap-1.5 cursor-pointer transition-all shadow-lg"
          >
            <Layers className="w-3.5 h-3.5" />
            {tx("进入 Mod 工作台", "Open Workbench")}
          </button>
          <button
            onClick={async () => {
              const paths = await pickModArchives();
              if (paths.length) await importModsFromPaths(paths);
            }}
            className="px-4 py-2 rounded-full bg-black/45 hover:bg-black/65 backdrop-blur-md border border-white/15 text-xs font-medium flex items-center gap-1.5 cursor-pointer transition-all shadow-lg"
          >
            <Plus className="w-3.5 h-3.5" />
            {tx("导入本地 Mod", "Import Local Mod")}
          </button>
        </div>
      </div>

      {/* Official-website style centered Season Title Logo overlay */}
      {isBottomCenterLogo && titleLogoUrl && (
        <div className="pointer-events-none absolute inset-x-0 bottom-16 z-10 flex justify-center px-8">
          <motion.img
            key={titleLogoUrl}
            initial={{ opacity: 0, scale: 0.94, y: 12 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            transition={{ duration: 0.55, ease: "easeOut" }}
            src={titleLogoUrl}
            alt={tx(`${game.name} 赛季 Logo`, `${formatGameName(game)} Season Logo`)}
            className="max-w-[500px] max-h-[220px] w-auto object-contain drop-shadow-[0_14px_38px_rgba(0,0,0,0.8)]"
          />
        </div>
      )}

      {/* True-center Scroll Down Hint (aligned on the exact same axis as bottom-center Logo) */}
      <button
        onClick={() => setStageView("workbench")}
        className="hidden md:flex flex-col items-center gap-1 text-white/60 hover:text-white transition-colors cursor-pointer absolute bottom-4 left-1/2 -translate-x-1/2 z-20"
      >
        <span className="text-[11px] tracking-wider">{tx("向下滑动管理 Mod", "Scroll down for Mod Workbench")}</span>
        <motion.div
          animate={{ y: [0, 5, 0] }}
          transition={{ repeat: Infinity, duration: 1.8, ease: "easeInOut" }}
        >
          <ChevronDown className="w-4 h-4" />
        </motion.div>
      </button>

      {/* Right-Edge Floating Utility Icon Column (HoYoPlay style) */}
      <div className="absolute right-6 top-1/2 -translate-y-1/2 z-20 flex flex-col gap-2.5">
        {[
          {
            icon: Layers,
            label: tx("打开 Mod 工作台", "Open Mod Workbench"),
            onClick: () => setStageView("workbench"),
          },
          {
            icon: Globe,
            label: tx("逛香蕉网 (GameBanana) 下载 Mod", "Browse GameBanana"),
            onClick: () => openHub("discover", game.id),
          },
          {
            icon: Plus,
            label: tx("导入 Mod 压缩包", "Import Mod Archives"),
            onClick: async () => {
              const paths = await pickModArchives();
              if (paths.length) await importModsFromPaths(paths);
            },
          },
          {
            icon: FolderDown,
            label: tx("接管现有 Mods 目录", "Adopt Existing Mods Folder"),
            onClick: takeoverExistingModsDir,
          },
          {
            icon: FolderOpen,
            label: tx("打开游戏 Mods 目录", "Open Game Mods Folder"),
            onClick: async () => {
              if (!game.mods_target_dir) {
                openGameModal(game);
                return;
              }
              try {
                await api.openFolder(game.mods_target_dir);
              } catch (e) {
                pushToast("error", String(e));
              }
            },
          },
          {
            icon: ImageIcon,
            label: tx("更换启动页壁纸", "Change Hero Wallpaper"),
            onClick: handleQuickCoverChange,
          },
          {
            icon: SlidersHorizontal,
            label: tx("游戏与路径设置", "Game & Path Settings"),
            onClick: () => openGameModal(game),
          },
        ].map((item, idx) => {
          const Icon = item.icon;
          return (
            <button
              key={idx}
              onClick={item.onClick}
              title={item.label}
              className="w-10 h-10 rounded-full bg-black/45 hover:bg-white/20 backdrop-blur-xl border border-white/12 flex items-center justify-center text-white/80 hover:text-white transition-all hover:scale-105 cursor-pointer shadow-lg"
            >
              <Icon className="w-4 h-4" />
            </button>
          );
        })}
      </div>

      {/* Bottom Row: Left Mod Overview Card + Center Scroll Cue + Right Launch CTA */}
      <div className="flex items-end justify-between gap-6 z-10 pb-2">
        {/* Bottom-Left Minimalist Frosted Glass Mod Overview Card */}
        <div
          className="w-[356px] rounded-2xl px-4 py-3.5 bg-white/[0.07] backdrop-blur-2xl border border-white/15 space-y-2.5"
          style={{
            boxShadow:
              "0 14px 36px rgba(0, 0, 0, 0.34), inset 0 1px 0 rgba(255, 255, 255, 0.16)",
          }}
        >
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <span
                className="w-2 h-2 rounded-full shadow"
                style={{
                  backgroundColor: game.accent_color,
                  boxShadow: `0 0 8px ${game.accent_color}`,
                }}
              />
              <span className="text-xs font-medium text-white/90">
                {tx(`已启用 ${enabledMods.length} / ${mods.length} 个 Mod`, `Active ${enabledMods.length} / ${mods.length} Mods`)}
              </span>
            </div>
            <button
              onClick={() => setStageView("workbench")}
              className="text-[11px] text-white/60 hover:text-white cursor-pointer transition-colors"
            >
              {tx("管理 ›", "Manage ›")}
            </button>
          </div>

          {enabledMods.length > 0 ? (
            enabledWithCover.length > 0 ? (
              <div className="grid grid-cols-4 gap-2">
                {previewCovers.map((m, idx) => {
                  const isLastWithMore = idx === 3 && extraEnabledCount > 0;
                  return (
                    <button
                      key={m.id}
                      onClick={() => {
                        if (isLastWithMore) {
                          setStageView("workbench");
                        } else {
                          setSelectedModId(m.id);
                          setStageView("workbench");
                        }
                      }}
                      title={m.name}
                      className="group relative aspect-[16/10] rounded-xl overflow-hidden border border-white/15 hover:border-white/45 cursor-pointer bg-white/[0.05] transition-colors"
                    >
                      {m.cover_image ? (
                        <img
                          src={toAssetUrl(m.cover_image) ?? undefined}
                          alt={m.name}
                          className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-105"
                        />
                      ) : (
                        <div className="w-full h-full flex items-center justify-center text-[10px] text-white/60 px-1 truncate">
                          {m.name}
                        </div>
                      )}
                      {isLastWithMore && (
                        <div className="absolute inset-0 bg-black/55 backdrop-blur-xs flex items-center justify-center text-xs font-semibold text-white">
                          +{extraEnabledCount}
                        </div>
                      )}
                    </button>
                  );
                })}
              </div>
            ) : (
              <div className="flex items-center gap-1.5 flex-wrap">
                {enabledMods.slice(0, 3).map((m) => (
                  <button
                    key={m.id}
                    onClick={() => {
                      setSelectedModId(m.id);
                      setStageView("workbench");
                    }}
                    className="max-w-[110px] px-2.5 py-1 rounded-lg bg-white/[0.08] hover:bg-white/15 border border-white/10 text-[11px] text-white/85 truncate cursor-pointer transition-colors"
                  >
                    {m.name}
                  </button>
                ))}
                {enabledMods.length > 3 && (
                  <button
                    onClick={() => setStageView("workbench")}
                    className="px-2 py-1 rounded-lg bg-white/[0.06] hover:bg-white/14 border border-white/10 text-[11px] text-white/70 cursor-pointer"
                  >
                    +{enabledMods.length - 3}
                  </button>
                )}
              </div>
            )
          ) : unmanagedModNames.length > 0 ? (
            <div className="flex items-center justify-between gap-2 py-1.5 px-2.5 rounded-xl bg-emerald-500/15 border border-emerald-400/30">
              <span className="text-xs text-emerald-200 truncate">
                {tx(`目标目录发现 ${unmanagedModNames.length} 个现有 Mod`, `${unmanagedModNames.length} unmanaged mods found`)}
              </span>
              <button
                onClick={takeoverExistingModsDir}
                className="px-2.5 py-0.5 rounded-lg bg-emerald-400 text-black text-[11px] font-semibold shrink-0 cursor-pointer hover:brightness-105"
              >
                {tx("一键识别", "Adopt")}
              </button>
            </div>
          ) : (
            <div className="text-xs text-white/50 py-0.5">
              {tx("向下滑动或拖入压缩包即可开始搭配", "Scroll down or drop archives to manage mods")}
            </div>
          )}

          {presets.length > 0 && (
            <div className="flex items-center gap-1.5 flex-wrap pt-2 border-t border-white/[0.08]">
              <span className="text-[11px] text-white/45 mr-0.5">{tx("方案", "Presets")}</span>
              {presets.slice(0, 4).map((p) => (
                <button
                  key={p.id}
                  onClick={() => applyPreset(p.id)}
                  className="px-2.5 py-0.5 rounded-full text-[11px] bg-white/[0.08] hover:bg-white/18 border border-white/10 text-white/85 cursor-pointer transition-colors"
                >
                  {p.name}
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Bottom-Right Primary Launch Capsule + Menu */}
        <div className="relative flex items-center gap-2.5">
          {menuOpen && (
            <div
              className="fixed inset-0 z-20"
              onClick={() => setMenuOpen(false)}
            />
          )}
          {menuOpen && (
            <div className="absolute bottom-16 right-0 w-52 glass-panel rounded-2xl p-1.5 shadow-2xl z-30 border border-white/15 space-y-0.5">
              <button
                onClick={() => {
                  setMenuOpen(false);
                  takeoverExistingModsDir();
                }}
                className="w-full px-3 py-2 rounded-xl text-left text-xs text-white/85 hover:bg-white/10 flex items-center gap-2 cursor-pointer"
              >
                <FolderDown className="w-3.5 h-3.5" />
                {tx("接管现有 Mods 目录", "Adopt Existing Mods")}
              </button>
              <button
                onClick={() => {
                  setMenuOpen(false);
                  disableAllMods();
                }}
                className="w-full px-3 py-2 rounded-xl text-left text-xs text-white/85 hover:bg-white/10 flex items-center gap-2 cursor-pointer"
              >
                <PowerOff className="w-3.5 h-3.5" />
                {tx("一键撤回全部 Mod", "Disable All Mods")}
              </button>
              <button
                onClick={() => {
                  setMenuOpen(false);
                  openGameModal(game);
                }}
                className="w-full px-3 py-2 rounded-xl text-left text-xs text-white/85 hover:bg-white/10 flex items-center gap-2 cursor-pointer"
              >
                <Settings2 className="w-3.5 h-3.5" />
                {tx("游戏与部署路径设置", "Game & Path Settings")}
              </button>
            </div>
          )}

          <LaunchButton
            size="hero"
            buttonStyle={game.button_style}
            accentColor={game.accent_color}
            isRunning={isRunning}
            onClick={launchActiveGame}
          />

          <button
            onClick={() => setMenuOpen((v) => !v)}
            title={tx("更多操作", "More Actions")}
            className="w-14 h-14 rounded-full bg-white/12 hover:bg-white/20 backdrop-blur-xl border border-white/15 flex items-center justify-center text-white cursor-pointer transition-colors"
          >
            <MoreHorizontal className="w-5 h-5" />
          </button>
        </div>
      </div>
    </div>
  );
}
