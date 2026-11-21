import { useState } from "react";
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
      aria-label="Pengaturan MeetRec"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4"
    >
      <div className="w-full max-w-sm space-y-4 rounded-xl border border-[#27272A] bg-[#121216] p-4 shadow-2xl">
        <div className="flex items-center justify-between border-b border-[#27272A] pb-2.5">
          <h2 className="text-sm font-semibold text-[#F4F4F5]">Pengaturan</h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup pengaturan"
            className="rounded-md p-1 text-[#A1A1AA] transition-colors hover:bg-[#27272A] hover:text-[#F4F4F5]"
          >
            <X className="h-4 w-4" strokeWidth={2} />
          </button>
        </div>

        <div className="space-y-3 text-xs">
          <div className="space-y-1.5">
            <label className="block font-medium text-[#F4F4F5]">Folder Simpan Rekaman</label>
            <div className="rounded-lg border border-[#27272A] bg-[#09090B] px-2.5 py-2 font-mono text-xs break-all text-[#A1A1AA]">
              {settings.save_dir}
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={recording}
                onClick={onPickFolder}
                className="rounded-lg border border-[#27272A] bg-[#09090B] px-2.5 py-1.5 text-xs font-medium text-[#F4F4F5] hover:border-[#3F3F46] disabled:opacity-50"
              >
                Pilih Folder
              </button>
              <button
                type="button"
                disabled={recording}
                onClick={onResetFolder}
                className="inline-flex items-center gap-1 rounded-lg border border-[#27272A] bg-[#09090B] px-2.5 py-1.5 text-xs font-medium text-[#A1A1AA] hover:border-[#3F3F46] hover:text-[#F4F4F5] disabled:opacity-50"
              >
                <RotateCcw className="h-3 w-3" strokeWidth={2} />
                Reset ke Downloads
              </button>
            </div>
          </div>

          <label className="flex cursor-pointer items-start gap-2.5 rounded-lg border border-[#27272A] bg-[#09090B] p-2.5">
            <input
              type="checkbox"
              disabled={recording}
              checked={separateTracks}
              onChange={(e) => setSeparateTracks(e.target.checked)}
              className="mt-0.5 h-3.5 w-3.5 rounded accent-[#F43F5E]"
            />
            <span className="space-y-0.5">
              <span className="block font-medium text-[#F4F4F5]">Simpan track terpisah</span>
              <span className="block text-xs text-[#A1A1AA]">
                Selain file gabungan, simpan juga _window.m4a dan _mic.m4a
              </span>
            </span>
          </label>

          <div className="space-y-1.5 rounded-lg border border-[#27272A] bg-[#09090B] p-2.5">
            <div className="flex items-center justify-between">
              <span className="font-medium text-[#F4F4F5]">Default FPS Video</span>
              <div className="flex gap-1.5">
                {[15, 30].map((val) => (
                  <button
                    key={val}
                    type="button"
                    onClick={() => setVideoFps(val)}
                    className={`rounded-md border px-2 py-0.5 text-xs font-medium tabular-nums ${
                      videoFps === val
                        ? "border-[#F43F5E]/60 bg-[#F43F5E]/15 text-[#F4F4F5]"
                        : "border-[#27272A] bg-[#121216] text-[#A1A1AA]"
                    }`}
                  >
                    {val}
                  </button>
                ))}
              </div>
            </div>

            <label className="flex cursor-pointer items-center gap-2 pt-1 text-xs text-[#F4F4F5]">
              <input
                type="checkbox"
                checked={showCursor}
                onChange={(e) => setShowCursor(e.target.checked)}
                className="h-3.5 w-3.5 rounded accent-[#F43F5E]"
              />
              Tampilkan kursor secara default
            </label>
          </div>
        </div>

        <div className="flex justify-end gap-2 border-t border-[#27272A] pt-3">
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-[#27272A] bg-[#09090B] px-3 py-1.5 text-xs font-medium text-[#A1A1AA] hover:text-[#F4F4F5]"
          >
            Batal
          </button>
          <button
            type="button"
            disabled={saving}
            onClick={handleSave}
            className="rounded-lg bg-[#F43F5E] px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-[#E11D48] disabled:opacity-50"
          >
            Simpan
          </button>
        </div>
      </div>
    </div>
  );
}
