use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::mpsc::{Sender, SyncSender, sync_channel};
use std::sync::{Arc, Mutex, OnceLock};
use std::thread::{self, JoinHandle};
use std::time::{Duration, Instant};

use windows::Graphics::Capture::{Direct3D11CaptureFramePool, GraphicsCaptureItem};
use windows::Graphics::DirectX::Direct3D11::IDirect3DDevice;
use windows::Graphics::DirectX::DirectXPixelFormat;
use windows::Win32::Foundation::{HWND, RECT, S_FALSE};
use windows::Win32::Graphics::Direct3D::{
    D3D_DRIVER_TYPE_HARDWARE, D3D_FEATURE_LEVEL_10_0, D3D_FEATURE_LEVEL_10_1,
    D3D_FEATURE_LEVEL_11_0, D3D_FEATURE_LEVEL_11_1,
};
use windows::Win32::Graphics::Direct3D11::{
    D3D11_CPU_ACCESS_READ, D3D11_CREATE_DEVICE_BGRA_SUPPORT, D3D11_MAP_READ,
    D3D11_MAPPED_SUBRESOURCE, D3D11_SDK_VERSION, D3D11_TEXTURE2D_DESC, D3D11_USAGE_STAGING,
    D3D11CreateDevice, ID3D11Device, ID3D11DeviceContext, ID3D11Texture2D,
};
use windows::Win32::Graphics::Dxgi::Common::DXGI_SAMPLE_DESC;
use windows::Win32::Graphics::Dxgi::IDXGIDevice;
use windows::Win32::Graphics::Gdi::{
    BI_RGB, BITMAPINFO, BITMAPINFOHEADER, BitBlt, CreateCompatibleDC, CreateDIBSection,
    DIB_RGB_COLORS, DeleteDC, DeleteObject, GdiFlush, GetWindowDC, HBITMAP, HDC, HGDIOBJ,
    ReleaseDC, SRCCOPY, SelectObject,
};
use windows::Win32::Storage::Xps::{PRINT_WINDOW_FLAGS, PrintWindow};
use windows::Win32::System::Com::{COINIT_MULTITHREADED, CoInitializeEx, CoUninitialize};
use windows::Win32::System::WinRT::Direct3D11::{
    CreateDirect3D11DeviceFromDXGIDevice, IDirect3DDxgiInterfaceAccess,
};
use windows::Win32::System::WinRT::Graphics::Capture::IGraphicsCaptureItemInterop;
use windows::Win32::System::WinRT::{RO_INIT_MULTITHREADED, RoInitialize, RoUninitialize};
use windows::Win32::UI::WindowsAndMessaging::{
    CURSOR_SHOWING, CURSORINFO, DI_NORMAL, DrawIconEx, GetCursorInfo, GetWindowRect, HICON,
};
use windows::core::Interface;

/// Timestamped BGRA frame sent from the capture thread to the Media Foundation writer thread.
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

