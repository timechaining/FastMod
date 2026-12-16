use super::{deploy_dir_junction_or_copy, remove_junction_safely, sanitize_filename};
use crate::error::{AppError, AppResult};
use std::path::{Path, PathBuf};
use walkdir::WalkDir;

const PAK_EXTS: &[&str] = &["pak", "ucas", "utoc"];
const IMAGE_EXTS: &[&str] = &["png", "jpg", "jpeg", "webp", "gif", "bmp"];

fn is_ext(path: &Path, list: &[&str]) -> bool {
    path.extension()
        .and_then(|e| e.to_str())
        .map(|e| list.contains(&e.to_ascii_lowercase().as_str()))
        .unwrap_or(false)
}

pub fn deploy(
    target_dir: &Path,
    deploy_mode: &str,
    mod_id: &str,
    mod_name: &str,
    mod_files_dir: &Path,
) -> AppResult<String> {
    if deploy_mode != "flat_link" {
        return deploy_dir_junction_or_copy(target_dir, mod_id, mod_name, mod_files_dir);
    }

    // flat_link mode: hardlink (or copy across drives) .pak/.ucas/.utoc directly into target_dir
    let mut candidates: Vec<PathBuf> = Vec::new();
    let mut fallback_non_images: Vec<PathBuf> = Vec::new();
    for entry in WalkDir::new(mod_files_dir).into_iter().filter_map(Result::ok) {
        if entry.file_type().is_file() {
            let p = entry.path().to_path_buf();
            if is_ext(&p, PAK_EXTS) {
                candidates.push(p);
            } else if !is_ext(&p, IMAGE_EXTS) {
                fallback_non_images.push(p);
            }
        }
    }
    let files = if candidates.is_empty() {
        fallback_non_images
    } else {
        candidates
    };
    if files.is_empty() {
        return Err(AppError::Operation(
            "未在 Mod 目录内找到可部署的 .pak/.ucas/.utoc 或资源文件".to_string(),
        ));
    }

    let short_id: String = mod_id.chars().filter(|c| *c != '-').take(6).collect();
    let mut deployed_names: Vec<String> = Vec::new();

    for src in files {
        let orig_name = src
            .file_name()
            .and_then(|n| n.to_str())
            .unwrap_or("mod.pak");
        let mut dest_name = sanitize_filename(orig_name);
        let mut dest_path = target_dir.join(&dest_name);
        if dest_path.exists() {
            dest_name = format!("__FM_{}_{}", short_id, dest_name);
            dest_path = target_dir.join(&dest_name);
        }
        if std::fs::hard_link(&src, &dest_path).is_err() {
            std::fs::copy(&src, &dest_path)?;
        }
        deployed_names.push(dest_name);
    }

    Ok(serde_json::to_string(&deployed_names)?)
}

pub fn undeploy(target_dir: &Path, deploy_mode: &str, deployed_name: &str) -> AppResult<()> {
    // Support cleaning up flat_link JSON array regardless of current deploy_mode (in case user switched mode)
    if deployed_name.trim_start().starts_with('[') {
        if let Ok(names) = serde_json::from_str::<Vec<String>>(deployed_name) {
            for name in names {
                let p = target_dir.join(&name);
                if p.is_file() {
                    let _ = std::fs::remove_file(&p);
                }
            }
            return Ok(());
        }
    }

    let link_path = target_dir.join(deployed_name);
    if deploy_mode == "flat_link" && link_path.is_file() {
        let _ = std::fs::remove_file(&link_path);
        return Ok(());
    }
    remove_junction_safely(&link_path)
}
