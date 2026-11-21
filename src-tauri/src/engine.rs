use std::collections::VecDeque;
use std::path::PathBuf;
use std::sync::atomic::{AtomicBool, AtomicU64, Ordering};
use std::sync::mpsc::{self, Receiver, TryRecvError};
use std::sync::{Arc, Mutex};
use std::thread::{self, JoinHandle};
use std::time::Duration;

use serde::Serialize;

use crate::audio::loopback::spawn_loopback_thread;
use crate::audio::mic::spawn_mic_thread;
use crate::audio::mixer::{
    AtomicGains, Chunk, Gains, MetersPayload, MixerControl, spawn_mixer_thread,
};
use crate::encoder::mf_writer::{AudioWriter, AvWriter, MfSessionGuard};
use crate::video::wgc_capture::{RecordingClock, VideoFramePacket, WgcSession};

/// Event sink decouples the capture engine from Tauri so headless CLI probes can share it.
pub trait EngineEvents: Send + Sync + 'static {
    fn on_meters(&self, payload: MetersPayload);
    fn on_warning(&self, msg: String);
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum GainSource {
    Window,
    Mic,
}

#[derive(Debug, Clone, Copy)]
pub enum EngineRecordMode {
    AudioOnly,
    Video {
        hwnd: i64,
        fps: u32,
        cursor: bool,
    },
}

#[derive(Debug, Clone, Serialize)]
pub struct RecordingResult {
    pub files: Vec<String>,
    pub duration_ms: u64,
}

struct ActiveRecording {
    files: Vec<String>,
    clock: Option<Arc<RecordingClock>>,
    wgc: Option<WgcSession>,
    writer_handle: JoinHandle<Result<(), String>>,
}

/// Core capture, live-monitoring, and encoding engine.
pub struct Engine {
    target_pid: u32,
    mic_id: Option<String>,
    win_buf: Arc<Mutex<VecDeque<f32>>>,
    mic_buf: Arc<Mutex<VecDeque<f32>>>,
    capture_stop: Arc<AtomicBool>,
    loopback_handle: Option<JoinHandle<()>>,
    mic_handle: Option<JoinHandle<()>>,
    mixer_ctrl: Arc<MixerControl>,
    mixer_handle: Option<JoinHandle<()>>,
    active_recording: Option<ActiveRecording>,
    events: Arc<dyn EngineEvents>,
}

impl Engine {
    /// Starts live loopback + microphone capture and the 10 ms mixer/meter thread.
    pub fn start_monitor(
        target_pid: u32,
        mic_id: Option<String>,
        gains: Gains,
        events: Arc<dyn EngineEvents>,
    ) -> Result<Self, String> {
        let win_buf = Arc::new(Mutex::new(VecDeque::with_capacity(48000 * 2)));
        let mic_buf = Arc::new(Mutex::new(VecDeque::with_capacity(48000 * 2)));
        let capture_stop = Arc::new(AtomicBool::new(false));
        let mixer_stop = Arc::new(AtomicBool::new(false));

        let mixer_ctrl = Arc::new(MixerControl {
            stop: mixer_stop,
            recording: Arc::new(AtomicBool::new(false)),
            paused: Arc::new(AtomicBool::new(false)),
            elapsed_ms: Arc::new(AtomicU64::new(0)),
            gains: Arc::new(AtomicGains::new(gains)),
            chunk_tx: Mutex::new(None),
        });

        let lb_events = events.clone();
        let loopback_handle = spawn_loopback_thread(
            target_pid,
            win_buf.clone(),
            capture_stop.clone(),
            move |msg| lb_events.on_warning(msg),
        );

        let mic_events = events.clone();
        let mic_handle = spawn_mic_thread(
            mic_id.clone(),
            mic_buf.clone(),
            capture_stop.clone(),
            move |msg| mic_events.on_warning(msg),
        );

        let meter_events = events.clone();
        let mixer_handle = spawn_mixer_thread(
            win_buf.clone(),
            mic_buf.clone(),
            mixer_ctrl.clone(),
            move |payload| meter_events.on_meters(payload),
        );

        Ok(Self {
            target_pid,
            mic_id,
            win_buf,
            mic_buf,
            capture_stop,
            loopback_handle: Some(loopback_handle),
            mic_handle: Some(mic_handle),
            mixer_ctrl,
            mixer_handle: Some(mixer_handle),
            active_recording: None,
            events,
        })
    }

