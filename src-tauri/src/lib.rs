pub mod audio;
pub mod config;
pub mod encoder;
pub mod engine;
pub mod video;
pub mod window_enum;
pub mod browser_launcher;

use std::process::Command;
use std::sync::{Arc, Mutex};

use chrono::Local;
use tauri::{AppHandle, Emitter, Manager, State, WindowEvent};
use tauri_plugin_dialog::DialogExt;

use audio::mic::MicDeviceInfo;
use audio::mixer::{Gains, MetersPayload};
use config::{Settings, build_output_base_path, default_download_dir, load_settings, save_settings as persist_settings};
use engine::{Engine, EngineEvents, EngineRecordMode, GainSource, RecordingResult};
use window_enum::{WindowInfo, enumerate_windows};

#[derive(Clone)]
struct SelectedWindow {
    hwnd: i64,
    pid: u32,
    title: String,
}

struct AppState {
    engine: Mutex<Option<Engine>>,
    settings: Mutex<Settings>,
    selected: Mutex<Option<SelectedWindow>>,
}

struct TauriEngineEvents {
    app: AppHandle,
}

impl EngineEvents for TauriEngineEvents {
    fn on_meters(&self, payload: MetersPayload) {
        let _ = self.app.emit("meters", payload);
    }

    fn on_warning(&self, msg: String) {
        let _ = self.app.emit("warning", msg);
    }
}

fn parse_gain_source(source: &str) -> Result<GainSource, String> {
    match source {
        "window" => Ok(GainSource::Window),
        "mic" => Ok(GainSource::Mic),
        other => Err(format!("Sumber audio tidak dikenal: {other}")),
    }
}

#[tauri::command]
fn list_windows() -> Result<Vec<WindowInfo>, String> {
    enumerate_windows()
}

#[tauri::command]
fn list_mics() -> Result<Vec<MicDeviceInfo>, String> {
    audio::mic::list_mics()
}

#[tauri::command]
fn get_settings(state: State<'_, AppState>) -> Result<Settings, String> {
    let guard = state
        .settings
        .lock()
        .map_err(|_| "State settings terkunci.".to_string())?;
    Ok(guard.clone())
}

#[tauri::command]
fn save_settings(
    app: AppHandle,
    state: State<'_, AppState>,
    new_settings: Settings,
) -> Result<Settings, String> {
    let mut normalized = new_settings;
    normalized.video_fps = if normalized.video_fps == 15 { 15 } else { 30 };
    normalized.window_gain = normalized.window_gain.clamp(0.0, 1.5);
    normalized.mic_gain = normalized.mic_gain.clamp(0.0, 1.5);

    if normalized.save_dir.trim().is_empty() {
        normalized.save_dir = default_download_dir(&app).to_string_lossy().into_owned();
    }

    let prev_mic = state
        .settings
        .lock()
        .map(|s| s.mic_device_id.clone())
        .unwrap_or(None);

    persist_settings(&app, &normalized)?;

    if let Ok(mut guard) = state.settings.lock() {
        *guard = normalized.clone();
    }

    if let Ok(mut eng_guard) = state.engine.lock() {
        if let Some(eng) = eng_guard.as_mut() {
            eng.set_gain(GainSource::Window, normalized.window_gain);
            eng.set_gain(GainSource::Mic, normalized.mic_gain);
            eng.set_mute(GainSource::Window, normalized.window_muted);
            eng.set_mute(GainSource::Mic, normalized.mic_muted);
            if prev_mic != normalized.mic_device_id && !eng.is_recording() {
                let pid = eng.target_pid();
                eng.change_target(pid, normalized.mic_device_id.clone())?;
            }
        }
    }

    Ok(normalized)
}

#[tauri::command]
async fn pick_save_folder(
    app: AppHandle,
    state: State<'_, AppState>,
) -> Result<Option<Settings>, String> {
    let current = state
        .settings
        .lock()
        .map(|s| s.save_dir.clone())
        .unwrap_or_default();

    let mut builder = app.dialog().file().set_title("Pilih Folder Simpan Rekaman");
    if !current.is_empty() && std::path::Path::new(&current).is_dir() {
        builder = builder.set_directory(&current);
    }

    let picked = tauri::async_runtime::spawn_blocking(move || builder.blocking_pick_folder())
        .await
        .map_err(|e| format!("Gagal membuka dialog folder: {e}"))?;

    let Some(folder) = picked else {
        return Ok(None);
    };

    let path = folder
        .into_path()
        .map_err(|e| format!("Path folder tidak valid: {e}"))?;

    let updated = {
        let mut guard = state
            .settings
            .lock()
            .map_err(|_| "State settings terkunci.".to_string())?;
        guard.save_dir = path.to_string_lossy().into_owned();
        guard.clone()
    };

    persist_settings(&app, &updated)?;
    Ok(Some(updated))
}

