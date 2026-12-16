use crate::archive;
use crate::db;
use crate::deployer;
use crate::error::{AppError, AppResult};
use crate::models::{
    AppSettings, Category, Game, GamePayload, ImportResult, ModItem, ModUpdatePayload, Preset,
    TranslationResult,
};
use base64::Engine;
use rusqlite::Connection;
use std::collections::{BTreeMap, HashMap, HashSet};
use std::path::{Path, PathBuf};
use std::process::Command;
use std::sync::atomic::Ordering;
use std::sync::{Arc, Mutex};
use sysinfo::{ProcessRefreshKind, ProcessesToUpdate, System};
use tauri::{Emitter, State};
use uuid::Uuid;

pub struct AppState {
    pub db: Mutex<Connection>,
    pub downloads: Mutex<HashMap<String, Arc<crate::gamebanana::DownloadControl>>>,
}

struct DownloadRegistryGuard<'a> {
    downloads: &'a Mutex<HashMap<String, Arc<crate::gamebanana::DownloadControl>>>,
    task_id: String,
}

impl Drop for DownloadRegistryGuard<'_> {
    fn drop(&mut self) {
        if let Ok(mut map) = self.downloads.lock() {
            map.remove(&self.task_id);
        }
    }
}

fn mod_dirs(library_root: &str, game_id: &str, mod_id: &str) -> (PathBuf, PathBuf, PathBuf, String) {
    let rel = format!("{game_id}/{mod_id}");
    let root = Path::new(library_root).join(game_id).join(mod_id);
    let files_dir = root.join("files");
    let media_dir = root.join("media");
    (root, files_dir, media_dir, rel)
}

pub fn toggle_mod_internal(conn: &Connection, mod_id: &str, enable: bool) -> AppResult<Vec<ModItem>> {
    let target_mod = db::get_mod(conn, mod_id)?;
    let game = db::get_game(conn, &target_mod.game_id)?;
    let settings = db::get_settings(conn)?;

    if enable {
        // Mutual exclusion within same category if category.exclusive is true
        if let Some(ref cat_id) = target_mod.category_id {
            if let Ok(cat) = db::get_category(conn, cat_id) {
                if cat.exclusive {
                    let game_mods = db::list_mods(conn, &game.id)?;
                    for sibling in game_mods {
                        if sibling.id != target_mod.id
                            && sibling.enabled
                            && sibling.category_id.as_deref() == Some(cat_id.as_str())
                        {
                            deployer::undeploy_mod_files(&game, sibling.deployed_name.as_deref())?;
                            db::set_mod_deploy_state(conn, &sibling.id, false, None)?;
                        }
                    }
                }
            }
        }

        let files_dir = Path::new(&settings.library_root)
            .join(&target_mod.storage_rel_path)
            .join("files");
        let deployed_name =
            deployer::deploy_mod_files(&game, &target_mod.id, &target_mod.name, &files_dir)?;
        db::set_mod_deploy_state(conn, &target_mod.id, true, Some(&deployed_name))?;
        crate::logger::info("mod", format!("Enabled mod '{}' ({})", target_mod.name, game.name));
    } else {
        deployer::undeploy_mod_files(&game, target_mod.deployed_name.as_deref())?;
        db::set_mod_deploy_state(conn, &target_mod.id, false, None)?;
        crate::logger::info("mod", format!("Disabled mod '{}' ({})", target_mod.name, game.name));
    }

    db::list_mods(conn, &game.id)
}

#[tauri::command]
pub fn get_settings(state: State<'_, AppState>) -> AppResult<AppSettings> {
    let conn = state.db.lock().map_err(|_| AppError::Operation("数据库锁异常".into()))?;
    db::get_settings(&conn)
}

#[tauri::command]
pub fn update_settings(state: State<'_, AppState>, mut settings: AppSettings) -> AppResult<AppSettings> {
    settings.library_root = settings
        .library_root
        .trim()
        .trim_matches('"')
        .to_string();
    if settings.library_root.is_empty() {
        return Err(AppError::InvalidConfig("Mod 仓库根目录不能为空".into()));
    }
    std::fs::create_dir_all(&settings.library_root)?;
    let conn = state.db.lock().map_err(|_| AppError::Operation("数据库锁异常".into()))?;
    crate::logger::info("settings", format!("Updated settings (lang={}, engine={})", settings.language, settings.translation_engine));
    db::update_settings(&conn, &settings)
}

#[tauri::command]
pub fn get_logs(limit: Option<usize>) -> AppResult<Vec<crate::logger::LogEntry>> {
    Ok(crate::logger::read_entries(limit.unwrap_or(300)))
}

#[tauri::command]
pub fn get_log_dir() -> AppResult<String> {
    let dir = crate::logger::log_dir()
        .ok_or_else(|| AppError::Operation("日志目录尚未初始化".into()))?;
    #[cfg(target_os = "windows")]
    {
        return Ok(normalize_windows_explorer_path(&dir));
    }
    #[cfg(not(target_os = "windows"))]
    Ok(dir.to_string_lossy().to_string())
}

#[tauri::command]
pub fn clear_logs() -> AppResult<()> {
    crate::logger::clear()
}

#[tauri::command]
pub fn append_frontend_log(level: String, scope: String, message: String) -> AppResult<()> {
    let lvl = match level.to_ascii_uppercase().as_str() {
        "WARN" => "WARN",
        "ERROR" => "ERROR",
        _ => "INFO",
    };
    crate::logger::write_log(lvl, &scope, &message);
    Ok(())
}

#[tauri::command]
pub fn list_games(state: State<'_, AppState>) -> AppResult<Vec<Game>> {
    let conn = state.db.lock().map_err(|_| AppError::Operation("数据库锁异常".into()))?;
    db::list_games(&conn)
}

#[tauri::command]
pub fn create_game(state: State<'_, AppState>, payload: GamePayload) -> AppResult<Game> {
    if payload.name.trim().is_empty() {
        return Err(AppError::InvalidConfig("游戏名称不能为空".into()));
    }
    let conn = state.db.lock().map_err(|_| AppError::Operation("数据库锁异常".into()))?;
    db::create_game(&conn, &payload)
}

#[tauri::command]
pub fn update_game(
    state: State<'_, AppState>,
    game_id: String,
    payload: GamePayload,
) -> AppResult<Game> {
    if payload.name.trim().is_empty() {
        return Err(AppError::InvalidConfig("游戏名称不能为空".into()));
    }
    let conn = state.db.lock().map_err(|_| AppError::Operation("数据库锁异常".into()))?;
    db::update_game(&conn, &game_id, &payload)
}

#[tauri::command]
pub fn delete_game(state: State<'_, AppState>, game_id: String) -> AppResult<()> {
    let conn = state.db.lock().map_err(|_| AppError::Operation("数据库锁异常".into()))?;
    let game = db::get_game(&conn, &game_id)?;
    let mods = db::list_mods(&conn, &game_id)?;
    for m in mods {
        if m.enabled {
            let _ = deployer::undeploy_mod_files(&game, m.deployed_name.as_deref());
        }
    }
    db::delete_game(&conn, &game_id)?;
    let settings = db::get_settings(&conn)?;
    let game_lib = Path::new(&settings.library_root).join(&game_id);
    if game_lib.exists() {
        let _ = crate::archive::remove_dir_all_force(&game_lib);
    }
    crate::logger::info("game", format!("Deleted game {game_id}"));
    Ok(())
}

