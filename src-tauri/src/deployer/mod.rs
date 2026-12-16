pub mod ue_pak;
pub mod xxmi;

use crate::error::{AppError, AppResult};
use crate::models::Game;
use std::path::Path;

pub fn sanitize_filename(name: &str) -> String {
    let sanitized: String = name
        .chars()
        .map(|c| match c {
            '<' | '>' | ':' | '"' | '/' | '\\' | '|' | '?' | '*' => '_',
            c if c.is_control() => '_',
            c => c,
        })
        .collect();
    let trimmed = sanitized.trim_matches(|c: char| c == '.' || c.is_whitespace());
    let base = if trimmed.is_empty() {
        "mod".to_string()
    } else {
        trimmed.chars().take(60).collect()
    };

    // Guard Windows reserved DOS device names (CON, PRN, AUX, NUL, COM1..9, LPT1..9)
    let stem = base.split('.').next().unwrap_or("");
    let upper = stem.to_ascii_uppercase();
    let is_reserved = matches!(upper.as_str(), "CON" | "PRN" | "AUX" | "NUL")
        || (upper.len() == 4
            && (upper.starts_with("COM") || upper.starts_with("LPT"))
            && upper.as_bytes()[3].is_ascii_digit());
    if is_reserved {
        format!("mod_{base}")
    } else {
        base
    }
}

pub fn make_junction_name(mod_id: &str, mod_name: &str) -> String {
    let short_id: String = mod_id.chars().filter(|c| *c != '-').take(6).collect();
    format!("__FM_{}_{}", short_id, sanitize_filename(mod_name))
}

pub fn make_copy_fallback_name(mod_id: &str, mod_name: &str) -> String {
    let short_id: String = mod_id.chars().filter(|c| *c != '-').take(6).collect();
    format!("__FMCPY_{}_{}", short_id, sanitize_filename(mod_name))
}

fn strip_verbatim_prefix(path: &Path) -> std::path::PathBuf {
    let s = path.to_string_lossy();
    if let Some(unc) = s.strip_prefix(r"\\?\UNC\") {
        std::path::PathBuf::from(format!(r"\\{unc}"))
    } else if let Some(local) = s.strip_prefix(r"\\?\") {
        std::path::PathBuf::from(local)
    } else {
        path.to_path_buf()
    }
}

/// Deploys a mod folder via NTFS directory junction, falling back cleanly to a copy
/// on filesystems (e.g. exFAT / FAT32 / network shares) where junctions are unsupported.
pub fn deploy_dir_junction_or_copy(
    target_dir: &Path,
    mod_id: &str,
    mod_name: &str,
    mod_files_dir: &Path,
) -> AppResult<String> {
    let junction_name = make_junction_name(mod_id, mod_name);
    let link_path = target_dir.join(&junction_name);
    remove_junction_safely(&link_path)?;

    let copy_name = make_copy_fallback_name(mod_id, mod_name);
    let copy_path = target_dir.join(&copy_name);
    remove_junction_safely(&copy_path)?;

    let src_clean = strip_verbatim_prefix(
        &std::fs::canonicalize(mod_files_dir).unwrap_or_else(|_| mod_files_dir.to_path_buf()),
    );

    match junction::create(&src_clean, &link_path) {
        Ok(()) => {
            crate::logger::info(
                "deploy",
                format!("Junction deployed: {} -> {}", link_path.display(), src_clean.display()),
            );
            Ok(junction_name)
        }
        Err(e) => {
            crate::logger::warn(
                "deploy",
                format!("NTFS junction failed ({e}); falling back to copy deployment at {}", copy_path.display()),
            );
            crate::archive::copy_dir_recursive(&src_clean, &copy_path)?;
            Ok(copy_name)
        }
    }
}

/// Safely removes an NTFS junction or FastMOD-managed fallback copy (`__FMCPY_`)
/// without ever recursing into a real linked target directory.
pub fn remove_junction_safely(path: &Path) -> AppResult<()> {
    if !path.exists() && !junction::exists(path).unwrap_or(false) {
        return Ok(());
    }
    if junction::exists(path).unwrap_or(false) {
        junction::delete(path).map_err(|e| {
            AppError::Operation(format!("移除目录联接失败 ({}): {e}", path.display()))
        })?;
        if path.exists() {
            let _ = std::fs::remove_dir(path);
        }
        return Ok(());
    }
    // Check symlink metadata just in case
    if let Ok(meta) = std::fs::symlink_metadata(path) {
        if meta.file_type().is_symlink() {
            std::fs::remove_dir(path)?;
            return Ok(());
        }
    }
    // Only remove real directories explicitly created by our non-NTFS copy fallback
    let is_copy_fallback = path
        .file_name()
        .and_then(|n| n.to_str())
        .map(|n| n.starts_with("__FMCPY_"))
        .unwrap_or(false);
    if is_copy_fallback && path.is_dir() {
        crate::archive::remove_dir_all_force(path)?;
    }
    Ok(())
}

pub fn deploy_mod_files(
    game: &Game,
    mod_id: &str,
    mod_name: &str,
    mod_files_dir: &Path,
) -> AppResult<String> {
    if game.mods_target_dir.trim().is_empty() {
        return Err(AppError::InvalidConfig(format!(
            "请先在「{}」设置中配置目标 Mods 目录",
            game.name
        )));
    }
    let target_dir = Path::new(&game.mods_target_dir);
    std::fs::create_dir_all(target_dir)?;

    if !mod_files_dir.exists() {
        return Err(AppError::NotFound(format!(
            "Mod 仓库文件不存在: {}",
            mod_files_dir.display()
        )));
    }

    match game.deployer_type.as_str() {
        "xxmi" => xxmi::deploy(target_dir, mod_id, mod_name, mod_files_dir),
        "ue_pak" => ue_pak::deploy(target_dir, &game.deploy_mode, mod_id, mod_name, mod_files_dir),
        other => Err(AppError::InvalidConfig(format!("未知部署器类型: {other}"))),
    }
}