#[tauri::command]
fn reset_save_folder(app: AppHandle, state: State<'_, AppState>) -> Result<Settings, String> {
    let dl = default_download_dir(&app);
    let updated = {
        let mut guard = state
            .settings
            .lock()
            .map_err(|_| "State settings terkunci.".to_string())?;
        guard.save_dir = dl.to_string_lossy().into_owned();
        guard.clone()
    };
    persist_settings(&app, &updated)?;
    Ok(updated)
}

#[tauri::command]
fn select_target(app: AppHandle, state: State<'_, AppState>, hwnd: i64) -> Result<(), String> {
    let windows = enumerate_windows()?;
    let win = windows
        .into_iter()
        .find(|w| w.hwnd == hwnd)
        .ok_or_else(|| "Window target tidak ditemukan lagi. Coba refresh daftar window.".to_string())?;

    let settings = state
        .settings
        .lock()
        .map_err(|_| "State settings terkunci.".to_string())?
        .clone();

    if let Ok(mut sel) = state.selected.lock() {
        *sel = Some(SelectedWindow {
            hwnd: win.hwnd,
            pid: win.pid,
            title: win.title,
        });
    }

    let mut eng_guard = state
        .engine
        .lock()
        .map_err(|_| "State engine terkunci.".to_string())?;

    if let Some(eng) = eng_guard.as_mut() {
        eng.change_target(win.pid, settings.mic_device_id.clone())?;
    } else {
        let gains = Gains {
            window_gain: settings.window_gain,
            mic_gain: settings.mic_gain,
            window_muted: settings.window_muted,
            mic_muted: settings.mic_muted,
        };
        let events = Arc::new(TauriEngineEvents { app });
        let engine = Engine::start_monitor(win.pid, settings.mic_device_id, gains, events)?;
        *eng_guard = Some(engine);
    }

    Ok(())
}

#[tauri::command]
fn start_recording(
    app: AppHandle,
    state: State<'_, AppState>,
    mode: String,
    fps: u32,
    cursor: bool,
) -> Result<(), String> {
    let selected = state
        .selected
        .lock()
        .map_err(|_| "State target terkunci.".to_string())?
        .clone()
        .ok_or_else(|| "Pilih window target dulu sebelum merekam.".to_string())?;

    let mut settings = state
        .settings
        .lock()
        .map_err(|_| "State settings terkunci.".to_string())?
        .clone();

    let dl = default_download_dir(&app);
    let (save_dir, fell_back) = settings.resolve_save_dir(&dl);
    if fell_back {
        settings.save_dir = save_dir.to_string_lossy().into_owned();
        let _ = persist_settings(&app, &settings);
        if let Ok(mut g) = state.settings.lock() {
            *g = settings.clone();
        }
        let _ = app.emit(
            "warning",
            format!(
                "Folder simpan sebelumnya tidak ditemukan. Dialihkan ke {}.",
                save_dir.display()
            ),
        );
    }

    // Refresh latest window title if still open.
    let title = enumerate_windows()
        .ok()
        .and_then(|list| list.into_iter().find(|w| w.hwnd == selected.hwnd))
        .map(|w| w.title)
        .unwrap_or(selected.title);

    let base_path = build_output_base_path(&save_dir, &title, Local::now());

    let rec_mode = match mode.as_str() {
        "audio" => EngineRecordMode::AudioOnly,
        "video" => EngineRecordMode::Video {
            hwnd: selected.hwnd,
            fps: if fps == 15 { 15 } else { 30 },
            cursor,
        },
        other => return Err(format!("Mode rekam tidak valid: {other}")),
    };

    let mut eng_guard = state
        .engine
        .lock()
        .map_err(|_| "State engine terkunci.".to_string())?;

    if eng_guard.is_none() {
        let gains = Gains {
            window_gain: settings.window_gain,
            mic_gain: settings.mic_gain,
            window_muted: settings.window_muted,
            mic_muted: settings.mic_muted,
        };
        let events = Arc::new(TauriEngineEvents { app });
        let engine = Engine::start_monitor(
            selected.pid,
            settings.mic_device_id.clone(),
            gains,
            events,
        )?;
        *eng_guard = Some(engine);
    }

    let eng = eng_guard
        .as_mut()
        .ok_or_else(|| "Engine gagal disiapkan.".to_string())?;
    eng.start_recording(base_path, rec_mode, settings.separate_tracks)
}

