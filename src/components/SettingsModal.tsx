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
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#1D241B]/45 p-4 backdrop-blur-xs"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-[356px] space-y-4 rounded-2xl border border-[#D4DFC9] bg-white p-4 shadow-[0_20px_50px_-12px_rgba(29,36,27,0.35)]">
        <div className="flex items-center justify-between border-b border-[#EBF1E5] pb-2.5">
          <h2 className="text-sm font-bold text-[#1D241B]">Settings</h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close settings"
            className="rounded-lg bg-[#F1F5EC] p-1.5 text-[#4A5B43] transition-colors hover:bg-[#E2ECDA] hover:text-[#1D241B]"
          >
            <X className="h-4 w-4" strokeWidth={2} />
          </button>
        </div>

        <div className="space-y-3 text-xs">
          <div className="space-y-1.5">
            <label className="block font-semibold text-[#1D241B]">Output folder</label>
            <div className="rounded-xl border border-[#DCE6D3] bg-[#F6F9F3] px-3 py-2 font-mono text-[11px] break-all text-[#4A5B43]">
              {settings.save_dir}
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={recording}
                onClick={onPickFolder}
                className="rounded-lg bg-[#3B5F2A] px-3 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-[#2E4B20] disabled:opacity-50"
              >
                Choose Folder
              </button>
              <button
                type="button"
                disabled={recording}
                onClick={onResetFolder}
                className="inline-flex items-center gap-1 rounded-lg bg-[#EDF3E7] px-2.5 py-1.5 text-xs font-semibold text-[#3B5F2A] transition-colors hover:bg-[#DFEAD5] disabled:opacity-50"
              >
                <RotateCcw className="h-3 w-3" strokeWidth={2} />
                Reset
              </button>
            </div>
          </div>

          <label className="flex cursor-pointer items-start gap-2.5 rounded-xl border border-[#DCE6D3] bg-[#F6F9F3] p-3">
            <input
              type="checkbox"
              disabled={recording}
              checked={separateTracks}
              onChange={(e) => setSeparateTracks(e.target.checked)}
              className="mt-0.5 h-4 w-4 rounded accent-[#3B5F2A]"
            />
            <span className="space-y-0.5">
              <span className="block font-semibold text-[#1D241B]">Save separate tracks</span>
              <span className="block text-[11px] leading-snug text-[#5D6B57]">
                Exports _window.m4a and _mic.m4a alongside the mixed file.
              </span>
            </span>
          </label>

          <div className="space-y-2 rounded-xl border border-[#DCE6D3] bg-[#F6F9F3] p-3">
            <div className="flex items-center justify-between">
              <span className="font-semibold text-[#1D241B]">Default video FPS</span>
              <div className="inline-flex rounded-lg bg-white p-0.5 ring-1 ring-[#DCE6D3]">
                {[15, 30].map((val) => (
                  <button
                    key={val}
                    type="button"
                    onClick={() => setVideoFps(val)}
                    className={`rounded-md px-2.5 py-1 text-xs font-semibold tabular-nums transition-colors ${
                      videoFps === val
                        ? "bg-[#3B5F2A] text-white"
                        : "text-[#4A5B43] hover:text-[#1D241B]"
                    }`}
                  >
                    {val}
                  </button>
                ))}
              </div>
            </div>

            <label className="flex cursor-pointer items-center gap-2 text-xs text-[#2E3A2A]">
              <input
                type="checkbox"
                checked={showCursor}
                onChange={(e) => setShowCursor(e.target.checked)}
                className="h-4 w-4 rounded accent-[#3B5F2A]"
              />
              Show mouse cursor by default
            </label>
          </div>
        </div>

        <div className="flex justify-end gap-2 border-t border-[#EBF1E5] pt-3">
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg bg-[#EDF3E7] px-3.5 py-1.5 text-xs font-semibold text-[#3B5F2A] transition-colors hover:bg-[#DFEAD5]"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={saving}
            onClick={handleSave}
            className="rounded-lg bg-[#3B5F2A] px-4 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-[#2E4B20] disabled:opacity-50"
          >
            Save
          </button>
        </div>
      </div>
    </div>
  );
}
