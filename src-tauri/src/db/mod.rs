use crate::error::AppResult;
use crate::models::{
    AppSettings, Category, Game, GamePayload, GbSavedMod, ModItem, ModUpdatePayload, Preset,
    TranslationResult,
};
use chrono::Utc;
use rusqlite::{params, Connection, OptionalExtension};
use std::path::Path;
use uuid::Uuid;

pub fn init_db(db_path: &Path, default_library_root: &str) -> AppResult<Connection> {
    if let Some(parent) = db_path.parent() {
        std::fs::create_dir_all(parent)?;
    }
    let conn = Connection::open(db_path)?;
    conn.execute_batch(
        "
        PRAGMA foreign_keys = ON;

        CREATE TABLE IF NOT EXISTS app_settings (
            key TEXT PRIMARY KEY,
            value TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS games (
            id TEXT PRIMARY KEY,
            name TEXT NOT NULL,
            slug TEXT NOT NULL UNIQUE,
            deployer_type TEXT NOT NULL,
            deploy_mode TEXT NOT NULL DEFAULT 'junction',
            mods_target_dir TEXT NOT NULL DEFAULT '',
            launcher_exe_path TEXT NOT NULL DEFAULT '',
            gamebanana_game_id INTEGER,
            accent_color TEXT NOT NULL DEFAULT '#D8FF2A',
            cover_image TEXT,
            icon_image TEXT,
            title_logo_image TEXT,
            logo_position TEXT NOT NULL DEFAULT 'bottom-center',
            brand_logo_image TEXT,
            button_style TEXT NOT NULL DEFAULT 'solid',
            game_process_name TEXT NOT NULL DEFAULT '',
            subtitle TEXT NOT NULL DEFAULT '',
            sort_order INTEGER NOT NULL DEFAULT 0,
            created_at TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS categories (
            id TEXT PRIMARY KEY,
            game_id TEXT NOT NULL REFERENCES games(id) ON DELETE CASCADE,
            name TEXT NOT NULL,
            exclusive INTEGER NOT NULL DEFAULT 1,
            gb_category_id INTEGER,
            icon_url TEXT,
            group_name TEXT NOT NULL DEFAULT '',
            sort_order INTEGER NOT NULL DEFAULT 0
        );

        CREATE TABLE IF NOT EXISTS mods (
            id TEXT PRIMARY KEY,
            game_id TEXT NOT NULL REFERENCES games(id) ON DELETE CASCADE,
            category_id TEXT REFERENCES categories(id) ON DELETE SET NULL,
            name TEXT NOT NULL,
            author TEXT NOT NULL DEFAULT '',
            version TEXT NOT NULL DEFAULT '',
            notes TEXT NOT NULL DEFAULT '',
            enabled INTEGER NOT NULL DEFAULT 0,
            storage_rel_path TEXT NOT NULL,
            deployed_name TEXT,
            cover_image TEXT,
            preview_images TEXT NOT NULL DEFAULT '[]',
            source_platform TEXT NOT NULL DEFAULT 'local',
            source_url TEXT,
            source_mod_id INTEGER,
            remote_updated_at TEXT,
            created_at TEXT NOT NULL,
            updated_at TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS presets (
            id TEXT PRIMARY KEY,
            game_id TEXT NOT NULL REFERENCES games(id) ON DELETE CASCADE,
            name TEXT NOT NULL,
            mod_ids TEXT NOT NULL DEFAULT '[]',
            created_at TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS translation_cache (
            source_hash TEXT PRIMARY KEY,
            source_text TEXT NOT NULL,
            translated_text TEXT NOT NULL,
            provider TEXT NOT NULL,
            updated_at TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS gb_favorites (
            game_id TEXT NOT NULL REFERENCES games(id) ON DELETE CASCADE,
            gb_mod_id INTEGER NOT NULL,
            section TEXT NOT NULL DEFAULT 'Mod',
            name TEXT NOT NULL,
            author TEXT NOT NULL DEFAULT '',
            likes INTEGER NOT NULL DEFAULT 0,
            views INTEGER NOT NULL DEFAULT 0,
            date_added INTEGER NOT NULL DEFAULT 0,
            date_modified INTEGER NOT NULL DEFAULT 0,
            profile_url TEXT NOT NULL DEFAULT '',
            thumbnail_url TEXT,
            cover_url TEXT,
            category_name TEXT,
            has_nsfw INTEGER NOT NULL DEFAULT 0,
            saved_at TEXT NOT NULL,
            PRIMARY KEY (game_id, gb_mod_id, section)
        );

        CREATE TABLE IF NOT EXISTS gb_history (
            game_id TEXT NOT NULL REFERENCES games(id) ON DELETE CASCADE,
            gb_mod_id INTEGER NOT NULL,
            section TEXT NOT NULL DEFAULT 'Mod',
            name TEXT NOT NULL,
            author TEXT NOT NULL DEFAULT '',
            likes INTEGER NOT NULL DEFAULT 0,
            views INTEGER NOT NULL DEFAULT 0,
            date_added INTEGER NOT NULL DEFAULT 0,
            date_modified INTEGER NOT NULL DEFAULT 0,
            profile_url TEXT NOT NULL DEFAULT '',
            thumbnail_url TEXT,
            cover_url TEXT,
            category_name TEXT,
            has_nsfw INTEGER NOT NULL DEFAULT 0,
            viewed_at TEXT NOT NULL,
            PRIMARY KEY (game_id, gb_mod_id, section)
        );
        ",
    )?;

    ensure_default_settings(&conn, default_library_root)?;
    ensure_game_visual_columns(&conn)?;
    seed_default_games_if_empty(&conn)?;
    backfill_default_visual_assets(&conn)?;
    Ok(conn)
}

fn ensure_game_visual_columns(conn: &Connection) -> AppResult<()> {
    let mut stmt = conn.prepare("PRAGMA table_info(games)")?;
    let cols: Vec<String> = stmt
        .query_map([], |r| r.get::<_, String>(1))?
        .filter_map(Result::ok)
        .collect();
    if !cols.iter().any(|c| c == "title_logo_image") {
        conn.execute("ALTER TABLE games ADD COLUMN title_logo_image TEXT", [])?;
    }
    if !cols.iter().any(|c| c == "logo_position") {
        conn.execute(
            "ALTER TABLE games ADD COLUMN logo_position TEXT NOT NULL DEFAULT 'bottom-center'",
            [],
        )?;
    }
    if !cols.iter().any(|c| c == "brand_logo_image") {
        conn.execute("ALTER TABLE games ADD COLUMN brand_logo_image TEXT", [])?;
    }
    if !cols.iter().any(|c| c == "button_style") {
        conn.execute(
            "ALTER TABLE games ADD COLUMN button_style TEXT NOT NULL DEFAULT 'solid'",
            [],
        )?;
    }
    if !cols.iter().any(|c| c == "game_process_name") {
        conn.execute(
            "ALTER TABLE games ADD COLUMN game_process_name TEXT NOT NULL DEFAULT ''",
            [],
        )?;
    }

    let mut cat_stmt = conn.prepare("PRAGMA table_info(categories)")?;
    let cat_cols: Vec<String> = cat_stmt
        .query_map([], |r| r.get::<_, String>(1))?
        .filter_map(Result::ok)
        .collect();
    if !cat_cols.iter().any(|c| c == "group_name") {
        conn.execute(
            "ALTER TABLE categories ADD COLUMN group_name TEXT NOT NULL DEFAULT ''",
            [],
        )?;
    }
    Ok(())
}

fn backfill_default_visual_assets(conn: &Connection) -> AppResult<()> {
    // 绝区零: official hero video, season logo, brand wordmark, icon, prism button
    conn.execute(
        "UPDATE games SET cover_image = '/assets/zzz/hero-bg.mp4'
         WHERE slug = 'zzz' AND (cover_image IS NULL OR cover_image = '')",
        [],
    )?;
    conn.execute(
        "UPDATE games SET title_logo_image = '/assets/zzz/season-logo.webp'
         WHERE slug = 'zzz' AND (title_logo_image IS NULL OR title_logo_image = '')",
        [],
    )?;
    conn.execute(
        "UPDATE games SET brand_logo_image = '/assets/zzz/brand-logo.png'
         WHERE slug = 'zzz' AND (brand_logo_image IS NULL OR brand_logo_image = '')",
        [],
    )?;
    conn.execute(
        "UPDATE games SET icon_image = '/assets/zzz/icon.png'
         WHERE slug = 'zzz' AND (icon_image IS NULL OR icon_image = '' OR icon_image = '/assets/icons/zzz-icon.svg')",
        [],
    )?;
    conn.execute(
        "UPDATE games SET button_style = 'zzz_prism'
         WHERE slug = 'zzz' AND (button_style IS NULL OR button_style = '' OR button_style = 'solid')",
        [],
    )?;

    // 白银之城: official key art, brand SVG, icon, brushed gold button
    conn.execute(
        "UPDATE games SET cover_image = '/assets/silver-palace/hero-bg.jpg'
         WHERE slug = 'silver-palace' AND (cover_image IS NULL OR cover_image = '' OR cover_image = '/assets/silver-palace/hero-bg.svg')",
        [],
    )?;
    conn.execute(
        "UPDATE games SET brand_logo_image = '/assets/silver-palace/brand-logo.svg'
         WHERE slug = 'silver-palace' AND (brand_logo_image IS NULL OR brand_logo_image = '')",
        [],
    )?;
    conn.execute(
        "UPDATE games SET icon_image = '/assets/silver-palace/icon.png'
         WHERE slug = 'silver-palace' AND (icon_image IS NULL OR icon_image = '' OR icon_image = '/assets/icons/silver-palace-icon.svg')",
        [],
    )?;
    conn.execute(
        "UPDATE games SET button_style = 'silver_gold'
         WHERE slug = 'silver-palace' AND (button_style IS NULL OR button_style = '' OR button_style = 'solid')",
        [],
    )?;
    conn.execute(
        "UPDATE games SET gamebanana_game_id = 24145
         WHERE slug = 'silver-palace' AND gamebanana_game_id IS NULL",
        [],
    )?;
    conn.execute(
        "UPDATE games SET game_process_name = 'ZenlessZoneZero.exe'
         WHERE slug = 'zzz' AND (game_process_name IS NULL OR game_process_name = '')",
        [],
    )?;
    conn.execute(
        "UPDATE games SET game_process_name = 'SilverPalace-Win64-Shipping.exe,SilverPalace.exe'
         WHERE slug = 'silver-palace' AND (game_process_name IS NULL OR game_process_name = '')",
        [],
    )?;
    // Backfill group_name for previously synced GameBanana categories
    conn.execute(
        "UPDATE categories SET group_name = '功能与界面'
         WHERE gb_category_id IS NOT NULL AND (group_name IS NULL OR group_name = '')
           AND name IN ('UI', 'Character UI', 'Other/Misc', 'Icons', 'Gameplay')",
        [],
    )?;
    conn.execute(
        "UPDATE categories SET group_name = '邦布'
         WHERE gb_category_id IS NOT NULL AND (group_name IS NULL OR group_name = '')
           AND (icon_url IS NULL OR icon_url = '')
           AND (lower(name) LIKE '%boo' OR name IN ('Eous', 'Safety', 'Butler', 'Amillion', 'Knightboo', 'Paperboo', 'Plugboo', 'Exploreboo', 'Snap', 'Red Moccus', 'Officer Cui', 'Bangvolver', 'Bagboo', 'Boollseye', 'Booressure'))",
        [],
    )?;
    conn.execute(
        "UPDATE categories SET group_name = '角色'
         WHERE gb_category_id IS NOT NULL AND (group_name IS NULL OR group_name = '')",
        [],
    )?;
    // Clean up old half-baked hardcoded placeholder categories if they have no assigned mods
    conn.execute(
        "DELETE FROM categories
         WHERE gb_category_id IS NULL
           AND name IN ('星见雅', '艾莲', '安比', 'UI / 界面', '角色外观', '功能 / 优化')
           AND id NOT IN (SELECT DISTINCT category_id FROM mods WHERE category_id IS NOT NULL)",
        [],
    )?;
    Ok(())
}

fn ensure_default_settings(conn: &Connection, default_library_root: &str) -> AppResult<()> {
    let defaults = [
        ("library_root", default_library_root),
        ("proxy_url", ""),
        ("translation_engine", "auto"),
        ("translation_api_base", "http://127.0.0.1:11434/v1"),
        ("translation_api_key", ""),
        ("translation_api_model", "qwen2.5:1.5b"),
        ("local_model_mirror", "https://hf-mirror.com"),
        ("language", "system"),
    ];
    for (k, v) in defaults {
        conn.execute(
            "INSERT OR IGNORE INTO app_settings (key, value) VALUES (?1, ?2)",
            params![k, v],
        )?;
    }
    Ok(())
}

fn read_setting_or(conn: &Connection, key: &str, fallback: &str) -> AppResult<String> {
    Ok(conn
        .query_row("SELECT value FROM app_settings WHERE key = ?1", params![key], |r| r.get(0))
        .optional()?
        .unwrap_or_else(|| fallback.to_string()))
}

fn write_setting(conn: &Connection, key: &str, val: &str) -> AppResult<()> {
    conn.execute(
        "INSERT INTO app_settings (key, value) VALUES (?1, ?2)
         ON CONFLICT(key) DO UPDATE SET value = excluded.value",
        params![key, val],
    )?;
    Ok(())
}

pub fn get_settings(conn: &Connection) -> AppResult<AppSettings> {
    Ok(AppSettings {
        library_root: read_setting_or(conn, "library_root", "")?,
        proxy_url: read_setting_or(conn, "proxy_url", "")?,
        translation_engine: read_setting_or(conn, "translation_engine", "auto")?,
        translation_api_base: read_setting_or(conn, "translation_api_base", "http://127.0.0.1:11434/v1")?,
        translation_api_key: read_setting_or(conn, "translation_api_key", "")?,
        translation_api_model: read_setting_or(conn, "translation_api_model", "qwen2.5:1.5b")?,
        local_model_mirror: read_setting_or(conn, "local_model_mirror", "https://hf-mirror.com")?,
        language: read_setting_or(conn, "language", "system")?,
    })
}

pub fn update_settings(conn: &Connection, settings: &AppSettings) -> AppResult<AppSettings> {
    write_setting(conn, "library_root", settings.library_root.trim())?;
    write_setting(conn, "proxy_url", &settings.proxy_url)?;
    write_setting(conn, "translation_engine", settings.translation_engine.trim())?;
    write_setting(conn, "translation_api_base", settings.translation_api_base.trim())?;
    write_setting(conn, "translation_api_key", settings.translation_api_key.trim())?;
    write_setting(conn, "translation_api_model", settings.translation_api_model.trim())?;
    write_setting(conn, "local_model_mirror", settings.local_model_mirror.trim())?;
    write_setting(conn, "language", settings.language.trim())?;
    get_settings(conn)
}

fn translation_hash(text: &str) -> String {
    let mut hash: u64 = 0xcbf29ce484222325;
    for b in text.as_bytes() {
        hash ^= u64::from(*b);
        hash = hash.wrapping_mul(0x100000001b3);
    }
    format!("{:016x}_{}", hash, text.len())
}

pub fn get_cached_translation(conn: &Connection, text: &str) -> AppResult<Option<TranslationResult>> {
    let h = translation_hash(text);
    let row = conn
        .query_row(
            "SELECT translated_text, provider FROM translation_cache WHERE source_hash = ?1 AND source_text = ?2",
            params![h, text],
            |r| {
                Ok(TranslationResult {
                    text: r.get(0)?,
                    provider: r.get(1)?,
                    from_cache: true,
                })
            },
        )
        .optional()?;
    Ok(row)
}

pub fn save_cached_translation(
    conn: &Connection,
    text: &str,
    translated: &str,
    provider: &str,
) -> AppResult<()> {
    let trimmed_src = text.trim();
    let trimmed_dst = translated.trim();
    if trimmed_src.is_empty() || trimmed_dst.is_empty() {
        return Ok(());
    }
    let h = translation_hash(text);
    let now = Utc::now().to_rfc3339();
    conn.execute(
        "INSERT INTO translation_cache (source_hash, source_text, translated_text, provider, updated_at)
         VALUES (?1, ?2, ?3, ?4, ?5)
         ON CONFLICT(source_hash) DO UPDATE SET
           translated_text = excluded.translated_text,
           provider = excluded.provider,
           updated_at = excluded.updated_at",
        params![h, text, translated, provider, now],
    )?;
    Ok(())
}

pub fn clear_translation_cache(conn: &Connection) -> AppResult<usize> {
    let count = conn.execute("DELETE FROM translation_cache", [])?;
    Ok(count)
}

fn seed_default_games_if_empty(conn: &Connection) -> AppResult<()> {
    let count: i64 = conn.query_row("SELECT COUNT(*) FROM games", [], |r| r.get(0))?;
    if count > 0 {
        return Ok(());
    }
    let now = Utc::now().to_rfc3339();

    let zzz_id = Uuid::new_v4().to_string();
    conn.execute(
        "INSERT INTO games (id, name, slug, deployer_type, deploy_mode, mods_target_dir, launcher_exe_path, gamebanana_game_id, accent_color, cover_image, icon_image, title_logo_image, logo_position, brand_logo_image, button_style, game_process_name, subtitle, sort_order, created_at)
         VALUES (?1, ?2, ?3, ?4, ?5, '', '', ?6, ?7, '/assets/zzz/hero-bg.mp4', '/assets/zzz/icon.png', '/assets/zzz/season-logo.webp', 'bottom-center', '/assets/zzz/brand-logo.png', 'zzz_prism', 'ZenlessZoneZero.exe', ?8, 0, ?9)",
        params![
            zzz_id,
            "绝区零",
            "zzz",
            "xxmi",
            "junction",
            19567i64,
            "#D8FF2A",
            "XXMI / ZZMI 隔离模式",
            now
        ],
    )?;
    conn.execute(
        "INSERT INTO categories (id, game_id, name, exclusive, sort_order) VALUES (?1, ?2, '未分类', 0, 0)",
        params![Uuid::new_v4().to_string(), zzz_id],
    )?;

    let sp_id = Uuid::new_v4().to_string();
    conn.execute(
        "INSERT INTO games (id, name, slug, deployer_type, deploy_mode, mods_target_dir, launcher_exe_path, gamebanana_game_id, accent_color, cover_image, icon_image, title_logo_image, logo_position, brand_logo_image, button_style, game_process_name, subtitle, sort_order, created_at)
         VALUES (?1, ?2, ?3, ?4, ?5, '', '', 24145, ?6, '/assets/silver-palace/hero-bg.jpg', '/assets/silver-palace/icon.png', NULL, 'top-left', '/assets/silver-palace/brand-logo.svg', 'silver_gold', 'SilverPalace-Win64-Shipping.exe,SilverPalace.exe', ?7, 1, ?8)",
        params![
            sp_id,
            "白银之城",
            "silver-palace",
            "ue_pak",
            "junction",
            "#7DD3FC",
            "UE ~mods 隔离模式",
            now
        ],
    )?;
    conn.execute(
        "INSERT INTO categories (id, game_id, name, exclusive, sort_order) VALUES (?1, ?2, '未分类', 0, 0)",
        params![Uuid::new_v4().to_string(), sp_id],
    )?;

    Ok(())
}

fn map_game(row: &rusqlite::Row<'_>) -> rusqlite::Result<Game> {
    Ok(Game {
        id: row.get(0)?,
        name: row.get(1)?,
        slug: row.get(2)?,
        deployer_type: row.get(3)?,
        deploy_mode: row.get(4)?,
        mods_target_dir: row.get(5)?,
        launcher_exe_path: row.get(6)?,
        gamebanana_game_id: row.get(7)?,
        accent_color: row.get(8)?,
        cover_image: row.get(9)?,
        icon_image: row.get(10)?,
        title_logo_image: row.get(11)?,
        logo_position: row.get(12)?,
        brand_logo_image: row.get(13)?,
        button_style: row.get(14)?,
        game_process_name: row.get(15)?,
        subtitle: row.get(16)?,
        sort_order: row.get(17)?,
        created_at: row.get(18)?,
    })
}

pub fn list_games(conn: &Connection) -> AppResult<Vec<Game>> {
    let mut stmt = conn.prepare(
        "SELECT id, name, slug, deployer_type, deploy_mode, mods_target_dir, launcher_exe_path,
                gamebanana_game_id, accent_color, cover_image, icon_image, title_logo_image,
                logo_position, brand_logo_image, button_style, game_process_name, subtitle, sort_order, created_at
         FROM games ORDER BY sort_order ASC, created_at ASC",
    )?;
    let rows = stmt.query_map([], map_game)?;
    let mut out = Vec::new();
    for r in rows {
        out.push(r?);
    }
    Ok(out)
}

pub fn get_game(conn: &Connection, game_id: &str) -> AppResult<Game> {
    conn.query_row(
        "SELECT id, name, slug, deployer_type, deploy_mode, mods_target_dir, launcher_exe_path,
                gamebanana_game_id, accent_color, cover_image, icon_image, title_logo_image,
                logo_position, brand_logo_image, button_style, game_process_name, subtitle, sort_order, created_at
         FROM games WHERE id = ?1",
        params![game_id],
        map_game,
    )
    .optional()?
    .ok_or_else(|| crate::error::AppError::NotFound(format!("未找到游戏: {game_id}")))
}

pub fn create_game(conn: &Connection, payload: &GamePayload) -> AppResult<Game> {
    let id = Uuid::new_v4().to_string();
    let now = Utc::now().to_rfc3339();
    let max_order: i64 = conn
        .query_row("SELECT COALESCE(MAX(sort_order), -1) FROM games", [], |r| r.get(0))?;
    let base_slug = payload
        .slug
        .clone()
        .filter(|s| !s.trim().is_empty())
        .unwrap_or_else(|| format!("game-{}", &id[..8]));
    // Ensure unique slug if duplicate
    let slug_exists: i64 = conn.query_row(
        "SELECT COUNT(*) FROM games WHERE slug = ?1",
        params![base_slug],
        |r| r.get(0),
    )?;
    let slug = if slug_exists > 0 {
        format!("{}-{}", base_slug, &id[..6])
    } else {
        base_slug
    };

    let logo_position = payload
        .logo_position
        .clone()
        .filter(|s| !s.trim().is_empty())
        .unwrap_or_else(|| "bottom-center".to_string());
    let button_style = payload
        .button_style
        .clone()
        .filter(|s| !s.trim().is_empty())
        .unwrap_or_else(|| "solid".to_string());
    let game_process_name = payload
        .game_process_name
        .as_deref()
        .unwrap_or("")
        .trim()
        .to_string();

    conn.execute(
        "INSERT INTO games (id, name, slug, deployer_type, deploy_mode, mods_target_dir, launcher_exe_path,
                            gamebanana_game_id, accent_color, cover_image, icon_image, title_logo_image, logo_position,
                            brand_logo_image, button_style, game_process_name, subtitle, sort_order, created_at)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14, ?15, ?16, ?17, ?18, ?19)",
        params![
            id,
            payload.name.trim(),
            slug,
            payload.deployer_type,
            payload.deploy_mode,
            payload.mods_target_dir.trim(),
            payload.launcher_exe_path.trim(),
            payload.gamebanana_game_id,
            payload.accent_color,
            payload.cover_image,
            payload.icon_image,
            payload.title_logo_image,
            logo_position,
            payload.brand_logo_image,
            button_style,
            game_process_name,
            payload.subtitle.trim(),
            max_order + 1,
            now
        ],
    )?;

    // Seed default category for newly created game
    conn.execute(
        "INSERT INTO categories (id, game_id, name, exclusive, sort_order) VALUES (?1, ?2, '未分类', 0, 0)",
        params![Uuid::new_v4().to_string(), id],
    )?;

    get_game(conn, &id)
}

pub fn update_game(conn: &Connection, game_id: &str, payload: &GamePayload) -> AppResult<Game> {
    let existing = get_game(conn, game_id)?;
    let slug = payload
        .slug
        .clone()
        .filter(|s| !s.trim().is_empty())
        .unwrap_or(existing.slug);
    let logo_position = payload
        .logo_position
        .clone()
        .filter(|s| !s.trim().is_empty())
        .unwrap_or(existing.logo_position);
    let button_style = payload
        .button_style
        .clone()
        .filter(|s| !s.trim().is_empty())
        .unwrap_or(existing.button_style);
    let game_process_name = payload
        .game_process_name
        .as_deref()
        .map(|s| s.trim().to_string())
        .unwrap_or(existing.game_process_name);
    conn.execute(
        "UPDATE games
         SET name = ?1, slug = ?2, deployer_type = ?3, deploy_mode = ?4, mods_target_dir = ?5,
             launcher_exe_path = ?6, gamebanana_game_id = ?7, accent_color = ?8, cover_image = ?9,
             icon_image = ?10, title_logo_image = ?11, logo_position = ?12, brand_logo_image = ?13,
             button_style = ?14, game_process_name = ?15, subtitle = ?16
         WHERE id = ?17",
        params![
            payload.name.trim(),
            slug,
            payload.deployer_type,
            payload.deploy_mode,
            payload.mods_target_dir.trim(),
            payload.launcher_exe_path.trim(),
            payload.gamebanana_game_id,
            payload.accent_color,
            payload.cover_image,
            payload.icon_image,
            payload.title_logo_image,
            logo_position,
            payload.brand_logo_image,
            button_style,
            game_process_name,
            payload.subtitle.trim(),
            game_id
        ],
    )?;
    get_game(conn, game_id)
}

pub fn delete_game(conn: &Connection, game_id: &str) -> AppResult<()> {
    conn.execute("DELETE FROM games WHERE id = ?1", params![game_id])?;
    Ok(())
}

pub fn list_categories(conn: &Connection, game_id: &str) -> AppResult<Vec<Category>> {
    let mut stmt = conn.prepare(
        "SELECT id, game_id, name, exclusive, gb_category_id, icon_url, group_name, sort_order
         FROM categories WHERE game_id = ?1 ORDER BY sort_order ASC, name ASC",
    )?;
    let rows = stmt.query_map(params![game_id], |r| {
        Ok(Category {
            id: r.get(0)?,
            game_id: r.get(1)?,
            name: r.get(2)?,
            exclusive: r.get::<_, i64>(3)? != 0,
            gb_category_id: r.get(4)?,
            icon_url: r.get(5)?,
            group_name: r.get(6)?,
            sort_order: r.get(7)?,
        })
    })?;
    let mut out = Vec::new();
    for r in rows {
        out.push(r?);
    }
    Ok(out)
}

pub fn get_category(conn: &Connection, category_id: &str) -> AppResult<Category> {
    conn.query_row(
        "SELECT id, game_id, name, exclusive, gb_category_id, icon_url, group_name, sort_order
         FROM categories WHERE id = ?1",
        params![category_id],
        |r| {
            Ok(Category {
                id: r.get(0)?,
                game_id: r.get(1)?,
                name: r.get(2)?,
                exclusive: r.get::<_, i64>(3)? != 0,
                gb_category_id: r.get(4)?,
                icon_url: r.get(5)?,
                group_name: r.get(6)?,
                sort_order: r.get(7)?,
            })
        },
    )
    .optional()?
    .ok_or_else(|| crate::error::AppError::NotFound(format!("未找到分类: {category_id}")))
}

pub fn create_category(
    conn: &Connection,
    game_id: &str,
    name: &str,
    exclusive: bool,
) -> AppResult<Category> {
    let id = Uuid::new_v4().to_string();
    let max_order: i64 = conn.query_row(
        "SELECT COALESCE(MAX(sort_order), -1) FROM categories WHERE game_id = ?1",
        params![game_id],
        |r| r.get(0),
    )?;
    conn.execute(
        "INSERT INTO categories (id, game_id, name, exclusive, sort_order) VALUES (?1, ?2, ?3, ?4, ?5)",
        params![id, game_id, name.trim(), exclusive as i64, max_order + 1],
    )?;
    get_category(conn, &id)
}

pub fn update_category(
    conn: &Connection,
    category_id: &str,
    name: Option<&str>,
    exclusive: Option<bool>,
) -> AppResult<Category> {
    let existing = get_category(conn, category_id)?;
    let new_name = name.map(|s| s.trim().to_string()).unwrap_or(existing.name);
    let new_exc = exclusive.unwrap_or(existing.exclusive);
    conn.execute(
        "UPDATE categories SET name = ?1, exclusive = ?2 WHERE id = ?3",
        params![new_name, new_exc as i64, category_id],
    )?;
    get_category(conn, category_id)
}

pub fn delete_category(conn: &Connection, category_id: &str) -> AppResult<()> {
    conn.execute("DELETE FROM categories WHERE id = ?1", params![category_id])?;
    Ok(())
}

pub fn upsert_gb_categories(
    conn: &Connection,
    game_id: &str,
    items: &[crate::gamebanana::SyncedGbCategory],
) -> AppResult<usize> {
    let existing = list_categories(conn, game_id)?;
    let mut next_order = existing.iter().map(|c| c.sort_order).max().unwrap_or(0) + 1;

    for item in items {
        let matched = existing
            .iter()
            .find(|c| c.gb_category_id == Some(item.gb_category_id))
            .or_else(|| {
                existing
                    .iter()
                    .find(|c| c.name.eq_ignore_ascii_case(&item.name))
            });

        if let Some(cat) = matched {
            conn.execute(
                "UPDATE categories SET gb_category_id = ?1, icon_url = ?2, group_name = ?3 WHERE id = ?4",
                params![item.gb_category_id, item.icon_url, item.group_name, cat.id],
            )?;
        } else {
            conn.execute(
                "INSERT INTO categories (id, game_id, name, exclusive, gb_category_id, icon_url, group_name, sort_order)
                 VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8)",
                params![
                    Uuid::new_v4().to_string(),
                    game_id,
                    item.name.trim(),
                    item.exclusive as i64,
                    item.gb_category_id,
                    item.icon_url,
                    item.group_name,
                    next_order
                ],
            )?;
            next_order += 1;
        }
    }

    Ok(items.len())
}

fn map_mod(row: &rusqlite::Row<'_>) -> rusqlite::Result<ModItem> {
    let previews_raw: String = row.get(11)?;
    let preview_images: Vec<String> = serde_json::from_str(&previews_raw).unwrap_or_default();
    Ok(ModItem {
        id: row.get(0)?,
        game_id: row.get(1)?,
        category_id: row.get(2)?,
        name: row.get(3)?,
        author: row.get(4)?,
        version: row.get(5)?,
        notes: row.get(6)?,
        enabled: row.get::<_, i64>(7)? != 0,
        storage_rel_path: row.get(8)?,
        deployed_name: row.get(9)?,
        cover_image: row.get(10)?,
        preview_images,
        source_platform: row.get(12)?,
        source_url: row.get(13)?,
        source_mod_id: row.get(14)?,
        remote_updated_at: row.get(15)?,
        created_at: row.get(16)?,
        updated_at: row.get(17)?,
    })
}

pub fn list_mods(conn: &Connection, game_id: &str) -> AppResult<Vec<ModItem>> {
    let mut stmt = conn.prepare(
        "SELECT id, game_id, category_id, name, author, version, notes, enabled, storage_rel_path,
                deployed_name, cover_image, preview_images, source_platform, source_url,
                source_mod_id, remote_updated_at, created_at, updated_at
         FROM mods WHERE game_id = ?1 ORDER BY created_at DESC, id ASC",
    )?;
    let rows = stmt.query_map(params![game_id], map_mod)?;
    let mut out = Vec::new();
    for r in rows {
        out.push(r?);
    }
    Ok(out)
}

pub fn get_mod(conn: &Connection, mod_id: &str) -> AppResult<ModItem> {
    conn.query_row(
        "SELECT id, game_id, category_id, name, author, version, notes, enabled, storage_rel_path,
                deployed_name, cover_image, preview_images, source_platform, source_url,
                source_mod_id, remote_updated_at, created_at, updated_at
         FROM mods WHERE id = ?1",
        params![mod_id],
        map_mod,
    )
    .optional()?
    .ok_or_else(|| crate::error::AppError::NotFound(format!("未找到 Mod: {mod_id}")))
}

#[allow(clippy::too_many_arguments)]
pub fn insert_mod(
    conn: &Connection,
    id: &str,
    game_id: &str,
    category_id: Option<&str>,
    name: &str,
    enabled: bool,
    storage_rel_path: &str,
    deployed_name: Option<&str>,
    cover_image: Option<&str>,
    preview_images: &[String],
) -> AppResult<ModItem> {
    let now = Utc::now().to_rfc3339();
    let previews_json = serde_json::to_string(preview_images)?;
    conn.execute(
        "INSERT INTO mods (id, game_id, category_id, name, author, version, notes, enabled,
                           storage_rel_path, deployed_name, cover_image, preview_images,
                           source_platform, created_at, updated_at)
         VALUES (?1, ?2, ?3, ?4, '', '', '', ?5, ?6, ?7, ?8, ?9, 'local', ?10, ?11)",
        params![
            id,
            game_id,
            category_id,
            name.trim(),
            enabled as i64,
            storage_rel_path,
            deployed_name,
            cover_image,
            previews_json,
            now,
            now
        ],
    )?;
    get_mod(conn, id)
}

#[allow(clippy::too_many_arguments)]
pub fn insert_gb_mod(
    conn: &Connection,
    id: &str,
    game_id: &str,
    category_id: Option<&str>,
    name: &str,
    author: &str,
    version: &str,
    storage_rel_path: &str,
    cover_image: Option<&str>,
    preview_images: &[String],
    source_url: Option<&str>,
    source_mod_id: i64,
    remote_updated_at: Option<&str>,
) -> AppResult<ModItem> {
    let now = Utc::now().to_rfc3339();
    let previews_json = serde_json::to_string(preview_images)?;
    conn.execute(
        "INSERT INTO mods (id, game_id, category_id, name, author, version, notes, enabled,
                           storage_rel_path, deployed_name, cover_image, preview_images,
                           source_platform, source_url, source_mod_id, remote_updated_at,
                           created_at, updated_at)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, '', 0, ?7, NULL, ?8, ?9, 'gamebanana', ?10, ?11, ?12, ?13, ?14)",
        params![
            id,
            game_id,
            category_id,
            name.trim(),
            author.trim(),
            version.trim(),
            storage_rel_path,
            cover_image,
            previews_json,
            source_url,
            source_mod_id,
            remote_updated_at,
            now,
            now
        ],
    )?;
    get_mod(conn, id)
}

