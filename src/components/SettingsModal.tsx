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
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-xs"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-sm space-y-4 rounded-2xl border border-white/[0.1] bg-[#13131A] p-4 shadow-[0_24px_60px_rgba(0,0,0,0.7)]">
        <div className="flex items-center justify-between border-b border-white/[0.07] pb-3">
          <h2 className="text-sm font-semibold tracking-tight text-[#F4F4F5]">Settings</h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close settings"
            className="rounded-lg p-1 text-[#9090A0] transition-colors hover:bg-white/[0.07] hover:text-white"
          >
            <X className="h-4 w-4" strokeWidth={2} />
          </button>
        </div>

        <div className="space-y-3 text-xs">
          <div className="space-y-2">
            <label className="block font-medium text-[#E4E4E7]">Output folder</label>
            <div className="rounded-xl border border-white/[0.07] bg-[#0B0B0F] px-3 py-2 font-mono text-[11px] break-all text-[#9A9AAA]">
              {settings.save_dir}
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={recording}
                onClick={onPickFolder}
                className="rounded-lg border border-white/[0.1] bg-[#0B0B0F] px-3 py-1.5 text-xs font-medium text-[#F4F4F5] transition-colors hover:border-white/[0.2] disabled:opacity-50"
              >
                Choose Folder
              </button>
              <button
                type="button"
                disabled={recording}
                onClick={onResetFolder}
                className="inline-flex items-center gap-1.5 rounded-lg border border-white/[0.07] bg-[#0B0B0F] px-2.5 py-1.5 text-xs font-medium text-[#9A9AAA] transition-colors hover:border-white/[0.16] hover:text-white disabled:opacity-50"
              >
                <RotateCcw className="h-3 w-3" strokeWidth={2} />
                Reset
              </button>
            </div>
          </div>

          <label className="flex cursor-pointer items-start gap-2.5 rounded-xl border border-white/[0.07] bg-[#0B0B0F] p-3">
            <input
              type="checkbox"
              disabled={recording}
              checked={separateTracks}
              onChange={(e) => setSeparateTracks(e.target.checked)}
              className="mt-0.5 h-3.5 w-3.5 rounded accent-[#F43F5E]"
            />
            <span className="space-y-0.5">
              <span className="block font-medium text-[#F4F4F5]">Save separate tracks</span>
              <span className="block text-[11px] leading-snug text-[#9090A0]">
                Exports isolated _window.m4a and _mic.m4a alongside the mixed file.
              </span>
            </span>
          </label>

          <div className="space-y-2.5 rounded-xl border border-white/[0.07] bg-[#0B0B0F] p-3">
            <div className="flex items-center justify-between">
              <span className="font-medium text-[#F4F4F5]">Default video FPS</span>
              <div className="inline-flex rounded-lg border border-white/[0.07] bg-[#13131A] p-0.5">
                {[15, 30].map((val) => (
                  <button
                    key={val}
                    type="button"
                    onClick={() => setVideoFps(val)}
                    className={`rounded-md px-2.5 py-1 text-xs font-medium tabular-nums transition-colors ${
                      videoFps === val
                        ? "bg-[#23232F] text-[#F4F4F5]"
                        : "text-[#9090A0] hover:text-[#E4E4E7]"
                    }`}
                  >
                    {val}
                  </button>
                ))}
              </div>
            </div>

            <label className="flex cursor-pointer items-center gap-2 text-xs text-[#E4E4E7]">
              <input
                type="checkbox"
                checked={showCursor}
                onChange={(e) => setShowCursor(e.target.checked)}
                className="h-3.5 w-3.5 rounded accent-[#F43F5E]"
              />
              Show mouse cursor by default
            </label>
          </div>
        </div>

        <div className="flex justify-end gap-2 border-t border-white/[0.07] pt-3">
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-white/[0.08] bg-[#0B0B0F] px-3.5 py-1.5 text-xs font-medium text-[#A1A1B0] transition-colors hover:text-white"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={saving}
            onClick={handleSave}
            className="rounded-lg bg-[#F43F5E] px-4 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-[#E11D48] disabled:opacity-50"
          >
            Save
          </button>
        </div>
      </div>
    </div>
  );
}
