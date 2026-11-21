use std::collections::{HashMap, HashSet};
use std::ffi::OsString;
use std::os::windows::ffi::OsStringExt;
use std::path::Path;

use serde::Serialize;
use windows::Win32::Foundation::{CloseHandle, HWND, LPARAM, MAX_PATH, RECT};
use windows::Win32::Graphics::Dwm::{DWMWA_CLOAKED, DwmGetWindowAttribute};
use windows::Win32::Media::Audio::{
    AudioSessionStateActive, DEVICE_STATE_ACTIVE, IAudioSessionControl2, IAudioSessionManager2,
    IMMDeviceEnumerator, MMDeviceEnumerator, eRender,
};
use windows::Win32::System::Com::{
    CLSCTX_ALL, COINIT_MULTITHREADED, CoCreateInstance, CoInitializeEx, CoUninitialize,
};
use windows::Win32::System::Diagnostics::ToolHelp::{
    CreateToolhelp32Snapshot, PROCESSENTRY32W, Process32FirstW, Process32NextW, TH32CS_SNAPPROCESS,
};
use windows::Win32::System::Threading::{
    OpenProcess, PROCESS_QUERY_LIMITED_INFORMATION, QueryFullProcessImageNameW,
    PROCESS_NAME_FORMAT,
};
use windows::Win32::UI::WindowsAndMessaging::{
    EnumWindows, GW_OWNER, GWL_EXSTYLE, GetClientRect, GetWindow, GetWindowLongPtrW,
    GetWindowTextLengthW, GetWindowTextW, GetWindowThreadProcessId, IsWindowVisible,
    WS_EX_TOOLWINDOW,
};
use windows::core::{BOOL, Interface, PWSTR};

/// Metadata about a top-level desktop window selectable as a MeetRec capture source.
#[derive(Debug, Clone, Serialize)]
pub struct WindowInfo {
    pub hwnd: i64,
    pub pid: u32,
    pub exe_name: String,
    pub title: String,
    pub audio_active: bool,
    pub shares_process_with_other_windows: bool,
}

struct RawWindow {
    hwnd: HWND,
    pid: u32,
    title: String,
}

unsafe extern "system" fn enum_windows_cb(hwnd: HWND, lparam: LPARAM) -> BOOL {
    let list = unsafe { &mut *(lparam.0 as *mut Vec<RawWindow>) };

    if !unsafe { IsWindowVisible(hwnd) }.as_bool() {
        return BOOL(1);
    }

    let ex_style = unsafe { GetWindowLongPtrW(hwnd, GWL_EXSTYLE) } as u32;
    if (ex_style & WS_EX_TOOLWINDOW.0) != 0 {
        return BOOL(1);
    }

    if let Ok(owner) = unsafe { GetWindow(hwnd, GW_OWNER) } {
        if !owner.is_invalid() {
            return BOOL(1);
        }
    }

    let mut cloaked: u32 = 0;
    if unsafe {
        DwmGetWindowAttribute(
            hwnd,
            DWMWA_CLOAKED,
            (&mut cloaked as *mut u32).cast(),
            std::mem::size_of::<u32>() as u32,
        )
    }
    .is_ok()
        && cloaked != 0
    {
        return BOOL(1);
    }

    let mut rect = RECT::default();
    if unsafe { GetClientRect(hwnd, &mut rect) }.is_err()
        || (rect.right - rect.left) < 2
        || (rect.bottom - rect.top) < 2
    {
        return BOOL(1);
    }

    let title_len = unsafe { GetWindowTextLengthW(hwnd) };
    if title_len <= 0 {
        return BOOL(1);
    }

    let mut buf = vec![0u16; title_len as usize + 1];
    let copied = unsafe { GetWindowTextW(hwnd, &mut buf) };
    if copied <= 0 {
        return BOOL(1);
    }
    let title = OsString::from_wide(&buf[..copied as usize])
        .to_string_lossy()
        .trim()
        .to_string();
    if title.is_empty() {
        return BOOL(1);
    }

    let mut pid: u32 = 0;
    unsafe { GetWindowThreadProcessId(hwnd, Some(&mut pid)) };
    if pid == 0 || pid == std::process::id() {
        return BOOL(1);
    }

    list.push(RawWindow { hwnd, pid, title });
    BOOL(1)
}

fn query_exe_name(pid: u32) -> String {
    let handle = match unsafe { OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, false, pid) } {
        Ok(h) => h,
        Err(_) => return format!("pid-{pid}"),
    };

    let mut buf = vec![0u16; MAX_PATH as usize * 2];
    let mut size = buf.len() as u32;
    let ok = unsafe {
        QueryFullProcessImageNameW(
            handle,
            PROCESS_NAME_FORMAT(0),
            PWSTR(buf.as_mut_ptr()),
            &mut size,
        )
    };
    let _ = unsafe { CloseHandle(handle) };

    if ok.is_err() || size == 0 {
        return format!("pid-{pid}");
    }

    let full = OsString::from_wide(&buf[..size as usize])
        .to_string_lossy()
        .into_owned();
    Path::new(&full)
        .file_name()
        .map(|n| n.to_string_lossy().into_owned())
        .unwrap_or_else(|| format!("pid-{pid}"))
}