pub fn ensure_gb_category(
    conn: &Connection,
    game_id: &str,
    gb_category_id: Option<i64>,
    name: &str,
    icon_url: Option<&str>,
    exclusive: bool,
    group_name: &str,
) -> AppResult<String> {
    let existing = list_categories(conn, game_id)?;
    let matched = gb_category_id
        .and_then(|gid| existing.iter().find(|c| c.gb_category_id == Some(gid)))
        .or_else(|| existing.iter().find(|c| c.name.eq_ignore_ascii_case(name.trim())));

    if let Some(cat) = matched {
        conn.execute(
            "UPDATE categories
             SET gb_category_id = COALESCE(?1, gb_category_id),
                 icon_url = COALESCE(?2, icon_url),
                 group_name = CASE WHEN group_name = '' THEN ?3 ELSE group_name END
             WHERE id = ?4",
            params![gb_category_id, icon_url, group_name, cat.id],
        )?;
        return Ok(cat.id.clone());
    }

    let id = Uuid::new_v4().to_string();
    let next_order = existing.iter().map(|c| c.sort_order).max().unwrap_or(0) + 1;
    conn.execute(
        "INSERT INTO categories (id, game_id, name, exclusive, gb_category_id, icon_url, group_name, sort_order)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8)",
        params![
            id,
            game_id,
            name.trim(),
            exclusive as i64,
            gb_category_id,
            icon_url,
            group_name,
            next_order
        ],
    )?;
    Ok(id)
}