#[tauri::command]
pub fn launch_game(state: State<'_, AppState>, game_id: String) -> AppResult<()> {
    let game = {
        let conn = state.db.lock().map_err(|_| AppError::Operation("数据库锁异常".into()))?;
        db::get_game(&conn, &game_id)?
    };
    let exe = game.launcher_exe_path.trim().trim_matches('"');
    if exe.is_empty() {
        return Err(AppError::InvalidConfig(format!(
            "请先在「{}」设置中配置启动器或游戏可执行文件 (.exe)",
            game.name
        )));
    }
    let exe_path = Path::new(exe);
    if !exe_path.exists() {
        return Err(AppError::NotFound(format!("启动文件不存在: {exe}")));
    }

    #[cfg(target_os = "windows")]
    {
        use std::os::windows::process::CommandExt;
        const CREATE_NO_WINDOW: u32 = 0x08000000;

        let ext = exe_path
            .extension()
            .and_then(|e| e.to_str())
            .unwrap_or("")
            .to_ascii_lowercase();
        let needs_shell = matches!(ext.as_str(), "lnk" | "bat" | "cmd");
        let spawn_via_shell = |target: &Path| -> AppResult<()> {
            let norm = normalize_windows_explorer_path(target);
            let mut shell = Command::new("cmd");
            shell.creation_flags(CREATE_NO_WINDOW);
            if let Some(parent) = target.parent() {
                shell.args(["/C", "start", "", "/D", &normalize_windows_explorer_path(parent), &norm]);
            } else {
                shell.args(["/C", "start", "", &norm]);
            }
            shell
                .spawn()
                .map_err(|e| AppError::Operation(format!("启动失败: {e}")))?;
            Ok(())
        };

        if needs_shell {
            spawn_via_shell(exe_path)?;
            crate::logger::info("launch", format!("Launched {} via Windows shell ({ext})", game.name));
            return Ok(());
        }

        let mut cmd = Command::new(exe_path);
        if let Some(parent) = exe_path.parent() {
            cmd.current_dir(parent);
        }
        match cmd.spawn() {
            Ok(_) => {
                crate::logger::info("launch", format!("Launched {} directly", game.name));
                return Ok(());
            }
            Err(e) => {
                let code = e.raw_os_error();
                if matches!(code, Some(740) | Some(193)) {
                    crate::logger::warn(
                        "launch",
                        format!("Direct spawn hit OS error {code:?} for {}; retrying via Windows shell", game.name),
                    );
                    spawn_via_shell(exe_path)?;
                    return Ok(());
                }
                crate::logger::error("launch", format!("Failed launching {}: {e}", game.name));
                return Err(AppError::Operation(format!("启动失败: {e}")));
            }
        }
    }

    #[cfg(not(target_os = "windows"))]
    {
        let mut cmd = Command::new(exe_path);
        if let Some(parent) = exe_path.parent() {
            cmd.current_dir(parent);
        }
        cmd.spawn()
            .map_err(|e| AppError::Operation(format!("启动失败: {e}")))?;
        Ok(())
    }
}

fn normalize_explorer_path_str(raw: &str) -> String {
    let stripped = if let Some(unc) = raw.strip_prefix(r"\\?\UNC\") {
        format!(r"\\{unc}")
    } else if let Some(local) = raw.strip_prefix(r"\\?\") {
        local.to_string()
    } else {
        raw.to_string()
    };
    stripped.replace('/', "\\")
}

fn normalize_windows_explorer_path(path: &Path) -> String {
    let resolved = std::fs::canonicalize(path).unwrap_or_else(|_| path.to_path_buf());
    normalize_explorer_path_str(&resolved.to_string_lossy())
}

#[tauri::command]
pub fn open_folder_in_explorer(path: String) -> AppResult<()> {
    let target = Path::new(path.trim());
    if !target.exists() {
        return Err(AppError::NotFound(format!("路径不存在: {path}")));
    }
    #[cfg(target_os = "windows")]
    {
        let normalized = normalize_windows_explorer_path(target);
        if target.is_file() {
            Command::new("explorer")
                .arg(format!("/select,{normalized}"))
                .spawn()?;
        } else {
            Command::new("explorer").arg(&normalized).spawn()?;
        }
    }
    Ok(())
}

#[tauri::command]
pub fn list_categories(state: State<'_, AppState>, game_id: String) -> AppResult<Vec<Category>> {
    let conn = state.db.lock().map_err(|_| AppError::Operation("数据库锁异常".into()))?;
    db::list_categories(&conn, &game_id)
}

#[tauri::command]
pub fn create_category(
    state: State<'_, AppState>,
    game_id: String,
    name: String,
    exclusive: bool,
) -> AppResult<Category> {
    if name.trim().is_empty() {
        return Err(AppError::InvalidConfig("分类名称不能为空".into()));
    }
    let conn = state.db.lock().map_err(|_| AppError::Operation("数据库锁异常".into()))?;
    db::create_category(&conn, &game_id, &name, exclusive)
}

#[tauri::command]
pub fn update_category(
    state: State<'_, AppState>,
    category_id: String,
    name: Option<String>,
    exclusive: Option<bool>,
) -> AppResult<Category> {
    let conn = state.db.lock().map_err(|_| AppError::Operation("数据库锁异常".into()))?;
    db::update_category(&conn, &category_id, name.as_deref(), exclusive)
}

#[tauri::command]
pub fn delete_category(state: State<'_, AppState>, category_id: String) -> AppResult<()> {
    let conn = state.db.lock().map_err(|_| AppError::Operation("数据库锁异常".into()))?;
    db::delete_category(&conn, &category_id)
}

async fn resolve_gb_game_id_for_game(
    state: &State<'_, AppState>,
    client: &reqwest::Client,
    game: &Game,
) -> AppResult<i64> {
    if let Some(id) = game.gamebanana_game_id {
        return Ok(id);
    }
    let query = match game.slug.as_str() {
        "zzz" => "Zenless Zone Zero",
        "silver-palace" => "Silver Palace",
        _ => game.name.as_str(),
    };
    let resolved = crate::gamebanana::resolve_game_id_by_name(client, query)
        .await?
        .ok_or_else(|| {
            AppError::NotFound(format!(
                "未在 GameBanana 匹配到游戏「{}」，请在游戏设置中手动填写 GameBanana 游戏 ID",
                game.name
            ))
        })?;
    let conn = state.db.lock().map_err(|_| AppError::Operation("数据库锁异常".into()))?;
    conn.execute(
        "UPDATE games SET gamebanana_game_id = ?1 WHERE id = ?2",
        rusqlite::params![resolved, game.id],
    )?;
    Ok(resolved)
}

#[tauri::command]
pub async fn sync_gamebanana_categories(
    state: State<'_, AppState>,
    game_id: String,
) -> AppResult<Vec<Category>> {
    let (game, proxy_url) = {
        let conn = state.db.lock().map_err(|_| AppError::Operation("数据库锁异常".into()))?;
        let game = db::get_game(&conn, &game_id)?;
        let settings = db::get_settings(&conn)?;
        (game, settings.proxy_url)
    };

    let client = crate::gamebanana::build_client(&proxy_url)?;
    let gb_game_id = resolve_gb_game_id_for_game(&state, &client, &game).await?;

    let synced = crate::gamebanana::fetch_game_categories(&client, gb_game_id).await?;
    let conn = state.db.lock().map_err(|_| AppError::Operation("数据库锁异常".into()))?;
    db::upsert_gb_categories(&conn, &game_id, &synced)?;
    db::list_categories(&conn, &game_id)
}

