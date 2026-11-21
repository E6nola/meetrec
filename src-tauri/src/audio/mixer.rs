use std::collections::VecDeque;
use std::sync::atomic::{AtomicBool, AtomicU32, AtomicU64, Ordering};
use std::sync::{Arc, Mutex, mpsc::Sender};
use std::thread::{self, JoinHandle};
use std::time::{Duration, Instant};

use serde::Serialize;

use super::{CHANNELS, SAMPLE_RATE};

const MAX_DRIFT_SAMPLES: usize = (SAMPLE_RATE as usize * CHANNELS * 200) / 1000;
const KEEP_AFTER_TRIM_SAMPLES: usize = (SAMPLE_RATE as usize * CHANNELS * 40) / 1000;
const LATENCY_OFFSET: Duration = Duration::from_millis(40);
const DB_FLOOR: f32 = -90.0;

#[derive(Debug, Clone, Copy)]
pub struct Gains {
    pub window_gain: f32,
    pub mic_gain: f32,
    pub window_muted: bool,
    pub mic_muted: bool,
}

impl Default for Gains {
    fn default() -> Self {
        Self {
            window_gain: 1.0,
            mic_gain: 1.0,
            window_muted: false,
            mic_muted: false,
        }
    }
}

/// Lock-free gain and mute state updated directly by UI sliders/buttons.
#[derive(Debug)]
pub struct AtomicGains {
    window_gain_bits: AtomicU32,
    mic_gain_bits: AtomicU32,
    window_muted: AtomicBool,
    mic_muted: AtomicBool,
}

impl AtomicGains {
    pub fn new(g: Gains) -> Self {
        Self {
            window_gain_bits: AtomicU32::new(g.window_gain.clamp(0.0, 1.5).to_bits()),
            mic_gain_bits: AtomicU32::new(g.mic_gain.clamp(0.0, 1.5).to_bits()),
            window_muted: AtomicBool::new(g.window_muted),
            mic_muted: AtomicBool::new(g.mic_muted),
        }
    }

    pub fn snapshot(&self) -> Gains {
        Gains {
            window_gain: f32::from_bits(self.window_gain_bits.load(Ordering::Relaxed)),
            mic_gain: f32::from_bits(self.mic_gain_bits.load(Ordering::Relaxed)),
            window_muted: self.window_muted.load(Ordering::Relaxed),
            mic_muted: self.mic_muted.load(Ordering::Relaxed),
        }
    }

    pub fn set_window_gain(&self, val: f32) {
        self.window_gain_bits
            .store(val.clamp(0.0, 1.5).to_bits(), Ordering::Relaxed);
    }

    pub fn set_mic_gain(&self, val: f32) {
        self.mic_gain_bits
            .store(val.clamp(0.0, 1.5).to_bits(), Ordering::Relaxed);
    }

    pub fn set_window_muted(&self, muted: bool) {
        self.window_muted.store(muted, Ordering::Relaxed);
    }

    pub fn set_mic_muted(&self, muted: bool) {
        self.mic_muted.store(muted, Ordering::Relaxed);
    }
}

#[derive(Debug, Clone, PartialEq)]
pub struct Chunk {
    pub mixed: Vec<f32>,
    pub window: Vec<f32>,
    pub mic: Vec<f32>,
}

#[derive(Debug, Clone, Serialize)]
pub struct MetersPayload {
    pub window_peak_db: f32,
    pub window_rms_db: f32,
    pub mic_peak_db: f32,
    pub mic_rms_db: f32,
    pub recording: bool,
    pub paused: bool,
    pub elapsed_ms: u64,
}

/// Drops oldest audio samples down to 40 ms whenever backlog exceeds 200 ms.
pub fn trim_drift(buf: &mut VecDeque<f32>) {
    if buf.len() > MAX_DRIFT_SAMPLES {
        let drop_count = (buf.len() - KEEP_AFTER_TRIM_SAMPLES) & !1;
        buf.drain(..drop_count);
    }
}

/// Pulls `frames` stereo frames from both queues, padding silence, applying gain/mute, and mixing.
pub fn mix_chunk(
    win: &mut VecDeque<f32>,
    mic: &mut VecDeque<f32>,
    frames: usize,
    g: Gains,
) -> Chunk {
    let total_samples = frames * CHANNELS;
    let mut window_out = Vec::with_capacity(total_samples);
    let mut mic_out = Vec::with_capacity(total_samples);
    let mut mixed_out = Vec::with_capacity(total_samples);

    let wg = if g.window_muted { 0.0 } else { g.window_gain };
    let mg = if g.mic_muted { 0.0 } else { g.mic_gain };

    for _ in 0..total_samples {
        let w = (win.pop_front().unwrap_or(0.0) * wg).clamp(-1.0, 1.0);
        let m = (mic.pop_front().unwrap_or(0.0) * mg).clamp(-1.0, 1.0);
        let sum = (w + m).clamp(-1.0, 1.0);
        window_out.push(w);
        mic_out.push(m);
        mixed_out.push(sum);
    }

    Chunk {
        mixed: mixed_out,
        window: window_out,
        mic: mic_out,
    }
}