#[allow(clippy::too_many_arguments)]
pub fn apply_gb_metadata_to_mod(
    conn: &Connection,
    mod_id: &str,
    author: &str,
    version: &str,
    category_id: Option<&str>,
    cover_image: Option<&str>,
    preview_images: &[String],
    source_url: Option<&str>,
    source_mod_id: i64,
    remote_updated_at: Option<&str>,
) -> AppResult<ModItem> {
    let existing = get_mod(conn, mod_id)?;
    let resolved_author = if author.trim().is_empty() {
        existing.author
    } else {
        author.trim().to_string()
    };
    let resolved_version = if version.trim().is_empty() {
        existing.version
    } else {
        version.trim().to_string()
    };
    let resolved_cat = category_id.map(str::to_string).or(existing.category_id);
    let resolved_cover = cover_image.map(str::to_string).or(existing.cover_image);
    let resolved_previews = if preview_images.is_empty() {
        existing.preview_images
    } else {
        preview_images.to_vec()
    };
    let previews_json = serde_json::to_string(&resolved_previews)?;
    let now = Utc::now().to_rfc3339();

    conn.execute(
        "UPDATE mods
         SET author = ?1, version = ?2, category_id = ?3, cover_image = ?4, preview_images = ?5,
             source_platform = 'gamebanana', source_url = ?6, source_mod_id = ?7,
             remote_updated_at = ?8, updated_at = ?9
         WHERE id = ?10",
        params![
            resolved_author,
            resolved_version,
            resolved_cat,
            resolved_cover,
            previews_json,
            source_url,
            source_mod_id,
            remote_updated_at,
            now,
            mod_id
        ],
    )?;
    get_mod(conn, mod_id)
}