#[tauri::command]
pub fn check_running_games(state: State<'_, AppState>) -> AppResult<HashMap<String, bool>> {
    let games = {
        let conn = state.db.lock().map_err(|_| AppError::Operation("数据库锁异常".into()))?;
        db::list_games(&conn)?
    };

    let mut sys = System::new();
    sys.refresh_processes_specifics(
        ProcessesToUpdate::All,
        true,
        ProcessRefreshKind::nothing(),
    );

    let mut running_names: HashSet<String> = HashSet::new();
    for proc in sys.processes().values() {
        let name = proc.name().to_string_lossy().to_ascii_lowercase();
        if let Some(stem) = name.strip_suffix(".exe") {
            running_names.insert(stem.to_string());
        }
        running_names.insert(name);
    }

    let mut result = HashMap::new();
    for game in games {
        let is_running = game
            .game_process_name
            .split([',', ';'])
            .map(|s| s.trim().to_ascii_lowercase())
            .filter(|s| !s.is_empty())
            .any(|target| running_names.contains(&target));
        result.insert(game.id, is_running);
    }
    Ok(result)
}

#[tauri::command]
pub async fn translate_text_to_zh(
    state: State<'_, AppState>,
    text: String,
) -> AppResult<TranslationResult> {
    if text.trim().is_empty() {
        return Ok(TranslationResult {
            text: String::new(),
            provider: "original".into(),
            from_cache: false,
        });
    }
    if crate::gamebanana::is_mostly_chinese(&text) {
        return Ok(TranslationResult {
            text,
            provider: "original".into(),
            from_cache: false,
        });
    }

    let settings = {
        let conn = state.db.lock().map_err(|_| AppError::Operation("数据库锁异常".into()))?;
        if let Some(cached) = db::get_cached_translation(&conn, &text)? {
            return Ok(cached);
        }
        db::get_settings(&conn)?
    };

    let client = crate::gamebanana::build_translate_client(&settings.proxy_url)?;
    let (translated, provider) = if settings.translation_engine == "openai_compat" {
        let t = crate::gamebanana::translate_via_openai_compat(
            &client,
            &settings.translation_api_base,
            &settings.translation_api_key,
            &settings.translation_api_model,
            &text,
        )
        .await?;
        (t, "本地 AI / OpenAI".to_string())
    } else {
        let (t, src) = crate::gamebanana::translate_to_zh_multi(&client, &text).await?;
        (t, src.to_string())
    };

    {
        let conn = state.db.lock().map_err(|_| AppError::Operation("数据库锁异常".into()))?;
        let _ = db::save_cached_translation(&conn, &text, &translated, &provider);
    }

    Ok(TranslationResult {
        text: translated,
        provider,
        from_cache: false,
    })
}

#[tauri::command]
pub fn get_translation_cache(
    state: State<'_, AppState>,
    text: String,
) -> AppResult<Option<TranslationResult>> {
    let conn = state.db.lock().map_err(|_| AppError::Operation("数据库锁异常".into()))?;
    db::get_cached_translation(&conn, &text)
}

#[tauri::command]
pub fn save_translation_cache(
    state: State<'_, AppState>,
    text: String,
    translated: String,
    provider: String,
) -> AppResult<()> {
    let conn = state.db.lock().map_err(|_| AppError::Operation("数据库锁异常".into()))?;
    db::save_cached_translation(&conn, &text, &translated, &provider)
}

#[tauri::command]
pub fn clear_translation_cache(state: State<'_, AppState>) -> AppResult<usize> {
    let conn = state.db.lock().map_err(|_| AppError::Operation("数据库锁异常".into()))?;
    db::clear_translation_cache(&conn)
}

#[tauri::command]
pub async fn gb_browse_mods(
    state: State<'_, AppState>,
    game_id: String,
    section: Option<String>,
    gb_category_id: Option<i64>,
    search: Option<String>,
    sort: String,
    page: u32,
) -> AppResult<crate::gamebanana::GbModListResponse> {
    let (game, proxy_url) = {
        let conn = state.db.lock().map_err(|_| AppError::Operation("数据库锁异常".into()))?;
        let game = db::get_game(&conn, &game_id)?;
        let settings = db::get_settings(&conn)?;
        (game, settings.proxy_url)
    };

    let client = crate::gamebanana::build_client(&proxy_url)?;
    let gb_game_id = resolve_gb_game_id_for_game(&state, &client, &game).await?;
    crate::gamebanana::browse_mods(
        &client,
        gb_game_id,
        section.as_deref().unwrap_or("Mod"),
        gb_category_id,
        search.as_deref(),
        &sort,
        page,
    )
    .await
}

#[tauri::command]
pub async fn gb_get_mod_detail(
    state: State<'_, AppState>,
    gb_mod_id: i64,
    section: Option<String>,
) -> AppResult<crate::gamebanana::GbModDetail> {
    let proxy_url = {
        let conn = state.db.lock().map_err(|_| AppError::Operation("数据库锁异常".into()))?;
        db::get_settings(&conn)?.proxy_url
    };
    let client = crate::gamebanana::build_client(&proxy_url)?;
    crate::gamebanana::fetch_mod_detail(&client, gb_mod_id, section.as_deref().unwrap_or("Mod"))
        .await
}

#[tauri::command]
pub fn gb_list_favorites(
    state: State<'_, AppState>,
    game_id: String,
) -> AppResult<Vec<crate::models::GbSavedMod>> {
    let conn = state.db.lock().map_err(|_| AppError::Operation("数据库锁异常".into()))?;
    db::list_gb_favorites(&conn, &game_id)
}

#[tauri::command]
pub fn gb_toggle_favorite(
    state: State<'_, AppState>,
    item: crate::models::GbSavedMod,
) -> AppResult<bool> {
    let conn = state.db.lock().map_err(|_| AppError::Operation("数据库锁异常".into()))?;
    db::toggle_gb_favorite(&conn, &item)
}

#[tauri::command]
pub fn gb_list_history(
    state: State<'_, AppState>,
    game_id: String,
) -> AppResult<Vec<crate::models::GbSavedMod>> {
    let conn = state.db.lock().map_err(|_| AppError::Operation("数据库锁异常".into()))?;
    db::list_gb_history(&conn, &game_id, 100)
}

#[tauri::command]
pub fn gb_record_history(
    state: State<'_, AppState>,
    item: crate::models::GbSavedMod,
) -> AppResult<()> {
    let conn = state.db.lock().map_err(|_| AppError::Operation("数据库锁异常".into()))?;
    db::record_gb_history(&conn, &item, 100)
}

#[tauri::command]
pub fn gb_remove_history_item(
    state: State<'_, AppState>,
    game_id: String,
    gb_mod_id: i64,
    section: String,
) -> AppResult<()> {
    let conn = state.db.lock().map_err(|_| AppError::Operation("数据库锁异常".into()))?;
    db::remove_gb_history_item(&conn, &game_id, gb_mod_id, &section)
}

#[tauri::command]
pub fn gb_clear_history(state: State<'_, AppState>, game_id: String) -> AppResult<()> {
    let conn = state.db.lock().map_err(|_| AppError::Operation("数据库锁异常".into()))?;
    db::clear_gb_history(&conn, &game_id)
}

fn emit_dl_progress(
    app: &tauri::AppHandle,
    task_id: &str,
    game_id: &str,
    gb_mod_id: i64,
    mod_name: &str,
    stage: &str,
    downloaded_bytes: u64,
    total_bytes: u64,
    speed_bytes_per_sec: u64,
    message: &str,
) {
    let percent = if total_bytes > 0 {
        ((downloaded_bytes as f64 / total_bytes as f64) * 100.0).min(100.0)
    } else {
        0.0
    };
    let _ = app.emit(
        "gb-download-progress",
        crate::gamebanana::DownloadProgressPayload {
            task_id: task_id.to_string(),
            game_id: game_id.to_string(),
            gb_mod_id,
            mod_name: mod_name.to_string(),
            stage: stage.to_string(),
            downloaded_bytes,
            total_bytes,
            percent,
            speed_bytes_per_sec,
            message: message.to_string(),
        },
    );
}

