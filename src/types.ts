export type DeployerType = "xxmi" | "ue_pak";
export type DeployMode = "junction" | "flat_link";

export type TranslationEngine = "auto" | "local_model" | "openai_compat";
export type AppLanguage = "system" | "zh-CN" | "en";

export interface AppSettings {
  library_root: string;
  proxy_url: string;
  translation_engine: TranslationEngine | string;
  translation_api_base: string;
  translation_api_key: string;
  translation_api_model: string;
  local_model_mirror: string;
  language: AppLanguage | string;
}

export interface LogEntry {
  timestamp: string;
  level: string;
  scope: string;
  message: string;
}

export interface TranslationResult {
  text: string;
  provider: string;
  from_cache: boolean;
}

export interface Game {
  id: string;
  name: string;
  slug: string;
  deployer_type: DeployerType | string;
  deploy_mode: DeployMode | string;
  mods_target_dir: string;
  launcher_exe_path: string;
  gamebanana_game_id: number | null;
  accent_color: string;
  cover_image: string | null;
  icon_image: string | null;
  title_logo_image: string | null;
  logo_position: string;
  brand_logo_image: string | null;
  button_style: "zzz_prism" | "silver_gold" | "solid" | string;
  game_process_name: string;
  subtitle: string;
  sort_order: number;
  created_at: string;
}

export interface GamePayload {
  name: string;
  slug?: string | null;
  deployer_type: string;
  deploy_mode: string;
  mods_target_dir: string;
  launcher_exe_path: string;
  gamebanana_game_id: number | null;
  accent_color: string;
  cover_image: string | null;
  icon_image: string | null;
  title_logo_image?: string | null;
  logo_position?: string | null;
  brand_logo_image?: string | null;
  button_style?: string | null;
  game_process_name?: string | null;
  subtitle: string;
}

export interface Category {
  id: string;
  game_id: string;
  name: string;
  exclusive: boolean;
  gb_category_id: number | null;
  icon_url: string | null;
  group_name: string;
  sort_order: number;
}

export type GbSection = "Mod" | "Tool" | "Sound";
export type NsfwFilter = "all" | "sfw" | "nsfw";

export interface ModItem {
  id: string;
  game_id: string;
  category_id: string | null;
  name: string;
  author: string;
  version: string;
  notes: string;
  enabled: boolean;
  storage_rel_path: string;
  deployed_name: string | null;
  cover_image: string | null;
  preview_images: string[];
  source_platform: string;
  source_url: string | null;
  source_mod_id: number | null;
  remote_updated_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface ModUpdatePayload {
  name?: string;
  author?: string;
  version?: string;
  notes?: string;
  category_id?: string | null;
  clear_category?: boolean;
}

export interface Preset {
  id: string;
  game_id: string;
  name: string;
  mod_ids: string[];
  created_at: string;
}

export interface ImportResult {
  imported: ModItem[];
  errors: string[];
}

export interface ToastItem {
  id: string;
  type: "success" | "error" | "info";
  message: string;
}

export interface GbModSummary {
  id: number;
  name: string;
  author: string;
  likes: number;
  views: number;
  date_added: number;
  date_modified: number;
  profile_url: string;
  thumbnail_url: string | null;
  cover_url: string | null;
  category_name: string | null;
  has_nsfw: boolean;
}

export interface GbModListResponse {
  records: GbModSummary[];
  total_count: number;
  is_complete: boolean;
  page: number;
  per_page: number;
  total_pages: number;
}

export interface GbFileOption {
  id: number;
  filename: string;
  filesize: number;
  download_url: string;
  version: string;
  description: string;
  download_count: number;
  date_added: number;
}

export interface GbModDetail {
  id: number;
  name: string;
  author: string;
  version: string;
  description_text: string;
  profile_url: string;
  date_added: number;
  date_modified: number;
  has_nsfw: boolean;
  category_id: number | null;
  category_name: string | null;
  category_icon_url: string | null;
  category_is_character: boolean;
  images: string[];
  files: GbFileOption[];
}

export interface GbSavedMod {
  game_id: string;
  gb_mod_id: number;
  section: GbSection | string;
  name: string;
  author: string;
  likes: number;
  views: number;
  date_added: number;
  date_modified: number;
  profile_url: string;
  thumbnail_url: string | null;
  cover_url: string | null;
  category_name: string | null;
  has_nsfw: boolean;
  timestamp: string;
}

export interface DownloadProgressPayload {
  task_id: string;
  game_id: string;
  gb_mod_id: number;
  mod_name: string;
  stage:
    | "fetching"
    | "downloading"
    | "paused"
    | "extracting"
    | "fetching_media"
    | "done"
    | "error"
    | "cancelled"
    | string;
  downloaded_bytes: number;
  total_bytes: number;
  percent: number;
  speed_bytes_per_sec?: number;
  message: string;
}
