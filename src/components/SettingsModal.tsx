import { useEffect, useState } from "react";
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
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#0A0A0C]/80 p-5"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-[360px] border border-[#323238] bg-[#121214]">
        <div className="flex items-center justify-between border-b border-[#26262B] px-4 py-3">
          <h2 className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#E8E8EC]">
            Settings
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close settings"
            className="text-[11px] uppercase tracking-[0.08em] text-[#8E8E96] hover:text-[#E8E8EC]"
          >
            Close
          </button>
        </div>

        <div className="divide-y divide-[#26262B] text-[11px]">
          <div className="space-y-2.5 p-4">
            <span className="block text-[10.5px] uppercase tracking-[0.1em] text-[#8E8E96]">
              Output Folder
            </span>
            <div className="border border-[#26262B] bg-[#161619] px-2.5 py-2 text-[10.5px] break-all text-[#B4B4BC]">
              {settings.save_dir}
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={recording}
                onClick={onPickFolder}
                className="border border-[#383840] bg-[#1B1B1F] px-3 py-1.5 text-[10.5px] uppercase tracking-[0.08em] text-[#E8E8EC] hover:bg-[#25252B] disabled:opacity-40"
              >
                Choose
              </button>
              <button
                type="button"
                disabled={recording}
                onClick={onResetFolder}
                className="border border-[#26262B] px-3 py-1.5 text-[10.5px] uppercase tracking-[0.08em] text-[#8E8E96] hover:text-[#E8E8EC] disabled:opacity-40"
              >
                Reset
              </button>
            </div>
          </div>

          <label className="flex cursor-pointer items-start gap-3 p-4">
            <input
              type="checkbox"
              disabled={recording}
              checked={separateTracks}
              onChange={(e) => setSeparateTracks(e.target.checked)}
              className="mt-0.5 h-3.5 w-3.5 accent-[#E8E8EC]"
            />
            <span className="space-y-0.5">
              <span className="block text-[#E8E8EC]">Separate tracks</span>
              <span className="block text-[10.5px] text-[#7A7A84]">
                Also export _window.m4a and _mic.m4a
              </span>
            </span>
          </label>

          <div className="space-y-3 p-4">
            <div className="flex items-center justify-between">
              <span className="text-[10.5px] uppercase tracking-[0.1em] text-[#8E8E96]">
                Default FPS
              </span>
              <div className="flex border border-[#26262B]">
                {[15, 30].map((val) => (
                  <button
                    key={val}
                    type="button"
                    onClick={() => setVideoFps(val)}
                    className={`px-3 py-1 text-[11px] tabular-nums transition-colors ${
                      videoFps === val
                        ? "bg-[#E8E8EC] font-semibold text-[#121214]"
                        : "text-[#8E8E96] hover:text-[#E8E8EC]"
                    }`}
                  >
                    {val}
                  </button>
                ))}
              </div>
            </div>

            <label className="flex cursor-pointer items-center gap-2.5 text-[#C8C8D0]">
              <input
                type="checkbox"
                checked={showCursor}
                onChange={(e) => setShowCursor(e.target.checked)}
                className="h-3.5 w-3.5 accent-[#E8E8EC]"
              />
              Show cursor by default
            </label>
          </div>
        </div>

        <div className="flex justify-end gap-2 border-t border-[#26262B] px-4 py-3">
          <button
            type="button"
            onClick={onClose}
            className="border border-[#2E2E35] px-3.5 py-1.5 text-[11px] uppercase tracking-[0.08em] text-[#8E8E96] hover:text-[#E8E8EC]"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={saving}
            onClick={handleSave}
            className="bg-[#E8E8EC] px-4 py-1.5 text-[11px] font-semibold uppercase tracking-[0.08em] text-[#121214] hover:bg-white disabled:opacity-45"
          >
            Save
          </button>
        </div>
      </div>
    </div>
  );
}