#[tauri::command]
pub fn gb_pause_download(state: State<'_, AppState>, task_id: String) -> AppResult<()> {
    let map = state
        .downloads
        .lock()
        .map_err(|_| AppError::Operation("下载控制锁异常".into()))?;
    if let Some(ctrl) = map.get(&task_id) {
        ctrl.paused.store(true, Ordering::Relaxed);
    }
    Ok(())
}

#[tauri::command]
pub fn gb_resume_download(state: State<'_, AppState>, task_id: String) -> AppResult<()> {
    let map = state
        .downloads
        .lock()
        .map_err(|_| AppError::Operation("下载控制锁异常".into()))?;
    if let Some(ctrl) = map.get(&task_id) {
        ctrl.paused.store(false, Ordering::Relaxed);
    }
    Ok(())
}

#[tauri::command]
pub fn gb_cancel_download(state: State<'_, AppState>, task_id: String) -> AppResult<()> {
    let map = state
        .downloads
        .lock()
        .map_err(|_| AppError::Operation("下载控制锁异常".into()))?;
    if let Some(ctrl) = map.get(&task_id) {
        ctrl.cancelled.store(true, Ordering::Relaxed);
        ctrl.paused.store(false, Ordering::Relaxed);
    }
    Ok(())
}

#[tauri::command]
pub async fn gb_install_mod(
    app: tauri::AppHandle,
    state: State<'_, AppState>,
    game_id: String,
    gb_mod_id: i64,
    section: Option<String>,
    file_id: Option<i64>,
    task_id: String,
) -> AppResult<ModItem> {
    let control = Arc::new(crate::gamebanana::DownloadControl::new());
    {
        let mut map = state
            .downloads
            .lock()
            .map_err(|_| AppError::Operation("下载控制锁异常".into()))?;
        map.insert(task_id.clone(), control.clone());
    }
    let _dl_guard = DownloadRegistryGuard {
        downloads: &state.downloads,
        task_id: task_id.clone(),
    };

    let settings = {
        let conn = state.db.lock().map_err(|_| AppError::Operation("数据库锁异常".into()))?;
        let _game = db::get_game(&conn, &game_id)?;
        db::get_settings(&conn)?
    };

    emit_dl_progress(
        &app,
        &task_id,
        &game_id,
        gb_mod_id,
        "正在获取 Mod 信息...",
        "fetching",
        0,
        0,
        0,
        "正在连接 GameBanana...",
    );

    let client = crate::gamebanana::build_client(&settings.proxy_url)?;
    let sec = section.as_deref().unwrap_or("Mod");
    let detail = match crate::gamebanana::fetch_mod_detail(&client, gb_mod_id, sec).await {
        Ok(d) => d,
        Err(e) => {
            emit_dl_progress(
                &app,
                &task_id,
                &game_id,
                gb_mod_id,
                "下载失败",
                "error",
                0,
                0,
                0,
                &e.to_string(),
            );
            return Err(e);
        }
    };

    if control.is_cancelled() {
        emit_dl_progress(
            &app,
            &task_id,
            &game_id,
            gb_mod_id,
            &detail.name,
            "cancelled",
            0,
            0,
            0,
            "已取消",
        );
        return Err(AppError::Operation("DOWNLOAD_CANCELLED".into()));
    }

    let chosen_file = match file_id {
        Some(fid) => detail.files.iter().find(|f| f.id == fid),
        None => detail.files.first(),
    }
    .cloned()
    .ok_or_else(|| {
        let err = "该 Mod 没有可直接下载的压缩包文件".to_string();
        emit_dl_progress(&app, &task_id, &game_id, gb_mod_id, &detail.name, "error", 0, 0, 0, &err);
        AppError::NotFound(err)
    })?;

    let safe_fname = deployer::sanitize_filename(&chosen_file.filename);
    let tmp_archive = Path::new(&settings.library_root)
        .join("_tmp")
        .join(format!("{}_{}", task_id, safe_fname));

    let dl_res = crate::gamebanana::download_file_streaming(
        &client,
        &chosen_file.download_url,
        &tmp_archive,
        &control,
        |downloaded, total, speed_bps, is_paused| {
            emit_dl_progress(
                &app,
                &task_id,
                &game_id,
                gb_mod_id,
                &detail.name,
                if is_paused { "paused" } else { "downloading" },
                downloaded,
                total.max(chosen_file.filesize),
                speed_bps,
                &chosen_file.filename,
            );
        },
    )
    .await;

    match dl_res {
        Ok(crate::gamebanana::DownloadOutcome::Cancelled) => {
            let _ = std::fs::remove_file(&tmp_archive);
            emit_dl_progress(
                &app,
                &task_id,
                &game_id,
                gb_mod_id,
                &detail.name,
                "cancelled",
                0,
                0,
                0,
                "已取消",
            );
            return Err(AppError::Operation("DOWNLOAD_CANCELLED".into()));
        }
        Ok(crate::gamebanana::DownloadOutcome::Completed) => {}
        Err(e) => {
            let _ = std::fs::remove_file(&tmp_archive);
            emit_dl_progress(
                &app,
                &task_id,
                &game_id,
                gb_mod_id,
                &detail.name,
                "error",
                0,
                0,
                0,
                &e.to_string(),
            );
            return Err(e);
        }
    }

    if control.is_cancelled() {
        let _ = std::fs::remove_file(&tmp_archive);
        emit_dl_progress(
            &app,
            &task_id,
            &game_id,
            gb_mod_id,
            &detail.name,
            "cancelled",
            0,
            0,
            0,
            "已取消",
        );
        return Err(AppError::Operation("DOWNLOAD_CANCELLED".into()));
    }

    emit_dl_progress(
        &app,
        &task_id,
        &game_id,
        gb_mod_id,
        &detail.name,
        "extracting",
        chosen_file.filesize,
        chosen_file.filesize,
        0,
        "正在解压并整理目录...",
    );

    let mod_id = Uuid::new_v4().to_string();
    let (root, files_dir, media_dir, rel_path) =
        mod_dirs(&settings.library_root, &game_id, &mod_id);

    let tmp_clone = tmp_archive.clone();
    let files_clone = files_dir.clone();
    let media_clone = media_dir.clone();
    let extract_res = tokio::task::spawn_blocking(move || {
        archive::import_path_to_dir(&tmp_clone, &files_clone, &media_clone)
    })
    .await
    .map_err(|e| AppError::Operation(format!("解压线程异常: {e}")))?;

    let _ = std::fs::remove_file(&tmp_archive);

    let extracted = match extract_res {
        Ok(info) => info,
        Err(e) => {
            let _ = std::fs::remove_dir_all(&root);
            emit_dl_progress(
                &app,
                &task_id,
                &game_id,
                gb_mod_id,
                &detail.name,
                "error",
                0,
                0,
                0,
                &e.to_string(),
            );
            return Err(e);
        }
    };

    emit_dl_progress(
        &app,
        &task_id,
        &game_id,
        gb_mod_id,
        &detail.name,
        "fetching_media",
        chosen_file.filesize,
        chosen_file.filesize,
        0,
        "正在保存官方高清封面与预览图...",
    );

    let gb_images = crate::gamebanana::download_preview_images(&client, &detail.images, &media_dir)
        .await
        .unwrap_or_default();

    let (cover_image, preview_images) = if !gb_images.is_empty() {
        (gb_images.first().cloned(), gb_images)
    } else {
        (extracted.cover_image, extracted.preview_images)
    };

    let version = if !chosen_file.version.trim().is_empty() {
        chosen_file.version.clone()
    } else {
        detail.version.clone()
    };

    let inserted = {
        let conn = state.db.lock().map_err(|_| AppError::Operation("数据库锁异常".into()))?;
        let cat_id = if let Some(ref cat_name) = detail.category_name {
            let group_name = if detail.category_is_character {
                "角色"
            } else {
                "功能与界面"
            };
            Some(db::ensure_gb_category(
                &conn,
                &game_id,
                detail.category_id,
                cat_name,
                detail.category_icon_url.as_deref(),
                detail.category_is_character,
                group_name,
            )?)
        } else {
            None
        };

        db::insert_gb_mod(
            &conn,
            &mod_id,
            &game_id,
            cat_id.as_deref(),
            &detail.name,
            &detail.author,
            &version,
            &rel_path,
            cover_image.as_deref(),
            &preview_images,
            Some(&detail.profile_url),
            detail.id,
            Some(&detail.date_modified.to_string()),
        )?
    };

    emit_dl_progress(
        &app,
        &task_id,
        &game_id,
        gb_mod_id,
        &detail.name,
        "done",
        chosen_file.filesize,
        chosen_file.filesize,
        0,
        "下载并入库完成",
    );
    crate::logger::info("gamebanana", format!("Installed '{}' (gb#{})", inserted.name, detail.id));

    Ok(inserted)
}

