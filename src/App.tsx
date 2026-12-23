import { useCallback, useEffect, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";

import "./App.css";
import { AudioMeterCard } from "./components/AudioMeterCard";
import { MeetRecLogo } from "./components/MeetRecLogo";
import { RecordDock } from "./components/RecordDock";
import { SettingsModal } from "./components/SettingsModal";
import { WindowPicker } from "./components/WindowPicker";
import {
  BrowserInfo,
  MetersPayload,
  MicDeviceInfo,
  RecordMode,
  RecordingResult,
  Settings,
  WindowInfo,
} from "./types";

const INITIAL_METERS: MetersPayload = {
  window_peak_db: -90,
  window_rms_db: -90,
  mic_peak_db: -90,
  mic_rms_db: -90,
  recording: false,
  paused: false,
  elapsed_ms: 0,
};

function App() {
  const [windows, setWindows] = useState<WindowInfo[]>([]);
  const [browsers, setBrowsers] = useState<BrowserInfo[]>([]);
  const [mics, setMics] = useState<MicDeviceInfo[]>([]);
  const [selectedHwnd, setSelectedHwnd] = useState<number | null>(null);

  const [mode, setMode] = useState<RecordMode>("audio");
  const [fps, setFps] = useState(30);
  const [showCursor, setShowCursor] = useState(true);

  const [settings, setSettings] = useState<Settings | null>(null);
  const [meters, setMeters] = useState<MetersPayload>(INITIAL_METERS);
  const [lastResult, setLastResult] = useState<RecordingResult | null>(null);

  const [showSettings, setShowSettings] = useState(false);
  const [loadingWindows, setLoadingWindows] = useState(false);
  const [busy, setBusy] = useState(false);
  const [banner, setBanner] = useState<string | null>(null);
  const [silentWarning, setSilentWarning] = useState(false);

  const lastWindowSoundRef = useRef<number>(Date.now());

  const refreshWindows = useCallback(async () => {
    setLoadingWindows(true);
    try {
      const list = await invoke<WindowInfo[]>("list_windows");
      setWindows(list);
    } catch (err) {
      setBanner(String(err));
    } finally {
      setLoadingWindows(false);
    }
  }, []);

  useEffect(() => {
    (async () => {
      try {
        const [cfg, micList, browserList] = await Promise.all([
          invoke<Settings>("get_settings"),
          invoke<MicDeviceInfo[]>("list_mics"),
          invoke<BrowserInfo[]>("list_browsers"),
        ]);
        setSettings(cfg);
        setFps(cfg.video_fps === 15 ? 15 : 30);
        setShowCursor(cfg.show_cursor);
        setMics(micList);
        setBrowsers(browserList);
      } catch (err) {
        setBanner(String(err));
      }
      await refreshWindows();
    })();
  }, [refreshWindows]);

  useEffect(() => {
    const unlistenMeters = listen<MetersPayload>("meters", (event) => {
      const p = event.payload;
      setMeters(p);

      if (p.recording && !p.paused) {
        if (p.window_peak_db >= -60) {
          lastWindowSoundRef.current = Date.now();
          setSilentWarning(false);
        } else if (Date.now() - lastWindowSoundRef.current > 10_000) {
          setSilentWarning(true);
        }
      } else {
        lastWindowSoundRef.current = Date.now();
        setSilentWarning(false);
      }
    });

    const unlistenWarning = listen<string>("warning", (event) => {
      setBanner(event.payload);
    });

    return () => {
      unlistenMeters.then((fn) => fn());
      unlistenWarning.then((fn) => fn());
    };
  }, []);

  useEffect(() => {
    if (meters.recording) return;
    const id = window.setInterval(() => {
      refreshWindows();
    }, 3000);
    return () => window.clearInterval(id);
  }, [meters.recording, refreshWindows]);

  async function handleSelectWindow(hwnd: number) {
    setBanner(null);
    setSelectedHwnd(hwnd);
    try {
      await invoke("select_target", { hwnd });
    } catch (err) {
      setBanner(String(err));
    }
  }

  async function handleLaunchBrowser(browserId: string) {
    setBanner(null);
    try {
      await invoke("launch_browser_isolated", { browserId, url: null });
      window.setTimeout(() => {
        refreshWindows();
      }, 1500);
    } catch (err) {
      setBanner(String(err));
    }
  }

  async function handleGainChange(source: "window" | "mic", value: number) {
    setSettings((prev) =>
      prev
        ? {
            ...prev,
            window_gain: source === "window" ? value : prev.window_gain,
            mic_gain: source === "mic" ? value : prev.mic_gain,
          }
        : prev
    );
    try {
      await invoke("set_gain", { source, value });
    } catch (err) {
      setBanner(String(err));
    }
  }

  async function handleMuteToggle(source: "window" | "mic") {
    if (!settings) return;
    const nextMuted = source === "window" ? !settings.window_muted : !settings.mic_muted;
    setSettings({
      ...settings,
      window_muted: source === "window" ? nextMuted : settings.window_muted,
      mic_muted: source === "mic" ? nextMuted : settings.mic_muted,
    });
    try {
      await invoke("set_mute", { source, muted: nextMuted });
    } catch (err) {
      setBanner(String(err));
    }
  }

  async function handleMicDeviceChange(micId: string | null) {
    if (!settings) return;
    const next: Settings = { ...settings, mic_device_id: micId };
    try {
      const saved = await invoke<Settings>("save_settings", { newSettings: next });
      setSettings(saved);
    } catch (err) {
      setBanner(String(err));
    }
  }

  async function handlePickFolder() {
    try {
      const updated = await invoke<Settings | null>("pick_save_folder");
      if (updated) setSettings(updated);
    } catch (err) {
      setBanner(String(err));
    }
  }

  async function handleResetFolder() {
    try {
      const updated = await invoke<Settings>("reset_save_folder");
      setSettings(updated);
    } catch (err) {
      setBanner(String(err));
    }
  }

  async function handleSaveSettings(next: Settings) {
    try {
      const saved = await invoke<Settings>("save_settings", { newSettings: next });
      setSettings(saved);
      setFps(saved.video_fps === 15 ? 15 : 30);
      setShowCursor(saved.show_cursor);
    } catch (err) {
      setBanner(String(err));
    }
  }

  async function handleStart() {
    setBanner(null);
    setBusy(true);
    setLastResult(null);
    lastWindowSoundRef.current = Date.now();
    setSilentWarning(false);
    try {
      await invoke("start_recording", { mode, fps, cursor: showCursor });
      setMeters((m) => ({ ...m, recording: true, paused: false, elapsed_ms: 0 }));
    } catch (err) {
      setBanner(String(err));
    } finally {
      setBusy(false);
    }
  }

  async function handlePauseResume() {
    setBusy(true);
    try {
      if (meters.paused) {
        await invoke("resume_recording");
        lastWindowSoundRef.current = Date.now();
        setMeters((m) => ({ ...m, paused: false }));
      } else {
        await invoke("pause_recording");
        setMeters((m) => ({ ...m, paused: true }));
      }
    } catch (err) {
      setBanner(String(err));
    } finally {
      setBusy(false);
    }
  }

  async function handleStop() {
    setBusy(true);
    try {
      const res = await invoke<RecordingResult>("stop_recording");
      setMeters((m) => ({ ...m, recording: false, paused: false }));
      setLastResult(res);
      setSilentWarning(false);
    } catch (err) {
      setBanner(String(err));
    } finally {
      setBusy(false);
    }
  }

  async function handleOpenFile(path: string) {
    try {
      await invoke("open_in_explorer", { path });
    } catch (err) {
      setBanner(String(err));
    }
  }

  return (
    <main className="flex h-screen w-screen flex-col overflow-hidden bg-[#121214] text-[#E8E8EC]">
      {/* Header */}
      <header className="flex items-center justify-between px-5 pb-3 pt-5">
        <div className="flex items-center gap-2.5">
          <MeetRecLogo
            className="h-5 w-5"
            recording={meters.recording}
            paused={meters.paused}
          />
          <h1 className="text-[13px] font-semibold uppercase tracking-[0.16em] text-[#E8E8EC]">
            MeetRec
          </h1>
        </div>

        <button
          type="button"
          onClick={() => setShowSettings(true)}
          aria-label="Open settings"
          className="text-[11px] uppercase tracking-[0.1em] text-[#8E8E96] transition-colors hover:text-[#E8E8EC] focus-visible:outline-1 focus-visible:outline-[#E8E8EC]"
        >
          Settings
        </button>
      </header>

      {/* Flat underline mode tabs */}
      <nav
        role="tablist"
        aria-label="Recording mode"
        className="flex items-center gap-5 border-b border-[#26262B] px-5"
      >
        <button
          type="button"
          role="tab"
          aria-selected={mode === "audio"}
          disabled={meters.recording}
          onClick={() => setMode("audio")}
          className={`-mb-px border-b-2 pb-2.5 pt-2 text-[11.5px] uppercase tracking-[0.08em] transition-colors disabled:opacity-50 ${
            mode === "audio"
              ? "border-[#E8E8EC] text-[#E8E8EC]"
              : "border-transparent text-[#63636B] hover:text-[#9E9EA8]"
          }`}
        >
          Audio
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={mode === "video"}
          disabled={meters.recording}
          onClick={() => setMode("video")}
          className={`-mb-px border-b-2 pb-2.5 pt-2 text-[11.5px] uppercase tracking-[0.08em] transition-colors disabled:opacity-50 ${
            mode === "video"
              ? "border-[#E8E8EC] text-[#E8E8EC]"
              : "border-transparent text-[#63636B] hover:text-[#9E9EA8]"
          }`}
        >
          Audio + Video
        </button>

        {mode === "video" && (
          <div className="ml-auto flex items-center gap-3 pb-0.5 text-[10.5px] uppercase tracking-[0.06em] text-[#8E8E96]">
            <button
              type="button"
              disabled={meters.recording}
              onClick={() => setFps((f) => (f === 30 ? 15 : 30))}
              className="tabular-nums hover:text-[#E8E8EC] disabled:opacity-50"
              title="Toggle frame rate"
            >
              {fps}fps
            </button>
            <button
              type="button"
              disabled={meters.recording}
              onClick={() => setShowCursor((c) => !c)}
              className="hover:text-[#E8E8EC] disabled:opacity-50"
              title="Toggle cursor capture"
            >
              {showCursor ? "Cursor:ON" : "Cursor:OFF"}
            </button>
          </div>
        )}
      </nav>

      {banner && (
        <div className="flex items-center justify-between gap-2 border-b border-[#3A3A42] bg-[#1C1C21] px-5 py-2 text-[11px] text-[#E8E8EC]">
          <span className="truncate">{banner}</span>
          <button
            type="button"
            onClick={() => setBanner(null)}
            aria-label="Dismiss message"
            className="shrink-0 uppercase tracking-[0.08em] text-[#8E8E96] hover:text-[#E8E8EC]"
          >
            x
          </button>
        </div>
      )}

      {/* Target Window flat list */}
      <WindowPicker
        windows={windows}
        browsers={browsers}
        selectedHwnd={selectedHwnd}
        disabled={meters.recording}
        loading={loadingWindows}
        onSelect={handleSelectWindow}
        onRefresh={refreshWindows}
        onLaunchBrowser={handleLaunchBrowser}
      />

      {/* Flat 2-channel mixer */}
      <section aria-label="Audio mixer" className="divide-y divide-[#26262B] px-5">
        <AudioMeterCard
          title="Window Audio"
          kind="window"
          peakDb={meters.window_peak_db}
          rmsDb={meters.window_rms_db}
          gain={settings?.window_gain ?? 1.0}
          muted={settings?.window_muted ?? false}
          hasTarget={selectedHwnd !== null}
          silentWarning={silentWarning}
          onGainChange={(v) => handleGainChange("window", v)}
          onMuteToggle={() => handleMuteToggle("window")}
        />

        <AudioMeterCard
          title="Microphone"
          kind="mic"
          peakDb={meters.mic_peak_db}
          rmsDb={meters.mic_rms_db}
          gain={settings?.mic_gain ?? 1.0}
          muted={settings?.mic_muted ?? false}
          hasTarget={true}
          mics={mics}
          selectedMicId={settings?.mic_device_id ?? null}
          disabledGain={meters.recording}
          onGainChange={(v) => handleGainChange("mic", v)}
          onMuteToggle={() => handleMuteToggle("mic")}
          onMicDeviceChange={handleMicDeviceChange}
        />
      </section>

      {/* Flat bottom action bar */}
      <RecordDock
        saveDir={settings?.save_dir ?? "Downloads"}
        hasTarget={selectedHwnd !== null}
        recording={meters.recording}
        paused={meters.paused}
        elapsedMs={meters.elapsed_ms}
        busy={busy}
        lastResult={lastResult}
        onPickFolder={handlePickFolder}
        onStart={handleStart}
        onPauseResume={handlePauseResume}
        onStop={handleStop}
        onOpenFile={handleOpenFile}
      />

      {showSettings && settings && (
        <SettingsModal
          settings={settings}
          recording={meters.recording}
          onClose={() => setShowSettings(false)}
          onSave={handleSaveSettings}
          onPickFolder={handlePickFolder}
          onResetFolder={handleResetFolder}
        />
      )}
    </main>
  );
}

export default App;