pub fn set_mod_deploy_state(
    conn: &Connection,
    mod_id: &str,
    enabled: bool,
    deployed_name: Option<&str>,
) -> AppResult<()> {
    let now = Utc::now().to_rfc3339();
    conn.execute(
        "UPDATE mods SET enabled = ?1, deployed_name = ?2, updated_at = ?3 WHERE id = ?4",
        params![enabled as i64, deployed_name, now, mod_id],
    )?;
    Ok(())
}

pub fn update_mod_meta(
    conn: &Connection,
    mod_id: &str,
    payload: &ModUpdatePayload,
) -> AppResult<ModItem> {
    let existing = get_mod(conn, mod_id)?;
    let name = payload
        .name
        .as_deref()
        .map(|s| s.trim().to_string())
        .filter(|s| !s.is_empty())
        .unwrap_or(existing.name);
    let author = payload.author.clone().unwrap_or(existing.author);
    let version = payload.version.clone().unwrap_or(existing.version);
    let notes = payload.notes.clone().unwrap_or(existing.notes);
    let category_id = if payload.clear_category.unwrap_or(false) {
        None
    } else if payload.category_id.is_some() {
        payload.category_id.clone()
    } else {
        existing.category_id
    };
    let now = Utc::now().to_rfc3339();
    conn.execute(
        "UPDATE mods SET name = ?1, author = ?2, version = ?3, notes = ?4, category_id = ?5, updated_at = ?6 WHERE id = ?7",
        params![name, author, version, notes, category_id, now, mod_id],
    )?;
    get_mod(conn, mod_id)
}