    pub fn is_recording(&self) -> bool {
        self.active_recording.is_some()
    }

    pub fn target_pid(&self) -> u32 {
        self.target_pid
    }

    /// Switches target PID or microphone device while keeping the mixer alive.
    pub fn change_target(&mut self, target_pid: u32, mic_id: Option<String>) -> Result<(), String> {
        if self.is_recording() {
            return Err("Hentikan rekaman dulu sebelum mengganti sumber.".to_string());
        }
        if self.target_pid == target_pid && self.mic_id == mic_id {
            return Ok(());
        }

        self.capture_stop.store(true, Ordering::Relaxed);
        if let Some(h) = self.loopback_handle.take() {
            let _ = h.join();
        }
        if let Some(h) = self.mic_handle.take() {
            let _ = h.join();
        }

        if let Ok(mut g) = self.win_buf.lock() {
            g.clear();
        }
        if let Ok(mut g) = self.mic_buf.lock() {
            g.clear();
        }

        self.target_pid = target_pid;
        self.mic_id = mic_id.clone();
        self.capture_stop = Arc::new(AtomicBool::new(false));

        let lb_events = self.events.clone();
        self.loopback_handle = Some(spawn_loopback_thread(
            target_pid,
            self.win_buf.clone(),
            self.capture_stop.clone(),
            move |msg| lb_events.on_warning(msg),
        ));

        let mic_events = self.events.clone();
        self.mic_handle = Some(spawn_mic_thread(
            mic_id,
            self.mic_buf.clone(),
            self.capture_stop.clone(),
            move |msg| mic_events.on_warning(msg),
        ));

        Ok(())
    }

