import { CheckCircle2, Folder, FolderOpen, Pause, Play, Square } from "lucide-react";
import { RecordingResult } from "../types";

interface RecordDockProps {
  saveDir: string;
  hasTarget: boolean;
  recording: boolean;
  paused: boolean;
  elapsedMs: number;
  busy: boolean;
  lastResult: RecordingResult | null;
  onPickFolder: () => void;
  onStart: () => void;
  onPauseResume: () => void;
  onStop: () => void;
  onOpenFile: (path: string) => void;
}

function formatDuration(ms: number): string {
  const totalSec = Math.floor(ms / 1000);
  const hrs = Math.floor(totalSec / 3600);
  const mins = Math.floor((totalSec % 3600) / 60);
  const secs = totalSec % 60;
  const pad = (n: number) => String(n).padStart(2, "0");
  return hrs > 0 ? `${pad(hrs)}:${pad(mins)}:${pad(secs)}` : `${pad(mins)}:${pad(secs)}`;
}

function shortenPath(path: string): string {
  if (!path) return "Downloads";
  const parts = path.split(/[\\/]/).filter(Boolean);
  if (parts.length <= 2) return path;
  return `…\\${parts[parts.length - 2]}\\${parts[parts.length - 1]}`;
}

function fileBasename(path: string): string {
  const parts = path.split(/[\\/]/);
  return parts[parts.length - 1] || path;
}

export function RecordDock({
  saveDir,
  hasTarget,
  recording,
  paused,
  elapsedMs,
  busy,
  lastResult,
  onPickFolder,
  onStart,
  onPauseResume,
  onStop,
  onOpenFile,
}: RecordDockProps) {
  const primaryFile = lastResult?.files[0] ?? null;

  return (
    <section className="space-y-2.5">
      {primaryFile && !recording && (
        <div className="flex items-center justify-between gap-2.5 rounded-xl border border-[#2DD4BF]/25 bg-[#2DD4BF]/[0.07] px-3 py-2.5 text-xs">
          <div className="flex min-w-0 flex-1 items-start gap-2">
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#2DD4BF]" strokeWidth={2} />
            <div className="min-w-0">
              <p className="truncate font-medium text-[#F4F4F5]">
                {fileBasename(primaryFile)}
              </p>
              <p className="text-[11px] text-[#9A9AAA]">
                Saved · {formatDuration(lastResult?.duration_ms ?? 0)}
                {lastResult && lastResult.files.length > 1
                  ? ` (+${lastResult.files.length - 1} separate tracks)`
                  : ""}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => onOpenFile(primaryFile)}
            className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-white/[0.1] bg-[#0B0B0F] px-2.5 py-1.5 text-[11px] font-medium text-[#F4F4F5] transition-colors hover:border-white/[0.2] hover:bg-[#16161D] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F43F5E]"
          >
            <FolderOpen className="h-3.5 w-3.5" strokeWidth={2} />
            Show
          </button>
        </div>
      )}

      <div className="flex items-center justify-between gap-3 rounded-2xl border border-white/[0.08] bg-[#111116] p-3 shadow-[0_8px_24px_rgba(0,0,0,0.45)]">
        <button
          type="button"
          disabled={recording}
          onClick={onPickFolder}
          title={`Output folder: ${saveDir}`}
          className="inline-flex min-w-0 items-center gap-2 rounded-lg px-1.5 py-1 text-xs text-[#9A9AAA] transition-colors hover:bg-white/[0.04] hover:text-[#F4F4F5] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F43F5E] disabled:opacity-50"
        >
          <Folder className="h-4 w-4 shrink-0 text-[#7E7E90]" strokeWidth={1.8} />
          <span className="truncate font-medium">{shortenPath(saveDir)}</span>
        </button>

        {!recording ? (
          <button
            type="button"
            disabled={!hasTarget || busy}
            onClick={onStart}
            className="inline-flex shrink-0 items-center gap-2.5 rounded-full bg-[#F43F5E] px-5 py-2.5 text-xs font-semibold text-white shadow-[0_6px_20px_-6px_rgba(244,63,94,0.65)] transition-all duration-150 hover:bg-[#E11D48] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white disabled:cursor-not-allowed disabled:opacity-40 disabled:shadow-none"
          >
            <span className="inline-flex h-3.5 w-3.5 items-center justify-center rounded-full border-[1.75px] border-white/95">
              <span className="h-1.5 w-1.5 rounded-full bg-white" />
            </span>
            Start Recording
          </button>
        ) : (
          <div className="flex shrink-0 items-center gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-lg bg-[#0B0B0F] px-2.5 py-1.5 font-mono text-xs font-semibold tabular-nums text-[#F4F4F5]">
              <span
                className={`h-2 w-2 rounded-full ${
                  paused ? "bg-amber-400" : "rec-dot-pulse bg-[#F43F5E]"
                }`}
              />
              {formatDuration(elapsedMs)}
            </span>

            <button
              type="button"
              disabled={busy}
              onClick={onPauseResume}
              aria-label={paused ? "Resume recording" : "Pause recording"}
              className="inline-flex items-center gap-1.5 rounded-full border border-white/[0.1] bg-[#0B0B0F] px-3 py-2 text-xs font-medium text-[#F4F4F5] transition-colors hover:border-white/[0.2] hover:bg-[#191922] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F43F5E]"
            >
              {paused ? (
                <>
                  <Play className="h-3.5 w-3.5" strokeWidth={2} />
                  Resume
                </>
              ) : (
                <>
                  <Pause className="h-3.5 w-3.5" strokeWidth={2} />
                  Pause
                </>
              )}
            </button>

            <button
              type="button"
              disabled={busy}
              onClick={onStop}
              className="inline-flex items-center gap-1.5 rounded-full bg-[#F43F5E] px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#E11D48] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
            >
              <Square className="h-3 w-3 fill-current" strokeWidth={2} />
              Stop
            </button>
          </div>
        )}
      </div>
    </section>
  );
}