pub fn update_mod_cover(
    conn: &Connection,
    mod_id: &str,
    cover_image: &str,
    preview_images: &[String],
) -> AppResult<ModItem> {
    let previews_json = serde_json::to_string(preview_images)?;
    let now = Utc::now().to_rfc3339();
    conn.execute(
        "UPDATE mods SET cover_image = ?1, preview_images = ?2, updated_at = ?3 WHERE id = ?4",
        params![cover_image, previews_json, now, mod_id],
    )?;
    get_mod(conn, mod_id)
}

pub fn delete_mod_row(conn: &Connection, mod_id: &str) -> AppResult<()> {
    conn.execute("DELETE FROM mods WHERE id = ?1", params![mod_id])?;
    Ok(())
}

pub fn list_presets(conn: &Connection, game_id: &str) -> AppResult<Vec<Preset>> {
    let mut stmt = conn.prepare(
        "SELECT id, game_id, name, mod_ids, created_at FROM presets WHERE game_id = ?1 ORDER BY created_at DESC",
    )?;
    let rows = stmt.query_map(params![game_id], |r| {
        let ids_raw: String = r.get(3)?;
        let mod_ids: Vec<String> = serde_json::from_str(&ids_raw).unwrap_or_default();
        Ok(Preset {
            id: r.get(0)?,
            game_id: r.get(1)?,
            name: r.get(2)?,
            mod_ids,
            created_at: r.get(4)?,
        })
    })?;
    let mut out = Vec::new();
    for r in rows {
        out.push(r?);
    }
    Ok(out)
}