    /// Starts encoding mixed audio (and optional window video) to disk.
    pub fn start_recording(
        &mut self,
        base_path: PathBuf,
        mode: EngineRecordMode,
        separate_tracks: bool,
    ) -> Result<(), String> {
        if self.active_recording.is_some() {
            return Err("Rekaman sedang berjalan.".to_string());
        }

        self.mixer_ctrl.elapsed_ms.store(0, Ordering::Relaxed);
        self.mixer_ctrl.paused.store(false, Ordering::Relaxed);

        let (chunk_tx, chunk_rx) = mpsc::channel::<Chunk>();
        let (init_tx, init_rx) = mpsc::sync_channel::<Result<(), String>>(1);

        let base_str = base_path.to_string_lossy().into_owned();
        let win_track_path = PathBuf::from(format!("{base_str}_window.m4a"));
        let mic_track_path = PathBuf::from(format!("{base_str}_mic.m4a"));

        let mut files = Vec::new();
        let (main_path, clock, wgc_session, video_rx, dims) = match mode {
            EngineRecordMode::AudioOnly => {
                let p = PathBuf::from(format!("{base_str}.m4a"));
                files.push(p.to_string_lossy().into_owned());
                (p, None, None, None, None)
            }
            EngineRecordMode::Video { hwnd, fps, cursor } => {
                let p = PathBuf::from(format!("{base_str}.mp4"));
                files.push(p.to_string_lossy().into_owned());
                let clock = Arc::new(RecordingClock::new());
                let (v_tx, v_rx) = mpsc::channel::<VideoFramePacket>();
                let (wgc, w, h) = WgcSession::start(
                    hwnd,
                    fps,
                    cursor,
                    self.mixer_ctrl.paused.clone(),
                    clock.clone(),
                    v_tx,
                )?;
                (p, Some(clock), Some(wgc), Some(v_rx), Some((w, h, fps)))
            }
        };

        if separate_tracks {
            files.push(win_track_path.to_string_lossy().into_owned());
            files.push(mic_track_path.to_string_lossy().into_owned());
        }

        let writer_handle = thread::Builder::new()
            .name("meetrec-writer".to_string())
            .spawn(move || -> Result<(), String> {
                let _mf_guard = match MfSessionGuard::new() {
                    Ok(g) => g,
                    Err(e) => {
                        let _ = init_tx.send(Err(e.clone()));
                        return Err(e);
                    }
                };

                let mut win_writer = if separate_tracks {
                    match AudioWriter::new(&win_track_path) {
                        Ok(w) => Some(w),
                        Err(e) => {
                            let _ = init_tx.send(Err(e.clone()));
                            return Err(e);
                        }
                    }
                } else {
                    None
                };

                let mut mic_writer = if separate_tracks {
                    match AudioWriter::new(&mic_track_path) {
                        Ok(w) => Some(w),
                        Err(e) => {
                            let _ = init_tx.send(Err(e.clone()));
                            return Err(e);
                        }
                    }
                } else {
                    None
                };

                if let (Some(v_rx), Some((w, h, fps))) = (video_rx, dims) {
                    let mut av_writer = match AvWriter::new(&main_path, w, h, fps) {
                        Ok(w) => w,
                        Err(e) => {
                            let _ = init_tx.send(Err(e.clone()));
                            return Err(e);
                        }
                    };
                    let _ = init_tx.send(Ok(()));
                    run_av_writer_loop(
                        chunk_rx,
                        v_rx,
                        &mut av_writer,
                        &mut win_writer,
                        &mut mic_writer,
                    )?;
                    av_writer.finalize()?;
                } else {
                    let mut audio_writer = match AudioWriter::new(&main_path) {
                        Ok(w) => w,
                        Err(e) => {
                            let _ = init_tx.send(Err(e.clone()));
                            return Err(e);
                        }
                    };
                    let _ = init_tx.send(Ok(()));
                    run_audio_writer_loop(
                        chunk_rx,
                        &mut audio_writer,
                        &mut win_writer,
                        &mut mic_writer,
                    )?;
                    audio_writer.finalize()?;
                }

                if let Some(w) = &mut win_writer {
                    w.finalize()?;
                }
                if let Some(w) = &mut mic_writer {
                    w.finalize()?;
                }
                Ok(())
            })
            .expect("spawn writer thread");

        match init_rx.recv() {
            Ok(Ok(())) => {}
            Ok(Err(e)) => {
                drop(wgc_session);
                drop(chunk_tx);
                let _ = writer_handle.join();
                return Err(e);
            }
            Err(_) => {
                drop(wgc_session);
                drop(chunk_tx);
                let _ = writer_handle.join();
                return Err("Writer thread gagal diinisialisasi.".to_string());
            }
        }

        if let Ok(mut guard) = self.mixer_ctrl.chunk_tx.lock() {
            *guard = Some(chunk_tx);
        }
        self.mixer_ctrl.recording.store(true, Ordering::Release);

        self.active_recording = Some(ActiveRecording {
            files,
            clock,
            wgc: wgc_session,
            writer_handle,
        });

        Ok(())
    }

    pub fn pause(&self) -> Result<(), String> {
        let Some(rec) = &self.active_recording else {
            return Err("Tidak ada rekaman aktif.".to_string());
        };
        self.mixer_ctrl.paused.store(true, Ordering::Release);
        if let Some(clock) = &rec.clock {
            clock.set_paused(true);
        }
        Ok(())
    }

    pub fn resume(&self) -> Result<(), String> {
        let Some(rec) = &self.active_recording else {
            return Err("Tidak ada rekaman aktif.".to_string());
        };
        if let Some(clock) = &rec.clock {
            clock.set_paused(false);
        }
        self.mixer_ctrl.paused.store(false, Ordering::Release);
        Ok(())
    }

    pub fn stop(&mut self) -> Result<RecordingResult, String> {
        let Some(mut rec) = self.active_recording.take() else {
            return Err("Tidak ada rekaman aktif.".to_string());
        };

        self.mixer_ctrl.recording.store(false, Ordering::Release);
        self.mixer_ctrl.paused.store(false, Ordering::Release);
        if let Ok(mut guard) = self.mixer_ctrl.chunk_tx.lock() {
            *guard = None;
        }
        if let Some(mut wgc) = rec.wgc.take() {
            wgc.stop();
        }

        let writer_res = rec
            .writer_handle
            .join()
            .map_err(|_| "Thread writer mengalami panic.".to_string())?;
        writer_res?;

        let duration_ms = self.mixer_ctrl.elapsed_ms.load(Ordering::Relaxed);
        Ok(RecordingResult {
            files: rec.files,
            duration_ms,
        })
    }

