use std::path::Path;

use windows::Win32::Media::MediaFoundation::{
    IMFAttributes, IMFMediaBuffer, IMFMediaType, IMFSample, IMFSinkWriter,
    MF_MT_AUDIO_AVG_BYTES_PER_SECOND, MF_MT_AUDIO_BITS_PER_SAMPLE, MF_MT_AUDIO_BLOCK_ALIGNMENT,
    MF_MT_AUDIO_NUM_CHANNELS, MF_MT_AUDIO_SAMPLES_PER_SECOND, MF_MT_AVG_BITRATE,
    MF_MT_DEFAULT_STRIDE, MF_MT_FRAME_RATE, MF_MT_FRAME_SIZE, MF_MT_INTERLACE_MODE,
    MF_MT_MAJOR_TYPE, MF_MT_PIXEL_ASPECT_RATIO, MF_MT_SUBTYPE,
    MF_READWRITE_ENABLE_HARDWARE_TRANSFORMS, MF_SINK_WRITER_DISABLE_THROTTLING,
    MF_TRANSCODE_CONTAINERTYPE, MF_VERSION, MFAudioFormat_AAC, MFAudioFormat_PCM,
    MFCreateAttributes, MFCreateMediaType, MFCreateMemoryBuffer, MFCreateSample,
    MFCreateSinkWriterFromURL, MFMediaType_Audio, MFMediaType_Video, MFSTARTUP_FULL, MFShutdown,
    MFStartup, MFTranscodeContainerType_MPEG4, MFVideoFormat_H264, MFVideoFormat_NV12,
    MFVideoFormat_RGB32, MFVideoInterlace_Progressive,
};
use windows::Win32::System::Com::{COINIT_MULTITHREADED, CoInitializeEx, CoUninitialize};
use windows::core::HSTRING;

use crate::audio::{CHANNELS, SAMPLE_RATE, mixer::f32_to_i16};

/// RAII guard for COM MTA + Media Foundation lifetime on a dedicated writer thread.
pub struct MfSessionGuard {
    uninit_com: bool,
    mf_started: bool,
}

impl MfSessionGuard {
    pub fn new() -> Result<Self, String> {
        let hr = unsafe { CoInitializeEx(None, COINIT_MULTITHREADED) };
        let uninit_com = hr.is_ok();
        unsafe { MFStartup(MF_VERSION, MFSTARTUP_FULL) }
            .map_err(|e| format!("Gagal MFStartup Media Foundation: {e}"))?;
        Ok(Self {
            uninit_com,
            mf_started: true,
        })
    }
}

impl Drop for MfSessionGuard {
    fn drop(&mut self) {
        if self.mf_started {
            let _ = unsafe { MFShutdown() };
        }
        if self.uninit_com {
            unsafe { CoUninitialize() };
        }
    }
}

fn create_sink_writer(path: &Path) -> Result<IMFSinkWriter, String> {
    let mut attrs: Option<IMFAttributes> = None;
    unsafe { MFCreateAttributes(&mut attrs, 3) }
        .map_err(|e| format!("Gagal MFCreateAttributes: {e}"))?;
    let attrs = attrs.ok_or_else(|| "IMFAttributes null".to_string())?;

    unsafe {
        attrs
            .SetGUID(&MF_TRANSCODE_CONTAINERTYPE, &MFTranscodeContainerType_MPEG4)
            .map_err(|e| format!("Gagal set container MPEG4: {e}"))?;
        attrs
            .SetUINT32(&MF_READWRITE_ENABLE_HARDWARE_TRANSFORMS, 1)
            .map_err(|e| format!("Gagal enable hardware transforms: {e}"))?;
        attrs
            .SetUINT32(&MF_SINK_WRITER_DISABLE_THROTTLING, 1)
            .map_err(|e| format!("Gagal disable sink throttling: {e}"))?;
    }

    let url = HSTRING::from(path.to_string_lossy().as_ref());
    unsafe { MFCreateSinkWriterFromURL(&url, None, &attrs) }
        .map_err(|e| format!("Gagal membuat SinkWriter untuk {}: {e}", path.display()))
}

