import { MousePointerClick, Pause, Play, Square } from "lucide-react";
import { RecordMode } from "../types";

interface HeroRecorderCardProps {
  mode: RecordMode;
  fps: number;
  showCursor: boolean;
  hasTarget: boolean;
  recording: boolean;
  paused: boolean;
  elapsedMs: number;
  busy: boolean;
  onFpsChange: (fps: number) => void;
  onCursorChange: (show: boolean) => void;
  onStart: () => void;
  onPauseResume: () => void;
  onStop: () => void;
}

function formatDuration(ms: number): string {
  const totalSec = Math.floor(ms / 1000);
  const hrs = Math.floor(totalSec / 3600);
  const mins = Math.floor((totalSec % 3600) / 60);
  const secs = totalSec % 60;
  const pad = (n: number) => String(n).padStart(2, "0");
  return hrs > 0 ? `${pad(hrs)}:${pad(mins)}:${pad(secs)}` : `${pad(mins)}:${pad(secs)}`;
}

export function HeroRecorderCard({
  mode,
  fps,
  showCursor,
  hasTarget,
  recording,
  paused,
  elapsedMs,
  busy,
  onFpsChange,
  onCursorChange,
  onStart,
  onPauseResume,
  onStop,
}: HeroRecorderCardProps) {
  const headline = recording
    ? paused
      ? "Recording Paused"
      : "Recording Live"
    : mode === "video"
      ? "Audio + Video Ready"
      : "Audio Only Ready";

  const subline = recording
    ? "Audio and video are captured locally on your PC."
    : hasTarget
      ? "Hit start whenever your meeting begins."
      : "Select a window above to unlock recording.";

  return (
    <section
      aria-label="Recording banner"
      className="rounded-2xl bg-gradient-to-br from-[#2B4B20] via-[#3A602B] to-[#56813B] p-4 text-white shadow-[0_12px_26px_-12px_rgba(34,58,24,0.48)]"
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="text-base font-bold tracking-tight text-white">{headline}</h2>
          <p className="mt-0.5 text-[11px] leading-snug text-[#DCE8D3]">{subline}</p>
        </div>

        <div className="shrink-0 rounded-xl bg-white/15 px-2.5 py-1.5 font-mono text-lg font-bold leading-none tabular-nums text-white backdrop-blur-xs">
          {formatDuration(elapsedMs)}
        </div>
      </div>

      {/* Compact Video options tucked neatly inside the Forest banner when Video mode is selected */}
      {mode === "video" && (
        <div className="mt-3 flex items-center justify-between gap-2 rounded-xl bg-black/15 px-2.5 py-1.5 text-[11px]">
          <div className="flex items-center gap-1.5">
            <span className="font-medium text-[#DCE8D3]">FPS</span>
            {[15, 30].map((val) => (
              <button
                key={val}
                type="button"
                disabled={recording}
                onClick={() => onFpsChange(val)}
                className={`rounded-md px-2 py-0.5 font-semibold tabular-nums transition-colors disabled:opacity-50 ${
                  fps === val
                    ? "bg-white text-[#2B4B20]"
                    : "text-[#DCE8D3] hover:bg-white/15"
                }`}
              >
                {val}
              </button>
            ))}
          </div>

          <button
            type="button"
            disabled={recording}
            onClick={() => onCursorChange(!showCursor)}
            aria-pressed={showCursor}
            className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 font-semibold transition-colors disabled:opacity-50 ${
              showCursor
                ? "bg-white text-[#2B4B20]"
                : "text-[#DCE8D3] hover:bg-white/15"
            }`}
          >
            <MousePointerClick className="h-3 w-3" strokeWidth={2} />
            Cursor {showCursor ? "On" : "Off"}
          </button>
        </div>
      )}

      {/* Primary full-width crisp button (exact reference banner CTA vibe!) */}
      <div className="mt-3">
        {!recording ? (
          <button
            type="button"
            disabled={!hasTarget || busy}
            onClick={onStart}
            className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#F4F8F0] px-4 py-2.5 text-xs font-bold text-[#2B4B20] shadow-sm transition-all hover:bg-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white disabled:cursor-not-allowed disabled:opacity-55"
          >
            <span className="inline-flex h-3.5 w-3.5 items-center justify-center rounded-full border-[1.75px] border-[#2B4B20]">
              <span className="h-1.5 w-1.5 rounded-full bg-[#6F9E4A]" />
            </span>
            Start Recording
          </button>
        ) : (
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              disabled={busy}
              onClick={onPauseResume}
              className="flex items-center justify-center gap-1.5 rounded-xl bg-white/20 px-3 py-2.5 text-xs font-semibold text-white transition-colors hover:bg-white/30 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
            >
              {paused ? (
                <>
                  <Play className="h-3.5 w-3.5 fill-current" strokeWidth={2} />
                  Resume
                </>
              ) : (
                <>
                  <Pause className="h-3.5 w-3.5 fill-current" strokeWidth={2} />
                  Pause
                </>
              )}
            </button>

            <button
              type="button"
              disabled={busy}
              onClick={onStop}
              className="flex items-center justify-center gap-1.5 rounded-xl bg-[#F4F8F0] px-3 py-2.5 text-xs font-bold text-[#2B4B20] shadow-sm transition-colors hover:bg-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
            >
              <Square className="h-3 w-3 fill-current" strokeWidth={2} />
              Stop &amp; Save
            </button>
          </div>
        )}
      </div>
    </section>
  );
}