    pub fn set_gain(&self, source: GainSource, value: f32) {
        match source {
            GainSource::Window => self.mixer_ctrl.gains.set_window_gain(value),
            GainSource::Mic => self.mixer_ctrl.gains.set_mic_gain(value),
        }
    }

    pub fn set_mute(&self, source: GainSource, muted: bool) {
        match source {
            GainSource::Window => self.mixer_ctrl.gains.set_window_muted(muted),
            GainSource::Mic => self.mixer_ctrl.gains.set_mic_muted(muted),
        }
    }

    pub fn stop_monitor(&mut self) {
        if self.active_recording.is_some() {
            let _ = self.stop();
        }
        self.capture_stop.store(true, Ordering::Relaxed);
        self.mixer_ctrl.stop.store(true, Ordering::Relaxed);
        if let Some(h) = self.loopback_handle.take() {
            let _ = h.join();
        }
        if let Some(h) = self.mic_handle.take() {
            let _ = h.join();
        }
        if let Some(h) = self.mixer_handle.take() {
            let _ = h.join();
        }
    }
}

impl Drop for Engine {
    fn drop(&mut self) {
        self.stop_monitor();
    }
}

fn write_separate_audio(
    chunk: &Chunk,
    win_writer: &mut Option<AudioWriter>,
    mic_writer: &mut Option<AudioWriter>,
) -> Result<(), String> {
    if let Some(w) = win_writer {
        w.write_audio(&chunk.window)?;
    }
    if let Some(w) = mic_writer {
        w.write_audio(&chunk.mic)?;
    }
    Ok(())
}

fn run_audio_writer_loop(
    chunk_rx: Receiver<Chunk>,
    main_writer: &mut AudioWriter,
    win_writer: &mut Option<AudioWriter>,
    mic_writer: &mut Option<AudioWriter>,
) -> Result<(), String> {
    while let Ok(chunk) = chunk_rx.recv() {
        main_writer.write_audio(&chunk.mixed)?;
        write_separate_audio(&chunk, win_writer, mic_writer)?;
    }
    Ok(())
}

fn run_av_writer_loop(
    chunk_rx: Receiver<Chunk>,
    video_rx: Receiver<VideoFramePacket>,
    av_writer: &mut AvWriter,
    win_writer: &mut Option<AudioWriter>,
    mic_writer: &mut Option<AudioWriter>,
) -> Result<(), String> {
    let mut audio_open = true;
    let mut video_open = true;

    while audio_open || video_open {
        if video_open {
            loop {
                match video_rx.try_recv() {
                    Ok(pkt) => av_writer.write_frame(&pkt.bgra, pkt.ts_100ns)?,
                    Err(TryRecvError::Empty) => break,
                    Err(TryRecvError::Disconnected) => {
                        video_open = false;
                        break;
                    }
                }
            }
        }

        if audio_open {
            match chunk_rx.recv_timeout(Duration::from_millis(8)) {
                Ok(chunk) => {
                    av_writer.write_audio(&chunk.mixed)?;
                    write_separate_audio(&chunk, win_writer, mic_writer)?;
                }
                Err(mpsc::RecvTimeoutError::Timeout) => {}
                Err(mpsc::RecvTimeoutError::Disconnected) => {
                    audio_open = false;
                }
            }
        } else if video_open {
            match video_rx.recv_timeout(Duration::from_millis(10)) {
                Ok(pkt) => av_writer.write_frame(&pkt.bgra, pkt.ts_100ns)?,
                Err(mpsc::RecvTimeoutError::Timeout) => {}
                Err(mpsc::RecvTimeoutError::Disconnected) => {
                    video_open = false;
                }
            }
        }
    }
    Ok(())
}