#[tauri::command]
pub async fn gb_match_mod_metadata(
    state: State<'_, AppState>,
    mod_id: String,
    gb_mod_id: i64,
) -> AppResult<ModItem> {
    let (item, settings) = {
        let conn = state.db.lock().map_err(|_| AppError::Operation("数据库锁异常".into()))?;
        (db::get_mod(&conn, &mod_id)?, db::get_settings(&conn)?)
    };

    let client = crate::gamebanana::build_client(&settings.proxy_url)?;
    let detail = crate::gamebanana::fetch_mod_detail(&client, gb_mod_id, "Mod").await?;

    let media_dir = Path::new(&settings.library_root)
        .join(&item.storage_rel_path)
        .join("media");
    let gb_images = crate::gamebanana::download_preview_images(&client, &detail.images, &media_dir)
        .await
        .unwrap_or_default();
    let cover = gb_images.first().map(String::as_str);

    let conn = state.db.lock().map_err(|_| AppError::Operation("数据库锁异常".into()))?;
    let cat_id = if let Some(ref cat_name) = detail.category_name {
        let group_name = if detail.category_is_character {
            "角色"
        } else {
            "功能与界面"
        };
        Some(db::ensure_gb_category(
            &conn,
            &item.game_id,
            detail.category_id,
            cat_name,
            detail.category_icon_url.as_deref(),
            detail.category_is_character,
            group_name,
        )?)
    } else {
        None
    };

    db::apply_gb_metadata_to_mod(
        &conn,
        &mod_id,
        &detail.author,
        &detail.version,
        cat_id.as_deref(),
        cover,
        &gb_images,
        Some(&detail.profile_url),
        detail.id,
        Some(&detail.date_modified.to_string()),
    )
}

#[tauri::command]
pub fn list_mods(state: State<'_, AppState>, game_id: String) -> AppResult<Vec<ModItem>> {
    let conn = state.db.lock().map_err(|_| AppError::Operation("数据库锁异常".into()))?;
    db::list_mods(&conn, &game_id)
}

#[tauri::command]
pub fn import_local_mods(
    state: State<'_, AppState>,
    game_id: String,
    category_id: Option<String>,
    paths: Vec<String>,
) -> AppResult<ImportResult> {
    let conn = state.db.lock().map_err(|_| AppError::Operation("数据库锁异常".into()))?;
    let _game = db::get_game(&conn, &game_id)?;
    let settings = db::get_settings(&conn)?;

    let resolved_cat = match category_id.filter(|c| !c.is_empty()) {
        Some(c) => Some(c),
        None => db::list_categories(&conn, &game_id)?
            .into_iter()
            .find(|c| c.name == "未分类")
            .map(|c| c.id),
    };

    let mut imported = Vec::new();
    let mut errors = Vec::new();

    for raw_path in paths {
        let src = Path::new(raw_path.trim());
        let mod_id = Uuid::new_v4().to_string();
        let (root, files_dir, media_dir, rel_path) =
            mod_dirs(&settings.library_root, &game_id, &mod_id);

        match archive::import_path_to_dir(src, &files_dir, &media_dir) {
            Ok(info) => {
                match db::insert_mod(
                    &conn,
                    &mod_id,
                    &game_id,
                    resolved_cat.as_deref(),
                    &info.mod_name,
                    false,
                    &rel_path,
                    None,
                    info.cover_image.as_deref(),
                    &info.preview_images,
                ) {
                    Ok(item) => imported.push(item),
                    Err(e) => {
                        let _ = crate::archive::remove_dir_all_force(&root);
                        errors.push(format!("{}: {e}", src.display()));
                    }
                }
            }
            Err(e) => {
                let _ = crate::archive::remove_dir_all_force(&root);
                errors.push(format!("{}: {e}", src.display()));
            }
        }
    }

    if !imported.is_empty() || !errors.is_empty() {
        crate::logger::info(
            "import",
            format!("Local import finished: {} ok, {} errors", imported.len(), errors.len()),
        );
    }
    Ok(ImportResult { imported, errors })
}

fn move_or_copy_dir(src: &Path, files_dir: &Path, media_dir: &Path) -> AppResult<archive::ExtractedModInfo> {
    if let Some(parent) = files_dir.parent() {
        std::fs::create_dir_all(parent)?;
    }
    std::fs::create_dir_all(media_dir)?;

    // Fast same-drive rename (instantaneous even for multi-GB texture mods)
    if std::fs::rename(src, files_dir).is_ok() {
        archive::smart_unwrap(files_dir)?;
        let (cover_image, preview_images) = archive::collect_preview_images(files_dir, media_dir)?;
        return Ok(archive::ExtractedModInfo {
            mod_name: archive::derive_mod_name(src),
            cover_image,
            preview_images,
        });
    }

    // Cross-drive fallback: copy then force-remove source
    let info = archive::import_path_to_dir(src, files_dir, media_dir)?;
    crate::archive::remove_dir_all_force(src)?;
    Ok(info)
}

pub fn scan_unmanaged_mods_internal(conn: &Connection, game_id: &str) -> AppResult<Vec<String>> {
    let game = db::get_game(conn, game_id)?;
    if game.mods_target_dir.trim().is_empty() {
        return Ok(Vec::new());
    }
    let target_dir = Path::new(&game.mods_target_dir);
    if !target_dir.exists() || !target_dir.is_dir() {
        return Ok(Vec::new());
    }

    let mut names: HashSet<String> = HashSet::new();
    for entry in std::fs::read_dir(target_dir)? {
        let entry = entry?;
        let path = entry.path();
        let raw_name = entry.file_name().to_string_lossy().to_string();
        if raw_name.starts_with("__FM_")
            || raw_name.starts_with("__FMCPY_")
            || junction::exists(&path).unwrap_or(false)
        {
            continue;
        }
        if game.deployer_type == "xxmi" {
            if path.is_dir() {
                names.insert(archive::derive_mod_name(&path));
            }
        } else if path.is_dir() {
            names.insert(raw_name);
        } else if path.is_file() {
            let ext = path
                .extension()
                .and_then(|e| e.to_str())
                .unwrap_or("")
                .to_ascii_lowercase();
            if matches!(ext.as_str(), "pak" | "ucas" | "utoc") {
                let stem = path
                    .file_stem()
                    .and_then(|s| s.to_str())
                    .unwrap_or("pak_mod")
                    .to_string();
                names.insert(stem);
            }
        }
    }

    let mut sorted: Vec<String> = names.into_iter().collect();
    sorted.sort();
    Ok(sorted)
}