/// Crops or pads BGRA frame data to fixed `(dst_w, dst_h)` even dimensions.
fn normalize_bgra_frame(src: &[u8], src_w: u32, src_h: u32, dst_w: u32, dst_h: u32) -> Vec<u8> {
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

fn query_even_window_rect(hwnd: HWND) -> Option<(u32, u32, RECT)> {
    let mut rect = RECT::default();
    unsafe { GetWindowRect(hwnd, &mut rect) }.ok()?;
    let raw_w = rect.right - rect.left;
    let raw_h = rect.bottom - rect.top;
    if raw_w < 2 || raw_h < 2 {
        return None;
    }
    let w = (raw_w as u32 & !1).max(2);
    let h = (raw_h as u32 & !1).max(2);
    Some((w, h, rect))
}

struct MtaWinRtGuard {
    uninit_com: bool,
    uninit_ro: bool,
}

impl MtaWinRtGuard {
    fn new() -> Self {
        let uninit_com = unsafe { CoInitializeEx(None, COINIT_MULTITHREADED) }.is_ok();
        let uninit_ro = match unsafe { RoInitialize(RO_INIT_MULTITHREADED) } {
            Ok(()) => true,
            Err(e) if e.code() == S_FALSE => true,
            Err(_) => false,
        };
        Self {
            uninit_com,
            uninit_ro,
        }
    }
}

impl Drop for MtaWinRtGuard {
    fn drop(&mut self) {
        if self.uninit_ro {
            unsafe { RoUninitialize() };
        }
        if self.uninit_com {
            unsafe { CoUninitialize() };
        }
    }
}

struct StagingTex {
    tex: ID3D11Texture2D,
    w: u32,
    h: u32,
    format: windows::Win32::Graphics::Dxgi::Common::DXGI_FORMAT,
}

fn copy_texture_to_bgra(
    device: &ID3D11Device,
    context: &ID3D11DeviceContext,
    src_tex: &ID3D11Texture2D,
    staging_cache: &mut Option<StagingTex>,
    nopad_scratch: &mut Vec<u8>,
) -> Result<(u32, u32), String> {
    let mut desc = D3D11_TEXTURE2D_DESC::default();
    unsafe { src_tex.GetDesc(&mut desc) };
    if desc.Width < 2 || desc.Height < 2 {
        return Err("Dimensi frame D3D11 terlalu kecil".to_string());
    }

    let need_new = match staging_cache {
        Some(s) => s.w != desc.Width || s.h != desc.Height || s.format != desc.Format,
        None => true,
    };

    if need_new {
        let staging_desc = D3D11_TEXTURE2D_DESC {
            Width: desc.Width,
            Height: desc.Height,
            MipLevels: 1,
            ArraySize: 1,
            Format: desc.Format,
            SampleDesc: DXGI_SAMPLE_DESC {
                Count: 1,
                Quality: 0,
            },
            Usage: D3D11_USAGE_STAGING,
            BindFlags: 0,
            CPUAccessFlags: D3D11_CPU_ACCESS_READ.0 as u32,
            MiscFlags: 0,
        };
        let mut tex = None;
        unsafe { device.CreateTexture2D(&staging_desc, None, Some(&mut tex)) }
            .map_err(|e| format!("CreateTexture2D staging: {e}"))?;
        let tex = tex.ok_or_else(|| "Staging texture null".to_string())?;
        *staging_cache = Some(StagingTex {
            tex,
            w: desc.Width,
            h: desc.Height,
            format: desc.Format,
        });
    }

    let staging = staging_cache.as_ref().expect("staging initialized");
    unsafe { context.CopyResource(&staging.tex, src_tex) };

    let mut mapped = D3D11_MAPPED_SUBRESOURCE::default();
    unsafe { context.Map(&staging.tex, 0, D3D11_MAP_READ, 0, Some(&mut mapped)) }
        .map_err(|e| format!("Map staging texture: {e}"))?;

    let w = desc.Width as usize;
    let h = desc.Height as usize;
    let row_bytes = w * 4;
    let total_bytes = row_bytes * h;
    if nopad_scratch.len() != total_bytes {
        nopad_scratch.resize(total_bytes, 0);
    }

    let pitch = mapped.RowPitch as usize;
    let src_ptr = mapped.pData.cast::<u8>();
    for row in 0..h {
        unsafe {
            std::ptr::copy_nonoverlapping(
                src_ptr.add(row * pitch),
                nopad_scratch.as_mut_ptr().add(row * row_bytes),
                row_bytes,
            );
        }
    }

    unsafe { context.Unmap(&staging.tex, 0) };
    Ok((desc.Width, desc.Height))
}

fn try_run_wgc_loop(
    hwnd: HWND,
    fps: u32,
    show_cursor: bool,
    stop: &Arc<AtomicBool>,
    paused: &Arc<AtomicBool>,
    clock: &Arc<RecordingClock>,
    frame_tx: &Sender<VideoFramePacket>,
    dims_tx: &mut Option<SyncSender<(u32, u32)>>,
    locked_dims: &Arc<OnceLock<(u32, u32)>>,
) -> Result<(), String> {
    let feature_levels = [
        D3D_FEATURE_LEVEL_11_1,
        D3D_FEATURE_LEVEL_11_0,
        D3D_FEATURE_LEVEL_10_1,
        D3D_FEATURE_LEVEL_10_0,
    ];
    let mut d3d_device = None;
    let mut d3d_context = None;
    unsafe {
        D3D11CreateDevice(
            None,
            D3D_DRIVER_TYPE_HARDWARE,
            Default::default(),
            D3D11_CREATE_DEVICE_BGRA_SUPPORT,
            Some(&feature_levels),
            D3D11_SDK_VERSION,
            Some(&mut d3d_device),
            None,
            Some(&mut d3d_context),
        )
    }
    .map_err(|e| format!("D3D11CreateDevice: {e}"))?;

    let d3d_device = d3d_device.ok_or_else(|| "ID3D11Device null".to_string())?;
    let d3d_context = d3d_context.ok_or_else(|| "ID3D11DeviceContext null".to_string())?;

    let dxgi_device: IDXGIDevice = d3d_device
        .cast()
        .map_err(|e| format!("Cast IDXGIDevice: {e}"))?;
    let inspectable = unsafe { CreateDirect3D11DeviceFromDXGIDevice(&dxgi_device) }
        .map_err(|e| format!("CreateDirect3D11DeviceFromDXGIDevice: {e}"))?;
    let direct3d_device: IDirect3DDevice = inspectable
        .cast()
        .map_err(|e| format!("Cast IDirect3DDevice: {e}"))?;

    let interop = windows::core::factory::<GraphicsCaptureItem, IGraphicsCaptureItemInterop>()
        .map_err(|e| format!("GraphicsCaptureItem factory: {e}"))?;
    let item: GraphicsCaptureItem = unsafe { interop.CreateForWindow(hwnd) }
        .map_err(|e| format!("CreateForWindow: {e}"))?;

    let mut item_size = item.Size().map_err(|e| format!("item.Size: {e}"))?;
    if item_size.Width < 2 || item_size.Height < 2 {
        return Err("Ukuran GraphicsCaptureItem < 2px".to_string());
    }

    let frame_pool = Direct3D11CaptureFramePool::CreateFreeThreaded(
        &direct3d_device,
        DirectXPixelFormat::B8G8R8A8UIntNormalized,
        2,
        item_size,
    )
    .map_err(|e| format!("CreateFreeThreaded: {e}"))?;

    let session = frame_pool
        .CreateCaptureSession(&item)
        .map_err(|e| format!("CreateCaptureSession: {e}"))?;
    let _ = session.SetIsCursorCaptureEnabled(show_cursor);
    let _ = session.SetIsBorderRequired(false);
    session
        .StartCapture()
        .map_err(|e| format!("StartCapture: {e}"))?;

    let interval = Duration::from_secs_f64(1.0 / fps.max(1) as f64);
    let first_frame_deadline = Instant::now() + Duration::from_millis(450);
    let mut got_first_frame = false;
    let mut staging_cache: Option<StagingTex> = None;
    let mut scratch = Vec::new();

    while !stop.load(Ordering::Relaxed) {
        if paused.load(Ordering::Relaxed) {
            thread::sleep(Duration::from_millis(20));
            continue;
        }

        let tick_start = Instant::now();
        let mut latest = None;
        while let Ok(frame) = frame_pool.TryGetNextFrame() {
            latest = Some(frame);
        }

        if let Some(frame) = latest {
            if let Ok(cs) = frame.ContentSize() {
                if (cs.Width != item_size.Width || cs.Height != item_size.Height)
                    && cs.Width >= 2
                    && cs.Height >= 2
                {
                    drop(frame);
                    let _ = frame_pool.Recreate(
                        &direct3d_device,
                        DirectXPixelFormat::B8G8R8A8UIntNormalized,
                        2,
                        cs,
                    );
                    item_size = cs;
                    thread::sleep(Duration::from_millis(5));
                    continue;
                }
            }

            if let Ok(surface) = frame.Surface() {
                if let Ok(access) = surface.cast::<IDirect3DDxgiInterfaceAccess>() {
                    if let Ok(tex) = unsafe { access.GetInterface::<ID3D11Texture2D>() } {
                        if let Ok((src_w, src_h)) = copy_texture_to_bgra(
                            &d3d_device,
                            &d3d_context,
                            &tex,
                            &mut staging_cache,
                            &mut scratch,
                        ) {
                            let (dst_w, dst_h) = *locked_dims.get_or_init(|| {
                                ((src_w & !1).max(2), (src_h & !1).max(2))
                            });
                            if let Some(tx) = dims_tx.take() {
                                let _ = tx.send((dst_w, dst_h));
                            }
                            let bgra =
                                normalize_bgra_frame(&scratch, src_w, src_h, dst_w, dst_h);
                            let _ = frame_tx.send(VideoFramePacket {
                                bgra,
                                ts_100ns: clock.active_elapsed_100ns(),
                            });
                            got_first_frame = true;
                        }
                    }
                }
            }
        } else if !got_first_frame && Instant::now() >= first_frame_deadline {
            let _ = session.Close();
            let _ = frame_pool.Close();
            return Err("Timeout 450ms menunggu frame pertama WGC".to_string());
        }

        let sleep_dur = if got_first_frame {
            interval.saturating_sub(tick_start.elapsed())
        } else {
            Duration::from_millis(10)
        };
        if !sleep_dur.is_zero() {
            thread::sleep(sleep_dur);
        }
    }

    let _ = session.Close();
    let _ = frame_pool.Close();
    Ok(())
}

struct GdiDib {
    mem_dc: HDC,
    bitmap: HBITMAP,
    old_obj: HGDIOBJ,
    bits: *mut u8,
    w: u32,
    h: u32,
}

impl GdiDib {
    fn new(w: u32, h: u32) -> Result<Self, String> {
        let mem_dc = unsafe { CreateCompatibleDC(None) };
        if mem_dc.is_invalid() {
            return Err("CreateCompatibleDC gagal".to_string());
        }
        let bmi = BITMAPINFO {
            bmiHeader: BITMAPINFOHEADER {
                biSize: std::mem::size_of::<BITMAPINFOHEADER>() as u32,
                biWidth: w as i32,
                biHeight: -(h as i32), // Top-down DIB matching positive MF stride
                biPlanes: 1,
                biBitCount: 32,
                biCompression: BI_RGB.0,
                ..Default::default()
            },
            ..Default::default()
        };
        let mut bits_ptr: *mut std::ffi::c_void = std::ptr::null_mut();
        let bitmap =
            unsafe { CreateDIBSection(Some(mem_dc), &bmi, DIB_RGB_COLORS, &mut bits_ptr, None, 0) }
                .map_err(|e| {
                    unsafe {
                        let _ = DeleteDC(mem_dc);
                    }
                    format!("CreateDIBSection: {e}")
                })?;
        if bits_ptr.is_null() {
            unsafe {
                let _ = DeleteObject(bitmap.into());
                let _ = DeleteDC(mem_dc);
            }
            return Err("DIB section bits null".to_string());
        }
        let old_obj = unsafe { SelectObject(mem_dc, bitmap.into()) };
        Ok(Self {
            mem_dc,
            bitmap,
            old_obj,
            bits: bits_ptr.cast::<u8>(),
            w,
            h,
        })
    }

    fn as_bytes(&self) -> &[u8] {
        unsafe { std::slice::from_raw_parts(self.bits, (self.w * self.h * 4) as usize) }
    }
}

impl Drop for GdiDib {
    fn drop(&mut self) {
        unsafe {
            let _ = SelectObject(self.mem_dc, self.old_obj);
            let _ = DeleteObject(self.bitmap.into());
            let _ = DeleteDC(self.mem_dc);
        }
    }
}

fn draw_cursor_if_inside(mem_dc: HDC, win_rect: &RECT, w: u32, h: u32) {
    let mut ci = CURSORINFO {
        cbSize: std::mem::size_of::<CURSORINFO>() as u32,
        ..Default::default()
    };
    if unsafe { GetCursorInfo(&mut ci) }.is_ok() && (ci.flags.0 & CURSOR_SHOWING.0) != 0 {
        let cx = ci.ptScreenPos.x - win_rect.left;
        let cy = ci.ptScreenPos.y - win_rect.top;
        if cx >= 0 && cy >= 0 && cx < w as i32 && cy < h as i32 {
            let _ = unsafe {
                DrawIconEx(
                    mem_dc,
                    cx,
                    cy,
                    HICON(ci.hCursor.0),
                    0,
                    0,
                    0,
                    None,
                    DI_NORMAL,
                )
            };
        }
    }
}

fn run_gdi_capture_loop(
    hwnd: HWND,
    fps: u32,
    show_cursor: bool,
    stop: &Arc<AtomicBool>,
    paused: &Arc<AtomicBool>,
    clock: &Arc<RecordingClock>,
    frame_tx: &Sender<VideoFramePacket>,
    dims_tx: &mut Option<SyncSender<(u32, u32)>>,
    locked_dims: &Arc<OnceLock<(u32, u32)>>,
) {
    let interval = Duration::from_secs_f64(1.0 / fps.max(1) as f64);
    let mut dib: Option<GdiDib> = None;

    while !stop.load(Ordering::Relaxed) {
        if paused.load(Ordering::Relaxed) {
            thread::sleep(Duration::from_millis(20));
            continue;
        }

        let tick_start = Instant::now();
        if let Some((cur_w, cur_h, rect)) = query_even_window_rect(hwnd) {
            let need_new = match &dib {
                Some(d) => d.w != cur_w || d.h != cur_h,
                None => true,
            };
            if need_new {
                dib = GdiDib::new(cur_w, cur_h).ok();
            }

            if let Some(d) = dib.as_ref() {
                // PW_RENDERFULLCONTENT (2) captures GPU-accelerated browser/Zoom surfaces cleanly.
                let printed = unsafe { PrintWindow(hwnd, d.mem_dc, PRINT_WINDOW_FLAGS(2)) };
                if !printed.as_bool() {
                    let win_dc = unsafe { GetWindowDC(Some(hwnd)) };
                    if !win_dc.is_invalid() {
                        let _ = unsafe {
                            BitBlt(
                                d.mem_dc,
                                0,
                                0,
                                cur_w as i32,
                                cur_h as i32,
                                Some(win_dc),
                                0,
                                0,
                                SRCCOPY,
                            )
                        };
                        unsafe {
                            let _ = ReleaseDC(Some(hwnd), win_dc);
                        }
                    }
                }
                if show_cursor {
                    draw_cursor_if_inside(d.mem_dc, &rect, cur_w, cur_h);
                }
                let _ = unsafe { GdiFlush() };

                let (dst_w, dst_h) = *locked_dims.get_or_init(|| (cur_w, cur_h));
                if let Some(tx) = dims_tx.take() {
                    let _ = tx.send((dst_w, dst_h));
                }
                let bgra = normalize_bgra_frame(d.as_bytes(), cur_w, cur_h, dst_w, dst_h);
                let _ = frame_tx.send(VideoFramePacket {
                    bgra,
                    ts_100ns: clock.active_elapsed_100ns(),
                });
            }
        }

        let sleep_dur = interval.saturating_sub(tick_start.elapsed());
        if !sleep_dur.is_zero() {
            thread::sleep(sleep_dur);
        }
    }
}

pub struct WgcSession {
    stop: Arc<AtomicBool>,
    thread: Option<JoinHandle<()>>,
}

impl WgcSession {
    /// Captures a single `hwnd` via direct WGC `CreateFreeThreaded`, falling back to GDI `PrintWindow`.
    pub fn start(
        hwnd: i64,
        fps: u32,
        show_cursor: bool,
        paused: Arc<AtomicBool>,
        clock: Arc<RecordingClock>,
        frame_tx: Sender<VideoFramePacket>,
    ) -> Result<(Self, u32, u32), String> {
        let fallback_dims = query_even_window_rect(HWND(hwnd as isize as *mut std::ffi::c_void))
            .map(|(w, h, _)| (w, h))
            .unwrap_or((1280, 720));

        let (dims_tx, dims_rx) = sync_channel(1);
        let locked_dims = Arc::new(OnceLock::new());
        let stop = Arc::new(AtomicBool::new(false));

        let stop_thread = stop.clone();
        let dims_lock_thread = locked_dims.clone();
        let fps = fps.max(1);

        let thread = thread::Builder::new()
            .name("meetrec-video-capture".to_string())
            .spawn(move || {
                let raw_hwnd = HWND(hwnd as isize as *mut std::ffi::c_void);
                let _mta = MtaWinRtGuard::new();
                let mut tx_opt = Some(dims_tx);
                if try_run_wgc_loop(
                    raw_hwnd,
                    fps,
                    show_cursor,
                    &stop_thread,
                    &paused,
                    &clock,
                    &frame_tx,
                    &mut tx_opt,
                    &dims_lock_thread,
                )
                .is_err()
                    && !stop_thread.load(Ordering::Relaxed)
                {
                    run_gdi_capture_loop(
                        raw_hwnd,
                        fps,
                        show_cursor,
                        &stop_thread,
                        &paused,
                        &clock,
                        &frame_tx,
                        &mut tx_opt,
                        &dims_lock_thread,
                    );
                }
            })
            .map_err(|e| format!("Gagal spawn video capture thread: {e}"))?;

        let (w, h) = dims_rx
            .recv_timeout(Duration::from_millis(1200))
            .unwrap_or_else(|_| *locked_dims.get_or_init(|| fallback_dims));

        Ok((
            Self {
                stop,
                thread: Some(thread),
            },
            w,
            h,
        ))
    }

    pub fn stop(&mut self) {
        self.stop.store(true, Ordering::Relaxed);
        if let Some(h) = self.thread.take() {
            let _ = h.join();
        }
    }
}

impl Drop for WgcSession {
    fn drop(&mut self) {
        self.stop();
    }
}