pub fn save_preset(conn: &Connection, game_id: &str, name: &str, mod_ids: &[String]) -> AppResult<Preset> {
    let id = Uuid::new_v4().to_string();
    let now = Utc::now().to_rfc3339();
    let json = serde_json::to_string(mod_ids)?;
    conn.execute(
        "INSERT INTO presets (id, game_id, name, mod_ids, created_at) VALUES (?1, ?2, ?3, ?4, ?5)",
        params![id, game_id, name.trim(), json, now],
    )?;
    Ok(Preset {
        id,
        game_id: game_id.to_string(),
        name: name.trim().to_string(),
        mod_ids: mod_ids.to_vec(),
        created_at: now,
    })
}

pub fn get_preset(conn: &Connection, preset_id: &str) -> AppResult<Preset> {
    conn.query_row(
        "SELECT id, game_id, name, mod_ids, created_at FROM presets WHERE id = ?1",
        params![preset_id],
        |r| {
            let ids_raw: String = r.get(3)?;
            let mod_ids: Vec<String> = serde_json::from_str(&ids_raw).unwrap_or_default();
            Ok(Preset {
                id: r.get(0)?,
                game_id: r.get(1)?,
                name: r.get(2)?,
                mod_ids,
                created_at: r.get(4)?,
            })
        },
    )
    .optional()?
    .ok_or_else(|| crate::error::AppError::NotFound(format!("未找到预设: {preset_id}")))
}

pub fn delete_preset(conn: &Connection, preset_id: &str) -> AppResult<()> {
    conn.execute("DELETE FROM presets WHERE id = ?1", params![preset_id])?;
    Ok(())
}

fn map_saved_mod_row(r: &rusqlite::Row) -> rusqlite::Result<GbSavedMod> {
    Ok(GbSavedMod {
        game_id: r.get(0)?,
        gb_mod_id: r.get(1)?,
        section: r.get(2)?,
        name: r.get(3)?,
        author: r.get(4)?,
        likes: r.get(5)?,
        views: r.get(6)?,
        date_added: r.get(7)?,
        date_modified: r.get(8)?,
        profile_url: r.get(9)?,
        thumbnail_url: r.get(10)?,
        cover_url: r.get(11)?,
        category_name: r.get(12)?,
        has_nsfw: r.get::<_, i64>(13)? != 0,
        timestamp: r.get(14)?,
    })
}

pub fn list_gb_favorites(conn: &Connection, game_id: &str) -> AppResult<Vec<GbSavedMod>> {
    let mut stmt = conn.prepare(
        "SELECT game_id, gb_mod_id, section, name, author, likes, views, date_added, date_modified,
                profile_url, thumbnail_url, cover_url, category_name, has_nsfw, saved_at
         FROM gb_favorites
         WHERE game_id = ?1
         ORDER BY saved_at DESC",
    )?;
    let rows = stmt
        .query_map(params![game_id], map_saved_mod_row)?
        .collect::<Result<Vec<_>, _>>()?;
    Ok(rows)
}

