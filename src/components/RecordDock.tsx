import { Folder, FolderOpen, Pause, Play, Square } from "lucide-react";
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
  return `...\\${parts[parts.length - 2]}\\${parts[parts.length - 1]}`;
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
      <div className="flex items-center justify-between gap-2 rounded-xl border border-[#27272A] bg-[#121216] px-3 py-2.5">
        <button
          type="button"
          disabled={recording}
          onClick={onPickFolder}
          title={saveDir}
          className="inline-flex min-w-0 items-center gap-1.5 rounded-md text-xs text-[#A1A1AA] transition-colors hover:text-[#F4F4F5] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F43F5E] disabled:opacity-60"
        >
          <Folder className="h-3.5 w-3.5 shrink-0 text-[#A1A1AA]" strokeWidth={2} />
          <span className="truncate">{shortenPath(saveDir)}</span>
        </button>

        {!recording ? (
          <button
            type="button"
            disabled={!hasTarget || busy}
            onClick={onStart}
            className="inline-flex shrink-0 items-center gap-2 rounded-full bg-[#F43F5E] px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#E11D48] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white disabled:cursor-not-allowed disabled:opacity-45"
          >
            <span className="h-2 w-2 rounded-full bg-white" />
            Mulai Rekam
          </button>
        ) : (
          <div className="flex shrink-0 items-center gap-2">
            <span className="inline-flex items-center gap-1.5 font-mono text-xs font-semibold tabular-nums text-[#F4F4F5]">
              <span
                className={`h-2 w-2 rounded-full ${
                  paused ? "bg-amber-400" : "animate-pulse bg-[#F43F5E]"
                }`}
              />
              {formatDuration(elapsedMs)}
            </span>

            <button
              type="button"
              disabled={busy}
              onClick={onPauseResume}
              className="inline-flex items-center gap-1 rounded-full border border-[#27272A] bg-[#09090B] px-3 py-1.5 text-xs font-medium text-[#F4F4F5] transition-colors hover:border-[#3F3F46] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F43F5E]"
            >
              {paused ? (
                <>
                  <Play className="h-3 w-3" strokeWidth={2} />
                  Lanjut
                </>
              ) : (
                <>
                  <Pause className="h-3 w-3" strokeWidth={2} />
                  Pause
                </>
              )}
            </button>

            <button
              type="button"
              disabled={busy}
              onClick={onStop}
              className="inline-flex items-center gap-1 rounded-full bg-[#F43F5E] px-3 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-[#E11D48] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
            >
              <Square className="h-3 w-3 fill-current" strokeWidth={2} />
              Stop &amp; Simpan
            </button>
          </div>
        )}
      </div>

      {primaryFile && !recording && (
        <div className="flex items-center justify-between gap-2 rounded-xl border border-[#34D399]/30 bg-[#34D399]/10 px-3 py-2 text-xs">
          <div className="min-w-0 flex-1">
            <p className="truncate font-medium text-[#F4F4F5]">
              Tersimpan: {fileBasename(primaryFile)}
            </p>
            {lastResult && lastResult.files.length > 1 && (
              <p className="text-xs text-[#A1A1AA]">
                +{lastResult.files.length - 1} track terpisah juga disimpan
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={() => onOpenFile(primaryFile)}
            className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-[#27272A] bg-[#09090B] px-2.5 py-1 text-xs font-medium text-[#F4F4F5] transition-colors hover:border-[#3F3F46] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F43F5E]"
          >
            <FolderOpen className="h-3.5 w-3.5" strokeWidth={2} />
            Buka Folder
          </button>
        </div>
      )}
    </section>
  );
}
