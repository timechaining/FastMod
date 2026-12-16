use serde::{Deserialize, Serialize};

fn default_translation_engine() -> String {
    "auto".to_string()
}

fn default_translation_api_base() -> String {
    "http://127.0.0.1:11434/v1".to_string()
}

fn default_translation_api_model() -> String {
    "qwen2.5:1.5b".to_string()
}

fn default_local_model_mirror() -> String {
    "https://hf-mirror.com".to_string()
}

fn default_language() -> String {
    "system".to_string()
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct AppSettings {
    pub library_root: String,
    pub proxy_url: String,
    #[serde(default = "default_translation_engine")]
    pub translation_engine: String,
    #[serde(default = "default_translation_api_base")]
    pub translation_api_base: String,
    #[serde(default)]
    pub translation_api_key: String,
    #[serde(default = "default_translation_api_model")]
    pub translation_api_model: String,
    #[serde(default = "default_local_model_mirror")]
    pub local_model_mirror: String,
    #[serde(default = "default_language")]
    pub language: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct TranslationResult {
    pub text: String,
    pub provider: String,
    pub from_cache: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Game {
    pub id: String,
    pub name: String,
    pub slug: String,
    pub deployer_type: String,
    pub deploy_mode: String,
    pub mods_target_dir: String,
    pub launcher_exe_path: String,
    pub gamebanana_game_id: Option<i64>,
    pub accent_color: String,
    pub cover_image: Option<String>,
    pub icon_image: Option<String>,
    pub title_logo_image: Option<String>,
    pub logo_position: String,
    pub brand_logo_image: Option<String>,
    pub button_style: String,
    pub game_process_name: String,
    pub subtitle: String,
    pub sort_order: i64,
    pub created_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct GamePayload {
    pub name: String,
    pub slug: Option<String>,
    pub deployer_type: String,
    pub deploy_mode: String,
    pub mods_target_dir: String,
    pub launcher_exe_path: String,
    pub gamebanana_game_id: Option<i64>,
    pub accent_color: String,
    pub cover_image: Option<String>,
    pub icon_image: Option<String>,
    pub title_logo_image: Option<String>,
    pub logo_position: Option<String>,
    pub brand_logo_image: Option<String>,
    pub button_style: Option<String>,
    pub game_process_name: Option<String>,
    pub subtitle: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Category {
    pub id: String,
    pub game_id: String,
    pub name: String,
    pub exclusive: bool,
    pub gb_category_id: Option<i64>,
    pub icon_url: Option<String>,
    pub group_name: String,
    pub sort_order: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ModItem {
    pub id: String,
    pub game_id: String,
    pub category_id: Option<String>,
    pub name: String,
    pub author: String,
    pub version: String,
    pub notes: String,
    pub enabled: bool,
    pub storage_rel_path: String,
    pub deployed_name: Option<String>,
    pub cover_image: Option<String>,
    pub preview_images: Vec<String>,
    pub source_platform: String,
    pub source_url: Option<String>,
    pub source_mod_id: Option<i64>,
    pub remote_updated_at: Option<String>,
    pub created_at: String,
    pub updated_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ModUpdatePayload {
    pub name: Option<String>,
    pub author: Option<String>,
    pub version: Option<String>,
    pub notes: Option<String>,
    pub category_id: Option<String>,
    pub clear_category: Option<bool>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Preset {
    pub id: String,
    pub game_id: String,
    pub name: String,
    pub mod_ids: Vec<String>,
    pub created_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ImportResult {
    pub imported: Vec<ModItem>,
    pub errors: Vec<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct GbSavedMod {
    pub game_id: String,
    pub gb_mod_id: i64,
    pub section: String,
    pub name: String,
    pub author: String,
    pub likes: i64,
    pub views: i64,
    pub date_added: i64,
    pub date_modified: i64,
    pub profile_url: String,
    pub thumbnail_url: Option<String>,
    pub cover_url: Option<String>,
    pub category_name: Option<String>,
    pub has_nsfw: bool,
    #[serde(default)]
    pub timestamp: String,
}
