import { Folder } from "lucide-react";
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
  return `${parts[parts.length - 2]}\\${parts[parts.length - 1]}`;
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
    <footer className="mt-auto border-t border-[#26262B] bg-[#121214]">
      {primaryFile && !recording && (
        <div className="flex items-center justify-between gap-2 border-b border-[#26262B] bg-[#17171B] px-5 py-2.5 text-[11px]">
          <div className="min-w-0 flex-1">
            <span className="block truncate text-[#E8E8EC]">{fileBasename(primaryFile)}</span>
            <span className="text-[10px] uppercase tracking-[0.06em] text-[#7A7A84]">
              Saved · {formatDuration(lastResult?.duration_ms ?? 0)}
              {lastResult && lastResult.files.length > 1
                ? ` · +${lastResult.files.length - 1} tracks`
                : ""}
            </span>
          </div>
          <button
            type="button"
            onClick={() => onOpenFile(primaryFile)}
            className="shrink-0 border border-[#323238] px-2.5 py-1 text-[10.5px] uppercase tracking-[0.08em] text-[#E8E8EC] hover:bg-[#232329]"
          >
            Show
          </button>
        </div>
      )}

      <div className="flex items-center justify-between gap-3 px-5 py-4">
        {!recording ? (
          <>
            <button
              type="button"
              onClick={onPickFolder}
              title={saveDir}
              className="inline-flex min-w-0 items-center gap-2 text-[11.5px] text-[#8E8E96] transition-colors hover:text-[#E8E8EC] focus-visible:outline-1 focus-visible:outline-[#E8E8EC]"
            >
              <Folder className="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} />
              <span className="truncate">{shortenPath(saveDir)}</span>
            </button>

            <button
              type="button"
              disabled={!hasTarget || busy}
              onClick={onStart}
              className="inline-flex h-9 shrink-0 items-center gap-2.5 bg-[#E8E8EC] px-4 text-[11.5px] font-semibold uppercase tracking-[0.08em] text-[#121214] transition-colors hover:bg-white focus-visible:outline-1 focus-visible:outline-offset-2 focus-visible:outline-[#E8E8EC] disabled:cursor-not-allowed disabled:opacity-35"
            >
              <span className="inline-flex h-2.5 w-2.5 items-center justify-center border-[1.5px] border-[#121214]">
                <span className="h-1 w-1 bg-[#121214]" />
              </span>
              Record
            </button>
          </>
        ) : (
          <>
            <div className="inline-flex items-center gap-2.5 text-[12px] font-medium tabular-nums text-[#E8E8EC]">
              <span
                className={`h-2 w-2 bg-[#E8E8EC] ${paused ? "opacity-40" : "rec-pulse"}`}
              />
              {formatDuration(elapsedMs)}
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={busy}
                onClick={onPauseResume}
                className="h-9 border border-[#34343C] px-3.5 text-[11px] uppercase tracking-[0.08em] text-[#E8E8EC] transition-colors hover:bg-[#1E1E24] focus-visible:outline-1 focus-visible:outline-[#E8E8EC]"
              >
                {paused ? "Resume" : "Pause"}
              </button>

              <button
                type="button"
                disabled={busy}
                onClick={onStop}
                className="h-9 bg-[#E8E8EC] px-4 text-[11px] font-semibold uppercase tracking-[0.08em] text-[#121214] transition-colors hover:bg-white focus-visible:outline-1 focus-visible:outline-offset-2 focus-visible:outline-[#E8E8EC]"
              >
                Stop
              </button>
            </div>
          </>
        )}
      </div>
    </footer>
  );
}
