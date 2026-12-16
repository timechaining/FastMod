import { create } from "zustand";
import { isEnglishSetting } from "../lib/i18n";
import { api } from "../lib/tauri";
import type {
  AppSettings,
  Category,
  DownloadProgressPayload,
  Game,
  GamePayload,
  ModItem,
  ModUpdatePayload,
  Preset,
  ToastItem,
} from "../types";

export type ActiveSurface = "game" | "hub";
export type StageView = "hero" | "workbench";
export type StatusFilter = "all" | "enabled" | "disabled";
export type HubTab = "games" | "discover" | "settings";

interface AppState {
  initialized: boolean;
  loading: boolean;
  syncingCategories: boolean;
  settings: AppSettings;
  games: Game[];
  selectedGameId: string | null;
  activeSurface: ActiveSurface;
  hubTab: HubTab;
  discoverGameId: string | null;
  stageView: StageView;

  categories: Category[];
  mods: ModItem[];
  presets: Preset[];
  unmanagedModNames: string[];
  downloadTasks: Record<string, DownloadProgressPayload>;
  downloadPanelOpen: boolean;
  runningGames: Record<string, boolean>;

  selectedCategoryId: string | null;
  statusFilter: StatusFilter;
  searchQuery: string;
  selectedModId: string | null;

  gameSettingsModalOpen: boolean;
  editingGame: Game | null;
  toasts: ToastItem[];

  pushToast: (type: ToastItem["type"], message: string) => void;
  dismissToast: (id: string) => void;

  bootstrap: () => Promise<void>;
  selectGame: (gameId: string) => Promise<void>;
  openHub: (tab?: HubTab, gameIdForDiscover?: string) => void;
  setDiscoverGameId: (gameId: string | null) => void;
  setStageView: (view: StageView) => void;

  setSelectedCategoryId: (categoryId: string | null) => void;
  setStatusFilter: (filter: StatusFilter) => void;
  setSearchQuery: (query: string) => void;
  setSelectedModId: (modId: string | null) => void;

  openGameModal: (game: Game | null) => void;
  closeGameModal: () => void;

  saveGame: (gameId: string | null, payload: GamePayload, autoTakeover?: boolean) => Promise<void>;
  refreshUnmanagedMods: (gameId?: string) => Promise<void>;
  removeGame: (gameId: string) => Promise<void>;
  launchActiveGame: () => Promise<void>;

  addCategory: (name: string, exclusive: boolean) => Promise<void>;
  toggleCategoryExclusive: (cat: Category) => Promise<void>;
  removeCategory: (categoryId: string) => Promise<void>;
  syncGbCategories: () => Promise<void>;

  importModsFromPaths: (paths: string[]) => Promise<void>;
  takeoverExistingModsDir: () => Promise<void>;
  toggleMod: (modId: string, enabled: boolean) => Promise<void>;
  disableAllMods: () => Promise<void>;
  updateMod: (modId: string, payload: ModUpdatePayload) => Promise<void>;
  deleteMod: (modId: string) => Promise<void>;
  setModCoverFile: (modId: string, filePath: string) => Promise<void>;
  setModCoverBase64: (modId: string, base64Data: string, ext: string) => Promise<void>;

  saveCurrentPreset: (name: string) => Promise<void>;
  applyPreset: (presetId: string) => Promise<void>;
  deletePreset: (presetId: string) => Promise<void>;

  saveSettings: (settings: AppSettings) => Promise<void>;

  setDownloadPanelOpen: (open: boolean) => void;
  toggleDownloadPanel: () => void;
  updateDownloadTask: (payload: DownloadProgressPayload) => void;
  removeDownloadTask: (taskId: string) => void;
  clearFinishedDownloads: () => void;
  pauseDownload: (taskId: string) => Promise<void>;
  resumeDownload: (taskId: string) => Promise<void>;
  cancelDownload: (taskId: string) => Promise<void>;
  installGbMod: (
    gameId: string,
    gbModId: number,
    fileId: number | null,
    modName: string,
    section?: string
  ) => Promise<void>;
  matchOldModFromGb: (modId: string, gbModId: number) => Promise<void>;
  refreshRunningGames: () => Promise<void>;
}

let lastRunningTipAt = 0;

function errMsg(err: unknown): string {
  return typeof err === "string" ? err : err instanceof Error ? err.message : String(err);
}

