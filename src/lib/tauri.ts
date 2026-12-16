import { convertFileSrc, invoke } from "@tauri-apps/api/core";
import { open } from "@tauri-apps/plugin-dialog";
import { openUrl } from "@tauri-apps/plugin-opener";
import type {
  AppSettings,
  Category,
  Game,
  GamePayload,
  GbModDetail,
  GbModListResponse,
  GbSavedMod,
  ImportResult,
  LogEntry,
  ModItem,
  ModUpdatePayload,
  Preset,
  TranslationResult,
} from "../types";

export async function openExternalUrl(url: string): Promise<void> {
  await openUrl(url);
}

function cleanAssetPath(path: string): string {
  const trimmed = path.trim();
  if (trimmed.startsWith("\\\\?\\UNC\\")) {
    return `\\\\${trimmed.slice(8)}`;
  }
  if (trimmed.startsWith("\\\\?\\")) {
    return trimmed.slice(4);
  }
  return trimmed;
}

export function toAssetUrl(path: string | null | undefined): string | null {
  if (!path) return null;
  const cleaned = cleanAssetPath(path);
  if (
    cleaned.startsWith("/") ||
    cleaned.startsWith("http://") ||
    cleaned.startsWith("https://") ||
    cleaned.startsWith("data:")
  ) {
    return cleaned;
  }
  return convertFileSrc(cleaned);
}

export function isVideoAsset(path: string | null | undefined): boolean {
  if (!path) return false;
  const clean = path.split("?")[0].split("#")[0].toLowerCase();
  return (
    clean.endsWith(".mp4") ||
    clean.endsWith(".webm") ||
    clean.endsWith(".mov") ||
    clean.endsWith(".m4v")
  );
}

export async function pickFolder(title: string): Promise<string | null> {
  const res = await open({ directory: true, multiple: false, title });
  return typeof res === "string" ? res : null;
}

export async function pickExecutable(title: string): Promise<string | null> {
  const res = await open({
    directory: false,
    multiple: false,
    title,
    filters: [{ name: "可执行文件", extensions: ["exe", "bat", "cmd", "lnk"] }],
  });
  return typeof res === "string" ? res : null;
}

export async function pickImageFile(title: string): Promise<string | null> {
  const res = await open({
    directory: false,
    multiple: false,
    title,
    filters: [{ name: "图片", extensions: ["png", "jpg", "jpeg", "webp", "gif", "svg"] }],
  });
  return typeof res === "string" ? res : null;
}

export async function pickHeroMediaFile(title: string): Promise<string | null> {
  const res = await open({
    directory: false,
    multiple: false,
    title,
    filters: [
      {
        name: "壁纸图片或动态视频",
        extensions: ["png", "jpg", "jpeg", "webp", "gif", "svg", "mp4", "webm", "mov"],
      },
    ],
  });
  return typeof res === "string" ? res : null;
}

export async function pickModArchives(): Promise<string[]> {
  const res = await open({
    directory: false,
    multiple: true,
    title: "选择 Mod 压缩包或 .pak 文件",
    filters: [
      { name: "Mod 文件 / 压缩包", extensions: ["zip", "7z", "rar", "pak", "ucas", "utoc"] },
    ],
  });
  if (!res) return [];
  return Array.isArray(res) ? res : [res];
}

export async function pickModFolders(): Promise<string[]> {
  const res = await open({
    directory: true,
    multiple: true,
    title: "选择 Mod 文件夹",
  });
  if (!res) return [];
  return Array.isArray(res) ? res : [res];
}

