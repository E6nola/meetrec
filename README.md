# .Rec.

Minimalist Windows desktop recorder for meetings, calls, and single-window audio/video capture. Built with Tauri v2, React, TypeScript, and Rust.

Records audio only (`.m4a`) or audio + video (`.mp4`) directly from one window using native Windows APIs (WASAPI process loopback, Windows Graphics Capture, and Media Foundation). No Electron, no FFmpeg sidecar, no cloud uploads.

![.Rec. desktop preview](assets/preview.png)

## Features

- Audio only (`.m4a`) or audio + video (`.mp4`, 15/30 fps, optional cursor capture)
- Per-window audio capture with live peak and RMS level monitoring
- Multi-browser isolation for Google Chrome, Microsoft Edge, Brave, Firefox, Zen Browser, Vivaldi, and Opera (launches a separate profile so unrelated tabs stay out of the recording)
- Independent gain controls (`0%–150%`), mute toggles, microphone device picker, and optional separate track export (`_window.m4a` + `_mic.m4a`)
- Fixed `440 × 680` flat monochrome popup (minimizable, zero clutter)
- Fully local: recordings save straight to your chosen folder (defaults to `Downloads`)

## Usage

1. Choose **Audio** or **Audio + Video**.
2. Select a target window from the list (active audio windows show a small square indicator).
3. For browser meetings with other tabs open, click **Isolated** and pick your browser to open a clean window.
4. Check your **Window Audio** and **Microphone** levels, then click **Record**.
5. Use **Pause / Resume** anytime and click **Stop** to save.

## Building From Source

Requires Node.js (LTS), Rust, and Windows 10/11 with WebView2 and MSVC build tools.

```bash
npm install
npm run tauri build
```

For development:

```bash
npm run tauri dev
```
