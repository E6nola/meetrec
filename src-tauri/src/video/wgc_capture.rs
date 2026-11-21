use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex, OnceLock, mpsc::{Sender, SyncSender, sync_channel}};
use std::time::{Duration, Instant};

use windows_capture::capture::{CaptureControl, Context, GraphicsCaptureApiHandler};
use windows_capture::frame::Frame;
use windows_capture::graphics_capture_api::InternalCaptureControl;
use windows_capture::settings::{
    ColorFormat, CursorCaptureSettings, DirtyRegionSettings, DrawBorderSettings,
    MinimumUpdateIntervalSettings, SecondaryWindowSettings, Settings,
};
use windows_capture::window::Window;

/// Timestamped BGRA frame sent from WGC capture thread to the Media Foundation writer thread.
pub struct VideoFramePacket {
    pub bgra: Vec<u8>,
    pub ts_100ns: i64,
}

/// Tracks active recording duration while excluding paused intervals.
pub struct RecordingClock {
    start: Instant,
    pause_state: Mutex<(Option<Instant>, Duration)>,
}

impl RecordingClock {
    pub fn new() -> Self {
        Self {
            start: Instant::now(),
            pause_state: Mutex::new((None, Duration::ZERO)),
        }
    }

    pub fn set_paused(&self, paused: bool) {
        if let Ok(mut guard) = self.pause_state.lock() {
            match (paused, guard.0) {
                (true, None) => guard.0 = Some(Instant::now()),
                (false, Some(since)) => {
                    guard.1 += since.elapsed();
                    guard.0 = None;
                }
                _ => {}
            }
        }
    }

    pub fn active_elapsed_100ns(&self) -> i64 {
        let now = Instant::now();
        let (paused_since, accum) = self
            .pause_state
            .lock()
            .map(|g| *g)
            .unwrap_or((None, Duration::ZERO));
        let effective_now = paused_since.unwrap_or(now);
        let active = effective_now
            .saturating_duration_since(self.start)
            .saturating_sub(accum);
        (active.as_nanos() / 100) as i64
    }
}

struct CaptureFlags {
    fps: u32,
    paused: Arc<AtomicBool>,
    clock: Arc<RecordingClock>,
    frame_tx: Sender<VideoFramePacket>,
    dims_tx: Option<SyncSender<(u32, u32)>>,
    locked_dims: Arc<OnceLock<(u32, u32)>>,
}

struct WindowCaptureHandler {
    fps: u32,
    min_frame_gap: Duration,
    paused: Arc<AtomicBool>,
    clock: Arc<RecordingClock>,
    frame_tx: Sender<VideoFramePacket>,
    dims_tx: Option<SyncSender<(u32, u32)>>,
    locked_dims: Arc<OnceLock<(u32, u32)>>,
    last_kept: Option<Instant>,
    scratch: Vec<u8>,
}

impl GraphicsCaptureApiHandler for WindowCaptureHandler {
    type Flags = CaptureFlags;
    type Error = Box<dyn std::error::Error + Send + Sync>;

    fn new(ctx: Context<Self::Flags>) -> Result<Self, Self::Error> {
        let fps = ctx.flags.fps.max(1);
        Ok(Self {
            fps,
            min_frame_gap: Duration::from_secs_f64(0.9 / fps as f64),
            paused: ctx.flags.paused,
            clock: ctx.flags.clock,
            frame_tx: ctx.flags.frame_tx,
            dims_tx: ctx.flags.dims_tx,
            locked_dims: ctx.flags.locked_dims,
            last_kept: None,
            scratch: Vec::new(),
        })
    }

    fn on_frame_arrived(
        &mut self,
        frame: &mut Frame,
        _capture_control: InternalCaptureControl,
    ) -> Result<(), Self::Error> {
        if self.paused.load(Ordering::Relaxed) {
            return Ok(());
        }

        let now = Instant::now();
        if let Some(prev) = self.last_kept {
            if now.duration_since(prev) < self.min_frame_gap {
                return Ok(());
            }
        }

        let src_w = frame.width();
        let src_h = frame.height();
        if src_w < 2 || src_h < 2 {
            return Ok(());
        }

        let (dst_w, dst_h) = *self.locked_dims.get_or_init(|| {
            let even_w = (src_w & !1).max(2);
            let even_h = (src_h & !1).max(2);
            (even_w, even_h)
        });
        if let Some(tx) = self.dims_tx.take() {
            let _ = tx.send((dst_w, dst_h));
        }

        let frame_buf = frame.buffer()?;
        let nopad = frame_buf.as_nopadding_buffer(&mut self.scratch);
        let normalized = normalize_bgra_frame(nopad, src_w, src_h, dst_w, dst_h);
        let ts_100ns = self.clock.active_elapsed_100ns();
        self.last_kept = Some(now);
        let _ = self.frame_tx.send(VideoFramePacket {
            bgra: normalized,
            ts_100ns,
        });

        let _ = self.fps;
        Ok(())
    }
}

