use std::collections::VecDeque;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};
use std::thread::{self, JoinHandle};

use wasapi::{
    AudioClient, DeviceEnumerator, Direction, SampleType, StreamMode, WaveFormat, initialize_mta,
};
use windows::Win32::System::SystemInformation::OSVERSIONINFOW;

use super::{SAMPLE_RATE, pump_wasapi_capture};

const MIN_PROCESS_LOOPBACK_BUILD: u32 = 20348;

#[link(name = "ntdll")]
unsafe extern "system" {
    fn RtlGetVersion(lpVersionInformation: *mut OSVERSIONINFOW) -> i32;
}

/// Queries the real Windows build number via `RtlGetVersion` (unspoofed by compatibility shims).
pub fn windows_build_number() -> u32 {
    let mut info = OSVERSIONINFOW {
        dwOSVersionInfoSize: std::mem::size_of::<OSVERSIONINFOW>() as u32,
        ..Default::default()
    };
    let status = unsafe { RtlGetVersion(&mut info) };
    if status == 0 { info.dwBuildNumber } else { 0 }
}

/// Spawns the WASAPI process-tree loopback capture thread (or system loopback on Win10 < 20348).
pub fn spawn_loopback_thread<F>(
    target_pid: u32,
    shared_buf: Arc<Mutex<VecDeque<f32>>>,
    stop: Arc<AtomicBool>,
    on_warning: F,
) -> JoinHandle<()>
where
    F: Fn(String) + Send + 'static,
{
    thread::Builder::new()
        .name("meetrec-loopback".to_string())
        .spawn(move || {
            if let Err(err) = initialize_mta().ok() {
                on_warning(format!("Gagal inisialisasi COM MTA loopback: {err}"));
                return;
            }

            let desired_format = WaveFormat::new(32, 32, SampleType::Float, SAMPLE_RATE as usize, 2, None);
            let build = windows_build_number();

            let client_res = if build >= MIN_PROCESS_LOOPBACK_BUILD {
                AudioClient::new_application_loopback_client(target_pid, true).and_then(|mut c| {
                    let mode = StreamMode::EventsShared {
                        autoconvert: true,
                        buffer_duration_hns: 0,
                    };
                    c.initialize_client(&desired_format, Direction::Capture, mode, None)?;
                    Ok(c)
                })
            } else {
                on_warning(format!(
                    "Windows Build {build} < 20348 tidak mendukung isolasi per-proses; memakai System Loopback."
                ));
                init_system_loopback(&desired_format)
            };

            let audio_client = match client_res {
                Ok(c) => c,
                Err(e) => {
                    on_warning(format!(
                        "Loopback proses PID {target_pid} gagal dimulai: {e}"
                    ));
                    return;
                }
            };

            if !stop.load(Ordering::Relaxed) {
                if let Err(e) = pump_wasapi_capture(audio_client, shared_buf, stop) {
                    on_warning(format!("Loopback berhenti: {e}"));
                }
            }
        })
        .expect("spawn loopback thread")
}

fn init_system_loopback(desired_format: &WaveFormat) -> Result<AudioClient, wasapi::WasapiError> {
    let enumerator = DeviceEnumerator::new()?;
    let device = enumerator.get_default_device(Direction::Render)?;
    let mut audio_client = device.get_iaudioclient()?;
    let (_def_time, min_time) = audio_client.get_device_period()?;
    let mode = StreamMode::EventsShared {
        autoconvert: true,
        buffer_duration_hns: min_time,
    };
    audio_client.initialize_client(desired_format, Direction::Capture, mode, None)?;
    Ok(audio_client)
}