pub fn undeploy_mod_files(game: &Game, deployed_name: Option<&str>) -> AppResult<()> {
    let Some(deployed) = deployed_name.filter(|s| !s.trim().is_empty()) else {
        return Ok(());
    };
    if game.mods_target_dir.trim().is_empty() {
        return Ok(());
    }
    let target_dir = Path::new(&game.mods_target_dir);
    if !target_dir.exists() {
        return Ok(());
    }

    match game.deployer_type.as_str() {
        "xxmi" => xxmi::undeploy(target_dir, deployed),
        "ue_pak" => ue_pak::undeploy(target_dir, &game.deploy_mode, deployed),
        _ => Ok(()),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn dummy_game(deployer_type: &str, deploy_mode: &str, target_dir: &Path) -> Game {
        Game {
            id: "game1".into(),
            name: "TestGame".into(),
            slug: "test".into(),
            deployer_type: deployer_type.into(),
            deploy_mode: deploy_mode.into(),
            mods_target_dir: target_dir.to_string_lossy().to_string(),
            launcher_exe_path: "".into(),
            gamebanana_game_id: None,
            accent_color: "#D8FF2A".into(),
            cover_image: None,
            icon_image: None,
            title_logo_image: None,
            logo_position: "bottom-center".into(),
            brand_logo_image: None,
            button_style: "solid".into(),
            game_process_name: "".into(),
            subtitle: "".into(),
            sort_order: 0,
            created_at: "".into(),
        }
    }

    #[test]
    fn test_xxmi_junction_deploy_and_safe_undeploy() {
        let tmp = std::env::temp_dir().join(format!("fastmod_xxmi_test_{}", uuid::Uuid::new_v4()));
        let lib_files = tmp.join("lib").join("files");
        let target_dir = tmp.join("game_mods");
        std::fs::create_dir_all(&lib_files).unwrap();
        std::fs::write(lib_files.join("skin.ini"), "hash=abc").unwrap();

        let game = dummy_game("xxmi", "junction", &target_dir);
        let deployed = deploy_mod_files(&game, "12345678-abcd", "Miyabi Skin", &lib_files).unwrap();
        let link_path = target_dir.join(&deployed);
        assert!(junction::exists(&link_path).unwrap());
        assert!(link_path.join("skin.ini").is_file());

        // Undeploy must remove junction WITHOUT deleting library source files
        undeploy_mod_files(&game, Some(&deployed)).unwrap();
        assert!(!link_path.exists());
        assert!(lib_files.join("skin.ini").is_file());

        let _ = std::fs::remove_dir_all(&tmp);
    }

    #[test]
    fn test_ue_pak_junction_and_flat_link() {
        let tmp = std::env::temp_dir().join(format!("fastmod_ue_test_{}", uuid::Uuid::new_v4()));
        let lib_files = tmp.join("lib").join("files");
        let target_dir = tmp.join("paks_mods");
        std::fs::create_dir_all(&lib_files).unwrap();
        std::fs::write(lib_files.join("outfit_P.pak"), "pak-data").unwrap();
        std::fs::write(lib_files.join("outfit_P.ucas"), "ucas-data").unwrap();
        std::fs::write(lib_files.join("preview.png"), "png-data").unwrap();

        // Junction mode
        let game_j = dummy_game("ue_pak", "junction", &target_dir);
        let dep_j = deploy_mod_files(&game_j, "abcdef12", "SilverOutfit", &lib_files).unwrap();
        assert!(target_dir.join(&dep_j).join("outfit_P.pak").is_file());
        undeploy_mod_files(&game_j, Some(&dep_j)).unwrap();
        assert!(!target_dir.join(&dep_j).exists());
        assert!(lib_files.join("outfit_P.pak").is_file());

        // Flat link mode (only .pak/.ucas/.utoc deployed, not preview.png)
        let game_f = dummy_game("ue_pak", "flat_link", &target_dir);
        let dep_f = deploy_mod_files(&game_f, "abcdef12", "SilverOutfit", &lib_files).unwrap();
        assert!(target_dir.join("outfit_P.pak").is_file());
        assert!(target_dir.join("outfit_P.ucas").is_file());
        assert!(!target_dir.join("preview.png").exists());

        undeploy_mod_files(&game_f, Some(&dep_f)).unwrap();
        assert!(!target_dir.join("outfit_P.pak").exists());
        assert!(!target_dir.join("outfit_P.ucas").exists());
        assert!(lib_files.join("outfit_P.pak").is_file());

        let _ = std::fs::remove_dir_all(&tmp);
    }

    #[test]
    fn test_sanitize_filename_reserved_names_and_chars() {
        assert_eq!(sanitize_filename("CON"), "mod_CON");
        assert_eq!(sanitize_filename("aux.pak"), "mod_aux.pak");
        assert_eq!(sanitize_filename("com1"), "mod_com1");
        assert_eq!(sanitize_filename("normal_mod:v1?"), "normal_mod_v1_");
        assert_eq!(sanitize_filename("...  "), "mod");
    }
}

