use std::env;
use std::fs;
use std::path::PathBuf;
use std::sync::Arc;
use std::thread;
use std::time::Duration;

use chrono::Local;
use windows::Win32::Foundation::HWND;
use windows::Win32::UI::WindowsAndMessaging::GetWindowThreadProcessId;

use meetrec_lib::audio::mic::list_mics;
use meetrec_lib::audio::mixer::{Gains, MetersPayload};
use meetrec_lib::engine::{Engine, EngineEvents, EngineRecordMode};
use meetrec_lib::window_enum::enumerate_windows;

struct ProbeEvents;

impl EngineEvents for ProbeEvents {
    fn on_meters(&self, _payload: MetersPayload) {}

    fn on_warning(&self, msg: String) {
        eprintln!("[WARN] {msg}");
    }
}

fn main() -> Result<(), String> {
    let args: Vec<String> = env::args().collect();
    let mut pid: Option<u32> = None;
    let mut hwnd: Option<i64> = None;
    let mut seconds: u64 = 8;
    let mut out_dir = env::temp_dir().join("meetrec_probe");
    let mut separate = false;
    let mut video = false;
    let mut mic_match: Option<String> = None;

    let mut i = 1;
    while i < args.len() {
        match args[i].as_str() {
            "--list-mics" => {
                for m in list_mics()? {
                    println!("MIC|{}|{}|{}", m.id, m.is_default, m.name);
                }
                return Ok(());
            }
            "--mic" => {
                i += 1;
                mic_match = Some(args.get(i).ok_or("Missing value for --mic")?.clone());
            }
            "--pid" => {
                i += 1;
                pid = Some(
                    args.get(i)
                        .ok_or("Missing value for --pid")?
                        .parse::<u32>()
                        .map_err(|e| format!("Invalid --pid: {e}"))?,
                );
            }
            "--hwnd" => {
                i += 1;
                hwnd = Some(
                    args.get(i)
                        .ok_or("Missing value for --hwnd")?
                        .parse::<i64>()
                        .map_err(|e| format!("Invalid --hwnd: {e}"))?,
                );
            }
            "--seconds" => {
                i += 1;
                seconds = args
                    .get(i)
                    .ok_or("Missing value for --seconds")?
                    .parse::<u64>()
                    .map_err(|e| format!("Invalid --seconds: {e}"))?;
            }
            "--out" => {
                i += 1;
                out_dir = PathBuf::from(args.get(i).ok_or("Missing value for --out")?);
            }
            "--separate" => separate = true,
            "--video" => video = true,
            other => return Err(format!("Unknown argument: {other}")),
        }
        i += 1;
    }

    let resolved_pid = match (pid, hwnd) {
        (Some(p), _) => p,
        (None, Some(h)) => {
            let mut p = 0u32;
            unsafe {
                GetWindowThreadProcessId(HWND(h as isize as *mut std::ffi::c_void), Some(&mut p));
            }
            if p == 0 {
                return Err(format!("Could not resolve PID for HWND {h}"));
            }
            p
        }
        (None, None) => return Err("Provide --pid <PID> or --hwnd <HWND>".to_string()),
    };

    let mode = if video {
        let target_hwnd = match hwnd {
            Some(h) => h,
            None => {
                let mut found_win = None;
                for _ in 0..20 {
                    if let Ok(wins) = enumerate_windows() {
                        if let Some(w) = wins.into_iter().find(|w| w.pid == resolved_pid) {
                            found_win = Some(w);
                            break;
                        }
                    }
                    thread::sleep(Duration::from_millis(150));
                }
                let w = found_win.ok_or_else(|| {
                    format!("No visible non-empty window found for PID {resolved_pid} within 3s")
                })?;
                println!("RESOLVED_HWND={} TITLE={}", w.hwnd, w.title);
                w.hwnd
            }
        };
        EngineRecordMode::Video {
            hwnd: target_hwnd,
            fps: 30,
            cursor: true,
        }
    } else {
        EngineRecordMode::AudioOnly
    };

    fs::create_dir_all(&out_dir).map_err(|e| format!("Failed to create out dir: {e}"))?;
    let stamp = Local::now().format("%Y-%m-%d_%H-%M-%S_%3f");
    let base_path = out_dir.join(format!("probe_{stamp}"));

    let resolved_mic = if let Some(substr) = mic_match {
        let mics = list_mics()?;
        let found = mics
            .into_iter()
            .find(|m| m.name.to_lowercase().contains(&substr.to_lowercase()))
            .ok_or_else(|| format!("No mic matching '{substr}'"))?;
        println!("USING_MIC={}", found.name);
        Some(found.id)
    } else {
        None
    };

    let mut engine = Engine::start_monitor(
        resolved_pid,
        resolved_mic,
        Gains::default(),
        Arc::new(ProbeEvents),
    )?;

    // Allow capture threads to prime audio buffers briefly.
    thread::sleep(Duration::from_millis(200));

    engine.start_recording(base_path, mode, separate)?;
    thread::sleep(Duration::from_secs(seconds));
    let result = engine.stop()?;
    engine.stop_monitor();

    println!("DURATION_MS={}", result.duration_ms);
    for file in result.files {
        println!("OUTPUT={file}");
    }

    Ok(())
}