#[tauri::command]
pub fn scan_unmanaged_mods(state: State<'_, AppState>, game_id: String) -> AppResult<Vec<String>> {
    let conn = state.db.lock().map_err(|_| AppError::Operation("数据库锁异常".into()))?;
    scan_unmanaged_mods_internal(&conn, &game_id)
}

pub fn import_existing_mods_dir_internal(
    conn: &Connection,
    game_id: &str,
) -> AppResult<ImportResult> {
    let game = db::get_game(conn, game_id)?;
    let settings = db::get_settings(conn)?;

    if game.mods_target_dir.trim().is_empty() {
        return Err(AppError::InvalidConfig(format!(
            "请先配置「{}」的目标 Mods 目录",
            game.name
        )));
    }
    let target_dir = Path::new(&game.mods_target_dir);
    if !target_dir.exists() {
        return Err(AppError::NotFound(format!(
            "目标 Mods 目录不存在: {}",
            target_dir.display()
        )));
    }

    let uncategorized_id = db::list_categories(conn, game_id)?
        .into_iter()
        .find(|c| c.name == "未分类")
        .map(|c| c.id);

    let mut imported = Vec::new();
    let mut errors = Vec::new();

    if game.deployer_type == "xxmi" {
        for entry in std::fs::read_dir(target_dir)? {
            let entry = entry?;
            let path = entry.path();
            let name = entry.file_name().to_string_lossy().to_string();
            if name.starts_with("__FM_")
                || name.starts_with("__FMCPY_")
                || junction::exists(&path).unwrap_or(false)
                || !path.is_dir()
            {
                continue;
            }

            let is_disabled = name.starts_with("DISABLED_") || name.starts_with("disabled_");
            let clean_name = archive::derive_mod_name(&path);
            let mod_id = Uuid::new_v4().to_string();
            let (root, files_dir, media_dir, rel_path) =
                mod_dirs(&settings.library_root, game_id, &mod_id);

            match move_or_copy_dir(&path, &files_dir, &media_dir) {
                Ok(info) => {
                    let mut deployed_name: Option<String> = None;
                    let mut enabled = false;
                    if !is_disabled {
                        if let Ok(d_name) =
                            deployer::deploy_mod_files(&game, &mod_id, &clean_name, &files_dir)
                        {
                            deployed_name = Some(d_name);
                            enabled = true;
                        }
                    }
                    match db::insert_mod(
                        conn,
                        &mod_id,
                        game_id,
                        uncategorized_id.as_deref(),
                        &clean_name,
                        enabled,
                        &rel_path,
                        deployed_name.as_deref(),
                        info.cover_image.as_deref(),
                        &info.preview_images,
                    ) {
                        Ok(item) => imported.push(item),
                        Err(e) => errors.push(format!("{clean_name}: {e}")),
                    }
                }
                Err(e) => {
                    let _ = std::fs::remove_dir_all(&root);
                    errors.push(format!("{name}: {e}"));
                }
            }
        }
    } else {
        // UE ~mods: import subdirectories and group loose .pak/.ucas/.utoc by stem
        let mut pak_groups: BTreeMap<String, Vec<PathBuf>> = BTreeMap::new();
        let mut dirs_to_import: Vec<(String, PathBuf)> = Vec::new();

        for entry in std::fs::read_dir(target_dir)? {
            let entry = entry?;
            let path = entry.path();
            let name = entry.file_name().to_string_lossy().to_string();
            if name.starts_with("__FM_") || junction::exists(&path).unwrap_or(false) {
                continue;
            }
            if path.is_dir() {
                dirs_to_import.push((name, path));
            } else if path.is_file() {
                let ext = path
                    .extension()
                    .and_then(|e| e.to_str())
                    .unwrap_or("")
                    .to_ascii_lowercase();
                if matches!(ext.as_str(), "pak" | "ucas" | "utoc") {
                    let stem = path
                        .file_stem()
                        .and_then(|s| s.to_str())
                        .unwrap_or("pak_mod")
                        .to_string();
                    pak_groups.entry(stem).or_default().push(path);
                }
            }
        }

        for (name, dir_path) in dirs_to_import {
            let mod_id = Uuid::new_v4().to_string();
            let (root, files_dir, media_dir, rel_path) =
                mod_dirs(&settings.library_root, game_id, &mod_id);
            match move_or_copy_dir(&dir_path, &files_dir, &media_dir) {
                Ok(info) => {
                    let (enabled, deployed_name) =
                        match deployer::deploy_mod_files(&game, &mod_id, &name, &files_dir) {
                            Ok(dn) => (true, Some(dn)),
                            Err(_) => (false, None),
                        };
                    match db::insert_mod(
                        conn,
                        &mod_id,
                        game_id,
                        uncategorized_id.as_deref(),
                        &name,
                        enabled,
                        &rel_path,
                        deployed_name.as_deref(),
                        info.cover_image.as_deref(),
                        &info.preview_images,
                    ) {
                        Ok(item) => imported.push(item),
                        Err(e) => errors.push(format!("{name}: {e}")),
                    }
                }
                Err(e) => {
                    let _ = std::fs::remove_dir_all(&root);
                    errors.push(format!("{name}: {e}"));
                }
            }
        }

        for (stem, files) in pak_groups {
            let mod_id = Uuid::new_v4().to_string();
            let (root, files_dir, media_dir, rel_path) =
                mod_dirs(&settings.library_root, game_id, &mod_id);
            if let Err(e) = std::fs::create_dir_all(&files_dir)
                .and_then(|_| std::fs::create_dir_all(&media_dir))
            {
                errors.push(format!("{stem}: {e}"));
                continue;
            }
            let mut move_ok = true;
            for src_file in &files {
                if let Some(fname) = src_file.file_name() {
                    let dest = files_dir.join(fname);
                    if let Err(e) = std::fs::copy(src_file, &dest) {
                        errors.push(format!("{stem}: {e}"));
                        move_ok = false;
                        break;
                    }
                }
            }
            if !move_ok {
                let _ = std::fs::remove_dir_all(&root);
                continue;
            }
            for src_file in &files {
                let _ = std::fs::remove_file(src_file);
            }
            let (enabled, deployed_name) =
                match deployer::deploy_mod_files(&game, &mod_id, &stem, &files_dir) {
                    Ok(dn) => (true, Some(dn)),
                    Err(_) => (false, None),
                };
            match db::insert_mod(
                conn,
                &mod_id,
                game_id,
                uncategorized_id.as_deref(),
                &stem,
                enabled,
                &rel_path,
                deployed_name.as_deref(),
                None,
                &[],
            ) {
                Ok(item) => imported.push(item),
                Err(e) => errors.push(format!("{stem}: {e}")),
            }
        }
    }

    Ok(ImportResult { imported, errors })
}

#[tauri::command]
pub fn import_existing_mods_dir(
    state: State<'_, AppState>,
    game_id: String,
) -> AppResult<ImportResult> {
    let conn = state.db.lock().map_err(|_| AppError::Operation("数据库锁异常".into()))?;
    import_existing_mods_dir_internal(&conn, &game_id)
}

#[tauri::command]
pub fn toggle_mod(
    state: State<'_, AppState>,
    mod_id: String,
    enabled: bool,
) -> AppResult<Vec<ModItem>> {
    let conn = state.db.lock().map_err(|_| AppError::Operation("数据库锁异常".into()))?;
    toggle_mod_internal(&conn, &mod_id, enabled)
}