export const useAppStore = create<AppState>((set, get) => ({
  initialized: false,
  loading: false,
  syncingCategories: false,
  settings: {
    library_root: "",
    proxy_url: "",
    translation_engine: "auto",
    translation_api_base: "http://127.0.0.1:11434/v1",
    translation_api_key: "",
    translation_api_model: "qwen2.5:1.5b",
    local_model_mirror: "https://hf-mirror.com",
    language: "system",
  },
  games: [],
  selectedGameId: null,
  activeSurface: "game",
  hubTab: "games",
  discoverGameId: null,
  stageView: "hero",

  categories: [],
  mods: [],
  presets: [],
  unmanagedModNames: [],
  downloadTasks: {},
  downloadPanelOpen: false,
  runningGames: {},

  selectedCategoryId: null,
  statusFilter: "all",
  searchQuery: "",
  selectedModId: null,

  gameSettingsModalOpen: false,
  editingGame: null,
  toasts: [],

  pushToast: (type, message) => {
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    set((s) => ({ toasts: [...s.toasts, { id, type, message }] }));
    if (type === "error") {
      api.appendFrontendLog("ERROR", "ui", message).catch(() => {});
    }
    setTimeout(() => {
      set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) }));
    }, 3600);
  },

  dismissToast: (id) => set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) })),

  bootstrap: async () => {
    try {
      const [settings, games] = await Promise.all([api.getSettings(), api.listGames()]);
      const firstId = games[0]?.id ?? null;
      set({
        settings,
        games,
        selectedGameId: firstId,
        initialized: true,
      });
      if (firstId) {
        const [categories, mods, presets, unmanagedModNames] = await Promise.all([
          api.listCategories(firstId),
          api.listMods(firstId),
          api.listPresets(firstId),
          api.scanUnmanagedMods(firstId).catch(() => [] as string[]),
        ]);
        set({ categories, mods, presets, unmanagedModNames });
      }
    } catch (e) {
      get().pushToast(
        "error",
        isEnglishSetting(get().settings.language)
          ? `Initialization failed: ${errMsg(e)}`
          : `初始化失败: ${errMsg(e)}`
      );
      set({ initialized: true });
    }
  },

  selectGame: async (gameId) => {
    set({
      selectedGameId: gameId,
      activeSurface: "game",
      stageView: "hero",
      selectedCategoryId: null,
      selectedModId: null,
      searchQuery: "",
    });
    try {
      const [categories, mods, presets, unmanagedModNames] = await Promise.all([
        api.listCategories(gameId),
        api.listMods(gameId),
        api.listPresets(gameId),
        api.scanUnmanagedMods(gameId).catch(() => [] as string[]),
      ]);
      set({ categories, mods, presets, unmanagedModNames });
    } catch (e) {
      get().pushToast(
        "error",
        isEnglishSetting(get().settings.language)
          ? `Failed to load game data: ${errMsg(e)}`
          : `加载游戏数据失败: ${errMsg(e)}`
      );
    }
  },

  openHub: (tab = "games", gameIdForDiscover) =>
    set((s) => ({
      activeSurface: "hub",
      hubTab: tab,
      discoverGameId: gameIdForDiscover ?? s.discoverGameId ?? s.selectedGameId,
      selectedModId: null,
    })),

  setDiscoverGameId: (discoverGameId) => set({ discoverGameId }),

  setStageView: (stageView) => set({ stageView }),

  setSelectedCategoryId: (selectedCategoryId) => set({ selectedCategoryId }),
  setStatusFilter: (statusFilter) => set({ statusFilter }),
  setSearchQuery: (searchQuery) => set({ searchQuery }),
  setSelectedModId: (selectedModId) => set({ selectedModId }),

  openGameModal: (game) => set({ gameSettingsModalOpen: true, editingGame: game }),
  closeGameModal: () => set({ gameSettingsModalOpen: false, editingGame: null }),

  refreshUnmanagedMods: async (gameId) => {
    const targetId = gameId ?? get().selectedGameId;
    if (!targetId) {
      set({ unmanagedModNames: [] });
      return;
    }
    try {
      const unmanagedModNames = await api.scanUnmanagedMods(targetId);
      set({ unmanagedModNames });
    } catch {
      set({ unmanagedModNames: [] });
    }
  },

  saveGame: async (gameId, payload, autoTakeover = false) => {
    try {
      const saved = gameId
        ? await api.updateGame(gameId, payload)
        : await api.createGame(payload);
      const games = await api.listGames();
      set({ games, gameSettingsModalOpen: false, editingGame: null });
      await get().selectGame(saved.id);
      const isEn = isEnglishSetting(get().settings.language);
      get().pushToast(
        "success",
        isEn
          ? gameId
            ? `Saved settings for ${saved.name}`
            : `Added game ${saved.name}`
          : gameId
            ? `已保存「${saved.name}」配置`
            : `已添加游戏「${saved.name}」`
      );

      if (autoTakeover && payload.mods_target_dir.trim()) {
        const found = await api.scanUnmanagedMods(saved.id).catch(() => [] as string[]);
        if (found.length > 0) {
          await get().takeoverExistingModsDir();
        }
      }
    } catch (e) {
      get().pushToast("error", errMsg(e));
    }
  },

  removeGame: async (gameId) => {
    try {
      await api.deleteGame(gameId);
      const games = await api.listGames();
      const nextId = games[0]?.id ?? null;
      set({
        games,
        gameSettingsModalOpen: false,
        editingGame: null,
        selectedModId: null,
      });
      if (nextId) {
        await get().selectGame(nextId);
      } else {
        set({ selectedGameId: null, categories: [], mods: [], presets: [], activeSurface: "hub" });
      }
      get().pushToast(
        "info",
        isEnglishSetting(get().settings.language) ? "Removed game profile" : "已移除游戏配置"
      );
    } catch (e) {
      get().pushToast("error", errMsg(e));
    }
  },

  launchActiveGame: async () => {
    const { selectedGameId, pushToast, games, openGameModal, settings } = get();
    const isEn = isEnglishSetting(settings.language);
    if (!selectedGameId) return;
    const game = games.find((g) => g.id === selectedGameId);
    if (!game?.launcher_exe_path) {
      pushToast("info", isEn ? "Please configure the launcher executable (.exe) first" : "请先配置启动程序 (.exe) 路径");
      if (game) openGameModal(game);
      return;
    }
    try {
      await api.launchGame(selectedGameId);
      pushToast("success", isEn ? `Launching ${game.name}...` : `正在拉起 ${game.name}...`);
    } catch (e) {
      pushToast("error", errMsg(e));
    }
  },

  addCategory: async (name, exclusive) => {
    const { selectedGameId, pushToast, settings } = get();
    const isEn = isEnglishSetting(settings.language);
    if (!selectedGameId) return;
    try {
      await api.createCategory(selectedGameId, name, exclusive);
      const categories = await api.listCategories(selectedGameId);
      set({ categories });
      pushToast("success", isEn ? `Created category "${name}"` : `已新建分类「${name}」`);
    } catch (e) {
      pushToast("error", errMsg(e));
    }
  },

  toggleCategoryExclusive: async (cat) => {
    const { selectedGameId, pushToast, settings } = get();
    const isEn = isEnglishSetting(settings.language);
    if (!selectedGameId) return;
    try {
      await api.updateCategory(cat.id, undefined, !cat.exclusive);
      const categories = await api.listCategories(selectedGameId);
      set({ categories });
      pushToast(
        "info",
        isEn
          ? !cat.exclusive
            ? `Exclusive mode enabled for "${cat.name}"`
            : `Exclusive mode disabled for "${cat.name}"`
          : !cat.exclusive
            ? `「${cat.name}」已开启同组单选互斥`
            : `「${cat.name}」已关闭互斥`
      );
    } catch (e) {
      pushToast("error", errMsg(e));
    }
  },

  removeCategory: async (categoryId) => {
    const { selectedGameId, selectedCategoryId, pushToast } = get();
    if (!selectedGameId) return;
    try {
      await api.deleteCategory(categoryId);
      const [categories, mods] = await Promise.all([
        api.listCategories(selectedGameId),
        api.listMods(selectedGameId),
      ]);
      set({
        categories,
        mods,
        selectedCategoryId: selectedCategoryId === categoryId ? null : selectedCategoryId,
      });
    } catch (e) {
      pushToast("error", errMsg(e));
    }
  },

  syncGbCategories: async () => {
    const { selectedGameId, pushToast, settings } = get();
    const isEn = isEnglishSetting(settings.language);
    if (!selectedGameId) return;
    set({ syncingCategories: true });
    try {
      const categories = await api.syncGamebananaCategories(selectedGameId);
      set({ categories, syncingCategories: false });
      pushToast(
        "success",
        isEn
          ? `Synced ${categories.length} GameBanana categories & icons`
          : `已从 GameBanana 同步 ${categories.length} 个角色 / 分类与图标`
      );
    } catch (e) {
      set({ syncingCategories: false });
      pushToast("error", isEn ? `Sync failed: ${errMsg(e)}` : `同步失败: ${errMsg(e)}`);
    }
  },

  importModsFromPaths: async (paths) => {
    const { selectedGameId, selectedCategoryId, pushToast, settings } = get();
    const isEn = isEnglishSetting(settings.language);
    if (!selectedGameId || paths.length === 0) return;
    set({ loading: true });
    try {
      const res = await api.importLocalMods(selectedGameId, selectedCategoryId, paths);
      const mods = await api.listMods(selectedGameId);
      const unmanagedModNames = await api.scanUnmanagedMods(selectedGameId).catch(() => [] as string[]);
      set({ mods, unmanagedModNames, loading: false, stageView: "workbench", activeSurface: "game" });
      if (res.imported.length > 0) {
        pushToast(
          "success",
          isEn ? `Imported ${res.imported.length} mods` : `成功导入 ${res.imported.length} 个 Mod`
        );
      }
      if (res.errors.length > 0) {
        pushToast("error", res.errors[0]);
      }
    } catch (e) {
      set({ loading: false });
      pushToast("error", errMsg(e));
    }
  },

  takeoverExistingModsDir: async () => {
    const { selectedGameId, pushToast, games, openGameModal, settings } = get();
    const isEn = isEnglishSetting(settings.language);
    if (!selectedGameId) return;
    const game = games.find((g) => g.id === selectedGameId);
    if (!game?.mods_target_dir) {
      pushToast("info", isEn ? "Please set the target Mods directory first" : "请先配置目标 Mods 目录");
      if (game) openGameModal(game);
      return;
    }
    set({ loading: true });
    try {
      const res = await api.importExistingModsDir(selectedGameId);
      const mods = await api.listMods(selectedGameId);
      const unmanagedModNames = await api.scanUnmanagedMods(selectedGameId).catch(() => [] as string[]);
      set({ mods, unmanagedModNames, loading: false, stageView: "workbench" });
      if (res.imported.length > 0) {
        pushToast(
          "success",
          isEn ? `Adopted ${res.imported.length} existing mods` : `已接管 ${res.imported.length} 个现有 Mod`
        );
      } else if (res.errors.length === 0) {
        pushToast("info", isEn ? "No unmanaged mods found in target folder" : "目标目录中没有可接管的未托管 Mod");
      }
      if (res.errors.length > 0) {
        pushToast("error", res.errors[0]);
      }
    } catch (e) {
      set({ loading: false });
      pushToast("error", errMsg(e));
    }
  },

  toggleMod: async (modId, enabled) => {
    const { pushToast, selectedGameId, games, runningGames, settings } = get();
    const isEn = isEnglishSetting(settings.language);
    try {
      const mods = await api.toggleMod(modId, enabled);
      set({ mods });
      if (selectedGameId && runningGames[selectedGameId] && Date.now() - lastRunningTipAt > 12000) {
        lastRunningTipAt = Date.now();
        const game = games.find((g) => g.id === selectedGameId);
        pushToast(
          "info",
          isEn
            ? game?.deployer_type === "xxmi"
              ? "Game running: switch to game and press F10 to reload"
              : "Game running: UE ~mods changes apply after restarting"
            : game?.deployer_type === "xxmi"
              ? "游戏运行中：切回游戏按 F10 即可热重载生效"
              : "游戏运行中：UE ~mods 变更将在重启游戏后生效"
        );
      }
    } catch (e) {
      pushToast("error", errMsg(e));
    }
  },

  disableAllMods: async () => {
    const { selectedGameId, pushToast, settings } = get();
    const isEn = isEnglishSetting(settings.language);
    if (!selectedGameId) return;
    try {
      const mods = await api.disableAllMods(selectedGameId);
      set({ mods });
      pushToast("info", isEn ? "Disabled all mods safely" : "已安全撤回当前游戏全部 Mod");
    } catch (e) {
      pushToast("error", errMsg(e));
    }
  },

  updateMod: async (modId, payload) => {
    const { pushToast } = get();
    try {
      const mods = await api.updateMod(modId, payload);
      set({ mods });
    } catch (e) {
      pushToast("error", errMsg(e));
    }
  },

  deleteMod: async (modId) => {
    const { selectedGameId, selectedModId, pushToast } = get();
    if (!selectedGameId) return;
    try {
      await api.deleteMod(modId);
      const mods = await api.listMods(selectedGameId);
      set({ mods, selectedModId: selectedModId === modId ? null : selectedModId });
      pushToast("info", "已删除 Mod");
    } catch (e) {
      pushToast("error", errMsg(e));
    }
  },

  setModCoverFile: async (modId, filePath) => {
    const { pushToast, settings } = get();
    const isEn = isEnglishSetting(settings.language);
    try {
      const updated = await api.setModCoverFromFile(modId, filePath);
      set((s) => ({
        mods: s.mods.map((m) => (m.id === updated.id ? updated : m)),
      }));
      pushToast("success", isEn ? "Updated mod cover" : "已更新 Mod 封面");
    } catch (e) {
      pushToast("error", errMsg(e));
    }
  },

  setModCoverBase64: async (modId, base64Data, ext) => {
    const { pushToast, settings } = get();
    const isEn = isEnglishSetting(settings.language);
    try {
      const updated = await api.setModCoverFromBase64(modId, base64Data, ext);
      set((s) => ({
        mods: s.mods.map((m) => (m.id === updated.id ? updated : m)),
      }));
      pushToast("success", isEn ? "Pasted cover from clipboard" : "已从剪贴板粘贴为封面");
    } catch (e) {
      pushToast("error", errMsg(e));
    }
  },

  saveCurrentPreset: async (name) => {
    const { selectedGameId, pushToast, settings } = get();
    const isEn = isEnglishSetting(settings.language);
    if (!selectedGameId) return;
    try {
      await api.savePreset(selectedGameId, name);
      const presets = await api.listPresets(selectedGameId);
      set({ presets });
      pushToast("success", isEn ? `Saved preset "${name}"` : `已保存预设「${name}」`);
    } catch (e) {
      pushToast("error", errMsg(e));
    }
  },

  applyPreset: async (presetId) => {
    const { pushToast, settings } = get();
    const isEn = isEnglishSetting(settings.language);
    try {
      const mods = await api.applyPreset(presetId);
      set({ mods });
      pushToast("success", isEn ? "Applied mod preset" : "已应用 Mod 方案预设");
    } catch (e) {
      pushToast("error", errMsg(e));
    }
  },

  deletePreset: async (presetId) => {
    const { selectedGameId, pushToast } = get();
    if (!selectedGameId) return;
    try {
      await api.deletePreset(presetId);
      const presets = await api.listPresets(selectedGameId);
      set({ presets });
    } catch (e) {
      pushToast("error", errMsg(e));
    }
  },

  saveSettings: async (settings) => {
    const { pushToast } = get();
    try {
      const saved = await api.updateSettings(settings);
      set({ settings: saved });
      pushToast(
        "success",
        isEnglishSetting(saved.language) ? "Settings saved" : "全局设置已保存"
      );
    } catch (e) {
      pushToast("error", errMsg(e));
    }
  },

  setDownloadPanelOpen: (open) => set({ downloadPanelOpen: open }),
  toggleDownloadPanel: () => set((s) => ({ downloadPanelOpen: !s.downloadPanelOpen })),

  updateDownloadTask: (payload) => {
    set((s) => {
      if (payload.stage === "cancelled") {
        const next = { ...s.downloadTasks };
        delete next[payload.task_id];
        return { downloadTasks: next };
      }
      return {
        downloadTasks: {
          ...s.downloadTasks,
          [payload.task_id]: payload,
        },
      };
    });
  },

  removeDownloadTask: (taskId) => {
    set((s) => {
      const next = { ...s.downloadTasks };
      delete next[taskId];
      return { downloadTasks: next };
    });
  },

  clearFinishedDownloads: () => {
    set((s) => {
      const next: Record<string, DownloadProgressPayload> = {};
      for (const [k, v] of Object.entries(s.downloadTasks)) {
        if (v.stage !== "done" && v.stage !== "error" && v.stage !== "cancelled") {
          next[k] = v;
        }
      }
      return { downloadTasks: next };
    });
  },

  pauseDownload: async (taskId) => {
    set((s) => {
      const cur = s.downloadTasks[taskId];
      if (!cur) return s;
      return {
        downloadTasks: {
          ...s.downloadTasks,
          [taskId]: { ...cur, stage: "paused", speed_bytes_per_sec: 0 },
        },
      };
    });
    try {
      await api.gbPauseDownload(taskId);
    } catch (e) {
      get().pushToast("error", errMsg(e));
    }
  },

  resumeDownload: async (taskId) => {
    set((s) => {
      const cur = s.downloadTasks[taskId];
      if (!cur) return s;
      return {
        downloadTasks: {
          ...s.downloadTasks,
          [taskId]: { ...cur, stage: "downloading" },
        },
      };
    });
    try {
      await api.gbResumeDownload(taskId);
    } catch (e) {
      get().pushToast("error", errMsg(e));
    }
  },

  cancelDownload: async (taskId) => {
    try {
      await api.gbCancelDownload(taskId);
    } catch (e) {
      get().pushToast("error", errMsg(e));
    } finally {
      set((s) => {
        const next = { ...s.downloadTasks };
        delete next[taskId];
        return { downloadTasks: next };
      });
    }
  },

  installGbMod: async (gameId, gbModId, fileId, modName, section = "Mod") => {
    const taskId = `dl_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    const { pushToast, settings } = get();
    const isEn = isEnglishSetting(settings.language);
    set((s) => ({
      downloadTasks: {
        ...s.downloadTasks,
        [taskId]: {
          task_id: taskId,
          game_id: gameId,
          gb_mod_id: gbModId,
          mod_name: modName,
          stage: "fetching",
          downloaded_bytes: 0,
          total_bytes: 0,
          percent: 0,
          speed_bytes_per_sec: 0,
          message: isEn ? "Fetching details..." : "正在解析详情...",
        },
      },
    }));
    pushToast("info", isEn ? `Starting download: ${modName}` : `开始下载「${modName}」...`);
    try {
      const installed = await api.gbInstallMod(gameId, gbModId, fileId, taskId, section);
      if (get().selectedGameId === gameId) {
        const [mods, categories] = await Promise.all([
          api.listMods(gameId),
          api.listCategories(gameId),
        ]);
        set({ mods, categories });
      }
      pushToast(
        "success",
        isEn ? `Installed "${installed.name}"` : `「${installed.name}」已下载并自动归类入库`
      );
    } catch (e) {
      const msg = errMsg(e);
      if (msg.includes("DOWNLOAD_CANCELLED")) {
        set((s) => {
          const next = { ...s.downloadTasks };
          delete next[taskId];
          return { downloadTasks: next };
        });
        pushToast("info", isEn ? `Cancelled download: ${modName}` : `已取消下载「${modName}」`);
      } else {
        pushToast("error", isEn ? `Download failed: ${msg}` : `下载失败: ${msg}`);
      }
    }
  },

  refreshRunningGames: async () => {
    try {
      const runningGames = await api.checkRunningGames();
      set({ runningGames });
    } catch {
      // ignore transient process scan error
    }
  },

  matchOldModFromGb: async (modId, gbModId) => {
    const { selectedGameId, pushToast, settings } = get();
    const isEn = isEnglishSetting(settings.language);
    try {
      const updated = await api.gbMatchModMetadata(modId, gbModId);
      if (selectedGameId) {
        const [mods, categories] = await Promise.all([
          api.listMods(selectedGameId),
          api.listCategories(selectedGameId),
        ]);
        set({ mods, categories });
      } else {
        set((s) => ({
          mods: s.mods.map((m) => (m.id === updated.id ? updated : m)),
        }));
      }
      pushToast(
        "success",
        isEn
          ? `Matched cover & category for "${updated.name}"`
          : `已从 GameBanana 匹配「${updated.name}」的封面与角色分类`
      );
    } catch (e) {
      pushToast("error", isEn ? `Match failed: ${errMsg(e)}` : `匹配失败: ${errMsg(e)}`);
    }
  },
}));