#[tauri::command]
fn pause_recording(state: State<'_, AppState>) -> Result<(), String> {
    let eng_guard = state
        .engine
        .lock()
        .map_err(|_| "State engine terkunci.".to_string())?;
    let eng = eng_guard
        .as_ref()
        .ok_or_else(|| "Tidak ada engine aktif.".to_string())?;
    eng.pause()
}

#[tauri::command]
fn resume_recording(state: State<'_, AppState>) -> Result<(), String> {
    let eng_guard = state
        .engine
        .lock()
        .map_err(|_| "State engine terkunci.".to_string())?;
    let eng = eng_guard
        .as_ref()
        .ok_or_else(|| "Tidak ada engine aktif.".to_string())?;
    eng.resume()
}

#[tauri::command]
fn stop_recording(state: State<'_, AppState>) -> Result<RecordingResult, String> {
    let mut eng_guard = state
        .engine
        .lock()
        .map_err(|_| "State engine terkunci.".to_string())?;
    let eng = eng_guard
        .as_mut()
        .ok_or_else(|| "Tidak ada rekaman aktif.".to_string())?;
    eng.stop()
}

#[tauri::command]
fn set_gain(app: AppHandle, state: State<'_, AppState>, source: String, value: f32) -> Result<(), String> {
    let src = parse_gain_source(&source)?;
    let clamped = value.clamp(0.0, 1.5);
    if let Ok(eng_guard) = state.engine.lock() {
        if let Some(eng) = eng_guard.as_ref() {
            eng.set_gain(src, clamped);
        }
    }
    if let Ok(mut s_guard) = state.settings.lock() {
        match src {
            GainSource::Window => s_guard.window_gain = clamped,
            GainSource::Mic => s_guard.mic_gain = clamped,
        }
        let _ = persist_settings(&app, &s_guard);
    }
    Ok(())
}

#[tauri::command]
fn set_mute(app: AppHandle, state: State<'_, AppState>, source: String, muted: bool) -> Result<(), String> {
    let src = parse_gain_source(&source)?;
    if let Ok(eng_guard) = state.engine.lock() {
        if let Some(eng) = eng_guard.as_ref() {
            eng.set_mute(src, muted);
        }
    }
    if let Ok(mut s_guard) = state.settings.lock() {
        match src {
            GainSource::Window => s_guard.window_muted = muted,
            GainSource::Mic => s_guard.mic_muted = muted,
        }
        let _ = persist_settings(&app, &s_guard);
    }
    Ok(())
}

#[tauri::command]
fn list_browsers() -> Vec<browser_launcher::BrowserInfo> {
    browser_launcher::list_installed_browsers()
}

#[tauri::command]
fn launch_browser_isolated(browser_id: String, url: Option<String>) -> Result<u32, String> {
    browser_launcher::launch_isolated(&browser_id, url)
}

#[tauri::command]
fn open_in_explorer(path: String) -> Result<(), String> {
    let p = std::path::Path::new(&path);
    if p.exists() {
        Command::new("explorer")
            .arg(format!("/select,{}", p.display()))
            .spawn()
            .map_err(|e| format!("Gagal membuka Explorer: {e}"))?;
        Ok(())
    } else if let Some(parent) = p.parent().filter(|d| d.exists()) {
        Command::new("explorer")
            .arg(parent)
            .spawn()
            .map_err(|e| format!("Gagal membuka folder: {e}"))?;
        Ok(())
    } else {
        Err("File atau folder tidak ditemukan.".to_string())
    }
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_dialog::init())
        .setup(|app| {
            let settings = load_settings(app.handle());
            app.manage(AppState {
                engine: Mutex::new(None),
                settings: Mutex::new(settings),
                selected: Mutex::new(None),
            });
            Ok(())
        })
        .on_window_event(|window, event| {
            if let WindowEvent::CloseRequested { .. } = event {
                if let Some(state) = window.try_state::<AppState>() {
                    if let Ok(mut eng) = state.engine.lock() {
                        *eng = None;
                    }
                }
            }
        })
        .invoke_handler(tauri::generate_handler![
            list_windows,
            list_mics,
            get_settings,
            save_settings,
            pick_save_folder,
            reset_save_folder,
            select_target,
            start_recording,
            pause_recording,
            resume_recording,
            stop_recording,
            set_gain,
            set_mute,
            list_browsers,
            launch_browser_isolated,
            open_in_explorer,
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