#[tauri::command]
pub fn disable_all_mods(state: State<'_, AppState>, game_id: String) -> AppResult<Vec<ModItem>> {
    let conn = state.db.lock().map_err(|_| AppError::Operation("数据库锁异常".into()))?;
    let game = db::get_game(&conn, &game_id)?;
    let mods = db::list_mods(&conn, &game_id)?;
    for m in mods {
        if m.enabled {
            deployer::undeploy_mod_files(&game, m.deployed_name.as_deref())?;
            db::set_mod_deploy_state(&conn, &m.id, false, None)?;
        }
    }
    db::list_mods(&conn, &game_id)
}

#[tauri::command]
pub fn update_mod(
    state: State<'_, AppState>,
    mod_id: String,
    payload: ModUpdatePayload,
) -> AppResult<Vec<ModItem>> {
    let conn = state.db.lock().map_err(|_| AppError::Operation("数据库锁异常".into()))?;
    let updated = db::update_mod_meta(&conn, &mod_id, &payload)?;
    // If enabled and moved into an exclusive category, disable conflicting enabled siblings
    if updated.enabled {
        if let Some(ref cat_id) = updated.category_id {
            if let Ok(cat) = db::get_category(&conn, cat_id) {
                if cat.exclusive {
                    let game = db::get_game(&conn, &updated.game_id)?;
                    let siblings = db::list_mods(&conn, &updated.game_id)?;
                    for s in siblings {
                        if s.id != updated.id
                            && s.enabled
                            && s.category_id.as_deref() == Some(cat_id.as_str())
                        {
                            deployer::undeploy_mod_files(&game, s.deployed_name.as_deref())?;
                            db::set_mod_deploy_state(&conn, &s.id, false, None)?;
                        }
                    }
                }
            }
        }
    }
    db::list_mods(&conn, &updated.game_id)
}

#[tauri::command]
pub fn delete_mod(state: State<'_, AppState>, mod_id: String) -> AppResult<()> {
    let conn = state.db.lock().map_err(|_| AppError::Operation("数据库锁异常".into()))?;
    let item = db::get_mod(&conn, &mod_id)?;
    let game = db::get_game(&conn, &item.game_id)?;
    let settings = db::get_settings(&conn)?;
    if item.enabled {
        deployer::undeploy_mod_files(&game, item.deployed_name.as_deref())?;
    }
    db::delete_mod_row(&conn, &mod_id)?;
    let mod_root = Path::new(&settings.library_root).join(&item.storage_rel_path);
    if mod_root.exists() {
        crate::archive::remove_dir_all_force(&mod_root)?;
    }
    crate::logger::info("mod", format!("Deleted mod '{}'", item.name));
    Ok(())
}

#[tauri::command]
pub fn set_mod_cover_from_file(
    state: State<'_, AppState>,
    mod_id: String,
    file_path: String,
) -> AppResult<ModItem> {
    let src = Path::new(file_path.trim());
    if !src.is_file() {
        return Err(AppError::NotFound("选择的封面图片不存在".into()));
    }
    let conn = state.db.lock().map_err(|_| AppError::Operation("数据库锁异常".into()))?;
    let item = db::get_mod(&conn, &mod_id)?;
    let settings = db::get_settings(&conn)?;
    let media_dir = Path::new(&settings.library_root)
        .join(&item.storage_rel_path)
        .join("media");
    std::fs::create_dir_all(&media_dir)?;

    let ext = src
        .extension()
        .and_then(|e| e.to_str())
        .unwrap_or("png")
        .to_ascii_lowercase();
    let stamp = chrono::Utc::now().timestamp_millis();
    let dest = media_dir.join(format!("cover_{stamp}.{ext}"));
    std::fs::copy(src, &dest)?;
    let dest_str = dest.to_string_lossy().to_string();

    let mut previews = item.preview_images;
    if !previews.contains(&dest_str) {
        previews.insert(0, dest_str.clone());
    }
    db::update_mod_cover(&conn, &mod_id, &dest_str, &previews)
}

#[tauri::command]
pub fn set_mod_cover_from_base64(
    state: State<'_, AppState>,
    mod_id: String,
    base64_data: String,
    ext: String,
) -> AppResult<ModItem> {
    let clean_b64 = base64_data
        .split_once(',')
        .map(|(_, data)| data)
        .unwrap_or(&base64_data);
    let bytes = base64::engine::general_purpose::STANDARD
        .decode(clean_b64.trim())
        .map_err(|e| AppError::Operation(format!("图片解码失败: {e}")))?;

    let conn = state.db.lock().map_err(|_| AppError::Operation("数据库锁异常".into()))?;
    let item = db::get_mod(&conn, &mod_id)?;
    let settings = db::get_settings(&conn)?;
    let media_dir = Path::new(&settings.library_root)
        .join(&item.storage_rel_path)
        .join("media");
    std::fs::create_dir_all(&media_dir)?;

    let safe_ext = match ext.to_ascii_lowercase().as_str() {
        "jpg" | "jpeg" => "jpg",
        "webp" => "webp",
        "gif" => "gif",
        _ => "png",
    };
    let stamp = chrono::Utc::now().timestamp_millis();
    let dest = media_dir.join(format!("cover_{stamp}.{safe_ext}"));
    std::fs::write(&dest, bytes)?;
    let dest_str = dest.to_string_lossy().to_string();

    let mut previews = item.preview_images;
    previews.insert(0, dest_str.clone());
    db::update_mod_cover(&conn, &mod_id, &dest_str, &previews)
}

#[tauri::command]
pub fn get_mod_library_path(state: State<'_, AppState>, mod_id: String) -> AppResult<String> {
    let conn = state.db.lock().map_err(|_| AppError::Operation("数据库锁异常".into()))?;
    let item = db::get_mod(&conn, &mod_id)?;
    let settings = db::get_settings(&conn)?;
    let files_dir = Path::new(&settings.library_root)
        .join(&item.storage_rel_path)
        .join("files");
    #[cfg(target_os = "windows")]
    {
        return Ok(normalize_windows_explorer_path(&files_dir));
    }
    #[cfg(not(target_os = "windows"))]
    Ok(files_dir.to_string_lossy().to_string())
}

#[tauri::command]
pub fn list_presets(state: State<'_, AppState>, game_id: String) -> AppResult<Vec<Preset>> {
    let conn = state.db.lock().map_err(|_| AppError::Operation("数据库锁异常".into()))?;
    db::list_presets(&conn, &game_id)
}

#[tauri::command]
pub fn save_preset(
    state: State<'_, AppState>,
    game_id: String,
    name: String,
) -> AppResult<Preset> {
    if name.trim().is_empty() {
        return Err(AppError::InvalidConfig("预设名称不能为空".into()));
    }
    let conn = state.db.lock().map_err(|_| AppError::Operation("数据库锁异常".into()))?;
    let enabled_ids: Vec<String> = db::list_mods(&conn, &game_id)?
        .into_iter()
        .filter(|m| m.enabled)
        .map(|m| m.id)
        .collect();
    db::save_preset(&conn, &game_id, &name, &enabled_ids)
}

#[tauri::command]
pub fn apply_preset(state: State<'_, AppState>, preset_id: String) -> AppResult<Vec<ModItem>> {
    let conn = state.db.lock().map_err(|_| AppError::Operation("数据库锁异常".into()))?;
    let preset = db::get_preset(&conn, &preset_id)?;
    let game = db::get_game(&conn, &preset.game_id)?;
    let mods = db::list_mods(&conn, &preset.game_id)?;
    let target_set: HashSet<String> = preset.mod_ids.into_iter().collect();

    // First undeploy mods not in the preset
    for m in &mods {
        if m.enabled && !target_set.contains(&m.id) {
            deployer::undeploy_mod_files(&game, m.deployed_name.as_deref())?;
            db::set_mod_deploy_state(&conn, &m.id, false, None)?;
        }
    }
    // Then enable mods in the preset
    for m in &mods {
        if target_set.contains(&m.id) && !m.enabled {
            toggle_mod_internal(&conn, &m.id, true)?;
        }
    }
    db::list_mods(&conn, &preset.game_id)
}

