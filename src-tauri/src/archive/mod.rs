use crate::error::{AppError, AppResult};
use std::fs::File;
use std::path::{Path, PathBuf};
use std::process::Command;
use walkdir::WalkDir;
use zip::ZipArchive;

const IMAGE_EXTS: &[&str] = &["png", "jpg", "jpeg", "webp", "gif"];
const COVER_KEYWORDS: &[&str] = &["cover", "preview", "thumb", "thumbnail", "screenshot"];
const COVER_BLACKLIST: &[&str] = &[
    "help", "overlay", "menu", "toggle", "hud", "keybind", "controls", "keymap",
    "lightmap", "normal", "diffuse", "mask", "shadow", "uv", "lut", "palette", "font", "icon",
];

#[derive(Debug, Clone)]
pub struct ExtractedModInfo {
    pub mod_name: String,
    pub cover_image: Option<String>,
    pub preview_images: Vec<String>,
}

pub fn is_image_file(path: &Path) -> bool {
    path.extension()
        .and_then(|e| e.to_str())
        .map(|e| IMAGE_EXTS.contains(&e.to_ascii_lowercase().as_str()))
        .unwrap_or(false)
}

pub fn copy_dir_recursive(src: &Path, dst: &Path) -> AppResult<()> {
    std::fs::create_dir_all(dst)?;
    for entry in std::fs::read_dir(src)? {
        let entry = entry?;
        let file_type = entry.file_type()?;
        let target = dst.join(entry.file_name());
        if file_type.is_dir() {
            copy_dir_recursive(&entry.path(), &target)?;
        } else {
            std::fs::copy(entry.path(), target)?;
        }
    }
    Ok(())
}

/// Unwraps redundant single-subdirectory nesting inside `files_dir`.
/// For example: `files_dir/MyMod_v1/actual_files...` -> `files_dir/actual_files...`
pub fn smart_unwrap(files_dir: &Path) -> AppResult<()> {
    loop {
        let mut dirs = Vec::new();
        let mut files = Vec::new();
        for entry in std::fs::read_dir(files_dir)? {
            let entry = entry?;
            let path = entry.path();
            if path.is_dir() {
                dirs.push(path);
            } else {
                files.push(path);
            }
        }
        if dirs.len() == 1 && files.is_empty() {
            let only_dir = &dirs[0];
            // Move children to a temporary staging name first to avoid same-name conflicts
            let tmp_dir = files_dir.join(format!("__unwrap_tmp_{}", uuid::Uuid::new_v4()));
            std::fs::rename(only_dir, &tmp_dir)?;
            for child in std::fs::read_dir(&tmp_dir)? {
                let child = child?;
                let dest = files_dir.join(child.file_name());
                std::fs::rename(child.path(), dest)?;
            }
            std::fs::remove_dir_all(&tmp_dir)?;
        } else {
            break;
        }
    }
    Ok(())
}

/// Scans `files_dir` for preview images, copies up to 12 into `media_dir`,
/// and chooses the best cover image (matching keywords or largest file).
pub fn collect_preview_images(
    files_dir: &Path,
    media_dir: &Path,
) -> AppResult<(Option<String>, Vec<String>)> {
    std::fs::create_dir_all(media_dir)?;
    let mut found: Vec<(PathBuf, u64, bool)> = Vec::new();

    for entry in WalkDir::new(files_dir).into_iter().filter_map(Result::ok) {
        if entry.file_type().is_file() {
            let p = entry.path().to_path_buf();
            if is_image_file(&p) {
                let size = entry.metadata().map(|m| m.len()).unwrap_or(0);
                let rel_lower = p
                    .strip_prefix(files_dir)
                    .unwrap_or(&p)
                    .to_string_lossy()
                    .to_ascii_lowercase();
                let stem = p
                    .file_stem()
                    .and_then(|s| s.to_str())
                    .unwrap_or("")
                    .to_ascii_lowercase();
                let keyword_hit = COVER_KEYWORDS.iter().any(|k| stem.contains(k));
                // Check blacklist on stem and parent folder names (unless explicitly named cover/preview)
                let blacklisted = !keyword_hit
                    && COVER_BLACKLIST.iter().any(|b| {
                        stem.contains(b)
                            || rel_lower
                                .split(['/', '\\'])
                                .any(|seg| seg == *b || seg.starts_with(&format!("{b}_")))
                    });
                if !blacklisted {
                    found.push((p, size, keyword_hit));
                }
            }
        }
    }

    // Prioritize keyword match first, then largest file size
    found.sort_by(|a, b| b.2.cmp(&a.2).then_with(|| b.1.cmp(&a.1)));

    let mut preview_paths = Vec::new();
    for (idx, (src, _, _)) in found.into_iter().take(12).enumerate() {
        let ext = src
            .extension()
            .and_then(|e| e.to_str())
            .unwrap_or("png")
            .to_ascii_lowercase();
        let dest = media_dir.join(format!("preview_{idx}.{ext}"));
        std::fs::copy(&src, &dest)?;
        preview_paths.push(dest.to_string_lossy().to_string());
    }

    let cover = preview_paths.first().cloned();
    Ok((cover, preview_paths))
}

