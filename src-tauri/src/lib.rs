pub mod archive;
pub mod commands;
pub mod db;
pub mod deployer;
pub mod error;
pub mod gamebanana;
pub mod logger;
pub mod models;

use commands::AppState;
use std::collections::HashMap;
use std::sync::Mutex;
use tauri::Manager;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_opener::init())
        .setup(|app| {
            let app_data_dir = app
                .path()
                .app_data_dir()
                .expect("failed to resolve app data directory");
            std::fs::create_dir_all(&app_data_dir)?;
            let _ = logger::init(&app_data_dir.join("logs"));

            let db_path = app_data_dir.join("fastmod.db");
            let default_library = app_data_dir.join("Library");
            std::fs::create_dir_all(&default_library)?;

            let conn = db::init_db(&db_path, &default_library.to_string_lossy())
                .expect("failed to initialize database");

            app.manage(AppState {
                db: Mutex::new(conn),
                downloads: Mutex::new(HashMap::new()),
            });
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            commands::get_settings,
            commands::update_settings,
            commands::get_logs,
            commands::get_log_dir,
            commands::clear_logs,
            commands::append_frontend_log,
            commands::list_games,
            commands::create_game,
            commands::update_game,
            commands::delete_game,
            commands::launch_game,
            commands::check_running_games,
            commands::translate_text_to_zh,
            commands::get_translation_cache,
            commands::save_translation_cache,
            commands::clear_translation_cache,
            commands::open_folder_in_explorer,
            commands::list_categories,
            commands::create_category,
            commands::update_category,
            commands::delete_category,
            commands::sync_gamebanana_categories,
            commands::gb_browse_mods,
            commands::gb_get_mod_detail,
            commands::gb_list_favorites,
            commands::gb_toggle_favorite,
            commands::gb_list_history,
            commands::gb_record_history,
            commands::gb_remove_history_item,
            commands::gb_clear_history,
            commands::gb_install_mod,
            commands::gb_pause_download,
            commands::gb_resume_download,
            commands::gb_cancel_download,
            commands::gb_match_mod_metadata,
            commands::list_mods,
            commands::import_local_mods,
            commands::scan_unmanaged_mods,
            commands::import_existing_mods_dir,
            commands::toggle_mod,
            commands::disable_all_mods,
            commands::update_mod,
            commands::delete_mod,
            commands::set_mod_cover_from_file,
            commands::set_mod_cover_from_base64,
            commands::get_mod_library_path,
            commands::list_presets,
            commands::save_preset,
            commands::apply_preset,
            commands::delete_preset,
        ])
        .run(tauri::generate_context!())
        .expect("error while running FastMOD");
}
