import { Mic, MousePointerClick, Video } from "lucide-react";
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
        aria-label="Recording mode"
        className="grid grid-cols-2 gap-1 rounded-xl border border-white/[0.07] bg-[#111116] p-1"
      >
        <button
          type="button"
          role="tab"
          aria-selected={mode === "audio"}
          disabled={disabled}
          onClick={() => onModeChange("audio")}
          className={`flex items-center justify-center gap-2 rounded-lg px-3 py-2 text-xs font-semibold transition-all duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F43F5E] disabled:opacity-55 ${
            mode === "audio"
              ? "bg-[#202029] text-[#F4F4F5] shadow-[0_1px_2px_rgba(0,0,0,0.45),inset_0_1px_0_rgba(255,255,255,0.06)]"
              : "text-[#9090A0] hover:text-[#E4E4E7]"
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
          className={`flex items-center justify-center gap-2 rounded-lg px-3 py-2 text-xs font-semibold transition-all duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F43F5E] disabled:opacity-55 ${
            mode === "video"
              ? "bg-[#202029] text-[#F4F4F5] shadow-[0_1px_2px_rgba(0,0,0,0.45),inset_0_1px_0_rgba(255,255,255,0.06)]"
              : "text-[#9090A0] hover:text-[#E4E4E7]"
          }`}
        >
          <Video className="h-3.5 w-3.5" strokeWidth={2} />
          Audio + Video
        </button>
      </div>

      {mode === "video" && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-white/[0.07] bg-[#111116] px-3 py-2 text-xs">
          <div className="flex items-center gap-2">
            <span className="text-[#9090A0]">Frame rate</span>
            <div className="inline-flex rounded-lg border border-white/[0.07] bg-[#0B0B0F] p-0.5">
              {[15, 30].map((val) => (
                <button
                  key={val}
                  type="button"
                  disabled={disabled}
                  onClick={() => onFpsChange(val)}
                  className={`rounded-md px-2.5 py-1 text-xs font-medium tabular-nums transition-colors disabled:opacity-55 ${
                    fps === val
                      ? "bg-[#202029] text-[#F4F4F5]"
                      : "text-[#9090A0] hover:text-[#E4E4E7]"
                  }`}
                >
                  {val} fps
                </button>
              ))}
            </div>
          </div>

          <button
            type="button"
            disabled={disabled}
            onClick={() => onCursorChange(!showCursor)}
            aria-pressed={showCursor}
            className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-medium transition-colors disabled:opacity-55 ${
              showCursor
                ? "border-[#F43F5E]/40 bg-[#F43F5E]/12 text-[#F4F4F5]"
                : "border-white/[0.07] bg-[#0B0B0F] text-[#9090A0] hover:text-[#E4E4E7]"
            }`}
          >
            <MousePointerClick className="h-3.5 w-3.5" strokeWidth={2} />
            Cursor {showCursor ? "on" : "off"}
          </button>
        </div>
      )}
    </section>
  );
}