#[tauri::command]
pub fn delete_preset(state: State<'_, AppState>, preset_id: String) -> AppResult<()> {
    let conn = state.db.lock().map_err(|_| AppError::Operation("数据库锁异常".into()))?;
    db::delete_preset(&conn, &preset_id)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_exclusive_category_auto_disables_sibling() {
        let tmp = std::env::temp_dir().join(format!("fastmod_cmd_test_{}", Uuid::new_v4()));
        let db_path = tmp.join("app.db");
        let lib_dir = tmp.join("Library");
        let target_dir = tmp.join("ModsTarget");
        std::fs::create_dir_all(&lib_dir).unwrap();
        std::fs::create_dir_all(&target_dir).unwrap();

        let conn = db::init_db(&db_path, &lib_dir.to_string_lossy()).unwrap();
        let games = db::list_games(&conn).unwrap();
        let zzz = &games[0];
        // Configure target dir
        db::update_game(
            &conn,
            &zzz.id,
            &GamePayload {
                name: zzz.name.clone(),
                slug: Some(zzz.slug.clone()),
                deployer_type: zzz.deployer_type.clone(),
                deploy_mode: zzz.deploy_mode.clone(),
                mods_target_dir: target_dir.to_string_lossy().to_string(),
                launcher_exe_path: "".into(),
                gamebanana_game_id: zzz.gamebanana_game_id,
                accent_color: zzz.accent_color.clone(),
                cover_image: None,
                icon_image: None,
                title_logo_image: None,
                logo_position: None,
                brand_logo_image: None,
                button_style: None,
                game_process_name: None,
                subtitle: zzz.subtitle.clone(),
            },
        )
        .unwrap();

        let miyabi_cat = db::create_category(&conn, &zzz.id, "星见雅", true).unwrap();
        assert!(miyabi_cat.exclusive);

        // Create two mods in Miyabi exclusive category
        let m1_id = Uuid::new_v4().to_string();
        let m2_id = Uuid::new_v4().to_string();
        let m1_files = lib_dir.join(&zzz.id).join(&m1_id).join("files");
        let m2_files = lib_dir.join(&zzz.id).join(&m2_id).join("files");
        std::fs::create_dir_all(&m1_files).unwrap();
        std::fs::create_dir_all(&m2_files).unwrap();
        std::fs::write(m1_files.join("a.ini"), "a").unwrap();
        std::fs::write(m2_files.join("b.ini"), "b").unwrap();

        db::insert_mod(
            &conn,
            &m1_id,
            &zzz.id,
            Some(&miyabi_cat.id),
            "Skin A",
            false,
            &format!("{}/{}", zzz.id, m1_id),
            None,
            None,
            &[],
        )
        .unwrap();
        db::insert_mod(
            &conn,
            &m2_id,
            &zzz.id,
            Some(&miyabi_cat.id),
            "Skin B",
            false,
            &format!("{}/{}", zzz.id, m2_id),
            None,
            None,
            &[],
        )
        .unwrap();

        let after_m1 = toggle_mod_internal(&conn, &m1_id, true).unwrap();
        assert!(after_m1.iter().find(|m| m.id == m1_id).unwrap().enabled);

        // Enabling Skin B in the same exclusive category must auto-disable Skin A
        let after_m2 = toggle_mod_internal(&conn, &m2_id, true).unwrap();
        let m1_state = after_m2.iter().find(|m| m.id == m1_id).unwrap();
        let m2_state = after_m2.iter().find(|m| m.id == m2_id).unwrap();
        assert!(!m1_state.enabled);
        assert!(m2_state.enabled);
        assert!(target_dir.join(m2_state.deployed_name.as_ref().unwrap()).exists());

        drop(conn);
        let _ = std::fs::remove_dir_all(&tmp);
    }

    #[test]
    fn test_scan_and_takeover_existing_xxmi_mods() {
        let tmp = std::env::temp_dir().join(format!("fastmod_takeover_test_{}", Uuid::new_v4()));
        let db_path = tmp.join("app.db");
        let lib_dir = tmp.join("Library");
        let target_dir = tmp.join("ZZMI_Mods");
        std::fs::create_dir_all(&lib_dir).unwrap();
        std::fs::create_dir_all(target_dir.join("BelleMod")).unwrap();
        std::fs::write(target_dir.join("BelleMod").join("mod.ini"), "hash=111").unwrap();
        std::fs::create_dir_all(target_dir.join("DISABLED_YixuanMod")).unwrap();
        std::fs::write(target_dir.join("DISABLED_YixuanMod").join("mod.ini"), "hash=222").unwrap();

        let conn = db::init_db(&db_path, &lib_dir.to_string_lossy()).unwrap();
        let zzz = db::list_games(&conn).unwrap().into_iter().next().unwrap();
        db::update_game(
            &conn,
            &zzz.id,
            &GamePayload {
                name: zzz.name.clone(),
                slug: Some(zzz.slug.clone()),
                deployer_type: zzz.deployer_type.clone(),
                deploy_mode: zzz.deploy_mode.clone(),
                mods_target_dir: target_dir.to_string_lossy().to_string(),
                launcher_exe_path: "".into(),
                gamebanana_game_id: zzz.gamebanana_game_id,
                accent_color: zzz.accent_color.clone(),
                cover_image: zzz.cover_image.clone(),
                icon_image: zzz.icon_image.clone(),
                title_logo_image: zzz.title_logo_image.clone(),
                logo_position: Some(zzz.logo_position.clone()),
                brand_logo_image: zzz.brand_logo_image.clone(),
                button_style: Some(zzz.button_style.clone()),
                game_process_name: Some(zzz.game_process_name.clone()),
                subtitle: zzz.subtitle.clone(),
            },
        )
        .unwrap();

        let detected = scan_unmanaged_mods_internal(&conn, &zzz.id).unwrap();
        assert_eq!(detected, vec!["BelleMod".to_string(), "YixuanMod".to_string()]);

        let res = import_existing_mods_dir_internal(&conn, &zzz.id).unwrap();
        assert!(res.errors.is_empty());
        assert_eq!(res.imported.len(), 2);

        let belle = res.imported.iter().find(|m| m.name == "BelleMod").unwrap();
        let yixuan = res.imported.iter().find(|m| m.name == "YixuanMod").unwrap();
        assert!(belle.enabled);
        assert!(!yixuan.enabled);
        assert!(target_dir.join(belle.deployed_name.as_ref().unwrap()).exists());

        // After takeover, no unmanaged folders remain
        let remaining = scan_unmanaged_mods_internal(&conn, &zzz.id).unwrap();
        assert!(remaining.is_empty());

        drop(conn);
        let _ = std::fs::remove_dir_all(&tmp);
    }

    #[test]
    fn test_normalize_windows_explorer_path() {
        assert_eq!(
            normalize_explorer_path_str(r"\\?\C:\Users\Test\Library\g/m\files"),
            r"C:\Users\Test\Library\g\m\files"
        );
        assert_eq!(
            normalize_explorer_path_str(r"\\?\UNC\server\share\g/m\files"),
            r"\\server\share\g\m\files"
        );

        let mixed = std::env::temp_dir().join("fastmod_norm/a/b");
        let _ = std::fs::create_dir_all(&mixed);
        let normalized = normalize_windows_explorer_path(&mixed);
        assert!(!normalized.contains('/'));
        assert!(!normalized.starts_with(r"\\?\"));
        let _ = std::fs::remove_dir_all(std::env::temp_dir().join("fastmod_norm"));
    }
}