fn configure_aac_stream(sink_writer: &IMFSinkWriter) -> Result<u32, String> {
    let out_type: IMFMediaType =
        unsafe { MFCreateMediaType() }.map_err(|e| format!("Gagal MFCreateMediaType: {e}"))?;
    unsafe {
        out_type
            .SetGUID(&MF_MT_MAJOR_TYPE, &MFMediaType_Audio)
            .map_err(|e| format!("AAC major type: {e}"))?;
        out_type
            .SetGUID(&MF_MT_SUBTYPE, &MFAudioFormat_AAC)
            .map_err(|e| format!("AAC subtype: {e}"))?;
        out_type
            .SetUINT32(&MF_MT_AUDIO_SAMPLES_PER_SECOND, SAMPLE_RATE)
            .map_err(|e| format!("AAC sample rate: {e}"))?;
        out_type
            .SetUINT32(&MF_MT_AUDIO_NUM_CHANNELS, CHANNELS as u32)
            .map_err(|e| format!("AAC channels: {e}"))?;
        out_type
            .SetUINT32(&MF_MT_AUDIO_BITS_PER_SAMPLE, 16)
            .map_err(|e| format!("AAC bits: {e}"))?;
        out_type
            .SetUINT32(&MF_MT_AUDIO_AVG_BYTES_PER_SECOND, 24_000)
            .map_err(|e| format!("AAC bitrate: {e}"))?;
    }
    let stream_idx = unsafe { sink_writer.AddStream(&out_type) }
        .map_err(|e| format!("Gagal AddStream AAC: {e}"))?;

    let in_type: IMFMediaType =
        unsafe { MFCreateMediaType() }.map_err(|e| format!("Gagal MFCreateMediaType PCM: {e}"))?;
    let block_align = (CHANNELS as u32) * 2;
    let avg_bytes = SAMPLE_RATE * block_align;
    unsafe {
        in_type
            .SetGUID(&MF_MT_MAJOR_TYPE, &MFMediaType_Audio)
            .map_err(|e| format!("PCM major type: {e}"))?;
        in_type
            .SetGUID(&MF_MT_SUBTYPE, &MFAudioFormat_PCM)
            .map_err(|e| format!("PCM subtype: {e}"))?;
        in_type
            .SetUINT32(&MF_MT_AUDIO_SAMPLES_PER_SECOND, SAMPLE_RATE)
            .map_err(|e| format!("PCM sample rate: {e}"))?;
        in_type
            .SetUINT32(&MF_MT_AUDIO_NUM_CHANNELS, CHANNELS as u32)
            .map_err(|e| format!("PCM channels: {e}"))?;
        in_type
            .SetUINT32(&MF_MT_AUDIO_BITS_PER_SAMPLE, 16)
            .map_err(|e| format!("PCM bits: {e}"))?;
        in_type
            .SetUINT32(&MF_MT_AUDIO_BLOCK_ALIGNMENT, block_align)
            .map_err(|e| format!("PCM block align: {e}"))?;
        in_type
            .SetUINT32(&MF_MT_AUDIO_AVG_BYTES_PER_SECOND, avg_bytes)
            .map_err(|e| format!("PCM avg bytes: {e}"))?;
        sink_writer
            .SetInputMediaType(stream_idx, &in_type, None)
            .map_err(|e| format!("Gagal SetInputMediaType PCM: {e}"))?;
    }

    Ok(stream_idx)
}

