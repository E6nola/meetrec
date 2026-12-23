# MeetRec

Lightweight Windows desktop recorder for meetings, classes, and browser calls — built with **Tauri v2**, **React**, **TypeScript**, and **Rust**.

Capture audio only (`.m4a`) or audio + video (`.mp4`) directly from any single window using native Windows APIs (WASAPI process loopback, Windows Graphics Capture, and Media Foundation). No Electron, no FFmpeg sidecar, no cloud uploads.

## Features

- **Audio Only or Audio + Video**: Switch cleanly between `.m4a` audio capture and 15/30 fps `.mp4` window video with optional cursor capture.
- **Per-Window Audio Capture**: Pick any open app or browser window and monitor live peak + RMS levels before hitting record.
- **Works With Any Browser**: Auto-detects installed browsers (Google Chrome, Microsoft Edge, Brave, Firefox, Zen Browser, Vivaldi, Opera) and launches an isolated browser window with its own profile so other tabs never bleed into your recording.
- **Live Audio Mixer**: Independent gain sliders (`0%–150%`), mute toggles, microphone device selector, and optional separate track export (`_window.m4a` + `_mic.m4a`).
- **Local First**: All recordings save straight to your chosen folder (defaults to `Downloads`).

## How to Use

1. Choose **Audio Only** or **Audio + Video**.
2. Pick a target window from the list (look for the **Live** badge when audio is active).
3. If your meeting is inside a browser with many tabs open, click **Isolated Window** and pick your browser to open a clean meeting window.
4. Check your **Window Audio** and **Microphone** levels, then click **Start Recording**.
5. Use **Pause / Resume** anytime and click **Stop** to save.

## Building From Source

Prerequisites: [Node.js](https://nodejs.org/) (LTS), [Rust](https://www.rust-lang.org/), and Windows 10/11 with WebView2 + MSVC build tools.

```bash
npm install
npm run tauri build
```

For development:

```bash
npm run tauri dev
```

## Notes

- Windows only (relies on WASAPI process loopback, WGC, and Media Foundation).
- Recordings are named `MeetRec_YYYY-MM-DD_HH-mm-ss_<window-title>`.