export const api = {
  getSettings: () => invoke<AppSettings>("get_settings"),
  updateSettings: (settings: AppSettings) => invoke<AppSettings>("update_settings", { settings }),
  getLogs: (limit: number = 300) => invoke<LogEntry[]>("get_logs", { limit }),
  getLogDir: () => invoke<string>("get_log_dir"),
  clearLogs: () => invoke<void>("clear_logs"),
  appendFrontendLog: (level: "INFO" | "WARN" | "ERROR", scope: string, message: string) =>
    invoke<void>("append_frontend_log", { level, scope, message }),

  listGames: () => invoke<Game[]>("list_games"),
  createGame: (payload: GamePayload) => invoke<Game>("create_game", { payload }),
  updateGame: (gameId: string, payload: GamePayload) =>
    invoke<Game>("update_game", { gameId, payload }),
  deleteGame: (gameId: string) => invoke<void>("delete_game", { gameId }),
  launchGame: (gameId: string) => invoke<void>("launch_game", { gameId }),
  checkRunningGames: () => invoke<Record<string, boolean>>("check_running_games"),
  translateTextToZh: (text: string) => invoke<TranslationResult>("translate_text_to_zh", { text }),
  getTranslationCache: (text: string) =>
    invoke<TranslationResult | null>("get_translation_cache", { text }),
  saveTranslationCache: (text: string, translated: string, provider: string) =>
    invoke<void>("save_translation_cache", { text, translated, provider }),
  clearTranslationCache: () => invoke<number>("clear_translation_cache"),
  openFolder: (path: string) => invoke<void>("open_folder_in_explorer", { path }),

  listCategories: (gameId: string) => invoke<Category[]>("list_categories", { gameId }),
  createCategory: (gameId: string, name: string, exclusive: boolean) =>
    invoke<Category>("create_category", { gameId, name, exclusive }),
  updateCategory: (categoryId: string, name?: string, exclusive?: boolean) =>
    invoke<Category>("update_category", { categoryId, name, exclusive }),
  deleteCategory: (categoryId: string) => invoke<void>("delete_category", { categoryId }),
  syncGamebananaCategories: (gameId: string) =>
    invoke<Category[]>("sync_gamebanana_categories", { gameId }),

  listMods: (gameId: string) => invoke<ModItem[]>("list_mods", { gameId }),
  scanUnmanagedMods: (gameId: string) => invoke<string[]>("scan_unmanaged_mods", { gameId }),
  importLocalMods: (gameId: string, categoryId: string | null, paths: string[]) =>
    invoke<ImportResult>("import_local_mods", { gameId, categoryId, paths }),
  importExistingModsDir: (gameId: string) =>
    invoke<ImportResult>("import_existing_mods_dir", { gameId }),
  toggleMod: (modId: string, enabled: boolean) =>
    invoke<ModItem[]>("toggle_mod", { modId, enabled }),
  disableAllMods: (gameId: string) => invoke<ModItem[]>("disable_all_mods", { gameId }),
  updateMod: (modId: string, payload: ModUpdatePayload) =>
    invoke<ModItem[]>("update_mod", { modId, payload }),
  deleteMod: (modId: string) => invoke<void>("delete_mod", { modId }),
  setModCoverFromFile: (modId: string, filePath: string) =>
    invoke<ModItem>("set_mod_cover_from_file", { modId, filePath }),
  setModCoverFromBase64: (modId: string, base64Data: string, ext: string) =>
    invoke<ModItem>("set_mod_cover_from_base64", { modId, base64Data, ext }),
  getModLibraryPath: (modId: string) => invoke<string>("get_mod_library_path", { modId }),

  listPresets: (gameId: string) => invoke<Preset[]>("list_presets", { gameId }),
  savePreset: (gameId: string, name: string) =>
    invoke<Preset>("save_preset", { gameId, name }),
  applyPreset: (presetId: string) => invoke<ModItem[]>("apply_preset", { presetId }),
  deletePreset: (presetId: string) => invoke<void>("delete_preset", { presetId }),

  gbBrowseMods: (
    gameId: string,
    gbCategoryId: number | null,
    search: string | null,
    sort: string,
    page: number,
    section: string = "Mod"
  ) =>
    invoke<GbModListResponse>("gb_browse_mods", {
      gameId,
      section,
      gbCategoryId,
      search,
      sort,
      page,
    }),
  gbGetModDetail: (gbModId: number, section: string = "Mod") =>
    invoke<GbModDetail>("gb_get_mod_detail", { gbModId, section }),
  gbListFavorites: (gameId: string) => invoke<GbSavedMod[]>("gb_list_favorites", { gameId }),
  gbToggleFavorite: (item: GbSavedMod) => invoke<boolean>("gb_toggle_favorite", { item }),
  gbListHistory: (gameId: string) => invoke<GbSavedMod[]>("gb_list_history", { gameId }),
  gbRecordHistory: (item: GbSavedMod) => invoke<void>("gb_record_history", { item }),
  gbRemoveHistoryItem: (gameId: string, gbModId: number, section: string) =>
    invoke<void>("gb_remove_history_item", { gameId, gbModId, section }),
  gbClearHistory: (gameId: string) => invoke<void>("gb_clear_history", { gameId }),
  gbInstallMod: (
    gameId: string,
    gbModId: number,
    fileId: number | null,
    taskId: string,
    section: string = "Mod"
  ) => invoke<ModItem>("gb_install_mod", { gameId, gbModId, section, fileId, taskId }),
  gbPauseDownload: (taskId: string) => invoke<void>("gb_pause_download", { taskId }),
  gbResumeDownload: (taskId: string) => invoke<void>("gb_resume_download", { taskId }),
  gbCancelDownload: (taskId: string) => invoke<void>("gb_cancel_download", { taskId }),
  gbMatchModMetadata: (modId: string, gbModId: number) =>
    invoke<ModItem>("gb_match_mod_metadata", { modId, gbModId }),
};
