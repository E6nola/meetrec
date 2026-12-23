import { useEffect, useState } from "react";
import { RotateCcw, X } from "lucide-react";
import { Settings } from "../types";

interface SettingsModalProps {
  settings: Settings;
  recording: boolean;
  onClose: () => void;
  onSave: (next: Settings) => Promise<void>;
  onPickFolder: () => Promise<void>;
  onResetFolder: () => Promise<void>;
}

export function SettingsModal({
  settings,
  recording,
  onClose,
  onSave,
  onPickFolder,
  onResetFolder,
}: SettingsModalProps) {
  const [separateTracks, setSeparateTracks] = useState(settings.separate_tracks);
  const [videoFps, setVideoFps] = useState(settings.video_fps);
  const [showCursor, setShowCursor] = useState(settings.show_cursor);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    function handleEsc(e: KeyboardEvent) {
      if (e.key === "Escape") onClose();
    }
    document.addEventListener("keydown", handleEsc);
    return () => document.removeEventListener("keydown", handleEsc);
  }, [onClose]);

  async function handleSave() {
    setSaving(true);
    try {
      await onSave({
        ...settings,
        separate_tracks: separateTracks,
        video_fps: videoFps,
        show_cursor: showCursor,
      });
      onClose();
    } finally {
      setSaving(false);
    }
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="MeetRec Settings"
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#18142C]/75 p-4 backdrop-blur-xs"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-sm space-y-4 rounded-[26px] border border-white/10 bg-[#322C55] p-5 shadow-[0_24px_60px_rgba(12,9,28,0.75)]">
        <div className="flex items-center justify-between border-b border-dashed border-white/15 pb-3">
          <h2 className="text-sm font-semibold text-[#F7F5FF]">Settings</h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close settings"
            className="rounded-xl bg-[#3E3868] p-1.5 text-[#D8D3EE] transition-colors hover:bg-[#4B447A] hover:text-white"
          >
            <X className="h-4 w-4" strokeWidth={2} />
          </button>
        </div>

        <div className="space-y-3 text-xs">
          <div className="space-y-2">
            <label className="block font-semibold text-[#F7F5FF]">Output folder</label>
            <div className="rounded-2xl bg-[#262144] px-3 py-2.5 font-mono text-[11px] break-all text-[#CFC8EC]">
              {settings.save_dir}
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={recording}
                onClick={onPickFolder}
                className="rounded-xl bg-[#F4C98E] px-3.5 py-2 text-xs font-semibold text-[#2B2549] transition-colors hover:bg-[#F8D7A7] disabled:opacity-50"
              >
                Choose Folder
              </button>
              <button
                type="button"
                disabled={recording}
                onClick={onResetFolder}
                className="inline-flex items-center gap-1.5 rounded-xl bg-[#3E3868] px-3 py-2 text-xs font-semibold text-[#D8D3EE] transition-colors hover:bg-[#4B447A] hover:text-white disabled:opacity-50"
              >
                <RotateCcw className="h-3.5 w-3.5" strokeWidth={2} />
                Reset
              </button>
            </div>
          </div>

          <label className="flex cursor-pointer items-start gap-2.5 rounded-2xl bg-[#262144] p-3">
            <input
              type="checkbox"
              disabled={recording}
              checked={separateTracks}
              onChange={(e) => setSeparateTracks(e.target.checked)}
              className="mt-0.5 h-4 w-4 rounded accent-[#F4C98E]"
            />
            <span className="space-y-0.5">
              <span className="block font-semibold text-[#F7F5FF]">Save separate tracks</span>
              <span className="block text-[11px] leading-snug text-[#B7B0D6]">
                Exports isolated _window.m4a and _mic.m4a alongside the mixed file.
              </span>
            </span>
          </label>

          <div className="space-y-2.5 rounded-2xl bg-[#262144] p-3">
            <div className="flex items-center justify-between">
              <span className="font-semibold text-[#F7F5FF]">Default video FPS</span>
              <div className="inline-flex rounded-xl bg-[#322C55] p-0.5">
                {[15, 30].map((val) => (
                  <button
                    key={val}
                    type="button"
                    onClick={() => setVideoFps(val)}
                    className={`rounded-lg px-2.5 py-1 text-xs font-semibold tabular-nums transition-colors ${
                      videoFps === val
                        ? "bg-[#F4C98E] text-[#2B2549]"
                        : "text-[#CFC8EC] hover:text-white"
                    }`}
                  >
                    {val}
                  </button>
                ))}
              </div>
            </div>

            <label className="flex cursor-pointer items-center gap-2 text-xs text-[#DFDAF3]">
              <input
                type="checkbox"
                checked={showCursor}
                onChange={(e) => setShowCursor(e.target.checked)}
                className="h-4 w-4 rounded accent-[#F4C98E]"
              />
              Show mouse cursor by default
            </label>
          </div>
        </div>

        <div className="flex justify-end gap-2 border-t border-dashed border-white/15 pt-3">
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl bg-[#3E3868] px-4 py-2 text-xs font-semibold text-[#D8D3EE] transition-colors hover:bg-[#4B447A] hover:text-white"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={saving}
            onClick={handleSave}
            className="rounded-xl bg-[#F4C98E] px-4 py-2 text-xs font-semibold text-[#2B2549] transition-colors hover:bg-[#F8D7A7] disabled:opacity-50"
          >
            Save
          </button>
        </div>
      </div>
    </div>
  );
}
