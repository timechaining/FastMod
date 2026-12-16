import { Film, FolderOpen, Image as ImageIcon, Sparkles, Trash2, X } from "lucide-react";
import { useEffect, useState } from "react";
import { useI18n } from "../lib/i18n";
import {
  pickExecutable,
  pickFolder,
  pickHeroMediaFile,
  pickImageFile,
  toAssetUrl,
} from "../lib/tauri";
import { useAppStore } from "../stores/appStore";

const ACCENT_PRESETS = ["#D8FF2A", "#7DD3FC", "#A78BFA", "#FB7185", "#34D399", "#FBBF24"];

export function GameSettingsModal() {
  const { tx } = useI18n();
  const open = useAppStore((s) => s.gameSettingsModalOpen);
  const editingGame = useAppStore((s) => s.editingGame);
  const closeGameModal = useAppStore((s) => s.closeGameModal);
  const saveGame = useAppStore((s) => s.saveGame);
  const removeGame = useAppStore((s) => s.removeGame);

  const [name, setName] = useState("");
  const [subtitle, setSubtitle] = useState("");
  const [deployerType, setDeployerType] = useState("xxmi");
  const [deployMode, setDeployMode] = useState("junction");
  const [modsTargetDir, setModsTargetDir] = useState("");
  const [launcherExePath, setLauncherExePath] = useState("");
  const [accentColor, setAccentColor] = useState("#D8FF2A");
  const [coverImage, setCoverImage] = useState<string | null>(null);
  const [iconImage, setIconImage] = useState<string | null>(null);
  const [titleLogoImage, setTitleLogoImage] = useState<string | null>(null);
  const [logoPosition, setLogoPosition] = useState<string>("bottom-center");
  const [brandLogoImage, setBrandLogoImage] = useState<string | null>(null);
  const [buttonStyle, setButtonStyle] = useState<string>("solid");
  const [gameProcessName, setGameProcessName] = useState("");
  const [gbGameId, setGbGameId] = useState("");
  const [autoTakeover, setAutoTakeover] = useState(true);
  const [confirmDelete, setConfirmDelete] = useState(false);

  useEffect(() => {
    if (!open) return;
    setConfirmDelete(false);
    setAutoTakeover(true);
    if (editingGame) {
      setName(editingGame.name);
      setSubtitle(editingGame.subtitle);
      setDeployerType(editingGame.deployer_type);
      setDeployMode(editingGame.deploy_mode);
      setModsTargetDir(editingGame.mods_target_dir);
      setLauncherExePath(editingGame.launcher_exe_path);
      setAccentColor(editingGame.accent_color || "#D8FF2A");
      setCoverImage(editingGame.cover_image);
      setIconImage(editingGame.icon_image);
      setTitleLogoImage(editingGame.title_logo_image);
      setLogoPosition(editingGame.logo_position || "bottom-center");
      setBrandLogoImage(editingGame.brand_logo_image);
      setButtonStyle(editingGame.button_style || "solid");
      setGameProcessName(editingGame.game_process_name || "");
      setGbGameId(editingGame.gamebanana_game_id ? String(editingGame.gamebanana_game_id) : "");
    } else {
      setName("");
      setSubtitle("UE ~mods 隔离模式");
      setDeployerType("ue_pak");
      setDeployMode("junction");
      setModsTargetDir("");
      setLauncherExePath("");
      setAccentColor("#7DD3FC");
      setCoverImage(null);
      setIconImage(null);
      setTitleLogoImage(null);
      setLogoPosition("bottom-center");
      setBrandLogoImage(null);
      setButtonStyle("solid");
      setGameProcessName("");
      setGbGameId("");
    }
  }, [open, editingGame]);

  if (!open) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    const parsedGb = gbGameId.trim() ? Number(gbGameId.trim()) : null;
    await saveGame(
      editingGame?.id ?? null,
      {
        name: name.trim(),
        slug: editingGame?.slug ?? null,
        deployer_type: deployerType,
        deploy_mode: deployerType === "xxmi" ? "junction" : deployMode,
        mods_target_dir: modsTargetDir.trim(),
        launcher_exe_path: launcherExePath.trim(),
        gamebanana_game_id: Number.isFinite(parsedGb) ? parsedGb : null,
        accent_color: accentColor,
        cover_image: coverImage,
        icon_image: iconImage,
        title_logo_image: titleLogoImage,
        logo_position: logoPosition,
        brand_logo_image: brandLogoImage,
        button_style: buttonStyle,
        game_process_name: gameProcessName.trim(),
        subtitle: subtitle.trim() || (deployerType === "xxmi" ? "XXMI 隔离模式" : "UE ~mods 隔离模式"),
      },
      autoTakeover
    );
  };

  return (
    <div className="fixed inset-0 z-[80] bg-black/65 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="glass-panel w-full max-w-2xl rounded-2xl shadow-2xl overflow-hidden border border-white/15">
        <div className="flex items-center justify-between px-6 py-4 border-b border-white/10">
          <h2 className="text-base font-semibold">
            {editingGame ? `${tx("配置游戏", "Configure")} · ${editingGame.name}` : tx("添加新游戏", "Add Game")}
          </h2>
          <button
            onClick={closeGameModal}
            className="w-8 h-8 rounded-full flex items-center justify-center text-white/60 hover:text-white hover:bg-white/10 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-4 max-h-[78vh] overflow-y-auto">
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-xs text-white/60 mb-1.5">{tx("游戏名称 *", "Game Name *")}</label>
              <input
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder={tx("例如：绝区零 / 白银之城", "e.g., Zenless Zone Zero")}
                required
                className="w-full px-3 py-2 rounded-xl bg-white/[0.06] border border-white/10 text-sm focus:outline-none focus:border-white/35"
              />
            </div>
            <div>
              <label className="block text-xs text-white/60 mb-1.5">{tx("副标题标签", "Subtitle Badge")}</label>
              <input
                value={subtitle}
                onChange={(e) => setSubtitle(e.target.value)}
                placeholder={tx("例如：XXMI / ZZMI 隔离模式", "e.g., XXMI Isolated Mode")}
                className="w-full px-3 py-2 rounded-xl bg-white/[0.06] border border-white/10 text-sm focus:outline-none focus:border-white/35"
              />
            </div>
          </div>

          <div className="grid grid-cols-3 gap-4">
            <div>
              <label className="block text-xs text-white/60 mb-1.5">{tx("隔离部署机制", "Deployer Type")}</label>
              <select
                value={deployerType}
                onChange={(e) => setDeployerType(e.target.value)}
                className="w-full px-3 py-2 rounded-xl bg-[#161a26] border border-white/10 text-sm focus:outline-none focus:border-white/35"
              >
                <option value="xxmi">{tx("XXMI / 3DMigoto (绝区零 / 原神 / 鸣潮)", "XXMI / 3DMigoto (ZZZ / GI / WuWa)")}</option>
                <option value="ue_pak">{tx("UE ~mods (白银之城 / 虚幻引擎游戏)", "UE ~mods (Unreal Engine Games)")}</option>
              </select>
            </div>
            <div>
              <label className="block text-xs text-white/60 mb-1.5">{tx("GameBanana 游戏 ID (可选)", "GameBanana Game ID")}</label>
              <input
                value={gbGameId}
                onChange={(e) => setGbGameId(e.target.value)}
                placeholder={tx("绝区零 19567 / 白银 24145", "ZZZ 19567 / Silver Palace 24145")}
                className="w-full px-3 py-2 rounded-xl bg-white/[0.06] border border-white/10 text-sm focus:outline-none focus:border-white/35"
              />
            </div>
            <div>
              <label className="block text-xs text-white/60 mb-1.5">
                {deployerType === "ue_pak" ? tx("UE 部署方式", "UE Deploy Mode") : tx("XXMI 部署方式", "XXMI Deploy Mode")}
              </label>
              {deployerType === "ue_pak" ? (
                <select
                  value={deployMode}
                  onChange={(e) => setDeployMode(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-[#161a26] border border-white/10 text-sm focus:outline-none focus:border-white/35"
                >
                  <option value="junction">{tx("子目录联接 (默认)", "Subfolder Junction (Default)")}</option>
                  <option value="flat_link">{tx("扁平硬链接 (.pak)", "Flat Hardlink (.pak)")}</option>
                </select>
              ) : (
                <div className="px-3 py-2 rounded-xl bg-white/[0.04] border border-white/10 text-xs text-white/60 flex items-center h-[38px]">
                  {tx("目录联接 (Junction 隔离)", "Directory Junction")}
                </div>
              )}
            </div>
          </div>

          <div>
            <label className="block text-xs text-white/60 mb-1.5">
              {deployerType === "xxmi"
                ? tx("XXMI Mods 目标目录 (例：...\\XXMI\\ZZMI\\Mods)", "XXMI Mods Target Folder (e.g. ...\\XXMI\\ZZMI\\Mods)")
                : tx("UE ~mods 目标目录 (例：...\\Content\\Paks\\~mods)", "UE ~mods Target Folder (e.g. ...\\Content\\Paks\\~mods)")}
            </label>
            <div className="flex gap-2">
              <input
                value={modsTargetDir}
                onChange={(e) => setModsTargetDir(e.target.value)}
                placeholder={tx("选择游戏 Mod 生效的目标文件夹", "Select target folder where mods take effect")}
                className="flex-1 px-3 py-2 rounded-xl bg-white/[0.06] border border-white/10 text-sm focus:outline-none focus:border-white/35"
              />
              <button
                type="button"
                onClick={async () => {
                  const p = await pickFolder(tx("选择目标 Mods 目录", "Select Target Mods Folder"));
                  if (p) setModsTargetDir(p);
                }}
                className="px-3.5 py-2 rounded-xl bg-white/10 hover:bg-white/15 text-sm flex items-center gap-1.5 cursor-pointer"
              >
                <FolderOpen className="w-4 h-4" />
                {tx("浏览", "Browse")}
              </button>
            </div>
            <label className="mt-2 inline-flex items-center gap-2 text-xs text-white/70 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={autoTakeover}
                onChange={(e) => setAutoTakeover(e.target.checked)}
                className="accent-[#D8FF2A]"
              />
              {tx("保存后自动扫描并识别该目录中已有的 Mod（保留原有启用/禁用状态）", "Automatically adopt existing mods in this folder after saving")}
            </label>
          </div>

          <div>
            <label className="block text-xs text-white/60 mb-1.5">
              {deployerType === "xxmi"
                ? tx("启动器可执行文件 (如 XXMI Launcher.exe)", "Launcher Executable (e.g. XXMI Launcher.exe)")
                : tx("游戏启动程序 (如 SilverPalace.exe)", "Game Executable (e.g. SilverPalace.exe)")}
            </label>
            <div className="flex gap-2">
              <input
                value={launcherExePath}
                onChange={(e) => setLauncherExePath(e.target.value)}
                placeholder={tx("用于首页右下角「开始游戏」一键拉起", "Executable for the Launch button")}
                className="flex-1 px-3 py-2 rounded-xl bg-white/[0.06] border border-white/10 text-sm focus:outline-none focus:border-white/35"
              />
              <button
                type="button"
                onClick={async () => {
                  const p = await pickExecutable(tx("选择启动器或游戏程序", "Select Launcher or Game Executable"));
                  if (p) setLauncherExePath(p);
                }}
                className="px-3.5 py-2 rounded-xl bg-white/10 hover:bg-white/15 text-sm flex items-center gap-1.5 cursor-pointer"
              >
                <FolderOpen className="w-4 h-4" />
                {tx("浏览", "Browse")}
              </button>
            </div>
          </div>

          <div>
            <label className="block text-xs text-white/60 mb-1.5">
              {tx("监控的游戏主进程名 (用于检测运行状态，多进程用逗号分隔；监控本体而非启动器)", "Game Process Names to Monitor (comma-separated, game exe not launcher)")}
            </label>
            <input
              value={gameProcessName}
              onChange={(e) => setGameProcessName(e.target.value)}
              placeholder="ZenlessZoneZero.exe, SilverPalace-Win64-Shipping.exe"
              className="w-full px-3 py-2 rounded-xl bg-white/[0.06] border border-white/10 text-sm focus:outline-none focus:border-white/35"
            />
          </div>

          {/* Official-website style Hero Cover Kit customization */}
          <div className="rounded-2xl bg-white/[0.03] border border-white/10 p-4 space-y-3.5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-white/85 flex items-center gap-1.5">
                <Sparkles className="w-3.5 h-3.5" style={{ color: accentColor }} />
                {tx("官网风封面套装 (支持动态视频壁纸 + 透明赛季文字 Logo)", "Hero Visual Kit (Video Wallpaper + Transparent Logo)")}
              </span>
              <div className="flex items-center gap-1.5">
                {ACCENT_PRESETS.map((c) => (
                  <button
                    key={c}
                    type="button"
                    onClick={() => setAccentColor(c)}
                    className={`w-5 h-5 rounded-full border-2 transition-transform cursor-pointer ${
                      accentColor.toLowerCase() === c.toLowerCase()
                        ? "border-white scale-110"
                        : "border-transparent opacity-75 hover:opacity-100"
                    }`}
                    style={{ backgroundColor: c }}
                  />
                ))}
                <input
                  value={accentColor}
                  onChange={(e) => setAccentColor(e.target.value)}
                  className="w-16 px-1.5 py-0.5 rounded bg-white/[0.06] border border-white/10 text-[11px] font-mono"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              {/* Background image/video */}
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={async () => {
                    const p = await pickHeroMediaFile(
                      tx("选择背景图片或动态视频 (.mp4/.webm)", "Select Background Image or Video (.mp4/.webm)")
                    );
                    if (p) setCoverImage(p);
                  }}
                  className="flex-1 px-3 py-2 rounded-xl bg-white/[0.07] hover:bg-white/15 border border-white/10 text-xs flex items-center justify-center gap-1.5 cursor-pointer truncate"
                >
                  <Film className="w-3.5 h-3.5 shrink-0" />
                  <span className="truncate">
                    {coverImage ? tx("更换背景图 / 动态视频", "Change Wallpaper / Video") : tx("选择背景图 / .mp4 视频", "Pick Image / .mp4 Video")}
                  </span>
                </button>
                {coverImage && (
                  <button
                    type="button"
                    onClick={() => setCoverImage(null)}
                    title={tx("清除背景", "Clear wallpaper")}
                    className="px-2 py-2 rounded-xl bg-white/[0.06] hover:bg-red-500/25 text-white/60 hover:text-red-200 cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>

              {/* Season Title Logo */}
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={async () => {
                    const p = await pickImageFile(tx("选择透明赛季文字 Logo (.webp/.png)", "Pick Transparent Season Logo"));
                    if (p) setTitleLogoImage(p);
                  }}
                  className="flex-1 px-3 py-2 rounded-xl bg-white/[0.07] hover:bg-white/15 border border-white/10 text-xs flex items-center justify-center gap-1.5 cursor-pointer truncate"
                >
                  {titleLogoImage ? (
                    <img
                      src={toAssetUrl(titleLogoImage) ?? undefined}
                      alt=""
                      className="w-5 h-4 object-contain shrink-0"
                    />
                  ) : (
                    <ImageIcon className="w-3.5 h-3.5 shrink-0" />
                  )}
                  <span className="truncate">
                    {titleLogoImage ? tx("更换赛季文字 Logo", "Change Season Logo") : tx("设置赛季文字 Logo (.webp/.png)", "Set Season Logo (.webp/.png)")}
                  </span>
                </button>
                {titleLogoImage && (
                  <button
                    type="button"
                    onClick={() => setTitleLogoImage(null)}
                    title={tx("清除文字 Logo", "Clear Logo")}
                    className="px-2 py-2 rounded-xl bg-white/[0.06] hover:bg-red-500/25 text-white/60 hover:text-red-200 cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>

              {/* Sidebar Icon */}
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={async () => {
                    const p = await pickImageFile(tx("选择侧边栏游戏图标", "Pick Sidebar Icon"));
                    if (p) setIconImage(p);
                  }}
                  className="flex-1 px-3 py-2 rounded-xl bg-white/[0.07] hover:bg-white/15 border border-white/10 text-xs flex items-center justify-center gap-1.5 cursor-pointer truncate"
                >
                  {iconImage ? (
                    <img
                      src={toAssetUrl(iconImage) ?? undefined}
                      alt=""
                      className="w-4 h-4 rounded object-cover shrink-0"
                    />
                  ) : (
                    <ImageIcon className="w-3.5 h-3.5 shrink-0" />
                  )}
                  <span className="truncate">
                    {iconImage ? tx("更换侧栏游戏图标", "Change Sidebar Icon") : tx("设置侧栏游戏图标", "Set Sidebar Icon")}
                  </span>
                </button>
                {iconImage && (
                  <button
                    type="button"
                    onClick={() => setIconImage(null)}
                    title={tx("清除图标", "Clear icon")}
                    className="px-2 py-2 rounded-xl bg-white/[0.06] hover:bg-red-500/25 text-white/60 hover:text-red-200 cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>

              {/* Brand Wordmark Logo */}
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={async () => {
                    const p = await pickImageFile(tx("选择左上角游戏品牌文字 Logo (.png/.svg)", "Pick Brand Wordmark (.png/.svg)"));
                    if (p) setBrandLogoImage(p);
                  }}
                  className="flex-1 px-3 py-2 rounded-xl bg-white/[0.07] hover:bg-white/15 border border-white/10 text-xs flex items-center justify-center gap-1.5 cursor-pointer truncate"
                >
                  {brandLogoImage ? (
                    <img
                      src={toAssetUrl(brandLogoImage) ?? undefined}
                      alt=""
                      className="w-6 h-4 object-contain shrink-0"
                    />
                  ) : (
                    <ImageIcon className="w-3.5 h-3.5 shrink-0" />
                  )}
                  <span className="truncate">
                    {brandLogoImage ? tx("更换游戏品牌文字 Logo", "Change Brand Logo") : tx("设置游戏品牌 Logo", "Set Brand Logo")}
                  </span>
                </button>
                {brandLogoImage && (
                  <button
                    type="button"
                    onClick={() => setBrandLogoImage(null)}
                    title={tx("清除品牌 Logo", "Clear brand logo")}
                    className="px-2 py-2 rounded-xl bg-white/[0.06] hover:bg-red-500/25 text-white/60 hover:text-red-200 cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>

              {/* Start Button Texture Style */}
              <select
                value={buttonStyle}
                onChange={(e) => setButtonStyle(e.target.value)}
                className="w-full px-3 py-2 rounded-xl bg-[#161a26] border border-white/10 text-xs focus:outline-none focus:border-white/35"
              >
                <option value="zzz_prism">{tx("开始按钮纹理：绝区零 · 星辉冰棱", "Button Style: ZZZ Star Prism")}</option>
                <option value="silver_gold">{tx("开始按钮纹理：白银之城 · 鎏金箔纹", "Button Style: Silver Palace Gold")}</option>
                <option value="solid">{tx("开始按钮纹理：经典纯色胶囊", "Button Style: Classic Solid")}</option>
              </select>

              {/* Logo placement */}
              <div className="col-span-2 flex items-center rounded-xl bg-white/[0.05] p-1 border border-white/10 text-xs">
                <button
                  type="button"
                  onClick={() => setLogoPosition("bottom-center")}
                  className={`flex-1 py-1 rounded-lg cursor-pointer transition-colors ${
                    logoPosition !== "top-left"
                      ? "bg-white/15 text-white font-semibold"
                      : "text-white/55 hover:text-white"
                  }`}
                >
                  {tx("官网居中 Logo", "Centered Logo")}
                </button>
                <button
                  type="button"
                  onClick={() => setLogoPosition("top-left")}
                  className={`flex-1 py-1 rounded-lg cursor-pointer transition-colors ${
                    logoPosition === "top-left"
                      ? "bg-white/15 text-white font-semibold"
                      : "text-white/55 hover:text-white"
                  }`}
                >
                  {tx("启动器左上", "Top-Left Logo")}
                </button>
              </div>
            </div>
          </div>

          <div className="flex items-center justify-between pt-4 border-t border-white/10">
            <div>
              {editingGame && (
                confirmDelete ? (
                  <button
                    type="button"
                    onClick={() => removeGame(editingGame.id)}
                    className="px-3 py-1.5 rounded-xl bg-red-500/80 hover:bg-red-500 text-xs font-medium text-white cursor-pointer"
                  >
                    {tx("确认移除该游戏（含仓库 Mod）", "Confirm Remove Game (incl. Mods)")}
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => setConfirmDelete(true)}
                    className="px-3 py-1.5 rounded-xl text-xs text-red-400 hover:bg-red-500/15 flex items-center gap-1 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    {tx("移除游戏", "Remove Game")}
                  </button>
                )
              )}
            </div>
            <div className="flex items-center gap-2.5">
              <button
                type="button"
                onClick={closeGameModal}
                className="px-4 py-2 rounded-xl bg-white/[0.07] hover:bg-white/12 text-sm cursor-pointer"
              >
                {tx("取消", "Cancel")}
              </button>
              <button
                type="submit"
                className="px-5 py-2 rounded-xl text-sm font-semibold text-black cursor-pointer transition-transform active:scale-95"
                style={{ backgroundColor: accentColor }}
              >
                {tx("保存配置", "Save")}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
