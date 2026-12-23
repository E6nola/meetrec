use std::ffi::OsString;
use std::fs;
use std::os::windows::ffi::OsStringExt;
use std::path::PathBuf;
use std::process::Command;

use serde::Serialize;
use windows::Win32::System::Registry::{
    HKEY, HKEY_CURRENT_USER, HKEY_LOCAL_MACHINE, RRF_RT_REG_SZ, RegGetValueW,
};
use windows::core::{HSTRING, PCWSTR};

#[derive(Debug, Clone, Serialize)]
pub struct BrowserInfo {
    pub id: String,
    pub name: String,
    pub exe_name: String,
}

#[derive(Clone, Copy)]
enum BrowserEngine {
    Chromium,
    Gecko,
}

#[derive(Clone, Copy)]
struct BrowserSpec {
    id: &'static str,
    name: &'static str,
    exe_name: &'static str,
    engine: BrowserEngine,
    rel_paths: &'static [&'static str],
}

const KNOWN_BROWSERS: &[BrowserSpec] = &[
    BrowserSpec {
        id: "chrome",
        name: "Google Chrome",
        exe_name: "chrome.exe",
        engine: BrowserEngine::Chromium,
        rel_paths: &[r"Google\Chrome\Application\chrome.exe"],
    },
    BrowserSpec {
        id: "edge",
        name: "Microsoft Edge",
        exe_name: "msedge.exe",
        engine: BrowserEngine::Chromium,
        rel_paths: &[r"Microsoft\Edge\Application\msedge.exe"],
    },
    BrowserSpec {
        id: "brave",
        name: "Brave",
        exe_name: "brave.exe",
        engine: BrowserEngine::Chromium,
        rel_paths: &[r"BraveSoftware\Brave-Browser\Application\brave.exe"],
    },
    BrowserSpec {
        id: "firefox",
        name: "Firefox",
        exe_name: "firefox.exe",
        engine: BrowserEngine::Gecko,
        rel_paths: &[r"Mozilla Firefox\firefox.exe"],
    },
    BrowserSpec {
        id: "zen",
        name: "Zen Browser",
        exe_name: "zen.exe",
        engine: BrowserEngine::Gecko,
        rel_paths: &[r"Zen Browser\zen.exe", r"Programs\Zen Browser\zen.exe"],
    },
    BrowserSpec {
        id: "vivaldi",
        name: "Vivaldi",
        exe_name: "vivaldi.exe",
        engine: BrowserEngine::Chromium,
        rel_paths: &[r"Vivaldi\Application\vivaldi.exe"],
    },
    BrowserSpec {
        id: "opera",
        name: "Opera",
        exe_name: "opera.exe",
        engine: BrowserEngine::Chromium,
        rel_paths: &[r"Programs\Opera\opera.exe", r"Opera\opera.exe"],
    },
];

fn query_app_paths(root: HKEY, exe_name: &str) -> Option<PathBuf> {
    let subkey = HSTRING::from(format!(
        r"SOFTWARE\Microsoft\Windows\CurrentVersion\App Paths\{exe_name}"
    ));
    let mut size: u32 = 0;
    let status = unsafe {
        RegGetValueW(
            root,
            &subkey,
            PCWSTR::null(),
            RRF_RT_REG_SZ,
            None,
            None,
            Some(&mut size),
        )
    };
    if status.is_err() || size < 2 {
        return None;
    }

    let mut buf = vec![0u16; (size as usize / 2) + 1];
    let status = unsafe {
        RegGetValueW(
            root,
            &subkey,
            PCWSTR::null(),
            RRF_RT_REG_SZ,
            None,
            Some(buf.as_mut_ptr().cast()),
            Some(&mut size),
        )
    };
    if status.is_err() {
        return None;
    }

    let len = buf.iter().position(|&c| c == 0).unwrap_or(buf.len());
    let path_str = OsString::from_wide(&buf[..len])
        .to_string_lossy()
        .into_owned();
    let trimmed = path_str.trim().trim_matches('"');
    if trimmed.is_empty() {
        return None;
    }
    let path = PathBuf::from(trimmed);
    path.is_file().then_some(path)
}