fn write_pcm_sample(
    sink_writer: &IMFSinkWriter,
    stream_idx: u32,
    samples: &[f32],
    frames_written: &mut u64,
) -> Result<(), String> {
    let frames = samples.len() / CHANNELS;
    if frames == 0 {
        return Ok(());
    }

    let pcm = f32_to_i16(samples);
    let byte_len = (pcm.len() * std::mem::size_of::<i16>()) as u32;
    let buffer: IMFMediaBuffer = unsafe { MFCreateMemoryBuffer(byte_len) }
        .map_err(|e| format!("MFCreateMemoryBuffer audio: {e}"))?;

    unsafe {
        let mut ptr = std::ptr::null_mut();
        buffer
            .Lock(&mut ptr, None, None)
            .map_err(|e| format!("Lock audio buffer: {e}"))?;
        std::ptr::copy_nonoverlapping(pcm.as_ptr().cast::<u8>(), ptr, byte_len as usize);
        buffer
            .Unlock()
            .map_err(|e| format!("Unlock audio buffer: {e}"))?;
        buffer
            .SetCurrentLength(byte_len)
            .map_err(|e| format!("SetCurrentLength audio: {e}"))?;
    }

    let sample: IMFSample =
        unsafe { MFCreateSample() }.map_err(|e| format!("MFCreateSample audio: {e}"))?;
    let ts_100ns = ((*frames_written as i128 * 10_000_000) / SAMPLE_RATE as i128) as i64;
    let dur_100ns = ((frames as i128 * 10_000_000) / SAMPLE_RATE as i128) as i64;
    *frames_written += frames as u64;

    unsafe {
        sample
            .AddBuffer(&buffer)
            .map_err(|e| format!("AddBuffer audio: {e}"))?;
        sample
            .SetSampleTime(ts_100ns)
            .map_err(|e| format!("SetSampleTime audio: {e}"))?;
        sample
            .SetSampleDuration(dur_100ns)
            .map_err(|e| format!("SetSampleDuration audio: {e}"))?;
        sink_writer
            .WriteSample(stream_idx, &sample)
            .map_err(|e| format!("WriteSample audio: {e}"))?;
    }

    Ok(())
}

/// Writes a 48 kHz stereo AAC `.m4a` file via Windows Media Foundation.
pub struct AudioWriter {
    sink_writer: IMFSinkWriter,
    audio_stream: u32,
    frames_written: u64,
    finalized: bool,
}

impl AudioWriter {
    pub fn new(path: &Path) -> Result<Self, String> {
        let sink_writer = create_sink_writer(path)?;
        let audio_stream = configure_aac_stream(&sink_writer)?;
        unsafe { sink_writer.BeginWriting() }
            .map_err(|e| format!("Gagal BeginWriting {}: {e}", path.display()))?;
        Ok(Self {
            sink_writer,
            audio_stream,
            frames_written: 0,
            finalized: false,
        })
    }

    pub fn write_audio(&mut self, samples: &[f32]) -> Result<(), String> {
        write_pcm_sample(
            &self.sink_writer,
            self.audio_stream,
            samples,
            &mut self.frames_written,
        )
    }

    pub fn finalize(&mut self) -> Result<(), String> {
        if !self.finalized {
            self.finalized = true;
            unsafe { self.sink_writer.Finalize() }
                .map_err(|e| format!("Gagal Finalize audio file: {e}"))?;
        }
        Ok(())
    }
}

#[derive(Clone, Copy, PartialEq, Eq)]
enum VideoInputFormat {
    Rgb32,
    Nv12,
}

/// Writes H.264 + AAC `.mp4` via Windows Media Foundation (`RGB32` input with `NV12` fallback).
pub struct AvWriter {
    sink_writer: IMFSinkWriter,
    video_stream: u32,
    audio_stream: u32,
    width: u32,
    height: u32,
    frame_duration_100ns: i64,
    input_format: VideoInputFormat,
    frames_written_audio: u64,
    last_video_ts: Option<i64>,
    nv12_scratch: Vec<u8>,
    finalized: bool,
}