pub fn remove_dir_all_force(path: &Path) -> AppResult<()> {
    if !path.exists() {
        return Ok(());
    }
    for entry in WalkDir::new(path).into_iter().filter_map(Result::ok) {
        if let Ok(meta) = entry.metadata() {
            let mut perms = meta.permissions();
            if perms.readonly() {
                perms.set_readonly(false);
                let _ = std::fs::set_permissions(entry.path(), perms);
            }
        }
    }
    std::fs::remove_dir_all(path)?;
    Ok(())
}

pub fn sanitize_zip_rel_path(rel: &Path) -> PathBuf {
    let mut clean = PathBuf::new();
    for comp in rel.components() {
        if let std::path::Component::Normal(seg) = comp {
            clean.push(crate::deployer::sanitize_filename(&seg.to_string_lossy()));
        }
    }
    clean
}

fn extract_zip(src: &Path, files_dir: &Path) -> AppResult<()> {
    let file = File::open(src)?;
    let mut archive = ZipArchive::new(file)?;
    for i in 0..archive.len() {
        let mut entry = archive.by_index(i)?;
        let Some(raw_rel) = entry.enclosed_name().map(|p| p.to_path_buf()) else {
            continue;
        };
        let rel_path = sanitize_zip_rel_path(&raw_rel);
        if rel_path.as_os_str().is_empty() {
            continue;
        }
        let out_path = files_dir.join(rel_path);
        if entry.is_dir() {
            std::fs::create_dir_all(&out_path)?;
        } else {
            if let Some(parent) = out_path.parent() {
                std::fs::create_dir_all(parent)?;
            }
            let mut outfile = File::create(&out_path)?;
            std::io::copy(&mut entry, &mut outfile)?;
        }
    }
    Ok(())
}

fn extract_7z(src: &Path, files_dir: &Path) -> AppResult<()> {
    sevenz_rust::decompress_file(src, files_dir)
        .map_err(|e| AppError::SevenZ(e.to_string()))?;
    Ok(())
}

#[cfg(target_os = "windows")]
fn configure_hidden_cmd(cmd: &mut Command) {
    use std::os::windows::process::CommandExt;
    const CREATE_NO_WINDOW: u32 = 0x08000000;
    cmd.creation_flags(CREATE_NO_WINDOW);
}

#[cfg(not(target_os = "windows"))]
fn configure_hidden_cmd(_cmd: &mut Command) {}

fn find_rar_extractor() -> Option<(PathBuf, &'static str)> {
    let mut candidates: Vec<(String, &'static str)> = vec![
        ("7z.exe".into(), "7z"),
        (r"C:\Program Files\7-Zip\7z.exe".into(), "7z"),
        (r"C:\Program Files (x86)\7-Zip\7z.exe".into(), "7z"),
        ("UnRAR.exe".into(), "unrar"),
        (r"C:\Program Files\WinRAR\UnRAR.exe".into(), "unrar"),
        (r"C:\Program Files\WinRAR\WinRAR.exe".into(), "winrar"),
    ];
    if let Ok(pw64) = std::env::var("ProgramW6432") {
        candidates.push((format!(r"{pw64}\7-Zip\7z.exe"), "7z"));
        candidates.push((format!(r"{pw64}\WinRAR\UnRAR.exe"), "unrar"));
    }
    if let Ok(local) = std::env::var("LOCALAPPDATA") {
        candidates.push((format!(r"{local}\Programs\7-Zip\7z.exe"), "7z"));
    }

    for (cmd, kind) in candidates {
        let p = PathBuf::from(&cmd);
        if p.is_absolute() {
            if p.exists() {
                return Some((p, kind));
            }
        } else {
            let mut probe = Command::new(&cmd);
            probe.arg("--help");
            configure_hidden_cmd(&mut probe);
            if probe.output().is_ok() {
                return Some((p, kind));
            }
        }
    }
    None
}

fn extract_rar(src: &Path, files_dir: &Path) -> AppResult<()> {
    let Some((exe, kind)) = find_rar_extractor() else {
        return Err(AppError::Operation(
            "检测到 .rar 压缩包，但系统未找到 7-Zip 或 WinRAR。请先安装 7-Zip/WinRAR，或手动解压后直接拖入文件夹。".to_string(),
        ));
    };

    let mut command = Command::new(exe);
    match kind {
        "7z" => {
            command
                .arg("x")
                .arg("-y")
                .arg(format!("-o{}", files_dir.display()))
                .arg(src);
        }
        "unrar" | "winrar" => {
            command.arg("x").arg("-o+").arg("-y").arg(src).arg(files_dir);
        }
        _ => unreachable!(),
    }
    configure_hidden_cmd(&mut command);
    let output = command.output()?;

    if !output.status.success() {
        let stderr = String::from_utf8_lossy(&output.stderr);
        return Err(AppError::Operation(format!("RAR 解压失败: {stderr}")));
    }
    Ok(())
}

