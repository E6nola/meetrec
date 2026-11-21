use std::ffi::OsString;
use std::fs;
use std::os::windows::ffi::OsStringExt;
use std::path::PathBuf;
use std::process::Command;

use windows::Win32::System::Registry::{
    HKEY, HKEY_CURRENT_USER, HKEY_LOCAL_MACHINE, RRF_RT_REG_SZ, RegGetValueW,
};
use windows::core::{PCWSTR, w};

fn query_app_paths(root: HKEY) -> Option<PathBuf> {
    let mut size: u32 = 0;
    let subkey = w!(r"SOFTWARE\Microsoft\Windows\CurrentVersion\App Paths\zen.exe");
    let status = unsafe {
        RegGetValueW(
            root,
            subkey,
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
            subkey,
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
    let path_str = OsString::from_wide(&buf[..len]).to_string_lossy().into_owned();
    let trimmed = path_str.trim().trim_matches('"');
    if trimmed.is_empty() {
        return None;
    }
    let path = PathBuf::from(trimmed);
    path.is_file().then_some(path)
}

/// Searches standard install locations and Windows App Paths registry for `zen.exe`.
pub fn find_zen() -> Option<PathBuf> {
    let mut candidates = Vec::new();
    if let Ok(pf) = std::env::var("ProgramFiles") {
        candidates.push(PathBuf::from(pf).join("Zen Browser").join("zen.exe"));
    }
    if let Ok(local) = std::env::var("LOCALAPPDATA") {
        let base = PathBuf::from(local);
        candidates.push(base.join("Zen Browser").join("zen.exe"));
        candidates.push(base.join("Programs").join("Zen Browser").join("zen.exe"));
    }

    for path in candidates {
        if path.is_file() {
            return Some(path);
        }
    }

    query_app_paths(HKEY_CURRENT_USER).or_else(|| query_app_paths(HKEY_LOCAL_MACHINE))
}

/// Launches an isolated Zen Browser process with its own profile directory (`-no-remote -profile`).
pub fn launch_isolated(url: Option<String>) -> Result<u32, String> {
    let zen_exe = find_zen().ok_or_else(|| "Zen Browser tidak ditemukan di sistem.".to_string())?;
    let local_app_data = std::env::var("LOCALAPPDATA")
        .map_err(|_| "LOCALAPPDATA environment variable tidak tersedia.".to_string())?;
    let profile_dir = PathBuf::from(local_app_data)
        .join("MeetRec")
        .join("zen-meeting-profile");

    fs::create_dir_all(&profile_dir)
        .map_err(|e| format!("Gagal membuat folder profil Zen terpisah: {e}"))?;

    let mut cmd = Command::new(&zen_exe);
    cmd.arg("-no-remote").arg("-profile").arg(&profile_dir);
    if let Some(target_url) = url {
        let trimmed = target_url.trim();
        if !trimmed.is_empty() {
            cmd.arg(trimmed);
        }
    }

    let child = cmd
        .spawn()
        .map_err(|e| format!("Gagal menjalankan Zen terpisah: {e}"))?;
    Ok(child.id())
}