impl AvWriter {
    pub fn new(path: &Path, width: u32, height: u32, fps: u32) -> Result<Self, String> {
        let w = (width & !1).max(2);
        let h = (height & !1).max(2);
        let fps = fps.max(1);
        let sink_writer = create_sink_writer(path)?;

        let out_video: IMFMediaType =
            unsafe { MFCreateMediaType() }.map_err(|e| format!("MFCreateMediaType H264: {e}"))?;
        let bitrate = ((w as f64) * (h as f64) * (fps as f64) * 0.08)
            .clamp(1_500_000.0, 8_000_000.0) as u32;
        let packed_size = ((w as u64) << 32) | (h as u64);
        let packed_rate = ((fps as u64) << 32) | 1u64;
        let packed_par = (1u64 << 32) | 1u64;

        unsafe {
            out_video
                .SetGUID(&MF_MT_MAJOR_TYPE, &MFMediaType_Video)
                .map_err(|e| format!("H264 major: {e}"))?;
            out_video
                .SetGUID(&MF_MT_SUBTYPE, &MFVideoFormat_H264)
                .map_err(|e| format!("H264 subtype: {e}"))?;
            out_video
                .SetUINT32(&MF_MT_AVG_BITRATE, bitrate)
                .map_err(|e| format!("H264 bitrate: {e}"))?;
            out_video
                .SetUINT32(&MF_MT_INTERLACE_MODE, MFVideoInterlace_Progressive.0 as u32)
                .map_err(|e| format!("H264 interlace: {e}"))?;
            out_video
                .SetUINT64(&MF_MT_FRAME_SIZE, packed_size)
                .map_err(|e| format!("H264 size: {e}"))?;
            out_video
                .SetUINT64(&MF_MT_FRAME_RATE, packed_rate)
                .map_err(|e| format!("H264 rate: {e}"))?;
            out_video
                .SetUINT64(&MF_MT_PIXEL_ASPECT_RATIO, packed_par)
                .map_err(|e| format!("H264 PAR: {e}"))?;
        }

        let video_stream = unsafe { sink_writer.AddStream(&out_video) }
            .map_err(|e| format!("Gagal AddStream H264: {e}"))?;
        let audio_stream = configure_aac_stream(&sink_writer)?;

        let rgb32_in = build_video_input_type(&MFVideoFormat_RGB32, w, h, fps, w * 4)?;
        let input_format = match unsafe { sink_writer.SetInputMediaType(video_stream, &rgb32_in, None) }
        {
            Ok(()) => VideoInputFormat::Rgb32,
            Err(_) => {
                let nv12_in = build_video_input_type(&MFVideoFormat_NV12, w, h, fps, w)?;
                unsafe { sink_writer.SetInputMediaType(video_stream, &nv12_in, None) }
                    .map_err(|e| format!("Gagal SetInputMediaType RGB32 & NV12 fallback: {e}"))?;
                VideoInputFormat::Nv12
            }
        };

        unsafe { sink_writer.BeginWriting() }
            .map_err(|e| format!("Gagal BeginWriting MP4 {}: {e}", path.display()))?;

        Ok(Self {
            sink_writer,
            video_stream,
            audio_stream,
            width: w,
            height: h,
            frame_duration_100ns: (10_000_000 / fps as i64).max(1),
            input_format,
            frames_written_audio: 0,
            last_video_ts: None,
            nv12_scratch: Vec::new(),
            finalized: false,
        })
    }

    pub fn write_audio(&mut self, samples: &[f32]) -> Result<(), String> {
        write_pcm_sample(
            &self.sink_writer,
            self.audio_stream,
            samples,
            &mut self.frames_written_audio,
        )
    }

    pub fn write_frame(&mut self, bgra: &[u8], ts_100ns: i64) -> Result<(), String> {
        let expected_bgra = (self.width as usize) * (self.height as usize) * 4;
        if bgra.len() < expected_bgra {
            return Err("Ukuran frame BGRA lebih kecil dari dimensi encoder".to_string());
        }

        let ts = match self.last_video_ts {
            Some(prev) if ts_100ns <= prev => prev + 10_000,
            _ => ts_100ns.max(0),
        };
        self.last_video_ts = Some(ts);

        let payload: &[u8] = match self.input_format {
            VideoInputFormat::Rgb32 => &bgra[..expected_bgra],
            VideoInputFormat::Nv12 => {
                bgra_to_nv12(
                    &bgra[..expected_bgra],
                    self.width as usize,
                    self.height as usize,
                    &mut self.nv12_scratch,
                );
                &self.nv12_scratch
            }
        };

        let byte_len = payload.len() as u32;
        let buffer: IMFMediaBuffer = unsafe { MFCreateMemoryBuffer(byte_len) }
            .map_err(|e| format!("MFCreateMemoryBuffer video: {e}"))?;

        unsafe {
            let mut ptr = std::ptr::null_mut();
            buffer
                .Lock(&mut ptr, None, None)
                .map_err(|e| format!("Lock video buffer: {e}"))?;
            std::ptr::copy_nonoverlapping(payload.as_ptr(), ptr, payload.len());
            buffer
                .Unlock()
                .map_err(|e| format!("Unlock video buffer: {e}"))?;
            buffer
                .SetCurrentLength(byte_len)
                .map_err(|e| format!("SetCurrentLength video: {e}"))?;
        }

        let sample: IMFSample =
            unsafe { MFCreateSample() }.map_err(|e| format!("MFCreateSample video: {e}"))?;
        unsafe {
            sample
                .AddBuffer(&buffer)
                .map_err(|e| format!("AddBuffer video: {e}"))?;
            sample
                .SetSampleTime(ts)
                .map_err(|e| format!("SetSampleTime video: {e}"))?;
            sample
                .SetSampleDuration(self.frame_duration_100ns)
                .map_err(|e| format!("SetSampleDuration video: {e}"))?;
            self.sink_writer
                .WriteSample(self.video_stream, &sample)
                .map_err(|e| format!("WriteSample video: {e}"))?;
        }

        Ok(())
    }

