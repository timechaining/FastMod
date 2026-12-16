import {
  CheckCircle2,
  Copy,
  Cpu,
  FolderOpen,
  Gamepad2,
  Globe,
  Languages,
  Loader2,
  Plus,
  RefreshCw,
  Settings,
  Sparkles,
  Terminal,
  Trash2,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";
import { redactLogText, useI18n } from "../lib/i18n";
import { preloadLocalTranslator, translateLocallyToZh } from "../lib/localTranslator";
import { api, isVideoAsset, pickFolder, toAssetUrl } from "../lib/tauri";
import { useAppStore } from "../stores/appStore";
import type { LogEntry } from "../types";
import { GameBananaStoreView } from "./GameBananaStoreView";

export function ModHubView() {
  const { tx, formatGameName } = useI18n();
  const hubTab = useAppStore((s) => s.hubTab);
  const openHub = useAppStore((s) => s.openHub);
  const games = useAppStore((s) => s.games);
  const selectGame = useAppStore((s) => s.selectGame);
  const openGameModal = useAppStore((s) => s.openGameModal);
  const saveGame = useAppStore((s) => s.saveGame);
  const settings = useAppStore((s) => s.settings);
  const saveSettings = useAppStore((s) => s.saveSettings);
  const pushToast = useAppStore((s) => s.pushToast);

  const [libraryRoot, setLibraryRoot] = useState(settings.library_root);
  const [proxyUrl, setProxyUrl] = useState(settings.proxy_url);
  const [language, setLanguage] = useState(settings.language || "system");
  const [translationEngine, setTranslationEngine] = useState(settings.translation_engine || "auto");
  const [translationApiBase, setTranslationApiBase] = useState(
    settings.translation_api_base || "http://127.0.0.1:11434/v1"
  );
  const [translationApiKey, setTranslationApiKey] = useState(settings.translation_api_key || "");
  const [translationApiModel, setTranslationApiModel] = useState(
    settings.translation_api_model || "qwen2.5:1.5b"
  );
  const [localModelMirror, setLocalModelMirror] = useState(
    settings.local_model_mirror || "https://hf-mirror.com"
  );

  const [preloadingModel, setPreloadingModel] = useState(false);
  const [modelProgressText, setModelProgressText] = useState<string | null>(null);
  const [modelTestSample, setModelTestSample] = useState<string | null>(null);

  // Runtime logs state
  const [logs, setLogs] = useState<LogEntry[]>([]);
  const [loadingLogs, setLoadingLogs] = useState(false);
  const [logLevelFilter, setLogLevelFilter] = useState<"ALL" | "INFO" | "WARN" | "ERROR">("ALL");
  const [logQuery, setLogQuery] = useState("");

  useEffect(() => {
    setLibraryRoot(settings.library_root);
    setProxyUrl(settings.proxy_url);
    setLanguage(settings.language || "system");
    setTranslationEngine(settings.translation_engine || "auto");
    setTranslationApiBase(settings.translation_api_base || "http://127.0.0.1:11434/v1");
    setTranslationApiKey(settings.translation_api_key || "");
    setTranslationApiModel(settings.translation_api_model || "qwen2.5:1.5b");
    setLocalModelMirror(settings.local_model_mirror || "https://hf-mirror.com");
  }, [settings]);

  const fetchLogs = useCallback(async () => {
    setLoadingLogs(true);
    try {
      const items = await api.getLogs(300);
      setLogs(items);
    } catch {
      setLogs([]);
    } finally {
      setLoadingLogs(false);
    }
  }, []);

  useEffect(() => {
    if (hubTab === "settings") {
      fetchLogs();
    }
  }, [hubTab, fetchLogs]);

  const filteredLogs = useMemo(() => {
    const q = logQuery.trim().toLowerCase();
    return logs.filter((entry) => {
      if (logLevelFilter !== "ALL" && entry.level !== logLevelFilter) return false;
      if (q) {
        const hay = `${entry.scope} ${entry.message} ${entry.timestamp}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [logs, logLevelFilter, logQuery]);

  const handleTestOfflineModel = async () => {
    setPreloadingModel(true);
    setModelTestSample(null);
    setModelProgressText(tx("正在初始化本地离线翻译模型...", "Initializing offline translation model..."));
    try {
      await preloadLocalTranslator(localModelMirror, (p) => {
        const pct = typeof p.progress === "number" ? ` ${Math.round(p.progress)}%` : "";
        const fileName = p.file ? ` (${p.file.split("/").pop()})` : "";
        setModelProgressText(tx(`下载/加载模型${pct}${fileName}`, `Loading model${pct}${fileName}`));
      });
      setModelProgressText(tx("正在测试本地推理...", "Running test inference..."));
      const sampleOut = await translateLocallyToZh(
        "A simple mod that hides your UID at the corner of the screen.",
        localModelMirror
      );
      setModelTestSample(sampleOut);
      setModelProgressText(tx("离线模型已就绪并缓存到本机", "Offline model ready & cached locally"));
      pushToast("success", tx("本地离线翻译模型已准备就绪", "Local offline translation model ready"));
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      setModelProgressText(tx(`加载失败: ${msg}`, `Failed: ${msg}`));
      pushToast("error", tx(`离线模型加载失败: ${msg}`, `Offline model failed: ${msg}`));
    } finally {
      setPreloadingModel(false);
    }
  };

  const handleClearTranslationCache = async () => {
    try {
      const removed = await api.clearTranslationCache();
      pushToast("success", tx(`已清理 ${removed} 条本地翻译缓存`, `Cleared ${removed} cached translations`));
    } catch (e) {
      pushToast("error", String(e));
    }
  };

  const handleQuickAddTemplate = async (tpl: "zzz" | "sp") => {
    if (tpl === "zzz") {
      await saveGame(null, {
        name: "绝区零",
        slug: "zzz",
        deployer_type: "xxmi",
        deploy_mode: "junction",
        mods_target_dir: "",
        launcher_exe_path: "",
        gamebanana_game_id: 19567,
        accent_color: "#D8FF2A",
        cover_image: "/assets/zzz/hero-bg.mp4",
        icon_image: "/assets/zzz/icon.png",
        title_logo_image: "/assets/zzz/season-logo.webp",
        logo_position: "bottom-center",
        brand_logo_image: "/assets/zzz/brand-logo.png",
        button_style: "zzz_prism",
        game_process_name: "ZenlessZoneZero.exe",
        subtitle: "XXMI / ZZMI 隔离模式",
      });
    } else {
      await saveGame(null, {
        name: "白银之城",
        slug: "silver-palace",
        deployer_type: "ue_pak",
        deploy_mode: "junction",
        mods_target_dir: "",
        launcher_exe_path: "",
        gamebanana_game_id: 24145,
        accent_color: "#7DD3FC",
        cover_image: "/assets/silver-palace/hero-bg.jpg",
        icon_image: "/assets/silver-palace/icon.png",
        title_logo_image: null,
        logo_position: "top-left",
        brand_logo_image: "/assets/silver-palace/brand-logo.svg",
        button_style: "silver_gold",
        game_process_name: "SilverPalace-Win64-Shipping.exe,SilverPalace.exe",
        subtitle: "UE ~mods 隔离模式",
      });
    }
  };

  return (
    <div className="flex-1 h-full bg-[#0b0d13] pt-11 flex flex-col overflow-hidden">
      {/* Top Tabs */}
      <div className="px-8 py-4 border-b border-white/10 flex items-center justify-between">
        <div className="flex items-center gap-6">
          <h1 className="text-xl font-bold tracking-tight">{tx("Mod 中心", "Mod Hub")}</h1>
          <div className="flex items-center gap-1.5 bg-white/[0.05] p-1 rounded-full border border-white/10">
            {[
              { id: "games", label: tx("游戏库与模板", "Library & Templates"), icon: Gamepad2 },
              { id: "discover", label: tx("发现 Mod (GameBanana)", "Discover (GameBanana)"), icon: Globe },
              { id: "settings", label: tx("全局设置", "Settings & Logs"), icon: Settings },
            ].map((t) => {
              const Icon = t.icon;
              const active = hubTab === t.id;
              return (
                <button
                  key={t.id}
                  onClick={() => openHub(t.id as "games" | "discover" | "settings")}
                  className={`px-4 py-1.5 rounded-full text-xs flex items-center gap-1.5 cursor-pointer transition-colors ${
                    active
                      ? "bg-white text-black font-semibold"
                      : "text-white/70 hover:text-white"
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  {t.label}
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Tab Content */}
      <div
        className={`flex-1 min-h-0 ${
          hubTab === "discover" ? "overflow-hidden" : "overflow-y-auto p-8"
        }`}
      >
        {hubTab === "games" && (
          <div className="max-w-5xl space-y-8">
            {/* Existing Games */}
            <section className="space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-semibold text-white/80">{tx("已添加的游戏", "Configured Games")}</h2>
                <button
                  onClick={() => openGameModal(null)}
                  className="px-4 py-1.5 rounded-full bg-[#D8FF2A] text-black text-xs font-semibold flex items-center gap-1.5 cursor-pointer hover:opacity-90"
                >
                  <Plus className="w-3.5 h-3.5" />
                  {tx("自定义添加游戏", "Add Custom Game")}
                </button>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                {games.map((g) => {
                  const cover = toAssetUrl(g.cover_image);
                  return (
                    <div
                      key={g.id}
                      className="glass-card rounded-2xl overflow-hidden flex flex-col border border-white/10"
                    >
                      <div
                        className="h-32 relative cursor-pointer"
                        onClick={() => selectGame(g.id)}
                        style={{
                          background: cover
                            ? undefined
                            : `linear-gradient(135deg, ${g.accent_color}33 0%, #141824 100%)`,
                        }}
                      >
                        {cover &&
                          (isVideoAsset(g.cover_image) ? (
                            <video
                              src={cover}
                              muted
                              playsInline
                              preload="metadata"
                              className="w-full h-full object-cover"
                            />
                          ) : (
                            <img src={cover} alt={g.name} className="w-full h-full object-cover" />
                          ))}
                        <div className="absolute inset-0 bg-gradient-to-t from-[#141825] via-transparent to-transparent" />
                        <span
                          className="absolute top-3 left-3 px-2.5 py-0.5 rounded-full text-[11px] font-semibold text-black"
                          style={{ backgroundColor: g.accent_color }}
                        >
                          {g.deployer_type === "xxmi" ? "XXMI" : "UE ~mods"}
                        </span>
                      </div>
                      <div className="p-4 flex items-center justify-between gap-2">
                        <div className="min-w-0">
                          <h3 className="font-bold text-sm truncate">{formatGameName(g)}</h3>
                          <p className="text-xs text-white/45 truncate">
                            {g.mods_target_dir || tx("尚未配置目标目录", "Target directory not set")}
                          </p>
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            onClick={() => openGameModal(g)}
                            className="px-2.5 py-1 rounded-lg bg-white/[0.08] hover:bg-white/15 text-xs cursor-pointer"
                          >
                            {tx("配置", "Config")}
                          </button>
                          <button
                            onClick={() => selectGame(g.id)}
                            className="px-2.5 py-1 rounded-lg text-xs font-semibold text-black cursor-pointer"
                            style={{ backgroundColor: g.accent_color }}
                          >
                            {tx("进入", "Open")}
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>

            {/* Quick Templates */}
            <section className="space-y-3">
              <h2 className="text-sm font-semibold text-white/80">{tx("快速模板", "Quick Templates")}</h2>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="glass-card rounded-2xl p-4 flex items-center justify-between">
                  <div>
                    <h3 className="text-sm font-semibold">{tx("绝区零 / XXMI 模板", "Zenless Zone Zero / XXMI")}</h3>
                    <p className="text-xs text-white/50 mt-0.5">
                      {tx("预设角色互斥分组与 XXMI 目录联接隔离部署", "Isolated XXMI directory junctions & character exclusivity")}
                    </p>
                  </div>
                  <button
                    onClick={() => handleQuickAddTemplate("zzz")}
                    className="px-3.5 py-1.5 rounded-xl bg-white/10 hover:bg-white/20 text-xs cursor-pointer"
                  >
                    {tx("+ 添加副本", "+ Add Instance")}
                  </button>
                </div>

                <div className="glass-card rounded-2xl p-4 flex items-center justify-between">
                  <div>
                    <h3 className="text-sm font-semibold">{tx("白银之城 / UE ~mods 模板", "Silver Palace / UE ~mods")}</h3>
                    <p className="text-xs text-white/50 mt-0.5">
                      {tx("适配 .pak/.ucas/.utoc，支持子目录联接与扁平硬链接", "Supports .pak/.ucas/.utoc via junctions or flat hardlinks")}
                    </p>
                  </div>
                  <button
                    onClick={() => handleQuickAddTemplate("sp")}
                    className="px-3.5 py-1.5 rounded-xl bg-white/10 hover:bg-white/20 text-xs cursor-pointer"
                  >
                    {tx("+ 添加副本", "+ Add Instance")}
                  </button>
                </div>
              </div>
            </section>
          </div>
        )}

        {hubTab === "discover" && <GameBananaStoreView />}

        {hubTab === "settings" && (
          <div className="max-w-3xl space-y-6">
            <div className="glass-card rounded-2xl p-6 space-y-5">
              <div className="flex items-center justify-between gap-4 flex-wrap">
                <h2 className="text-base font-bold">{tx("全局设置", "Global Settings")}</h2>

                {/* Interface Language Switcher (Instant Save) */}
                <div className="flex items-center gap-2">
                  <span className="text-xs text-white/55">{tx("界面语言", "Language")}</span>
                  <div className="flex items-center rounded-full bg-white/[0.05] p-0.5 border border-white/10 text-xs">
                    {(
                      [
                        ["system", tx("跟随系统", "System")],
                        ["zh-CN", "简体中文"],
                        ["en", "English"],
                      ] as const
                    ).map(([code, label]) => (
                      <button
                        key={code}
                        type="button"
                        onClick={() => {
                          setLanguage(code);
                          saveSettings({
                            library_root: libraryRoot,
                            proxy_url: proxyUrl,
                            language: code,
                            translation_engine: translationEngine,
                            translation_api_base: translationApiBase,
                            translation_api_key: translationApiKey,
                            translation_api_model: translationApiModel,
                            local_model_mirror: localModelMirror,
                          });
                        }}
                        className={`px-3 py-1 rounded-full cursor-pointer transition-colors ${
                          language === code
                            ? "bg-white/18 text-white font-semibold"
                            : "text-white/60 hover:text-white"
                        }`}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              <div>
                <label className="block text-xs text-white/60 mb-1.5">
                  {tx(
                    "Mod 本地仓库根目录 (所有 Mod 本体与预览图集中隔离存放于此)",
                    "Mod Library Root (All mods & previews are safely stored here)"
                  )}
                </label>
                <div className="flex gap-2">
                  <input
                    value={libraryRoot}
                    onChange={(e) => setLibraryRoot(e.target.value)}
                    className="flex-1 px-3 py-2 rounded-xl bg-white/[0.06] border border-white/10 text-sm focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={async () => {
                      const p = await pickFolder(tx("选择 Mod 仓库根目录", "Select Mod Library Root"));
                      if (p) setLibraryRoot(p);
                    }}
                    className="px-3.5 py-2 rounded-xl bg-white/10 hover:bg-white/15 text-xs flex items-center gap-1.5 cursor-pointer"
                  >
                    <FolderOpen className="w-4 h-4" />
                    {tx("浏览", "Browse")}
                  </button>
                </div>
              </div>

              <div>
                <label className="block text-xs text-white/60 mb-1.5">
                  {tx(
                    "网络代理地址 (可选，用于加速连接 GameBanana)",
                    "Proxy URL (Optional, for GameBanana requests)"
                  )}
                </label>
                <input
                  value={proxyUrl}
                  onChange={(e) => setProxyUrl(e.target.value)}
                  placeholder="http://127.0.0.1:7890 / socks5://127.0.0.1:7891"
                  className="w-full px-3 py-2 rounded-xl bg-white/[0.06] border border-white/10 text-sm focus:outline-none"
                />
              </div>

            {/* Translation Engine Settings */}
            <div className="pt-4 border-t border-white/10 space-y-3.5">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Languages className="w-4 h-4 text-sky-300" />
                  <h3 className="text-sm font-semibold text-white">{tx("Mod 详情自动翻译引擎", "Mod Details Translation Engine")}</h3>
                </div>
                <button
                  type="button"
                  onClick={handleClearTranslationCache}
                  className="px-3 py-1 rounded-full bg-white/[0.06] hover:bg-white/12 text-[11px] text-white/65 hover:text-white flex items-center gap-1 cursor-pointer"
                >
                  <Trash2 className="w-3 h-3" />
                  {tx("清空翻译缓存", "Clear Translation Cache")}
                </button>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
                {[
                  {
                    id: "auto",
                    title: tx("多源在线 (推荐)", "Multi-Provider (Default)"),
                    desc: tx("Edge → MyMemory → Google 自动兜底 + 本地 SQLite 缓存", "Edge → MyMemory → Google fallback + SQLite cache"),
                    icon: Globe,
                  },
                  {
                    id: "local_model",
                    title: tx("纯本地离线模型", "Local Offline ONNX"),
                    desc: tx("内置 opus-mt-en-zh 量化版 (~55MB)，缓存后彻底断网可用", "opus-mt-en-zh (~55MB), works completely offline once cached"),
                    icon: Cpu,
                  },
                  {
                    id: "openai_compat",
                    title: tx("本地 AI / OpenAI", "Local AI / OpenAI"),
                    desc: tx("接入 Ollama (qwen2.5) 或任意 OpenAI 兼容接口", "Connect Ollama (qwen2.5) or any OpenAI-compatible endpoint"),
                    icon: Sparkles,
                  },
                ].map((opt) => {
                  const Icon = opt.icon;
                  const active = translationEngine === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setTranslationEngine(opt.id)}
                      className={`p-3 rounded-xl border text-left transition-colors cursor-pointer space-y-1 ${
                        active
                          ? "bg-sky-400/12 border-sky-300/45 text-white"
                          : "bg-white/[0.03] border-white/10 text-white/70 hover:bg-white/[0.06]"
                      }`}
                    >
                      <div className="flex items-center gap-1.5 text-xs font-semibold">
                        <Icon className={`w-3.5 h-3.5 ${active ? "text-sky-300" : "text-white/55"}`} />
                        {opt.title}
                      </div>
                      <p className="text-[11px] text-white/50 leading-relaxed">{opt.desc}</p>
                    </button>
                  );
                })}
              </div>

              {translationEngine === "local_model" && (
                <div className="p-3.5 rounded-xl bg-white/[0.04] border border-white/10 space-y-3">
                  <div>
                    <label className="block text-xs text-white/60 mb-1.5">
                      {tx("离线模型下载镜像源（首次加载后自动缓存到本机）", "Model Download Mirror (cached locally after first load)")}
                    </label>
                    <div className="flex flex-wrap gap-2">
                      {[
                        { url: "https://hf-mirror.com", label: tx("国内镜像 (hf-mirror.com)", "CN Mirror (hf-mirror.com)") },
                        { url: "https://huggingface.co", label: tx("官方源 (huggingface.co)", "Official (huggingface.co)") },
                      ].map((m) => (
                        <button
                          key={m.url}
                          type="button"
                          onClick={() => setLocalModelMirror(m.url)}
                          className={`px-3 py-1.5 rounded-lg text-xs border cursor-pointer ${
                            localModelMirror === m.url
                              ? "bg-white/15 border-white/30 text-white"
                              : "bg-white/[0.04] border-white/10 text-white/60 hover:text-white"
                          }`}
                        >
                          {m.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-3">
                    <button
                      type="button"
                      disabled={preloadingModel}
                      onClick={handleTestOfflineModel}
                      className="px-3.5 py-1.5 rounded-lg bg-sky-400/20 hover:bg-sky-400/30 border border-sky-300/35 text-xs text-sky-100 flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                    >
                      {preloadingModel ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <CheckCircle2 className="w-3.5 h-3.5" />
                      )}
                      {preloadingModel ? tx("正在加载模型...", "Loading model...") : tx("预下载并测试离线模型", "Preload & Test Offline Model")}
                    </button>
                    {modelProgressText && (
                      <span className="text-xs text-white/65">{modelProgressText}</span>
                    )}
                  </div>

                  {modelTestSample && (
                    <div className="text-xs text-emerald-300/90 bg-emerald-500/10 border border-emerald-400/20 rounded-lg px-3 py-2">
                      {tx("测试译文：", "Test output: ")}{modelTestSample}
                    </div>
                  )}
                </div>
              )}

              {translationEngine === "openai_compat" && (
                <div className="p-3.5 rounded-xl bg-white/[0.04] border border-white/10 grid grid-cols-1 md:grid-cols-2 gap-3">
                  <div className="md:col-span-2">
                    <label className="block text-xs text-white/60 mb-1">
                      {tx("OpenAI 兼容 API Base URL", "OpenAI-Compatible API Base URL")}
                    </label>
                    <input
                      value={translationApiBase}
                      onChange={(e) => setTranslationApiBase(e.target.value)}
                      placeholder="http://127.0.0.1:11434/v1"
                      className="w-full px-3 py-2 rounded-xl bg-white/[0.06] border border-white/10 text-xs focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-xs text-white/60 mb-1">{tx("模型名称", "Model Name")}</label>
                    <input
                      value={translationApiModel}
                      onChange={(e) => setTranslationApiModel(e.target.value)}
                      placeholder="qwen2.5:1.5b"
                      className="w-full px-3 py-2 rounded-xl bg-white/[0.06] border border-white/10 text-xs focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-xs text-white/60 mb-1">
                      {tx("API Key（本地 Ollama 可留空）", "API Key (optional for local Ollama)")}
                    </label>
                    <input
                      type="password"
                      value={translationApiKey}
                      onChange={(e) => setTranslationApiKey(e.target.value)}
                      placeholder="sk-..."
                      className="w-full px-3 py-2 rounded-xl bg-white/[0.06] border border-white/10 text-xs focus:outline-none"
                    />
                  </div>
                </div>
              )}
            </div>

            <div className="pt-2 flex justify-end">
              <button
                onClick={() =>
                  saveSettings({
                    library_root: libraryRoot,
                    proxy_url: proxyUrl,
                    language,
                    translation_engine: translationEngine,
                    translation_api_base: translationApiBase,
                    translation_api_key: translationApiKey,
                    translation_api_model: translationApiModel,
                    local_model_mirror: localModelMirror,
                  })
                }
                className="px-5 py-2 rounded-xl bg-[#D8FF2A] text-black text-sm font-semibold cursor-pointer hover:opacity-90"
              >
                {tx("保存全局设置", "Save Settings")}
              </button>
            </div>
            </div>

            {/* Runtime Logs Panel */}
            <div className="glass-card rounded-2xl p-6 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                  <Terminal className="w-4 h-4 text-[#D8FF2A]" />
                  <h2 className="text-base font-bold">{tx("运行日志", "Runtime Logs")}</h2>
                  <span className="text-[11px] text-white/45">({filteredLogs.length})</span>
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={fetchLogs}
                    disabled={loadingLogs}
                    className="px-2.5 py-1 rounded-lg bg-white/[0.07] hover:bg-white/14 text-xs text-white/80 flex items-center gap-1 cursor-pointer"
                  >
                    <RefreshCw className={`w-3 h-3 ${loadingLogs ? "animate-spin" : ""}`} />
                    {tx("刷新", "Refresh")}
                  </button>
                  <button
                    type="button"
                    onClick={async () => {
                      const text = filteredLogs
                        .map((l) => `[${l.timestamp}] [${l.level}] [${l.scope}] ${l.message}`)
                        .join("\n");
                      await navigator.clipboard.writeText(redactLogText(text));
                      pushToast(
                        "success",
                        tx("已复制脱敏日志（已自动隐藏系统用户名）", "Copied redacted logs to clipboard")
                      );
                    }}
                    className="px-2.5 py-1 rounded-lg bg-white/[0.07] hover:bg-white/14 text-xs text-white/80 flex items-center gap-1 cursor-pointer"
                  >
                    <Copy className="w-3 h-3" />
                    {tx("复制脱敏日志", "Copy Redacted")}
                  </button>
                  <button
                    type="button"
                    onClick={async () => {
                      try {
                        const dir = await api.getLogDir();
                        await api.openFolder(dir);
                      } catch (e) {
                        pushToast("error", String(e));
                      }
                    }}
                    className="px-2.5 py-1 rounded-lg bg-white/[0.07] hover:bg-white/14 text-xs text-white/80 flex items-center gap-1 cursor-pointer"
                  >
                    <FolderOpen className="w-3 h-3" />
                    {tx("日志目录", "Log Folder")}
                  </button>
                  <button
                    type="button"
                    onClick={async () => {
                      await api.clearLogs();
                      setLogs([]);
                      pushToast("info", tx("日志已清空", "Logs cleared"));
                    }}
                    className="px-2.5 py-1 rounded-lg bg-white/[0.06] hover:bg-red-500/20 text-xs text-white/65 hover:text-red-200 flex items-center gap-1 cursor-pointer"
                  >
                    <Trash2 className="w-3 h-3" />
                    {tx("清空", "Clear")}
                  </button>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <div className="flex items-center rounded-full bg-white/[0.05] p-0.5 border border-white/10 text-[11px]">
                  {(["ALL", "INFO", "WARN", "ERROR"] as const).map((lvl) => (
                    <button
                      key={lvl}
                      type="button"
                      onClick={() => setLogLevelFilter(lvl)}
                      className={`px-2.5 py-0.5 rounded-full cursor-pointer transition-colors ${
                        logLevelFilter === lvl
                          ? "bg-white/18 text-white font-semibold"
                          : "text-white/55 hover:text-white"
                      }`}
                    >
                      {lvl}
                    </button>
                  ))}
                </div>

                <input
                  value={logQuery}
                  onChange={(e) => setLogQuery(e.target.value)}
                  placeholder={tx("搜索日志关键词...", "Filter logs...")}
                  className="flex-1 min-w-[180px] px-3 py-1 rounded-full bg-white/[0.06] border border-white/10 text-xs focus:outline-none focus:border-white/30"
                />
              </div>

              <div className="rounded-xl bg-black/45 border border-white/10 p-3 max-h-72 overflow-y-auto font-mono text-[11px] space-y-1.5">
                {filteredLogs.length === 0 ? (
                  <p className="text-white/40 py-4 text-center">
                    {tx("暂无匹配的日志记录", "No matching log entries")}
                  </p>
                ) : (
                  filteredLogs.map((entry, idx) => (
                    <div key={idx} className="flex items-start gap-2 leading-relaxed break-all">
                      <span className="text-white/35 shrink-0">{entry.timestamp}</span>
                      <span
                        className={`px-1.5 py-0.2 rounded text-[10px] font-semibold shrink-0 ${
                          entry.level === "ERROR"
                            ? "bg-rose-500/20 text-rose-300"
                            : entry.level === "WARN"
                              ? "bg-amber-500/20 text-amber-300"
                              : "bg-sky-500/20 text-sky-300"
                        }`}
                      >
                        {entry.level}
                      </span>
                      <span className="text-white/50 shrink-0">[{entry.scope}]</span>
                      <span className="text-white/85">{entry.message}</span>
                    </div>
                  ))
                )}
              </div>

              <p className="text-[11px] text-white/40 text-right">
                FastMOD v0.1.0 · GPL-3.0
              </p>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