/// Converts normalized `[-1.0, 1.0]` floats to clamped 16-bit signed PCM.
pub fn f32_to_i16(samples: &[f32]) -> Vec<i16> {
    samples
        .iter()
        .map(|&s| (s.clamp(-1.0, 1.0) * 32767.0).round() as i16)
        .collect()
}

/// Converts linear amplitude `[0.0, 1.0]` to dBFS floored at `-90.0`.
pub fn to_dbfs(linear: f32) -> f32 {
    if !linear.is_finite() || linear <= 1e-5 {
        return DB_FLOOR;
    }
    let db = 20.0 * linear.log10();
    db.clamp(DB_FLOOR, 0.0)
}

/// Computes `(peak_db, rms_db)` over a buffer of interleaved f32 samples.
pub fn peak_and_rms_db(samples: &[f32]) -> (f32, f32) {
    if samples.is_empty() {
        return (DB_FLOOR, DB_FLOOR);
    }
    let mut peak = 0.0_f32;
    let mut sq_sum = 0.0_f64;
    for &s in samples {
        let abs = s.abs();
        if abs > peak {
            peak = abs;
        }
        sq_sum += (s as f64) * (s as f64);
    }
    let rms = (sq_sum / samples.len() as f64).sqrt() as f32;
    (to_dbfs(peak), to_dbfs(rms))
}

/// Shared recording/meter control state owned by `Engine` and read by the mixer thread.
pub struct MixerControl {
    pub stop: Arc<AtomicBool>,
    pub recording: Arc<AtomicBool>,
    pub paused: Arc<AtomicBool>,
    pub elapsed_ms: Arc<AtomicU64>,
    pub gains: Arc<AtomicGains>,
    pub chunk_tx: Mutex<Option<Sender<Chunk>>>,
}

/// Spawns the 10 ms wall-clock mixer thread emitting ~20 Hz meter events and forwarding recording chunks.
pub fn spawn_mixer_thread<F>(
    win_buf: Arc<Mutex<VecDeque<f32>>>,
    mic_buf: Arc<Mutex<VecDeque<f32>>>,
    ctrl: Arc<MixerControl>,
    on_meters: F,
) -> JoinHandle<()>
where
    F: Fn(MetersPayload) + Send + 'static,
{
    thread::Builder::new()
        .name("meetrec-mixer".to_string())
        .spawn(move || {
            let start = Instant::now();
            let mut frames_emitted: u64 = 0;
            let mut last_meter_emit = Instant::now();
            let mut last_tick = Instant::now();
            let mut win_peak_acc = 0.0_f32;
            let mut win_rms_acc = 0.0_f32;
            let mut mic_peak_acc = 0.0_f32;
            let mut mic_rms_acc = 0.0_f32;
            let mut acc_count = 0_u32;

            while !ctrl.stop.load(Ordering::Relaxed) {
                thread::sleep(Duration::from_millis(10));
                let now = Instant::now();
                let dt = now.duration_since(last_tick);
                last_tick = now;

                let is_rec = ctrl.recording.load(Ordering::Relaxed);
                let is_paused = ctrl.paused.load(Ordering::Relaxed);
                if is_rec && !is_paused {
                    ctrl.elapsed_ms
                        .fetch_add(dt.as_millis() as u64, Ordering::Relaxed);
                }

                let elapsed = now.duration_since(start);
                if elapsed <= LATENCY_OFFSET {
                    continue;
                }

                let desired_frames =
                    ((elapsed - LATENCY_OFFSET).as_secs_f64() * SAMPLE_RATE as f64) as u64;
                let frames_needed = desired_frames.saturating_sub(frames_emitted).min(4800) as usize;
                if frames_needed == 0 {
                    continue;
                }
                frames_emitted += frames_needed as u64;

                let gains = ctrl.gains.snapshot();
                let chunk = {
                    let mut wg = win_buf.lock().unwrap_or_else(|e| e.into_inner());
                    let mut mg = mic_buf.lock().unwrap_or_else(|e| e.into_inner());
                    trim_drift(&mut wg);
                    trim_drift(&mut mg);
                    mix_chunk(&mut wg, &mut mg, frames_needed, gains)
                };

                let (wp, wr) = peak_and_rms_linear(&chunk.window);
                let (mp, mr) = peak_and_rms_linear(&chunk.mic);
                win_peak_acc = win_peak_acc.max(wp);
                win_rms_acc = win_rms_acc.max(wr);
                mic_peak_acc = mic_peak_acc.max(mp);
                mic_rms_acc = mic_rms_acc.max(mr);
                acc_count += 1;

                if last_meter_emit.elapsed() >= Duration::from_millis(50) || acc_count >= 5 {
                    on_meters(MetersPayload {
                        window_peak_db: to_dbfs(win_peak_acc),
                        window_rms_db: to_dbfs(win_rms_acc),
                        mic_peak_db: to_dbfs(mic_peak_acc),
                        mic_rms_db: to_dbfs(mic_rms_acc),
                        recording: is_rec,
                        paused: is_paused,
                        elapsed_ms: ctrl.elapsed_ms.load(Ordering::Relaxed),
                    });
                    win_peak_acc = 0.0;
                    win_rms_acc = 0.0;
                    mic_peak_acc = 0.0;
                    mic_rms_acc = 0.0;
                    acc_count = 0;
                    last_meter_emit = Instant::now();
                }

                if is_rec && !is_paused {
                    if let Ok(tx_guard) = ctrl.chunk_tx.lock() {
                        if let Some(tx) = tx_guard.as_ref() {
                            let _ = tx.send(chunk);
                        }
                    }
                }
            }
        })
        .expect("spawn mixer thread")
}

