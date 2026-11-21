pub mod loopback;
pub mod mic;
pub mod mixer;

use std::collections::VecDeque;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};

use wasapi::{AudioClient, WasapiError};

/// Target sample rate for all internal audio streams (Hz).
pub const SAMPLE_RATE: u32 = 48_000;
/// Target channel count (stereo).
pub const CHANNELS: usize = 2;
/// Maximum ring-buffer backlog before dropping old bytes inside capture pump (1 second).
const MAX_SHARED_SAMPLES: usize = SAMPLE_RATE as usize * CHANNELS;

/// Pumps 32-bit float stereo packets from an initialized WASAPI `AudioClient` into `shared_buf`.
/// Event-wait timeouts during silence are expected and keep the capture loop alive until `stop`.
pub fn pump_wasapi_capture(
    audio_client: AudioClient,
    shared_buf: Arc<Mutex<VecDeque<f32>>>,
    stop: Arc<AtomicBool>,
) -> Result<(), String> {
    let h_event = audio_client
        .set_get_eventhandle()
        .map_err(|e| format!("Gagal membuat event handle WASAPI: {e}"))?;
    let capture_client = audio_client
        .get_audiocaptureclient()
        .map_err(|e| format!("Gagal membuat AudioCaptureClient: {e}"))?;

    audio_client
        .start_stream()
        .map_err(|e| format!("Gagal memulai stream WASAPI: {e}"))?;

    let mut raw_bytes: VecDeque<u8> = VecDeque::with_capacity(SAMPLE_RATE as usize * 4);

    while !stop.load(Ordering::Relaxed) {
        loop {
            match capture_client.get_next_packet_size() {
                Ok(Some(frames)) if frames > 0 => {
                    if let Err(e) = capture_client.read_from_device_to_deque(&mut raw_bytes) {
                        let _ = audio_client.stop_stream();
                        return Err(format!("Gagal membaca buffer WASAPI: {e}"));
                    }
                }
                Ok(_) => break,
                Err(e) => {
                    let _ = audio_client.stop_stream();
                    return Err(format!("Gagal query packet size WASAPI: {e}"));
                }
            }
        }

        let usable_bytes = (raw_bytes.len() / 4) * 4;
        if usable_bytes > 0 {
            let drained: Vec<u8> = raw_bytes.drain(..usable_bytes).collect();
            if let Ok(mut guard) = shared_buf.lock() {
                for bytes in drained.chunks_exact(4) {
                    let sample = f32::from_le_bytes([bytes[0], bytes[1], bytes[2], bytes[3]]);
                    guard.push_back(sample);
                }
                if guard.len() > MAX_SHARED_SAMPLES {
                    let excess = (guard.len() - MAX_SHARED_SAMPLES) & !1;
                    guard.drain(..excess);
                }
            }
        }

        match h_event.wait_for_event(100) {
            Ok(()) => {}
            Err(WasapiError::EventTimeout) => continue,
            Err(e) => {
                let _ = audio_client.stop_stream();
                return Err(format!("Gagal menunggu event WASAPI: {e}"));
            }
        }
    }

    let _ = audio_client.stop_stream();
    Ok(())
}
