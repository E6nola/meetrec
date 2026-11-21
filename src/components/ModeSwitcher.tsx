import { Mic, Video } from "lucide-react";
import { RecordMode } from "../types";

interface ModeSwitcherProps {
  mode: RecordMode;
  fps: number;
  showCursor: boolean;
  disabled: boolean;
  onModeChange: (mode: RecordMode) => void;
  onFpsChange: (fps: number) => void;
  onCursorChange: (show: boolean) => void;
}

export function ModeSwitcher({
  mode,
  fps,
  showCursor,
  disabled,
  onModeChange,
  onFpsChange,
  onCursorChange,
}: ModeSwitcherProps) {
  return (
    <section className="space-y-2">
      <div
        role="tablist"
        aria-label="Mode Perekaman"
        className="grid grid-cols-2 gap-1 rounded-xl border border-[#27272A] bg-[#121216] p-1"
      >
        <button
          type="button"
          role="tab"
          aria-selected={mode === "audio"}
          disabled={disabled}
          onClick={() => onModeChange("audio")}
          className={`flex items-center justify-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F43F5E] disabled:opacity-60 ${
            mode === "audio"
              ? "bg-[#27272A] text-[#F4F4F5]"
              : "text-[#A1A1AA] hover:text-[#F4F4F5]"
          }`}
        >
          <Mic className="h-3.5 w-3.5" strokeWidth={2} />
          Audio Only
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={mode === "video"}
          disabled={disabled}
          onClick={() => onModeChange("video")}
          className={`flex items-center justify-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F43F5E] disabled:opacity-60 ${
            mode === "video"
              ? "bg-[#27272A] text-[#F4F4F5]"
              : "text-[#A1A1AA] hover:text-[#F4F4F5]"
          }`}
        >
          <Video className="h-3.5 w-3.5" strokeWidth={2} />
          Audio + Video
        </button>
      </div>

      {mode === "video" && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#27272A] bg-[#121216] px-3 py-2 text-xs">
          <div className="flex items-center gap-1.5">
            <span className="text-[#A1A1AA]">FPS:</span>
            {[15, 30].map((val) => (
              <button
                key={val}
                type="button"
                disabled={disabled}
                onClick={() => onFpsChange(val)}
                className={`rounded-md border px-2 py-0.5 text-xs font-medium tabular-nums transition-colors disabled:opacity-60 ${
                  fps === val
                    ? "border-[#F43F5E]/60 bg-[#F43F5E]/15 text-[#F4F4F5]"
                    : "border-[#27272A] bg-[#09090B] text-[#A1A1AA] hover:text-[#F4F4F5]"
                }`}
              >
                {val}
              </button>
            ))}
          </div>

          <label className="flex cursor-pointer items-center gap-2 text-xs text-[#F4F4F5]">
            <input
              type="checkbox"
              disabled={disabled}
              checked={showCursor}
              onChange={(e) => onCursorChange(e.target.checked)}
              className="h-3.5 w-3.5 rounded border-[#27272A] bg-[#09090B] accent-[#F43F5E]"
            />
            Tampilkan kursor
          </label>
        </div>
      )}
    </section>
  );
}
