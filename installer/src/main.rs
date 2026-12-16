#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use serde::{Deserialize, Serialize};
use std::fs::{self, File};
use std::io::{self, Read, Seek, SeekFrom, Write};
use std::path::{Component, Path, PathBuf};
use tauri::{Emitter, Manager};
use tauri_plugin_dialog::DialogExt;

const MAGIC: &[u8; 8] = b"FMODSFX1";
const FOOTER_LEN: u64 = 16;
const UNINSTALL_REG_KEY: &str = r"HKCU\Software\Microsoft\Windows\CurrentVersion\Uninstall\FastMod";

#[cfg(target_os = "windows")]
const CREATE_NO_WINDOW: u32 = 0x0800_0000;

fn hidden_command(program: &str) -> std::process::Command {
    #[allow(unused_mut)]
    let mut cmd = std::process::Command::new(program);
    #[cfg(target_os = "windows")]
    {
        use std::os::windows::process::CommandExt;
        cmd.creation_flags(CREATE_NO_WINDOW);
    }
    cmd
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
struct OverlayInfo {
    payload_offset: u64,
    payload_len: u64,
}

fn read_overlay_info(file: &mut File) -> Result<Option<OverlayInfo>, String> {
    let file_len = file
        .seek(SeekFrom::End(0))
        .map_err(|e| format!("Failed to seek installer binary: {e}"))?;
    if file_len < FOOTER_LEN {
        return Ok(None);
    }

    file.seek(SeekFrom::Start(file_len - FOOTER_LEN))
        .map_err(|e| format!("Failed to seek installer footer: {e}"))?;
    let mut footer = [0u8; 16];
    file.read_exact(&mut footer)
        .map_err(|e| format!("Failed to read installer footer: {e}"))?;

    if &footer[8..16] != MAGIC {
        return Ok(None);
    }

    let payload_len = u64::from_le_bytes(
        footer[0..8]
            .try_into()
            .map_err(|_| "Invalid footer slice".to_string())?,
    );
    let max_payload = file_len - FOOTER_LEN;
    if payload_len == 0 || payload_len > max_payload {
        return Err("Installer payload footer is corrupted (invalid length).".to_string());
    }

    Ok(Some(OverlayInfo {
        payload_offset: max_payload - payload_len,
        payload_len,
    }))
}

struct OffsetReader<R> {
    inner: R,
    start: u64,
    len: u64,
    pos: u64,
}

impl<R: Read + Seek> OffsetReader<R> {
    fn new(mut inner: R, start: u64, len: u64) -> io::Result<Self> {
        inner.seek(SeekFrom::Start(start))?;
        Ok(Self {
            inner,
            start,
            len,
            pos: 0,
        })
    }
}

impl<R: Read + Seek> Read for OffsetReader<R> {
    fn read(&mut self, buf: &mut [u8]) -> io::Result<usize> {
        if self.pos >= self.len {
            return Ok(0);
        }
        let remaining = (self.len - self.pos) as usize;
        let to_read = buf.len().min(remaining);
        self.inner.seek(SeekFrom::Start(self.start + self.pos))?;
        let n = self.inner.read(&mut buf[..to_read])?;
        self.pos += n as u64;
        Ok(n)
    }
}

impl<R: Read + Seek> Seek for OffsetReader<R> {
    fn seek(&mut self, pos: SeekFrom) -> io::Result<u64> {
        let base: i128 = match pos {
            SeekFrom::Start(n) => n as i128,
            SeekFrom::End(n) => self.len as i128 + n as i128,
            SeekFrom::Current(n) => self.pos as i128 + n as i128,
        };
        if base < 0 {
            return Err(io::Error::new(
                io::ErrorKind::InvalidInput,
                "Invalid seek before start of embedded payload",
            ));
        }
        let clamped = (base as u64).min(self.len);
        self.pos = clamped;
        self.inner.seek(SeekFrom::Start(self.start + clamped))?;
        Ok(clamped)
    }
}

#[derive(Debug, Clone, Serialize)]
struct InstallerState {
    mode: String,
    version: String,
    default_dir: String,
    data_dir: String,
    existing_install: bool,
    payload_size_mb: f64,
}

#[derive(Debug, Clone, Deserialize)]
struct InstallOptions {
    install_dir: String,
    desktop_shortcut: bool,
    start_menu_shortcut: bool,
}

#[derive(Debug, Clone, Serialize)]
struct InstallResult {
    install_dir: String,
    exe_path: String,
}

#[derive(Debug, Clone, Serialize)]
struct ProgressEvent {
    percent: u8,
    stage_key: String,
    detail: String,
}

fn emit_progress(app: &tauri::AppHandle, percent: u8, stage_key: &str, detail: impl Into<String>) {
    let _ = app.emit(
        "installer:progress",
        ProgressEvent {
            percent: percent.min(100),
            stage_key: stage_key.to_string(),
            detail: detail.into(),
        },
    );
}

fn default_install_dir() -> PathBuf {
    if let Ok(local_app_data) = std::env::var("LOCALAPPDATA") {
        let trimmed = local_app_data.trim();
        if !trimmed.is_empty() {
            return PathBuf::from(trimmed).join("FastMod");
        }
    }
    if let Ok(user_profile) = std::env::var("USERPROFILE") {
        return PathBuf::from(user_profile)
            .join("AppData")
            .join("Local")
            .join("FastMod");
    }
    PathBuf::from(r"C:\FastMod")
}

fn app_data_dir() -> PathBuf {
    if let Ok(app_data) = std::env::var("APPDATA") {
        let trimmed = app_data.trim();
        if !trimmed.is_empty() {
            return PathBuf::from(trimmed).join("com.fastmod.app");
        }
    }
    PathBuf::from(r"C:\Users\Public\com.fastmod.app")
}

fn sanitize_archive_rel_path(name: &str) -> Option<PathBuf> {
    let mut out = PathBuf::new();
    for comp in Path::new(name).components() {
        match comp {
            Component::Normal(part) => out.push(part),
            Component::CurDir => {}
            Component::ParentDir | Component::RootDir | Component::Prefix(_) => return None,
        }
    }
    if out.as_os_str().is_empty() {
        None
    } else {
        Some(out)
    }
}

fn map_write_error(err: io::Error, target: &Path) -> String {
    if err.raw_os_error() == Some(32) || err.raw_os_error() == Some(5) {
        return format!(
            "Cannot write {} — please close running FastMod windows or pick another folder ({})",
            target.display(),
            err
        );
    }
    format!("Failed to write {}: {}", target.display(), err)
}

fn create_windows_shortcut(
    lnk_path: &Path,
    target_path: &Path,
    work_dir: &Path,
    description: &str,
) -> Result<(), String> {
    if let Some(parent) = lnk_path.parent() {
        fs::create_dir_all(parent)
            .map_err(|e| format!("Failed to create shortcut folder: {e}"))?;
    }

    let ps_script = r#"
$ErrorActionPreference = 'Stop'
$ws = New-Object -ComObject WScript.Shell
$sc = $ws.CreateShortcut($env:FM_LNK_PATH)
$sc.TargetPath = $env:FM_TARGET_PATH
$sc.WorkingDirectory = $env:FM_WORK_DIR
$sc.IconLocation = "$($env:FM_TARGET_PATH),0"
$sc.Description = $env:FM_DESC
$sc.Save()
"#;

    let output = hidden_command("powershell.exe")
        .args([
            "-NoProfile",
            "-NonInteractive",
            "-WindowStyle",
            "Hidden",
            "-Command",
            ps_script,
        ])
        .env("FM_LNK_PATH", lnk_path)
        .env("FM_TARGET_PATH", target_path)
        .env("FM_WORK_DIR", work_dir)
        .env("FM_DESC", description)
        .output()
        .map_err(|e| format!("Failed to launch PowerShell for shortcut creation: {e}"))?;

    if !output.status.success() {
        let stderr = String::from_utf8_lossy(&output.stderr);
        return Err(format!("Shortcut creation failed: {}", stderr.trim()));
    }
    Ok(())
}

fn get_known_shortcut_paths() -> (Option<PathBuf>, Option<PathBuf>) {
    let ps_script = r#"
Write-Output ([Environment]::GetFolderPath('Desktop'))
Write-Output ([Environment]::GetFolderPath('Programs'))
"#;

    if let Ok(output) = hidden_command("powershell.exe")
        .args([
            "-NoProfile",
            "-NonInteractive",
            "-WindowStyle",
            "Hidden",
            "-Command",
            ps_script,
        ])
        .output()
    {
        if output.status.success() {
            let stdout = String::from_utf8_lossy(&output.stdout);
            let mut lines = stdout.lines().map(str::trim).filter(|s| !s.is_empty());
            let desktop = lines
                .next()
                .map(|p| PathBuf::from(p).join("FastMod.lnk"));
            let programs = lines
                .next()
                .map(|p| PathBuf::from(p).join("FastMod").join("FastMod.lnk"));
            return (desktop, programs);
        }
    }

    let user_profile = std::env::var("USERPROFILE").ok().map(PathBuf::from);
    let app_data = std::env::var("APPDATA").ok().map(PathBuf::from);
    let desktop = user_profile.map(|p| p.join("Desktop").join("FastMod.lnk"));
    let programs = app_data.map(|p| {
        p.join("Microsoft")
            .join("Windows")
            .join("Start Menu")
            .join("Programs")
            .join("FastMod")
            .join("FastMod.lnk")
    });
    (desktop, programs)
}

fn register_uninstall_entry(
    install_dir: &Path,
    exe_path: &Path,
    uninstall_exe: &Path,
    estimated_kb: u64,
) -> Result<(), String> {
    let version = env!("CARGO_PKG_VERSION");
    let uninstall_cmd = format!("\"{}\" --uninstall", uninstall_exe.display());
    let size_str = estimated_kb.max(1024).to_string();
    let install_loc = install_dir.to_string_lossy().to_string();
    let icon_loc = exe_path.to_string_lossy().to_string();

    let entries: [(&str, &str, &str); 9] = [
        ("DisplayName", "REG_SZ", "FastMod"),
        ("DisplayVersion", "REG_SZ", version),
        ("Publisher", "REG_SZ", "xinghedu"),
        ("InstallLocation", "REG_SZ", &install_loc),
        ("DisplayIcon", "REG_SZ", &icon_loc),
        ("UninstallString", "REG_SZ", &uninstall_cmd),
        ("NoModify", "REG_DWORD", "1"),
        ("NoRepair", "REG_DWORD", "1"),
        ("EstimatedSize", "REG_DWORD", &size_str),
    ];

    for (name, reg_type, value) in entries {
        let output = hidden_command("reg.exe")
            .args([
                "add",
                UNINSTALL_REG_KEY,
                "/v",
                name,
                "/t",
                reg_type,
                "/d",
                value,
                "/f",
            ])
            .output()
            .map_err(|e| format!("Failed to invoke reg.exe: {e}"))?;

        if !output.status.success() {
            let stderr = String::from_utf8_lossy(&output.stderr);
            return Err(format!("Registry write failed ({name}): {}", stderr.trim()));
        }
    }

    Ok(())
}

#[tauri::command]
fn get_installer_state() -> Result<InstallerState, String> {
    let has_uninstall_flag = std::env::args().any(|a| a.eq_ignore_ascii_case("--uninstall"));
    let exe_path =
        std::env::current_exe().map_err(|e| format!("Failed to resolve installer path: {e}"))?;
    let mut exe_file =
        File::open(&exe_path).map_err(|e| format!("Failed to open installer binary: {e}"))?;
    let overlay = read_overlay_info(&mut exe_file)?;

    let mode = if has_uninstall_flag || overlay.is_none() {
        "uninstall".to_string()
    } else {
        "install".to_string()
    };

    let def_dir = if mode == "uninstall" {
        exe_path
            .parent()
            .map(Path::to_path_buf)
            .unwrap_or_else(default_install_dir)
    } else {
        default_install_dir()
    };

    let existing_install = def_dir.join("FastMod.exe").exists();
    let payload_size_mb = overlay
        .map(|o| (o.payload_len as f64 / (1024.0 * 1024.0) * 10.0).round() / 10.0)
        .unwrap_or(0.0);

    Ok(InstallerState {
        mode,
        version: env!("CARGO_PKG_VERSION").to_string(),
        default_dir: def_dir.to_string_lossy().to_string(),
        data_dir: app_data_dir().to_string_lossy().to_string(),
        existing_install,
        payload_size_mb,
    })
}

#[tauri::command]
async fn pick_install_dir(app: tauri::AppHandle, current: String) -> Option<String> {
    tauri::async_runtime::spawn_blocking(move || {
        let mut builder = app.dialog().file().set_title("Select Install Folder");
        let cur_path = PathBuf::from(&current);
        if cur_path.exists() {
            builder = builder.set_directory(&cur_path);
        } else if let Some(parent) = cur_path.parent() {
            if parent.exists() {
                builder = builder.set_directory(parent);
            }
        }

        let picked = builder.blocking_pick_folder()?;
        let path = picked.into_path().ok()?;
        let ends_with_fastmod = path
            .file_name()
            .and_then(|s| s.to_str())
            .map(|s| s.eq_ignore_ascii_case("FastMod"))
            .unwrap_or(false);

        if !ends_with_fastmod {
            let is_non_empty = fs::read_dir(&path)
                .map(|mut d| d.next().is_some())
                .unwrap_or(false);
            if is_non_empty {
                return Some(path.join("FastMod").to_string_lossy().to_string());
            }
        }

        Some(path.to_string_lossy().to_string())
    })
    .await
    .ok()
    .flatten()
}

#[tauri::command]
async fn run_install(
    app: tauri::AppHandle,
    opts: InstallOptions,
) -> Result<InstallResult, String> {
    tauri::async_runtime::spawn_blocking(move || run_install_blocking(&app, opts))
        .await
        .map_err(|e| format!("Install task failed: {e}"))?
}

fn run_install_blocking(
    app: &tauri::AppHandle,
    opts: InstallOptions,
) -> Result<InstallResult, String> {
    let install_dir = PathBuf::from(opts.install_dir.trim());
    if install_dir.as_os_str().is_empty() {
        return Err("Install path cannot be empty.".to_string());
    }

    emit_progress(app, 4, "preparing", install_dir.to_string_lossy());
    fs::create_dir_all(&install_dir)
        .map_err(|e| format!("Cannot create install folder {}: {}", install_dir.display(), e))?;

    let probe = install_dir.join(".fastmod_write_probe");
    fs::write(&probe, b"ok")
        .map_err(|e| format!("Install folder is not writable ({}): {}", install_dir.display(), e))?;
    let _ = fs::remove_file(&probe);

    let self_exe =
        std::env::current_exe().map_err(|e| format!("Failed to locate installer binary: {e}"))?;
    let mut exe_file =
        File::open(&self_exe).map_err(|e| format!("Failed to open installer binary: {e}"))?;
    let overlay = read_overlay_info(&mut exe_file)?
        .ok_or_else(|| "Embedded FastMod payload was not found inside this setup file.".to_string())?;

    emit_progress(app, 8, "extracting", "FastMod.exe");

    let reader = OffsetReader::new(
        File::open(&self_exe).map_err(|e| format!("Failed to reopen installer binary: {e}"))?,
        overlay.payload_offset,
        overlay.payload_len,
    )
    .map_err(|e| format!("Failed to read embedded archive: {e}"))?;

    let mut archive = zip::ZipArchive::new(reader)
        .map_err(|e| format!("Embedded archive is invalid or corrupted: {e}"))?;

    let mut total_uncompressed: u64 = 0;
    for idx in 0..archive.len() {
        if let Ok(entry) = archive.by_index(idx) {
            total_uncompressed = total_uncompressed.saturating_add(entry.size());
        }
    }
    let total_uncompressed = total_uncompressed.max(1);

    let mut extracted_bytes: u64 = 0;
    let mut main_exe_path = install_dir.join("FastMod.exe");
    let mut buf = [0u8; 64 * 1024];

    for idx in 0..archive.len() {
        let mut entry = archive
            .by_index(idx)
            .map_err(|e| format!("Failed to read archive entry: {e}"))?;
        let Some(rel_path) = sanitize_archive_rel_path(entry.name()) else {
            continue;
        };
        let dest = install_dir.join(&rel_path);

        if entry.is_dir() {
            fs::create_dir_all(&dest)
                .map_err(|e| format!("Failed to create directory {}: {e}", dest.display()))?;
            continue;
        }

        if let Some(parent) = dest.parent() {
            fs::create_dir_all(parent)
                .map_err(|e| format!("Failed to create directory {}: {e}", parent.display()))?;
        }

        if rel_path
            .file_name()
            .and_then(|s| s.to_str())
            .map(|s| s.eq_ignore_ascii_case("FastMod.exe"))
            .unwrap_or(false)
        {
            main_exe_path = dest.clone();
        }

        let mut out = File::create(&dest).map_err(|e| map_write_error(e, &dest))?;
        loop {
            let n = entry
                .read(&mut buf)
                .map_err(|e| format!("Failed to extract {}: {e}", rel_path.display()))?;
            if n == 0 {
                break;
            }
            out.write_all(&buf[..n])
                .map_err(|e| map_write_error(e, &dest))?;
            extracted_bytes = extracted_bytes.saturating_add(n as u64);

            let frac = (extracted_bytes as f64 / total_uncompressed as f64).min(1.0);
            let pct = 8 + (frac * 70.0).round() as u8;
            emit_progress(app, pct, "extracting", rel_path.to_string_lossy());
        }
        out.flush().map_err(|e| map_write_error(e, &dest))?;
    }

    // Write slimmed PE stub (without the embedded payload) as Uninstall.exe
    emit_progress(app, 80, "uninstaller", "Uninstall.exe");
    let uninstall_path = install_dir.join("Uninstall.exe");
    {
        let mut src_stub =
            File::open(&self_exe).map_err(|e| format!("Failed to open installer stub: {e}"))?;
        let mut dst_stub =
            File::create(&uninstall_path).map_err(|e| map_write_error(e, &uninstall_path))?;

        let mut remaining = overlay.payload_offset;
        let mut copied: u64 = 0;
        while remaining > 0 {
            let to_read = (remaining as usize).min(buf.len());
            let n = src_stub
                .read(&mut buf[..to_read])
                .map_err(|e| format!("Failed to copy uninstaller stub: {e}"))?;
            if n == 0 {
                break;
            }
            dst_stub
                .write_all(&buf[..n])
                .map_err(|e| map_write_error(e, &uninstall_path))?;
            remaining -= n as u64;
            copied += n as u64;
            let frac = (copied as f64 / overlay.payload_offset.max(1) as f64).min(1.0);
            emit_progress(app, 80 + (frac * 8.0).round() as u8, "uninstaller", "Uninstall.exe");
        }
        dst_stub
            .flush()
            .map_err(|e| map_write_error(e, &uninstall_path))?;
    }

    emit_progress(app, 90, "shortcuts", "FastMod.lnk");
    let (desktop_lnk, programs_lnk) = get_known_shortcut_paths();
    if opts.desktop_shortcut {
        if let Some(ref lnk) = desktop_lnk {
            create_windows_shortcut(
                lnk,
                &main_exe_path,
                &install_dir,
                "FastMod Mod Manager & Launcher",
            )?;
        }
    }
    if opts.start_menu_shortcut {
        if let Some(ref lnk) = programs_lnk {
            create_windows_shortcut(
                lnk,
                &main_exe_path,
                &install_dir,
                "FastMod Mod Manager & Launcher",
            )?;
        }
    }

    emit_progress(app, 95, "registry", "Uninstall");
    let estimated_kb = total_uncompressed / 1024;
    register_uninstall_entry(&install_dir, &main_exe_path, &uninstall_path, estimated_kb)?;

    emit_progress(app, 100, "done", main_exe_path.to_string_lossy());
    Ok(InstallResult {
        install_dir: install_dir.to_string_lossy().to_string(),
        exe_path: main_exe_path.to_string_lossy().to_string(),
    })
}

#[tauri::command]
fn launch_installed_app(app: tauri::AppHandle, install_dir: String) -> Result<(), String> {
    let dir = PathBuf::from(install_dir.trim());
    let exe = dir.join("FastMod.exe");
    if !exe.exists() {
        return Err(format!("Executable not found: {}", exe.display()));
    }

    std::process::Command::new(&exe)
        .current_dir(&dir)
        .spawn()
        .map_err(|e| format!("Failed to launch FastMod: {e}"))?;

    app.exit(0);
    Ok(())
}

#[tauri::command]
async fn run_uninstall(
    app: tauri::AppHandle,
    install_dir: String,
    remove_data: bool,
) -> Result<(), String> {
    tauri::async_runtime::spawn_blocking(move || {
        run_uninstall_blocking(&app, &install_dir, remove_data)
    })
    .await
    .map_err(|e| format!("Uninstall task failed: {e}"))?
}

fn run_uninstall_blocking(
    app: &tauri::AppHandle,
    install_dir: &str,
    remove_data: bool,
) -> Result<(), String> {
    let dir = PathBuf::from(install_dir.trim());
    emit_progress(app, 15, "removing_files", "FastMod.exe");

    let exe_path = dir.join("FastMod.exe");
    if exe_path.exists() {
        fs::remove_file(&exe_path).map_err(|e| {
            if e.raw_os_error() == Some(32) || e.raw_os_error() == Some(5) {
                "Cannot remove FastMod.exe while FastMod is running. Please close FastMod first."
                    .to_string()
            } else {
                format!("Failed to remove {}: {}", exe_path.display(), e)
            }
        })?;
    }

    emit_progress(app, 45, "removing_shortcuts", "FastMod.lnk");
    let (desktop_lnk, programs_lnk) = get_known_shortcut_paths();
    if let Some(lnk) = desktop_lnk {
        if lnk.exists() {
            let _ = fs::remove_file(lnk);
        }
    }
    if let Some(lnk) = programs_lnk {
        if lnk.exists() {
            let _ = fs::remove_file(&lnk);
        }
        if let Some(folder) = lnk.parent() {
            let _ = fs::remove_dir(folder);
        }
    }

    emit_progress(app, 70, "removing_registry", "Uninstall");
    let _ = hidden_command("reg.exe")
        .args(["delete", UNINSTALL_REG_KEY, "/f"])
        .output();

    if remove_data {
        emit_progress(app, 85, "removing_data", "com.fastmod.app");
        let data = app_data_dir();
        if data.exists() {
            fs::remove_dir_all(&data)
                .map_err(|e| format!("Failed to delete app data {}: {}", data.display(), e))?;
        }
    }

    emit_progress(app, 100, "done", dir.to_string_lossy());
    Ok(())
}

#[tauri::command]
fn finish_uninstall_and_exit(app: tauri::AppHandle, install_dir: String) {
    if let Ok(self_exe) = std::env::current_exe() {
        let dir = PathBuf::from(install_dir.trim());
        // Delay briefly so the uninstaller process exits before deleting Uninstall.exe,
        // and only run rmdir (never rmdir /S) so any non-FastMod user files are untouched.
        let _ = hidden_command("cmd.exe")
            .args([
                "/C",
                "ping 127.0.0.1 -n 3 > nul & del /F /Q \"%FM_UNINSTALL_EXE%\" & rmdir \"%FM_INSTALL_DIR%\"",
            ])
            .env("FM_UNINSTALL_EXE", &self_exe)
            .env("FM_INSTALL_DIR", &dir)
            .spawn();
    }
    app.exit(0);
}

#[tauri::command]
fn minimize_window(window: tauri::Window) {
    let _ = window.minimize();
}

#[tauri::command]
fn close_window(app: tauri::AppHandle) {
    app.exit(0);
}

fn main() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .setup(|app| {
            if let Some(win) = app.get_webview_window("main") {
                let _ = win.set_title("FastMod Setup");
            }
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            get_installer_state,
            pick_install_dir,
            run_install,
            launch_installed_app,
            run_uninstall,
            finish_uninstall_and_exit,
            minimize_window,
            close_window
        ])
        .run(tauri::generate_context!())
        .expect("error while running FastMod Setup");
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::io::Cursor;
    use zip::write::SimpleFileOptions;

    #[test]
    fn overlay_roundtrip_and_offset_zip_read() {
        let dir = std::env::temp_dir().join(format!("fastmod_sfx_test_{}", std::process::id()));
        let _ = fs::create_dir_all(&dir);
        let exe_sim = dir.join("sim_setup.exe");

        // Create an in-memory zip payload
        let mut zip_buf = Vec::new();
        {
            let cursor = Cursor::new(&mut zip_buf);
            let mut writer = zip::ZipWriter::new(cursor);
            writer
                .start_file("FastMod.exe", SimpleFileOptions::default())
                .unwrap();
            writer.write_all(b"MZ-FAKE-FASTMOD-BINARY").unwrap();
            writer.finish().unwrap();
        }

        // Write fake PE stub + zip payload + u64 len + MAGIC
        let fake_stub = b"MZ-STUB-PREFIX-DATA-1234567890";
        let payload_len = zip_buf.len() as u64;
        {
            let mut f = File::create(&exe_sim).unwrap();
            f.write_all(fake_stub).unwrap();
            f.write_all(&zip_buf).unwrap();
            f.write_all(&payload_len.to_le_bytes()).unwrap();
            f.write_all(MAGIC).unwrap();
        }

        let mut read_f = File::open(&exe_sim).unwrap();
        let info = read_overlay_info(&mut read_f).unwrap().expect("expected overlay");
        assert_eq!(info.payload_offset, fake_stub.len() as u64);
        assert_eq!(info.payload_len, payload_len);

        let reader = OffsetReader::new(read_f, info.payload_offset, info.payload_len).unwrap();
        let mut archive = zip::ZipArchive::new(reader).unwrap();
        let mut entry = archive.by_name("FastMod.exe").unwrap();
        let mut extracted = Vec::new();
        entry.read_to_end(&mut extracted).unwrap();
        assert_eq!(extracted, b"MZ-FAKE-FASTMOD-BINARY");

        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn no_overlay_returns_none() {
        let dir = std::env::temp_dir().join(format!("fastmod_no_sfx_{}", std::process::id()));
        let _ = fs::create_dir_all(&dir);
        let plain_exe = dir.join("plain.exe");
        fs::write(&plain_exe, b"MZ-PLAIN-UNINSTALLER-STUB").unwrap();

        let mut f = File::open(&plain_exe).unwrap();
        assert_eq!(read_overlay_info(&mut f).unwrap(), None);

        let _ = fs::remove_dir_all(&dir);
    }
}
