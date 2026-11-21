use std::collections::VecDeque;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};
use std::thread::{self, JoinHandle};
use std::time::Duration;

use serde::Serialize;
use wasapi::{
    DeviceEnumerator, Direction, SampleType, StreamMode, WaveFormat, initialize_mta,
};

use super::{SAMPLE_RATE, pump_wasapi_capture};

/// Active microphone input device metadata.
#[derive(Debug, Clone, Serialize)]
pub struct MicDeviceInfo {
    pub id: String,
    pub name: String,
    pub is_default: bool,
}

/// Lists active microphone devices on a dedicated MTA COM thread.
pub fn list_mics() -> Result<Vec<MicDeviceInfo>, String> {
    thread::spawn(|| {
        let _ = initialize_mta().ok();
        let enumerator =
            DeviceEnumerator::new().map_err(|e| format!("Gagal akses enumerator audio: {e}"))?;
        let default_id = enumerator
            .get_default_device(Direction::Capture)
            .ok()
            .and_then(|d| d.get_id().ok());

        let collection = enumerator
            .get_device_collection(Direction::Capture)
            .map_err(|e| format!("Gagal daftar perangkat mic: {e}"))?;

        let mut list = Vec::new();
        for item in &collection {
            let Ok(dev) = item else { continue };
            let Ok(id) = dev.get_id() else { continue };
            let name = dev
                .get_friendlyname()
                .unwrap_or_else(|_| "Microphone".to_string());
            let is_default = default_id.as_deref() == Some(id.as_str());
            list.push(MicDeviceInfo {
                id,
                name,
                is_default,
            });
        }
        Ok(list)
    })
    .join()
    .map_err(|_| "Thread enumerasi mic panic".to_string())?
}

/// Spawns WASAPI shared-mode microphone capture auto-converted to 48 kHz stereo f32.
pub fn spawn_mic_thread<F>(
    device_id: Option<String>,
    shared_buf: Arc<Mutex<VecDeque<f32>>>,
    stop: Arc<AtomicBool>,
    on_warning: F,
) -> JoinHandle<()>
where
    F: Fn(String) + Send + 'static,
{
    thread::Builder::new()
        .name("meetrec-mic".to_string())
        .spawn(move || {
            if let Err(err) = initialize_mta().ok() {
                on_warning(format!("Gagal inisialisasi COM MTA mic: {err}"));
                return;
            }

            let enumerator = match DeviceEnumerator::new() {
                Ok(e) => e,
                Err(e) => {
                    on_warning(format!("Gagal membuka DeviceEnumerator mic: {e}"));
                    return;
                }
            };

            let device = match device_id.as_deref().filter(|s| !s.is_empty()) {
                Some(id) => enumerator
                    .get_device(id)
                    .or_else(|_| enumerator.get_default_device(Direction::Capture)),
                None => enumerator.get_default_device(Direction::Capture),
            };

            let device = match device {
                Ok(d) => d,
                Err(_) => {
                    on_warning("Microphone tidak ditemukan; hanya audio window yang direkam.".to_string());
                    while !stop.load(Ordering::Relaxed) {
                        thread::sleep(Duration::from_millis(100));
                    }
                    return;
                }
            };

            let mut audio_client = match device.get_iaudioclient() {
                Ok(c) => c,
                Err(e) => {
                    on_warning(format!("Gagal membuka AudioClient mic: {e}"));
                    return;
                }
            };

            let desired_format = WaveFormat::new(32, 32, SampleType::Float, SAMPLE_RATE as usize, 2, None);
            let min_time = audio_client
                .get_device_period()
                .map(|(_, min)| min)
                .unwrap_or(100_000);
            let mode = StreamMode::EventsShared {
                autoconvert: true,
                buffer_duration_hns: min_time,
            };

            if let Err(e) =
                audio_client.initialize_client(&desired_format, Direction::Capture, mode, None)
            {
                on_warning(format!("Gagal inisialisasi stream mic: {e}"));
                return;
            }

            if let Err(e) = pump_wasapi_capture(audio_client, shared_buf, stop) {
                on_warning(format!("Stream mic berhenti: {e}"));
            }
        })
        .expect("spawn mic thread")
}