pub fn toggle_gb_favorite(conn: &Connection, item: &GbSavedMod) -> AppResult<bool> {
    let section = if item.section.trim().is_empty() {
        "Mod"
    } else {
        item.section.trim()
    };
    let deleted = conn.execute(
        "DELETE FROM gb_favorites WHERE game_id = ?1 AND gb_mod_id = ?2 AND section = ?3",
        params![item.game_id, item.gb_mod_id, section],
    )?;
    if deleted > 0 {
        return Ok(false);
    }

    let now = Utc::now().to_rfc3339();
    conn.execute(
        "INSERT INTO gb_favorites (
            game_id, gb_mod_id, section, name, author, likes, views, date_added, date_modified,
            profile_url, thumbnail_url, cover_url, category_name, has_nsfw, saved_at
         ) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14, ?15)",
        params![
            item.game_id,
            item.gb_mod_id,
            section,
            item.name,
            item.author,
            item.likes,
            item.views,
            item.date_added,
            item.date_modified,
            item.profile_url,
            item.thumbnail_url,
            item.cover_url,
            item.category_name,
            if item.has_nsfw { 1 } else { 0 },
            now
        ],
    )?;
    Ok(true)
}

pub fn list_gb_history(conn: &Connection, game_id: &str, limit: i64) -> AppResult<Vec<GbSavedMod>> {
    let mut stmt = conn.prepare(
        "SELECT game_id, gb_mod_id, section, name, author, likes, views, date_added, date_modified,
                profile_url, thumbnail_url, cover_url, category_name, has_nsfw, viewed_at
         FROM gb_history
         WHERE game_id = ?1
         ORDER BY viewed_at DESC
         LIMIT ?2",
    )?;
    let rows = stmt
        .query_map(params![game_id, limit.max(1)], map_saved_mod_row)?
        .collect::<Result<Vec<_>, _>>()?;
    Ok(rows)
}

pub fn record_gb_history(conn: &Connection, item: &GbSavedMod, max_keep: i64) -> AppResult<()> {
    let section = if item.section.trim().is_empty() {
        "Mod"
    } else {
        item.section.trim()
    };
    let now = Utc::now().to_rfc3339();
    conn.execute(
        "INSERT OR REPLACE INTO gb_history (
            game_id, gb_mod_id, section, name, author, likes, views, date_added, date_modified,
            profile_url, thumbnail_url, cover_url, category_name, has_nsfw, viewed_at
         ) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14, ?15)",
        params![
            item.game_id,
            item.gb_mod_id,
            section,
            item.name,
            item.author,
            item.likes,
            item.views,
            item.date_added,
            item.date_modified,
            item.profile_url,
            item.thumbnail_url,
            item.cover_url,
            item.category_name,
            if item.has_nsfw { 1 } else { 0 },
            now
        ],
    )?;

    if max_keep > 0 {
        conn.execute(
            "DELETE FROM gb_history
             WHERE game_id = ?1
               AND rowid NOT IN (
                 SELECT rowid FROM gb_history
                 WHERE game_id = ?1
                 ORDER BY viewed_at DESC
                 LIMIT ?2
               )",
            params![item.game_id, max_keep],
        )?;
    }
    Ok(())
}

pub fn remove_gb_history_item(
    conn: &Connection,
    game_id: &str,
    gb_mod_id: i64,
    section: &str,
) -> AppResult<()> {
    conn.execute(
        "DELETE FROM gb_history WHERE game_id = ?1 AND gb_mod_id = ?2 AND section = ?3",
        params![game_id, gb_mod_id, section],
    )?;
    Ok(())
}

