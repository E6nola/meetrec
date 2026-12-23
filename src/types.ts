export interface WindowInfo {
  hwnd: number;
  pid: number;
  exe_name: string;
  title: string;
  audio_active: boolean;
  shares_process_with_other_windows: boolean;
}

export interface BrowserInfo {
  id: string;
  name: string;
  exe_name: string;
}

export interface MicDeviceInfo {
  id: string;
  name: string;
  is_default: boolean;
}

export interface Settings {
  save_dir: string;
  separate_tracks: boolean;
  window_gain: number;
  mic_gain: number;
  window_muted: boolean;
  mic_muted: boolean;
  mic_device_id: string | null;
  video_fps: number;
  show_cursor: boolean;
}

export interface MetersPayload {
  window_peak_db: number;
  window_rms_db: number;
  mic_peak_db: number;
  mic_rms_db: number;
  recording: boolean;
  paused: boolean;
  elapsed_ms: number;
}

export interface RecordingResult {
  files: string[];
  duration_ms: number;
}

export type RecordMode = "audio" | "video";
