import { Mic, MousePointerClick, Pause, Play, Square, Video } from "lucide-react";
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
  selectedTitle: string | null;
  onModeChange: (mode: RecordMode) => void;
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
  selectedTitle,
  onModeChange,
  onFpsChange,
  onCursorChange,
  onStart,
  onPauseResume,
  onStop,
}: HeroRecorderCardProps) {
  const statusText = recording
    ? paused
      ? "Paused"
      : "Recording Live"
    : hasTarget
      ? "Ready to Record"
      : "Pick a Window Below";

  return (
    <section
      aria-label="Recording controls"
      className="relative overflow-hidden rounded-[26px] bg-gradient-to-br from-[#F7D19A] to-[#EEBE80] p-5 text-[#2B2549] shadow-[0_14px_32px_-12px_rgba(20,15,42,0.55)]"
    >
      <div className="flex items-start justify-between gap-4">
        {/* Left: Status + Big Timer + CTA */}
        <div className="min-w-0 flex-1 space-y-3">
          <div>
            <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#5A4E6E]">
              <span
                className={`h-2 w-2 rounded-full ${
                  recording
                    ? paused
                      ? "bg-[#C77722]"
                      : "rec-dot-pulse bg-[#D93850]"
                    : hasTarget
                      ? "bg-[#3B3561]"
                      : "bg-[#8A7A68]"
                }`}
              />
              {statusText}
            </div>
            <div className="mt-1 font-mono text-4xl font-bold tracking-tight tabular-nums text-[#2B2549]">
              {formatDuration(elapsedMs)}
            </div>
            {selectedTitle && (
              <p className="mt-1 truncate text-xs font-medium text-[#5A4E6E]">
                {selectedTitle}
              </p>
            )}
          </div>

          {!recording ? (
            <button
              type="button"
              disabled={!hasTarget || busy}
              onClick={onStart}
              className="inline-flex items-center gap-2 rounded-2xl bg-[#3B3561] px-5 py-2.5 text-xs font-semibold text-[#F7F5FF] shadow-[0_8px_18px_-6px_rgba(43,37,73,0.65)] transition-all duration-150 hover:bg-[#2E284D] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2B2549] disabled:cursor-not-allowed disabled:opacity-45"
            >
              <span className="inline-flex h-3.5 w-3.5 items-center justify-center rounded-full border-[2px] border-white">
                <span className="h-1.5 w-1.5 rounded-full bg-[#F4C98E]" />
              </span>
              Start Recording
            </button>
          ) : (
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={busy}
                onClick={onPauseResume}
                className="inline-flex items-center gap-1.5 rounded-2xl bg-white/80 px-3.5 py-2.5 text-xs font-semibold text-[#2B2549] shadow-sm transition-colors hover:bg-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2B2549]"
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
                className="inline-flex items-center gap-1.5 rounded-2xl bg-[#3B3561] px-4 py-2.5 text-xs font-semibold text-[#F7F5FF] shadow-[0_8px_18px_-6px_rgba(43,37,73,0.65)] transition-colors hover:bg-[#2E284D] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2B2549]"
              >
                <Square className="h-3 w-3 fill-current" strokeWidth={2} />
                Stop &amp; Save
              </button>
            </div>
          )}
        </div>

        {/* Right: Floating white vertical pill mode switcher */}
        <div
          role="tablist"
          aria-label="Recording mode"
          className="flex shrink-0 flex-col items-center gap-1.5 rounded-[22px] bg-white p-1.5 shadow-[0_10px_24px_-8px_rgba(43,37,73,0.35)]"
        >
          <button
            type="button"
            role="tab"
            aria-selected={mode === "audio"}
            disabled={recording}
            onClick={() => onModeChange("audio")}
            title="Audio Only (.m4a)"
            className={`flex w-16 flex-col items-center justify-center gap-1 rounded-2xl px-2 py-2.5 text-[11px] font-semibold transition-all duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3B3561] disabled:opacity-55 ${
              mode === "audio"
                ? "bg-[#3B3561] text-white shadow-sm"
                : "text-[#6B6280] hover:bg-[#F3EEF8] hover:text-[#2B2549]"
            }`}
          >
            <Mic className="h-4 w-4" strokeWidth={2.2} />
            Audio
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={mode === "video"}
            disabled={recording}
            onClick={() => onModeChange("video")}
            title="Audio + Video (.mp4)"
            className={`flex w-16 flex-col items-center justify-center gap-1 rounded-2xl px-2 py-2.5 text-[11px] font-semibold transition-all duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3B3561] disabled:opacity-55 ${
              mode === "video"
                ? "bg-[#3B3561] text-white shadow-sm"
                : "text-[#6B6280] hover:bg-[#F3EEF8] hover:text-[#2B2549]"
            }`}
          >
            <Video className="h-4 w-4" strokeWidth={2.2} />
            Video
          </button>
        </div>
      </div>

      {/* Video options cleanly tucked in hero card when Video mode is active */}
      {mode === "video" && (
        <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-dashed border-[#2B2549]/20 pt-3 text-xs">
          <div className="flex items-center gap-2">
            <span className="font-semibold text-[#5A4E6E]">FPS</span>
            <div className="inline-flex rounded-xl bg-white/60 p-0.5">
              {[15, 30].map((val) => (
                <button
                  key={val}
                  type="button"
                  disabled={recording}
                  onClick={() => onFpsChange(val)}
                  className={`rounded-lg px-2.5 py-1 text-xs font-semibold tabular-nums transition-colors disabled:opacity-55 ${
                    fps === val
                      ? "bg-[#3B3561] text-white"
                      : "text-[#4D4463] hover:text-[#2B2549]"
                  }`}
                >
                  {val}
                </button>
              ))}
            </div>
          </div>

          <button
            type="button"
            disabled={recording}
            onClick={() => onCursorChange(!showCursor)}
            aria-pressed={showCursor}
            className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-semibold transition-colors disabled:opacity-55 ${
              showCursor
                ? "bg-[#3B3561] text-white"
                : "bg-white/60 text-[#4D4463] hover:bg-white/80"
            }`}
          >
            <MousePointerClick className="h-3.5 w-3.5" strokeWidth={2} />
            Cursor {showCursor ? "On" : "Off"}
          </button>
        </div>
      )}
    </section>
  );
}