pub fn derive_mod_name(src: &Path) -> String {
    let raw = if src.is_dir() {
        src.file_name().and_then(|s| s.to_str()).unwrap_or("New Mod")
    } else {
        src.file_stem().and_then(|s| s.to_str()).unwrap_or("New Mod")
    };
    let stripped = raw
        .strip_prefix("DISABLED_")
        .or_else(|| raw.strip_prefix("disabled_"))
        .unwrap_or(raw);
    if stripped.trim().is_empty() {
        "New Mod".to_string()
    } else {
        stripped.trim().to_string()
    }
}

pub fn import_path_to_dir(
    src: &Path,
    files_dir: &Path,
    media_dir: &Path,
) -> AppResult<ExtractedModInfo> {
    if !src.exists() {
        return Err(AppError::NotFound(format!("路径不存在: {}", src.display())));
    }
    std::fs::create_dir_all(files_dir)?;
    std::fs::create_dir_all(media_dir)?;

    if src.is_dir() {
        copy_dir_recursive(src, files_dir)?;
    } else {
        let ext = src
            .extension()
            .and_then(|e| e.to_str())
            .unwrap_or("")
            .to_ascii_lowercase();
        match ext.as_str() {
            "zip" => extract_zip(src, files_dir)?,
            "7z" => extract_7z(src, files_dir)?,
            "rar" => extract_rar(src, files_dir)?,
            "pak" | "ucas" | "utoc" | "ini" => {
                let name = src.file_name().ok_or_else(|| {
                    AppError::Operation("无效的文件名".to_string())
                })?;
                std::fs::copy(src, files_dir.join(name))?;
            }
            _ => {
                return Err(AppError::Operation(format!(
                    "不支持的文件类型「.{ext}」，请拖入 .zip / .7z / .rar / .pak 或 Mod 文件夹"
                )));
            }
        }
    }

    smart_unwrap(files_dir)?;
    let (cover_image, preview_images) = collect_preview_images(files_dir, media_dir)?;

    Ok(ExtractedModInfo {
        mod_name: derive_mod_name(src),
        cover_image,
        preview_images,
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::io::Write;
    use zip::write::SimpleFileOptions;

    #[test]
    fn test_zip_extract_smart_unwrap_and_preview_images() {
        let tmp = std::env::temp_dir().join(format!("fastmod_arch_test_{}", uuid::Uuid::new_v4()));
        std::fs::create_dir_all(&tmp).unwrap();
        let zip_path = tmp.join("Miyabi_Skin.zip");
        {
            let file = File::create(&zip_path).unwrap();
            let mut zw = zip::ZipWriter::new(file);
            let opts = SimpleFileOptions::default();
            zw.start_file("NestedRoot/InnerFolder/mod.ini", opts).unwrap();
            zw.write_all(b"[TextureOverride]\nhash = 12345678\n").unwrap();
            zw.start_file("NestedRoot/InnerFolder/preview_shot.png", opts).unwrap();
            zw.write_all(b"fake-png-bytes").unwrap();
            zw.finish().unwrap();
        }

        let files_dir = tmp.join("files");
        let media_dir = tmp.join("media");
        let info = import_path_to_dir(&zip_path, &files_dir, &media_dir).unwrap();

        assert_eq!(info.mod_name, "Miyabi_Skin");
        // Smart unwrap should collapse NestedRoot/InnerFolder directly into files_dir
        assert!(files_dir.join("mod.ini").is_file());
        assert!(!files_dir.join("NestedRoot").exists());
        assert!(info.cover_image.is_some());
        assert_eq!(info.preview_images.len(), 1);

        let _ = std::fs::remove_dir_all(&tmp);
    }

    #[test]
    fn test_cover_blacklist_skips_help_overlay() {
        let tmp = std::env::temp_dir().join(format!("fastmod_blk_test_{}", uuid::Uuid::new_v4()));
        let files_dir = tmp.join("files");
        let media_dir = tmp.join("media");
        std::fs::create_dir_all(files_dir.join("Help")).unwrap();
        std::fs::write(files_dir.join("Help").join("keybinds_screen.png"), b"wireframe").unwrap();
        std::fs::write(files_dir.join("toggle_menu_overlay.png"), b"menu").unwrap();
        std::fs::write(files_dir.join("body_diffuse.png"), b"tex").unwrap();

        let (cover, previews) = collect_preview_images(&files_dir, &media_dir).unwrap();
        assert!(cover.is_none());
        assert!(previews.is_empty());

        let _ = std::fs::remove_dir_all(&tmp);
    }

    #[test]
    fn test_sanitize_zip_rel_path() {
        let dirty = Path::new("Author:Mod/CON/skin?v1*.ini");
        let cleaned = sanitize_zip_rel_path(dirty);
        assert_eq!(cleaned, PathBuf::from("Author_Mod").join("mod_CON").join("skin_v1_.ini"));
    }
}

