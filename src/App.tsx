import { useCallback, useEffect, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { Settings as SettingsIcon, X } from "lucide-react";

import "./App.css";
import { AudioMeterCard } from "./components/AudioMeterCard";
import { MeetRecLogo } from "./components/MeetRecLogo";
import { ModeSwitcher } from "./components/ModeSwitcher";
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

  const statusLabel = meters.recording
    ? meters.paused
      ? "Paused"
      : "Recording"
    : "Ready";

  const statusDotClass = meters.recording
    ? meters.paused
      ? "bg-amber-400"
      : "rec-dot-pulse bg-[#F43F5E]"
    : "bg-[#2DD4BF]";

  return (
    <main className="mx-auto flex min-h-screen max-w-[520px] flex-col gap-3.5 p-4 text-[#F4F4F5]">
      <div className="flex flex-1 flex-col gap-3.5">
        <header className="flex items-center justify-between px-0.5">
          <div className="flex items-center gap-2.5">
            <MeetRecLogo
              className="h-7 w-7"
              recording={meters.recording}
              paused={meters.paused}
            />
            <div className="flex items-center gap-2.5">
              <h1 className="text-base font-semibold tracking-tight text-[#F4F4F5]">
                MeetRec
              </h1>
              <span className="inline-flex items-center gap-1.5 rounded-full border border-white/[0.08] bg-[#111116] px-2 py-0.5 text-[11px] font-medium text-[#B4B4C2]">
                <span className={`h-1.5 w-1.5 rounded-full ${statusDotClass}`} />
                {statusLabel}
              </span>
            </div>
          </div>

          <button
            type="button"
            onClick={() => setShowSettings(true)}
            aria-label="Open settings"
            title="Settings"
            className="inline-flex h-8 w-8 items-center justify-center rounded-xl border border-white/[0.08] bg-[#111116] text-[#9A9AAA] transition-colors hover:border-white/[0.16] hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F43F5E]"
          >
            <SettingsIcon className="h-4 w-4" strokeWidth={1.9} />
          </button>
        </header>

        {banner && (
          <div className="flex items-start justify-between gap-2 rounded-xl border border-[#F43F5E]/35 bg-[#F43F5E]/10 px-3 py-2 text-xs text-[#F4F4F5]">
            <span className="leading-snug">{banner}</span>
            <button
              type="button"
              onClick={() => setBanner(null)}
              aria-label="Dismiss message"
              className="shrink-0 rounded p-0.5 text-[#C4C4D0] hover:bg-white/[0.06] hover:text-white"
            >
              <X className="h-3.5 w-3.5" strokeWidth={2} />
            </button>
          </div>
        )}

        <ModeSwitcher
          mode={mode}
          fps={fps}
          showCursor={showCursor}
          disabled={meters.recording}
          onModeChange={setMode}
          onFpsChange={setFps}
          onCursorChange={setShowCursor}
        />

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

        {/* Unified studio audio mixer */}
        <section
          aria-label="Audio mixer"
          className="divide-y divide-white/[0.06] rounded-2xl border border-white/[0.07] bg-[#111116]"
        >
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
      </div>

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
