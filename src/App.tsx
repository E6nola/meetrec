import { useCallback, useEffect, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import {
  ExternalLink,
  Folder,
  Globe,
  Mic,
  Settings as SettingsIcon,
  Video,
  X,
} from "lucide-react";

import "./App.css";
import { AudioMeterCard } from "./components/AudioMeterCard";
import { HeroRecorderCard } from "./components/HeroRecorderCard";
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
  const [browserMenuOpen, setBrowserMenuOpen] = useState(false);
  const [loadingWindows, setLoadingWindows] = useState(false);
  const [busy, setBusy] = useState(false);
  const [banner, setBanner] = useState<string | null>(null);
  const [silentWarning, setSilentWarning] = useState(false);

  const lastWindowSoundRef = useRef<number>(Date.now());
  const browserMenuRef = useRef<HTMLDivElement>(null);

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

  useEffect(() => {
    if (!browserMenuOpen) return;
    function handleOutside(e: MouseEvent) {
      if (browserMenuRef.current && !browserMenuRef.current.contains(e.target as Node)) {
        setBrowserMenuOpen(false);
      }
    }
    function handleEsc(e: KeyboardEvent) {
      if (e.key === "Escape") setBrowserMenuOpen(false);
    }
    document.addEventListener("mousedown", handleOutside);
    document.addEventListener("keydown", handleEsc);
    return () => {
      document.removeEventListener("mousedown", handleOutside);
      document.removeEventListener("keydown", handleEsc);
    };
  }, [browserMenuOpen]);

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
    setBrowserMenuOpen(false);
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

  function handleStartOrStop() {
    if (meters.recording) {
      void handleStop();
    } else if (selectedHwnd !== null) {
      void handleStart();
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
    <main className="flex h-screen w-screen flex-col justify-between overflow-hidden bg-[#F6F8F3] text-[#1D241B]">
      {/* Top soft Sage header band + Target Window dropdown */}
      <div className="space-y-3 rounded-b-[26px] bg-[#E8F0E0] px-4 pb-4 pt-4">
        <header className="flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <MeetRecLogo
              className="h-8 w-8"
              recording={meters.recording}
              paused={meters.paused}
            />
            <div>
              <h1 className="text-lg font-bold leading-none tracking-tight text-[#1D241B]">
                MeetRec
              </h1>
              <p className="mt-1 text-[11px] font-medium leading-none text-[#4F6148]">
                Simple window &amp; audio recorder
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => setShowSettings(true)}
            aria-label="Open settings"
            title="Settings"
            className="inline-flex h-9 w-9 items-center justify-center rounded-full bg-white/80 text-[#2E3A2A] shadow-xs transition-colors hover:bg-white hover:text-[#3B5F2A] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#6F9E4A]"
          >
            <SettingsIcon className="h-4 w-4" strokeWidth={2.1} />
          </button>
        </header>

        <WindowPicker
          windows={windows}
          selectedHwnd={selectedHwnd}
          disabled={meters.recording}
          loading={loadingWindows}
          onSelect={handleSelectWindow}
          onRefresh={refreshWindows}
        />
      </div>

      {/* Main fixed body */}
      <div className="flex flex-1 flex-col justify-between gap-3 px-4 py-3">
        {banner && (
          <div className="flex items-center justify-between gap-2 rounded-xl border border-[#F2C6C6] bg-[#FDECEC] px-3 py-2 text-[11px] font-medium text-[#8C2626]">
            <span className="truncate">{banner}</span>
            <button
              type="button"
              onClick={() => setBanner(null)}
              aria-label="Dismiss message"
              className="shrink-0 rounded p-0.5 hover:bg-[#F7D7D7]"
            >
              <X className="h-3.5 w-3.5" strokeWidth={2} />
            </button>
          </div>
        )}

        {/* 2 side-by-side level cards (exact reference Screen 1!) */}
        <section aria-label="Audio meters" className="grid grid-cols-2 gap-3">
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

        {/* 4 pastel sage quick-action tiles (Audio, Video, Isolated, Folder) */}
        <section aria-label="Quick actions" className="grid grid-cols-4 gap-2.5">
          <button
            type="button"
            disabled={meters.recording}
            onClick={() => setMode("audio")}
            aria-pressed={mode === "audio"}
            className="flex flex-col items-center gap-1.5 disabled:opacity-55"
          >
            <span
              className={`inline-flex h-12 w-12 items-center justify-center rounded-2xl transition-all ${
                mode === "audio"
                  ? "bg-[#3B5F2A] text-white shadow-[0_6px_14px_-6px_rgba(43,75,32,0.6)]"
                  : "bg-[#E6EFE0] text-[#3B5F2A] hover:bg-[#D8E7CE]"
              }`}
            >
              <Mic className="h-5 w-5" strokeWidth={2.1} />
            </span>
            <span className="text-[11px] font-semibold text-[#2E3A2A]">Audio</span>
          </button>

          <button
            type="button"
            disabled={meters.recording}
            onClick={() => setMode("video")}
            aria-pressed={mode === "video"}
            className="flex flex-col items-center gap-1.5 disabled:opacity-55"
          >
            <span
              className={`inline-flex h-12 w-12 items-center justify-center rounded-2xl transition-all ${
                mode === "video"
                  ? "bg-[#3B5F2A] text-white shadow-[0_6px_14px_-6px_rgba(43,75,32,0.6)]"
                  : "bg-[#E6EFE0] text-[#3B5F2A] hover:bg-[#D8E7CE]"
              }`}
            >
              <Video className="h-5 w-5" strokeWidth={2.1} />
            </span>
            <span className="text-[11px] font-semibold text-[#2E3A2A]">Video</span>
          </button>

          <div className="relative flex flex-col items-center gap-1.5" ref={browserMenuRef}>
            <button
              type="button"
              disabled={meters.recording || browsers.length === 0}
              onClick={() => setBrowserMenuOpen((o) => !o)}
              aria-expanded={browserMenuOpen}
              aria-haspopup="menu"
              title="Open an isolated browser window"
              className="flex flex-col items-center gap-1.5 disabled:opacity-50"
            >
              <span
                className={`inline-flex h-12 w-12 items-center justify-center rounded-2xl transition-all ${
                  browserMenuOpen
                    ? "bg-[#6F9E4A] text-white"
                    : "bg-[#E6EFE0] text-[#3B5F2A] hover:bg-[#D8E7CE]"
                }`}
              >
                <Globe className="h-5 w-5" strokeWidth={2.1} />
              </span>
              <span className="text-[11px] font-semibold text-[#2E3A2A]">Isolated</span>
            </button>

            {browserMenuOpen && (
              <div
                role="menu"
                className="absolute bottom-full right-0 z-40 mb-2 w-48 overflow-hidden rounded-2xl border border-[#D4DFC9] bg-white p-1.5 shadow-[0_14px_30px_-8px_rgba(32,52,24,0.28)]"
              >
                <p className="px-2 py-1 text-[10px] font-semibold text-[#5D6B57]">
                  Launch isolated browser
                </p>
                <div className="my-1 h-px bg-[#EBF1E5]" />
                {browsers.map((b) => (
                  <button
                    key={b.id}
                    type="button"
                    role="menuitem"
                    onClick={() => handleLaunchBrowser(b.id)}
                    className="flex w-full items-center justify-between gap-2 rounded-xl px-2.5 py-2 text-left text-xs font-medium text-[#1D241B] transition-colors hover:bg-[#EDF3E7]"
                  >
                    <span className="truncate">{b.name}</span>
                    <ExternalLink className="h-3 w-3 shrink-0 text-[#5D8C3B]" strokeWidth={2} />
                  </button>
                ))}
              </div>
            )}
          </div>

          <button
            type="button"
            disabled={meters.recording}
            onClick={handlePickFolder}
            title={`Output folder: ${settings?.save_dir ?? "Downloads"}`}
            className="flex flex-col items-center gap-1.5 disabled:opacity-55"
          >
            <span className="inline-flex h-12 w-12 items-center justify-center rounded-2xl bg-[#E6EFE0] text-[#3B5F2A] transition-colors hover:bg-[#D8E7CE]">
              <Folder className="h-5 w-5" strokeWidth={2.1} />
            </span>
            <span className="text-[11px] font-semibold text-[#2E3A2A]">Folder</span>
          </button>
        </section>

        {/* Deep Forest Green Gradient Banner */}
        <HeroRecorderCard
          mode={mode}
          fps={fps}
          showCursor={showCursor}
          hasTarget={selectedHwnd !== null}
          recording={meters.recording}
          paused={meters.paused}
          elapsedMs={meters.elapsed_ms}
          busy={busy}
          onFpsChange={setFps}
          onCursorChange={setShowCursor}
          onStart={handleStart}
          onPauseResume={handlePauseResume}
          onStop={handleStop}
        />
      </div>

      {/* Compact fixed status strip + floating white bottom dock */}
      <RecordDock
        saveDir={settings?.save_dir ?? "Downloads"}
        hasTarget={selectedHwnd !== null}
        recording={meters.recording}
        paused={meters.paused}
        busy={busy}
        lastResult={lastResult}
        onOpenSettings={() => setShowSettings(true)}
        onStartOrStop={handleStartOrStop}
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
