use std::fs;
use std::path::{Path, PathBuf};

use chrono::{DateTime, Local};
use serde::{Deserialize, Serialize};
use tauri::{AppHandle, Manager};

/// Persistent user configuration for MeetRec.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(default)]
pub struct Settings {
    pub save_dir: String,
    pub separate_tracks: bool,
    pub window_gain: f32,
    pub mic_gain: f32,
    pub window_muted: bool,
    pub mic_muted: bool,
    pub mic_device_id: Option<String>,
    pub video_fps: u32,
    pub show_cursor: bool,
}

impl Default for Settings {
    fn default() -> Self {
        Self {
            save_dir: String::new(),
            separate_tracks: false,
            window_gain: 1.0,
            mic_gain: 1.0,
            window_muted: false,
            mic_muted: false,
            mic_device_id: None,
            video_fps: 30,
            show_cursor: true,
        }
    }
}

impl Settings {
    /// Creates default settings anchored to the provided Downloads directory.
    pub fn with_default_dir(download_dir: &Path) -> Self {
        Self {
            save_dir: download_dir.to_string_lossy().into_owned(),
            ..Self::default()
        }
    }

    /// Resolves a valid output folder, falling back to `fallback_downloads` if missing.
    /// Returns `(resolved_path, fell_back)`.
    pub fn resolve_save_dir(&self, fallback_downloads: &Path) -> (PathBuf, bool) {
        let trimmed = self.save_dir.trim();
        if !trimmed.is_empty() {
            let candidate = PathBuf::from(trimmed);
            if candidate.is_dir() {
                return (candidate, false);
            }
        }
        (fallback_downloads.to_path_buf(), true)
    }
}

/// Returns the default Downloads directory via Tauri path resolver, or user profile fallback.
pub fn default_download_dir(app: &AppHandle) -> PathBuf {
    if let Ok(dir) = app.path().download_dir() {
        if dir.is_dir() {
            return dir;
        }
    }
    if let Ok(profile) = std::env::var("USERPROFILE") {
        let dl = PathBuf::from(profile).join("Downloads");
        if dl.is_dir() {
            return dl;
        }
    }
    std::env::temp_dir()
}

/// Returns the JSON config file path inside Tauri's `app_config_dir`.
pub fn settings_file_path(app: &AppHandle) -> Result<PathBuf, String> {
    let dir = app
        .path()
        .app_config_dir()
        .map_err(|e| format!("Gagal menentukan folder config: {e}"))?;
    Ok(dir.join("settings.json"))
}

/// Loads settings from disk, falling back to defaults with `Downloads` as `save_dir`.
pub fn load_settings(app: &AppHandle) -> Settings {
    let dl = default_download_dir(app);
    let Ok(path) = settings_file_path(app) else {
        return Settings::with_default_dir(&dl);
    };
    load_from_path(&path, &dl)
}

/// Persists settings JSON to disk.
pub fn save_settings(app: &AppHandle, settings: &Settings) -> Result<(), String> {
    let path = settings_file_path(app)?;
    save_to_path(&path, settings)
}

pub fn load_from_path(path: &Path, default_downloads: &Path) -> Settings {
    let mut cfg = match fs::read_to_string(path) {
        Ok(raw) => serde_json::from_str::<Settings>(&raw).unwrap_or_default(),
        Err(_) => Settings::with_default_dir(default_downloads),
    };
    if cfg.save_dir.trim().is_empty() {
        cfg.save_dir = default_downloads.to_string_lossy().into_owned();
    }
    cfg.video_fps = if cfg.video_fps == 15 { 15 } else { 30 };
    cfg.window_gain = cfg.window_gain.clamp(0.0, 1.5);
    cfg.mic_gain = cfg.mic_gain.clamp(0.0, 1.5);
    cfg
}

pub fn save_to_path(path: &Path, settings: &Settings) -> Result<(), String> {
    if let Some(parent) = path.parent() {
        fs::create_dir_all(parent).map_err(|e| format!("Gagal membuat folder config: {e}"))?;
    }
    let json = serde_json::to_string_pretty(settings)
        .map_err(|e| format!("Gagal serialisasi settings: {e}"))?;
    fs::write(path, json).map_err(|e| format!("Gagal menyimpan settings: {e}"))
}

/// Strips Windows-invalid filename characters and clamps to 40 characters.
pub fn sanitize_filename(title: &str) -> String {
    let invalid = ['\\', '/', ':', '*', '?', '"', '<', '>', '|'];
    let mut cleaned = String::with_capacity(40);
    let mut last_was_space = false;

    for ch in title.chars() {
        if ch.is_control() || invalid.contains(&ch) {
            continue;
        }
        if ch.is_whitespace() {
            if !cleaned.is_empty() && !last_was_space {
                cleaned.push(' ');
                last_was_space = true;
            }
        } else {
            cleaned.push(ch);
            last_was_space = false;
        }
    }

    let trimmed = cleaned.trim_matches(|c: char| c.is_whitespace() || c == '.');
    let truncated: String = trimmed.chars().take(40).collect();
    let final_str = truncated.trim_matches(|c: char| c.is_whitespace() || c == '.');
    if final_str.is_empty() {
        "Window".to_string()
    } else {
        final_str.to_string()
    }
}

/// Builds the base recording path (without extension) using `MeetRec_YYYY-MM-DD_HH-mm-ss_<title>`.
pub fn build_output_base_path(save_dir: &Path, title: &str, now: DateTime<Local>) -> PathBuf {
    let stamp = now.format("%Y-%m-%d_%H-%M-%S");
    let clean_title = sanitize_filename(title);
    save_dir.join(format!("MeetRec_{stamp}_{clean_title}"))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn sanitize_removes_invalid_chars_and_limits_to_40_chars() {
        let raw = r#"Meet: kuliah/AI *baru*? <"2026"> | Sesi Panjang Banget Sekali Hari Ini"#;
        let out = sanitize_filename(raw);
        for bad in ['\\', '/', ':', '*', '?', '"', '<', '>', '|'] {
            assert!(!out.contains(bad), "unexpected invalid char: {bad}");
        }
        assert!(out.chars().count() <= 40);
        assert_eq!(sanitize_filename(r#"\/:*?"<>|   ..."#), "Window");
    }

    #[test]
    fn settings_default_and_roundtrip() {
        let tmp = std::env::temp_dir().join(format!(
            "meetrec_cfg_test_{}_{}.json",
            std::process::id(),
            Local::now().timestamp_nanos_opt().unwrap_or(0)
        ));
        let dl = PathBuf::from(r"C:\Users\Test\Downloads");
        let mut s = Settings::with_default_dir(&dl);
        s.separate_tracks = true;
        s.window_gain = 1.25;
        s.mic_muted = true;
        s.video_fps = 15;
        s.show_cursor = false;

        save_to_path(&tmp, &s).expect("save_to_path");
        let loaded = load_from_path(&tmp, &dl);
        assert_eq!(loaded, s);

        let _ = fs::remove_file(&tmp);
    }

    #[test]
    fn resolve_save_dir_falls_back_when_missing() {
        let dl = std::env::temp_dir();
        let mut s = Settings::default();
        s.save_dir = r"C:\Path\That\Does\Not\Exist\MeetRec999".to_string();
        let (resolved, fell_back) = s.resolve_save_dir(&dl);
        assert!(fell_back);
        assert_eq!(resolved, dl);
    }
}