pub fn clear_gb_history(conn: &Connection, game_id: &str) -> AppResult<()> {
    conn.execute("DELETE FROM gb_history WHERE game_id = ?1", params![game_id])?;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_init_db_seeds_default_games_and_crud() {
        let tmp = std::env::temp_dir().join(format!("fastmod_db_test_{}", Uuid::new_v4()));
        let db_path = tmp.join("test.db");
        let lib_dir = tmp.join("lib");
        let conn = init_db(&db_path, &lib_dir.to_string_lossy()).expect("init_db");

        let games = list_games(&conn).expect("list_games");
        assert_eq!(games.len(), 2);
        assert_eq!(games[0].name, "绝区零");
        assert_eq!(games[0].deployer_type, "xxmi");
        assert_eq!(games[1].name, "白银之城");
        assert_eq!(games[1].deployer_type, "ue_pak");

        let zzz_cats = list_categories(&conn, &games[0].id).expect("cats");
        assert_eq!(zzz_cats.len(), 1);
        assert_eq!(zzz_cats[0].name, "未分类");
        assert!(!zzz_cats[0].exclusive);
        assert_eq!(games[1].gamebanana_game_id, Some(24145));

        let custom = create_game(
            &conn,
            &GamePayload {
                name: "鸣潮".into(),
                slug: Some("wuwa".into()),
                deployer_type: "xxmi".into(),
                deploy_mode: "junction".into(),
                mods_target_dir: "".into(),
                launcher_exe_path: "".into(),
                gamebanana_game_id: None,
                accent_color: "#FFFFFF".into(),
                cover_image: None,
                icon_image: None,
                title_logo_image: None,
                logo_position: None,
                brand_logo_image: None,
                button_style: None,
                game_process_name: None,
                subtitle: "WWMI".into(),
            },
        )
        .expect("create_game");
        assert_eq!(list_games(&conn).unwrap().len(), 3);

        delete_game(&conn, &custom.id).expect("delete_game");
        assert_eq!(list_games(&conn).unwrap().len(), 2);

        drop(conn);
        let _ = std::fs::remove_dir_all(&tmp);
    }

    #[test]
    fn test_migration_adds_visual_columns_and_backfills_assets() {
        let tmp = std::env::temp_dir().join(format!("fastmod_mig_test_{}", Uuid::new_v4()));
        std::fs::create_dir_all(&tmp).unwrap();
        let db_path = tmp.join("legacy.db");
        let lib_dir = tmp.join("lib");

        // Simulate existing v1 schema without title_logo_image / logo_position
        {
            let old_conn = Connection::open(&db_path).unwrap();
            old_conn
                .execute_batch(
                    "
                    CREATE TABLE games (
                        id TEXT PRIMARY KEY,
                        name TEXT NOT NULL,
                        slug TEXT NOT NULL UNIQUE,
                        deployer_type TEXT NOT NULL,
                        deploy_mode TEXT NOT NULL DEFAULT 'junction',
                        mods_target_dir TEXT NOT NULL DEFAULT '',
                        launcher_exe_path TEXT NOT NULL DEFAULT '',
                        gamebanana_game_id INTEGER,
                        accent_color TEXT NOT NULL DEFAULT '#D8FF2A',
                        cover_image TEXT,
                        icon_image TEXT,
                        subtitle TEXT NOT NULL DEFAULT '',
                        sort_order INTEGER NOT NULL DEFAULT 0,
                        created_at TEXT NOT NULL
                    );
                    INSERT INTO games (id, name, slug, deployer_type, created_at)
                    VALUES ('g1', '绝区零', 'zzz', 'xxmi', '2026-01-01T00:00:00Z');
                    INSERT INTO games (id, name, slug, deployer_type, created_at)
                    VALUES ('g2', '白银之城', 'silver-palace', 'ue_pak', '2026-01-01T00:00:00Z');
                    ",
                )
                .unwrap();
        }

        let conn = init_db(&db_path, &lib_dir.to_string_lossy()).expect("migrate init_db");
        let games = list_games(&conn).unwrap();
        let zzz = games.iter().find(|g| g.slug == "zzz").unwrap();
        let sp = games.iter().find(|g| g.slug == "silver-palace").unwrap();

        assert_eq!(zzz.cover_image.as_deref(), Some("/assets/zzz/hero-bg.mp4"));
        assert_eq!(zzz.title_logo_image.as_deref(), Some("/assets/zzz/season-logo.webp"));
        assert_eq!(zzz.brand_logo_image.as_deref(), Some("/assets/zzz/brand-logo.png"));
        assert_eq!(zzz.icon_image.as_deref(), Some("/assets/zzz/icon.png"));
        assert_eq!(zzz.button_style, "zzz_prism");
        assert_eq!(zzz.logo_position, "bottom-center");

        assert_eq!(sp.cover_image.as_deref(), Some("/assets/silver-palace/hero-bg.jpg"));
        assert_eq!(sp.brand_logo_image.as_deref(), Some("/assets/silver-palace/brand-logo.svg"));
        assert_eq!(sp.icon_image.as_deref(), Some("/assets/silver-palace/icon.png"));
        assert_eq!(sp.button_style, "silver_gold");

        drop(conn);
        let _ = std::fs::remove_dir_all(&tmp);
    }

    #[test]
    fn test_gb_mod_insert_and_apply_metadata() {
        let tmp = std::env::temp_dir().join(format!("fastmod_gbdb_test_{}", Uuid::new_v4()));
        let db_path = tmp.join("gb.db");
        let lib_dir = tmp.join("lib");
        let conn = init_db(&db_path, &lib_dir.to_string_lossy()).unwrap();
        let zzz = list_games(&conn).unwrap().into_iter().next().unwrap();

        let cat_id = ensure_gb_category(
            &conn,
            &zzz.id,
            Some(30334),
            "Belle",
            Some("https://images.gamebanana.com/img/ico/ModCategory/6880202023af0.png"),
            true,
            "角色",
        )
        .unwrap();

        let gb_mod = insert_gb_mod(
            &conn,
            "m-gb-1",
            &zzz.id,
            Some(&cat_id),
            "Belle Casual",
            "AuthorA",
            "1.0",
            "zzz/m-gb-1",
            Some("cover.jpg"),
            &["cover.jpg".into()],
            Some("https://gamebanana.com/mods/123"),
            123,
            Some("1700000000"),
        )
        .unwrap();
        assert_eq!(gb_mod.source_platform, "gamebanana");
        assert_eq!(gb_mod.source_mod_id, Some(123));
        assert_eq!(gb_mod.category_id.as_deref(), Some(cat_id.as_str()));

        // Local mod enriched with GB metadata
        insert_mod(
            &conn,
            "m-local-1",
            &zzz.id,
            None,
            "OldLocalMod",
            false,
            "zzz/m-local-1",
            None,
            None,
            &[],
        )
        .unwrap();
        let enriched = apply_gb_metadata_to_mod(
            &conn,
            "m-local-1",
            "DannTheMann",
            "1.2",
            Some(&cat_id),
            Some("new_cover.jpg"),
            &["new_cover.jpg".into(), "shot2.jpg".into()],
            Some("https://gamebanana.com/mods/751054"),
            751054,
            Some("1797404261"),
        )
        .unwrap();
        assert_eq!(enriched.author, "DannTheMann");
        assert_eq!(enriched.cover_image.as_deref(), Some("new_cover.jpg"));
        assert_eq!(enriched.preview_images.len(), 2);
        assert_eq!(enriched.source_mod_id, Some(751054));

        drop(conn);
        let _ = std::fs::remove_dir_all(&tmp);
    }

    #[test]
    fn test_translation_cache_roundtrip_and_clear() {
        let tmp = std::env::temp_dir().join(format!("fastmod_tcache_test_{}", Uuid::new_v4()));
        let db_path = tmp.join("tcache.db");
        let lib_dir = tmp.join("lib");
        let conn = init_db(&db_path, &lib_dir.to_string_lossy()).unwrap();

        assert!(get_cached_translation(&conn, "Hide UID").unwrap().is_none());
        save_cached_translation(&conn, "Hide UID", "隐藏 UID", "MyMemory").unwrap();

        let hit = get_cached_translation(&conn, "Hide UID").unwrap().unwrap();
        assert_eq!(hit.text, "隐藏 UID");
        assert_eq!(hit.provider, "MyMemory");
        assert!(hit.from_cache);

        let cleared = clear_translation_cache(&conn).unwrap();
        assert_eq!(cleared, 1);
        assert!(get_cached_translation(&conn, "Hide UID").unwrap().is_none());

        drop(conn);
        let _ = std::fs::remove_dir_all(&tmp);
    }

    #[test]
    fn test_gb_favorites_and_history_roundtrip() {
        let tmp = std::env::temp_dir().join(format!("fastmod_gbsaved_test_{}", Uuid::new_v4()));
        let db_path = tmp.join("saved.db");
        let lib_dir = tmp.join("lib");
        let conn = init_db(&db_path, &lib_dir.to_string_lossy()).unwrap();
        let zzz = list_games(&conn).unwrap().into_iter().next().unwrap();

        let make_item = |id: i64, name: &str| GbSavedMod {
            game_id: zzz.id.clone(),
            gb_mod_id: id,
            section: "Mod".into(),
            name: name.into(),
            author: "Author".into(),
            likes: 10,
            views: 200,
            date_added: 1700000000,
            date_modified: 1700001000,
            profile_url: format!("https://gamebanana.com/mods/{id}"),
            thumbnail_url: Some("https://img/thumb.jpg".into()),
            cover_url: Some("https://img/full.jpg".into()),
            category_name: Some("Belle".into()),
            has_nsfw: false,
            timestamp: String::new(),
        };

        let first = make_item(101, "Skirt Mod");
        assert!(toggle_gb_favorite(&conn, &first).unwrap());
        assert_eq!(list_gb_favorites(&conn, &zzz.id).unwrap().len(), 1);
        assert!(!toggle_gb_favorite(&conn, &first).unwrap());
        assert_eq!(list_gb_favorites(&conn, &zzz.id).unwrap().len(), 0);

        record_gb_history(&conn, &make_item(1, "One"), 2).unwrap();
        record_gb_history(&conn, &make_item(2, "Two"), 2).unwrap();
        record_gb_history(&conn, &make_item(3, "Three"), 2).unwrap();
        let hist = list_gb_history(&conn, &zzz.id, 10).unwrap();
        assert_eq!(hist.len(), 2);

        remove_gb_history_item(&conn, &zzz.id, hist[0].gb_mod_id, "Mod").unwrap();
        assert_eq!(list_gb_history(&conn, &zzz.id, 10).unwrap().len(), 1);

        clear_gb_history(&conn, &zzz.id).unwrap();
        assert_eq!(list_gb_history(&conn, &zzz.id, 10).unwrap().len(), 0);

        drop(conn);
        let _ = std::fs::remove_dir_all(&tmp);
    }
}

