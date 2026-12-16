use crate::error::AppResult;
use chrono::Local;
use serde::{Deserialize, Serialize};
use std::fs::{self, OpenOptions};
use std::io::Write;
use std::path::{Path, PathBuf};
use std::sync::{Mutex, OnceLock};

const MAX_LOG_BYTES: u64 = 2 * 1024 * 1024;

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct LogEntry {
    pub timestamp: String,
    pub level: String,
    pub scope: String,
    pub message: String,
}

static LOG_PATH: OnceLock<Mutex<PathBuf>> = OnceLock::new();

pub fn init(log_dir: &Path) -> AppResult<()> {
    fs::create_dir_all(log_dir)?;
    let log_file = log_dir.join("fastmod.log");
    let cell = LOG_PATH.get_or_init(|| Mutex::new(log_file.clone()));
    if let Ok(mut guard) = cell.lock() {
        *guard = log_file;
    }
    info("app", "FastMOD v0.1.0 started");
    Ok(())
}

pub fn log_dir() -> Option<PathBuf> {
    LOG_PATH
        .get()
        .and_then(|m| m.lock().ok())
        .and_then(|p| p.parent().map(|d| d.to_path_buf()))
}

fn format_log_line(level: &str, scope: &str, message: &str) -> String {
    let ts = Local::now().format("%Y-%m-%d %H:%M:%S");
    let single_line = message.replace(['\r', '\n'], " ");
    format!("[{ts}] [{level}] [{scope}] {single_line}\n")
}

fn write_log_to_file(path: &Path, level: &str, scope: &str, message: &str) {
    if let Some(parent) = path.parent() {
        let _ = fs::create_dir_all(parent);
    }
    if let Ok(meta) = fs::metadata(path) {
        if meta.len() > MAX_LOG_BYTES {
            let rotated = path.with_extension("log.1");
            let _ = fs::remove_file(&rotated);
            let _ = fs::rename(path, rotated);
        }
    }
    if let Ok(mut f) = OpenOptions::new().create(true).append(true).open(path) {
        let _ = f.write_all(format_log_line(level, scope, message).as_bytes());
    }
}

pub fn write_log(level: &str, scope: &str, message: &str) {
    let Some(cell) = LOG_PATH.get() else {
        return;
    };
    if let Ok(path) = cell.lock() {
        write_log_to_file(&path, level, scope, message);
    }
}

pub fn info(scope: &str, msg: impl AsRef<str>) {
    write_log("INFO", scope, msg.as_ref());
}

pub fn warn(scope: &str, msg: impl AsRef<str>) {
    write_log("WARN", scope, msg.as_ref());
}

pub fn error(scope: &str, msg: impl AsRef<str>) {
    write_log("ERROR", scope, msg.as_ref());
}

fn parse_log_line(line: &str) -> Option<LogEntry> {
    let rest = line.strip_prefix('[')?;
    let (timestamp, after_ts) = rest.split_once("] [")?;
    let (level, after_lvl) = after_ts.split_once("] [")?;
    let (scope, message) = after_lvl.split_once("] ")?;
    Some(LogEntry {
        timestamp: timestamp.to_string(),
        level: level.to_string(),
        scope: scope.to_string(),
        message: message.to_string(),
    })
}

pub fn read_entries_from_file(path: &Path, limit: usize) -> Vec<LogEntry> {
    let Ok(content) = fs::read_to_string(path) else {
        return Vec::new();
    };
    let mut entries: Vec<LogEntry> = content
        .lines()
        .filter(|l| !l.trim().is_empty())
        .filter_map(parse_log_line)
        .collect();
    entries.reverse();
    if limit > 0 && entries.len() > limit {
        entries.truncate(limit);
    }
    entries
}

pub fn read_entries(limit: usize) -> Vec<LogEntry> {
    let Some(cell) = LOG_PATH.get() else {
        return Vec::new();
    };
    let Ok(path) = cell.lock() else {
        return Vec::new();
    };
    read_entries_from_file(&path, limit)
}

pub fn clear() -> AppResult<()> {
    let Some(cell) = LOG_PATH.get() else {
        return Ok(());
    };
    if let Ok(path) = cell.lock() {
        if path.exists() {
            fs::write(&*path, b"")?;
        }
        let rotated = path.with_extension("log.1");
        if rotated.exists() {
            let _ = fs::remove_file(rotated);
        }
    }
    Ok(())
}

/// Replaces Windows user profile segments like `C:\Users\Alice\...` with `C:\Users\<USER>\...`
pub fn redact_user_paths(input: &str) -> String {
    let mut out = String::with_capacity(input.len());
    let chars: Vec<char> = input.chars().collect();
    let len = chars.len();
    let mut i = 0;

    while i < len {
        // Match `<drive>:\Users\<name>` or `<drive>:/Users/<name>`
        if i + 9 <= len && chars[i].is_ascii_alphabetic() && chars[i + 1] == ':' {
            let sep = chars[i + 2];
            if sep == '\\' || sep == '/' {
                let tail: String = chars[i + 3..i + 8].iter().collect();
                if tail.eq_ignore_ascii_case("users") && i + 8 < len && (chars[i + 8] == '\\' || chars[i + 8] == '/') {
                    out.push(chars[i]);
                    out.push(':');
                    out.push(sep);
                    out.push_str("Users");
                    out.push(chars[i + 8]);
                    out.push_str("<USER>");
                    i += 9;
                    while i < len && chars[i] != '\\' && chars[i] != '/' && !chars[i].is_whitespace() && chars[i] != ')' && chars[i] != '"' {
                        i += 1;
                    }
                    continue;
                }
            }
        }
        out.push(chars[i]);
        i += 1;
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_redact_user_paths() {
        let raw = r"Failed to open C:\Users\Alice\AppData\Local\FastMOD and D:/users/Bob_123/Mods/test.pak";
        let redacted = redact_user_paths(raw);
        assert_eq!(
            redacted,
            r"Failed to open C:\Users\<USER>\AppData\Local\FastMOD and D:/Users/<USER>/Mods/test.pak"
        );
    }

    #[test]
    fn test_log_write_parse_and_clear() {
        let tmp = std::env::temp_dir().join(format!("fastmod_log_test_{}", uuid::Uuid::new_v4()));
        fs::create_dir_all(&tmp).unwrap();
        let path = tmp.join("fastmod.log");

        write_log_to_file(&path, "INFO", "boot", "Initialized\nline two");
        write_log_to_file(&path, "ERROR", "deploy", "Junction denied");

        let entries = read_entries_from_file(&path, 50);
        assert_eq!(entries.len(), 2);
        // Newest first
        assert_eq!(entries[0].level, "ERROR");
        assert_eq!(entries[0].scope, "deploy");
        assert_eq!(entries[0].message, "Junction denied");
        assert_eq!(entries[1].level, "INFO");
        assert_eq!(entries[1].message, "Initialized line two");

        let _ = fs::remove_dir_all(&tmp);
    }
}