    pub fn finalize(&mut self) -> Result<(), String> {
        if !self.finalized {
            self.finalized = true;
            unsafe { self.sink_writer.Finalize() }
                .map_err(|e| format!("Gagal Finalize MP4: {e}"))?;
        }
        Ok(())
    }
}

fn build_video_input_type(
    subtype: &windows::core::GUID,
    w: u32,
    h: u32,
    fps: u32,
    stride: u32,
) -> Result<IMFMediaType, String> {
    let ty: IMFMediaType =
        unsafe { MFCreateMediaType() }.map_err(|e| format!("MFCreateMediaType input: {e}"))?;
    let packed_size = ((w as u64) << 32) | (h as u64);
    let packed_rate = ((fps as u64) << 32) | 1u64;
    let packed_par = (1u64 << 32) | 1u64;

    unsafe {
        ty.SetGUID(&MF_MT_MAJOR_TYPE, &MFMediaType_Video)
            .map_err(|e| format!("Video input major: {e}"))?;
        ty.SetGUID(&MF_MT_SUBTYPE, subtype)
            .map_err(|e| format!("Video input subtype: {e}"))?;
        ty.SetUINT32(&MF_MT_INTERLACE_MODE, MFVideoInterlace_Progressive.0 as u32)
            .map_err(|e| format!("Video input interlace: {e}"))?;
        ty.SetUINT64(&MF_MT_FRAME_SIZE, packed_size)
            .map_err(|e| format!("Video input size: {e}"))?;
        ty.SetUINT64(&MF_MT_FRAME_RATE, packed_rate)
            .map_err(|e| format!("Video input rate: {e}"))?;
        ty.SetUINT64(&MF_MT_PIXEL_ASPECT_RATIO, packed_par)
            .map_err(|e| format!("Video input PAR: {e}"))?;
        ty.SetUINT32(&MF_MT_DEFAULT_STRIDE, stride)
            .map_err(|e| format!("Video input stride: {e}"))?;
    }
    Ok(ty)
}

fn bgra_to_nv12(bgra: &[u8], w: usize, h: usize, out: &mut Vec<u8>) {
    let y_len = w * h;
    let total = y_len + y_len / 2;
    if out.len() != total {
        out.resize(total, 0);
    }
    let (y_plane, uv_plane) = out.split_at_mut(y_len);

    for row in 0..h {
        let row_off = row * w * 4;
        for col in 0..w {
            let px = row_off + col * 4;
            let b = bgra[px] as i32;
            let g = bgra[px + 1] as i32;
            let r = bgra[px + 2] as i32;
            let y = (((66 * r + 129 * g + 25 * b + 128) >> 8) + 16).clamp(16, 235) as u8;
            y_plane[row * w + col] = y;
        }
    }

    for row in (0..h).step_by(2) {
        let row_off = row * w * 4;
        let uv_row = (row / 2) * w;
        for col in (0..w).step_by(2) {
            let px = row_off + col * 4;
            let b = bgra[px] as i32;
            let g = bgra[px + 1] as i32;
            let r = bgra[px + 2] as i32;
            let u = (((-38 * r - 74 * g + 112 * b + 128) >> 8) + 128).clamp(16, 240) as u8;
            let v = (((112 * r - 94 * g - 18 * b + 128) >> 8) + 128).clamp(16, 240) as u8;
            uv_plane[uv_row + col] = u;
            uv_plane[uv_row + col + 1] = v;
        }
    }
}