fn build_parent_map() -> HashMap<u32, u32> {
    let mut map = HashMap::new();
    let snap = match unsafe { CreateToolhelp32Snapshot(TH32CS_SNAPPROCESS, 0) } {
        Ok(s) => s,
        Err(_) => return map,
    };

    let mut entry = PROCESSENTRY32W {
        dwSize: std::mem::size_of::<PROCESSENTRY32W>() as u32,
        ..Default::default()
    };

    if unsafe { Process32FirstW(snap, &mut entry) }.is_ok() {
        loop {
            map.insert(entry.th32ProcessID, entry.th32ParentProcessID);
            if unsafe { Process32NextW(snap, &mut entry) }.is_err() {
                break;
            }
        }
    }

    let _ = unsafe { CloseHandle(snap) };
    map
}

fn pid_descends_from(pid: u32, ancestor: u32, parents: &HashMap<u32, u32>) -> bool {
    let mut cur = pid;
    for _ in 0..16 {
        if cur == ancestor {
            return true;
        }
        let Some(&parent) = parents.get(&cur) else {
            return false;
        };
        if parent == 0 || parent == cur {
            return false;
        }
        cur = parent;
    }
    false
}

/// Runs WASAPI session enumeration on a dedicated MTA thread so STA WebView2 threads are never touched.
fn query_active_audio_pids() -> HashSet<u32> {
    std::thread::spawn(|| {
        let mut active = HashSet::new();
        let hr = unsafe { CoInitializeEx(None, COINIT_MULTITHREADED) };
        let should_uninit = hr.is_ok();

        let _ = (|| -> windows::core::Result<()> {
            let enumerator: IMMDeviceEnumerator =
                unsafe { CoCreateInstance(&MMDeviceEnumerator, None, CLSCTX_ALL)? };
            let collection =
                unsafe { enumerator.EnumAudioEndpoints(eRender, DEVICE_STATE_ACTIVE)? };
            let dev_count = unsafe { collection.GetCount()? };

            for idx in 0..dev_count {
                let Ok(device) = (unsafe { collection.Item(idx) }) else {
                    continue;
                };
                let Ok(manager) =
                    (unsafe { device.Activate::<IAudioSessionManager2>(CLSCTX_ALL, None) })
                else {
                    continue;
                };
                let Ok(sessions) = (unsafe { manager.GetSessionEnumerator() }) else {
                    continue;
                };
                let Ok(session_count) = (unsafe { sessions.GetCount() }) else {
                    continue;
                };

                for s_idx in 0..session_count {
                    let Ok(ctrl) = (unsafe { sessions.GetSession(s_idx) }) else {
                        continue;
                    };
                    let Ok(state) = (unsafe { ctrl.GetState() }) else {
                        continue;
                    };
                    if state != AudioSessionStateActive {
                        continue;
                    }
                    if let Ok(ctrl2) = ctrl.cast::<IAudioSessionControl2>() {
                        if let Ok(session_pid) = unsafe { ctrl2.GetProcessId() } {
                            if session_pid != 0 {
                                active.insert(session_pid);
                            }
                        }
                    }
                }
            }
            Ok(())
        })();

        if should_uninit {
            unsafe { CoUninitialize() };
        }
        active
    })
    .join()
    .unwrap_or_default()
}

/// Lists all visible, non-cloaked, top-level windows with exe names and active audio indicators.
pub fn enumerate_windows() -> Result<Vec<WindowInfo>, String> {
    let mut raw_windows: Vec<RawWindow> = Vec::new();
    unsafe {
        EnumWindows(
            Some(enum_windows_cb),
            LPARAM((&mut raw_windows as *mut Vec<RawWindow>) as isize),
        )
    }
    .map_err(|e| format!("Gagal enumerasi window: {e}"))?;

    let mut pid_counts: HashMap<u32, usize> = HashMap::new();
    for w in &raw_windows {
        *pid_counts.entry(w.pid).or_insert(0) += 1;
    }

    let active_audio_pids = query_active_audio_pids();
    let parent_map = if active_audio_pids.is_empty() {
        HashMap::new()
    } else {
        build_parent_map()
    };

    let mut exe_cache: HashMap<u32, String> = HashMap::new();
    let mut out: Vec<WindowInfo> = raw_windows
        .into_iter()
        .map(|w| {
            let exe_name = exe_cache
                .entry(w.pid)
                .or_insert_with(|| query_exe_name(w.pid))
                .clone();
            let audio_active = active_audio_pids
                .iter()
                .any(|&apid| pid_descends_from(apid, w.pid, &parent_map));
            let shares_process_with_other_windows =
                pid_counts.get(&w.pid).copied().unwrap_or(0) >= 2;

            WindowInfo {
                hwnd: w.hwnd.0 as isize as i64,
                pid: w.pid,
                exe_name,
                title: w.title,
                audio_active,
                shares_process_with_other_windows,
            }
        })
        .collect();

    // Sort active-audio windows first, then by exe name + title for crisp UX.
    out.sort_by(|a, b| {
        b.audio_active
            .cmp(&a.audio_active)
            .then_with(|| a.exe_name.to_lowercase().cmp(&b.exe_name.to_lowercase()))
            .then_with(|| a.title.to_lowercase().cmp(&b.title.to_lowercase()))
    });

    Ok(out)
}