fn peak_and_rms_linear(samples: &[f32]) -> (f32, f32) {
    if samples.is_empty() {
        return (0.0, 0.0);
    }
    let mut peak = 0.0_f32;
    let mut sq = 0.0_f64;
    for &s in samples {
        let a = s.abs();
        if a > peak {
            peak = a;
        }
        sq += (s as f64) * (s as f64);
    }
    (peak, (sq / samples.len() as f64).sqrt() as f32)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn mix_chunk_pads_applies_gain_mute_and_clamps() {
        let mut win = VecDeque::from(vec![0.8_f32, 0.8]); // 1 stereo frame
        let mut mic = VecDeque::from(vec![0.6_f32, -0.6, 0.5, 0.5]); // 2 stereo frames

        let chunk = mix_chunk(
            &mut win,
            &mut mic,
            3,
            Gains {
                window_gain: 1.0,
                mic_gain: 1.0,
                window_muted: false,
                mic_muted: false,
            },
        );

        assert_eq!(chunk.mixed.len(), 6);
        assert_eq!(chunk.window, vec![0.8, 0.8, 0.0, 0.0, 0.0, 0.0]);
        assert_eq!(chunk.mic, vec![0.6, -0.6, 0.5, 0.5, 0.0, 0.0]);
        // Frame 0 L: 0.8 + 0.6 = 1.4 -> clamped to 1.0; R: 0.8 - 0.6 = 0.2
        assert!((chunk.mixed[0] - 1.0).abs() < 1e-6);
        assert!((chunk.mixed[1] - 0.2).abs() < 1e-6);
        // Frame 2 padded silence
        assert_eq!(chunk.mixed[4], 0.0);
        assert_eq!(chunk.mixed[5], 0.0);

        // Mute check
        let mut w2 = VecDeque::from(vec![0.5, 0.5]);
        let mut m2 = VecDeque::from(vec![0.4, 0.4]);
        let muted = mix_chunk(
            &mut w2,
            &mut m2,
            1,
            Gains {
                window_gain: 1.5,
                mic_gain: 1.5,
                window_muted: true,
                mic_muted: false,
            },
        );
        assert_eq!(muted.window, vec![0.0, 0.0]);
        assert!((muted.mixed[0] - 0.6).abs() < 1e-6);
    }

    #[test]
    fn drift_trim_drops_oldest_when_over_200ms() {
        let over = MAX_DRIFT_SAMPLES + 1000;
        let mut buf: VecDeque<f32> = (0..over).map(|i| i as f32).collect();
        trim_drift(&mut buf);
        assert!(buf.len() <= KEEP_AFTER_TRIM_SAMPLES + 1);
        assert_eq!(buf.len() % 2, 0);
        // Oldest elements dropped, newest preserved at the back.
        assert_eq!(*buf.back().unwrap(), (over - 1) as f32);
    }

    #[test]
    fn f32_to_i16_clamps_bounds() {
        let out = f32_to_i16(&[-2.5, -1.0, 0.0, 1.0, 2.5]);
        assert_eq!(out, vec![-32767, -32767, 0, 32767, 32767]);
    }

    #[test]
    fn to_dbfs_handles_silence_and_unity() {
        assert_eq!(to_dbfs(0.0), -90.0);
        assert_eq!(to_dbfs(1e-8), -90.0);
        assert!((to_dbfs(1.0) - 0.0).abs() < 1e-5);
    }
}