fn find_browser_exe(spec: &BrowserSpec) -> Option<PathBuf> {
    for env_key in ["ProgramFiles", "ProgramFiles(x86)", "LOCALAPPDATA"] {
        if let Ok(base) = std::env::var(env_key) {
            let base_path = PathBuf::from(base);
            for rel in spec.rel_paths {
                let candidate = base_path.join(rel);
                if candidate.is_file() {
                    return Some(candidate);
                }
            }
        }
    }

    query_app_paths(HKEY_CURRENT_USER, spec.exe_name)
        .or_else(|| query_app_paths(HKEY_LOCAL_MACHINE, spec.exe_name))
}

/// Returns all supported browsers currently installed on this Windows machine.
pub fn list_installed_browsers() -> Vec<BrowserInfo> {
    KNOWN_BROWSERS
        .iter()
        .filter_map(|spec| {
            find_browser_exe(spec).map(|_| BrowserInfo {
                id: spec.id.to_string(),
                name: spec.name.to_string(),
                exe_name: spec.exe_name.to_string(),
            })
        })
        .collect()
}

/// Launches an isolated window of the requested browser using a dedicated MeetRec profile directory.
/// This keeps meeting audio cleanly separable from the user's main browser windows.
pub fn launch_isolated(browser_id: &str, url: Option<String>) -> Result<u32, String> {
    let spec = KNOWN_BROWSERS
        .iter()
        .find(|b| b.id.eq_ignore_ascii_case(browser_id))
        .ok_or_else(|| format!("Unsupported browser: {browser_id}"))?;

    let exe = find_browser_exe(spec)
        .ok_or_else(|| format!("{} was not found on this system.", spec.name))?;

    let local_app_data = std::env::var("LOCALAPPDATA")
        .map_err(|_| "LOCALAPPDATA environment variable is unavailable.".to_string())?;
    let profile_dir = PathBuf::from(local_app_data)
        .join("MeetRec")
        .join("profiles")
        .join(spec.id);

    fs::create_dir_all(&profile_dir)
        .map_err(|e| format!("Failed to create isolated profile directory: {e}"))?;

    let mut cmd = Command::new(&exe);
    match spec.engine {
        BrowserEngine::Chromium => {
            cmd.arg(format!("--user-data-dir={}", profile_dir.display()))
                .arg("--no-first-run")
                .arg("--no-default-browser-check")
                .arg("--new-window");
        }
        BrowserEngine::Gecko => {
            cmd.arg("-no-remote").arg("-profile").arg(&profile_dir);
        }
    }

    if let Some(target_url) = url {
        let trimmed = target_url.trim();
        if !trimmed.is_empty() {
            cmd.arg(trimmed);
        }
    }

    let child = cmd
        .spawn()
        .map_err(|e| format!("Failed to launch {} in isolated mode: {e}", spec.name))?;
    Ok(child.id())
}

/// Returns true when the given executable name belongs to a known multi-window browser.
pub fn is_multi_window_browser(exe_name: &str) -> bool {
    let lower = exe_name.to_ascii_lowercase();
    KNOWN_BROWSERS.iter().any(|b| b.exe_name == lower)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn recognizes_common_browsers() {
        assert!(is_multi_window_browser("chrome.exe"));
        assert!(is_multi_window_browser("msedge.exe"));
        assert!(is_multi_window_browser("brave.exe"));
        assert!(is_multi_window_browser("firefox.exe"));
        assert!(is_multi_window_browser("zen.exe"));
        assert!(!is_multi_window_browser("Zoom.exe"));
    }

    #[test]
    fn rejects_unknown_browser_id() {
        let err = launch_isolated("netscape", None).unwrap_err();
        assert!(err.contains("Unsupported browser"));
    }
}