/// Crops or pads BGRA frame data to fixed `(dst_w, dst_h)` even dimensions.
fn normalize_bgra_frame(
    src: &[u8],
    src_w: u32,
    src_h: u32,
    dst_w: u32,
    dst_h: u32,
) -> Vec<u8> {
    let sw = src_w as usize;
    let dw = dst_w as usize;
    let dh = dst_h as usize;

    if src_w == dst_w && src_h == dst_h && src.len() >= dw * dh * 4 {
        return src[..dw * dh * 4].to_vec();
    }

    let mut out = vec![0u8; dw * dh * 4];
    let copy_w = sw.min(dw);
    let copy_h = (src_h as usize).min(dh);

    for row in 0..copy_h {
        let src_start = row * sw * 4;
        let src_end = src_start + copy_w * 4;
        if src_end <= src.len() {
            let dst_start = row * dw * 4;
            out[dst_start..dst_start + copy_w * 4].copy_from_slice(&src[src_start..src_end]);
        }
    }
    out
}

pub struct WgcSession {
    control: Option<CaptureControl<WindowCaptureHandler, Box<dyn std::error::Error + Send + Sync>>>,
}

impl WgcSession {
    /// Starts free-threaded WGC capture on `hwnd` and waits briefly for initial even frame dimensions.
    pub fn start(
        hwnd: i64,
        fps: u32,
        show_cursor: bool,
        paused: Arc<AtomicBool>,
        clock: Arc<RecordingClock>,
        frame_tx: Sender<VideoFramePacket>,
    ) -> Result<(Self, u32, u32), String> {
        let window = Window::from_raw_hwnd(hwnd as isize as *mut std::ffi::c_void);
        let fallback_dims = window
            .rect()
            .map(|r| {
                let w = ((r.right - r.left).max(2) as u32) & !1;
                let h = ((r.bottom - r.top).max(2) as u32) & !1;
                (w.max(2), h.max(2))
            })
            .unwrap_or((1280, 720));

        let (dims_tx, dims_rx) = sync_channel(1);
        let locked_dims = Arc::new(OnceLock::new());
        let cursor = if show_cursor {
            CursorCaptureSettings::WithCursor
        } else {
            CursorCaptureSettings::WithoutCursor
        };
        let min_interval = if fps > 0 {
            MinimumUpdateIntervalSettings::Custom(Duration::from_millis((1000 / fps.max(1)) as u64))
        } else {
            MinimumUpdateIntervalSettings::Default
        };

        let settings = Settings::new(
            window,
            cursor,
            DrawBorderSettings::WithoutBorder,
            SecondaryWindowSettings::Default,
            min_interval,
            DirtyRegionSettings::Default,
            ColorFormat::Bgra8,
            CaptureFlags {
                fps: fps.max(1),
                paused,
                clock,
                frame_tx,
                dims_tx: Some(dims_tx),
                locked_dims: locked_dims.clone(),
            },
        );

        let control = WindowCaptureHandler::start_free_threaded(settings)
            .map_err(|e| format!("Gagal memulai Windows Graphics Capture: {e}"))?;

        let (w, h) = dims_rx
            .recv_timeout(Duration::from_millis(700))
            .unwrap_or_else(|_| *locked_dims.get_or_init(|| fallback_dims));

        Ok((
            Self {
                control: Some(control),
            },
            w,
            h,
        ))
    }

    pub fn stop(&mut self) {
        if let Some(ctrl) = self.control.take() {
            let _ = ctrl.stop();
        }
    }
}

impl Drop for WgcSession {
    fn drop(&mut self) {
        self.stop();
    }
}
