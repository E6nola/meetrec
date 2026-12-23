import { CheckCircle2, FolderOpen, Home, Settings as SettingsIcon, Square } from "lucide-react";
import { RecordingResult } from "../types";

interface RecordDockProps {
  saveDir: string;
  hasTarget: boolean;
  recording: boolean;
  paused: boolean;
  busy: boolean;
  lastResult: RecordingResult | null;
  onOpenSettings: () => void;
  onStartOrStop: () => void;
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
  busy,
  lastResult,
  onOpenSettings,
  onStartOrStop,
  onOpenFile,
}: RecordDockProps) {
  const primaryFile = lastResult?.files[0] ?? null;

  return (
    <div className="space-y-2.5">
      {/* Compact fixed-height status strip (never shifts layout!) */}
      <div className="mx-4 flex h-12 items-center justify-between gap-2 rounded-xl border border-[#DCE6D3] bg-[#FFFFFF] px-3 text-xs shadow-[0_2px_10px_-6px_rgba(38,60,28,0.16)]">
        {primaryFile && !recording ? (
          <>
            <div className="flex min-w-0 flex-1 items-center gap-2">
              <CheckCircle2 className="h-4 w-4 shrink-0 text-[#5D8C3B]" strokeWidth={2.2} />
              <div className="min-w-0">
                <p className="truncate font-semibold text-[#1D241B]">
                  {fileBasename(primaryFile)}
                </p>
                <p className="font-mono text-[10px] tabular-nums text-[#5D6B57]">
                  Saved · {formatDuration(lastResult?.duration_ms ?? 0)}
                  {lastResult && lastResult.files.length > 1
                    ? ` (+${lastResult.files.length - 1} tracks)`
                    : ""}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => onOpenFile(primaryFile)}
              className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-[#E6EFE0] px-2.5 py-1.5 text-[11px] font-semibold text-[#2B4B20] transition-colors hover:bg-[#D8E7CE]"
            >
              <FolderOpen className="h-3.5 w-3.5" strokeWidth={2} />
              Show
            </button>
          </>
        ) : (
          <p className="truncate text-[11px] font-medium text-[#5D6B57]">
            {recording
              ? paused
                ? "Recording paused — tap Resume to continue"
                : "Recording in progress — saving locally"
              : `Saves to: ${shortenPath(saveDir)}`}
          </p>
        )}
      </div>

      {/* Floating white bottom dock (exact reference Screen 1 vibe) */}
      <nav
        aria-label="Quick navigation"
        className="flex items-center justify-between gap-2 rounded-t-[26px] border-t border-[#E2EAD9] bg-white px-5 pb-3 pt-2.5 shadow-[0_-6px_24px_-12px_rgba(32,52,24,0.18)]"
      >
        <button
          type="button"
          aria-current="page"
          className="flex flex-col items-center gap-0.5 px-2 text-[#6F9E4A]"
        >
          <Home className="h-5 w-5" strokeWidth={2.2} />
          <span className="text-[10px] font-semibold">Home</span>
        </button>

        <button
          type="button"
          onClick={onOpenSettings}
          className="flex flex-col items-center gap-0.5 px-2 text-[#33402E] transition-colors hover:text-[#6F9E4A]"
        >
          <SettingsIcon className="h-5 w-5" strokeWidth={2} />
          <span className="text-[10px] font-semibold">Settings</span>
        </button>

        <button
          type="button"
          disabled={(!hasTarget && !recording) || busy}
          onClick={onStartOrStop}
          aria-label={recording ? "Stop and save recording" : "Start recording"}
          title={recording ? "Stop & Save" : "Start Recording"}
          className={`inline-flex h-11 w-24 items-center justify-center rounded-full shadow-[0_6px_16px_-6px_rgba(59,95,42,0.55)] transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3B5F2A] disabled:cursor-not-allowed disabled:opacity-45 ${
            recording
              ? "bg-[#3B5F2A] text-white hover:bg-[#2E4B20]"
              : "bg-[#6F9E4A] text-white hover:bg-[#5E8A3D]"
          }`}
        >
          {recording ? (
            <Square className="h-4 w-4 fill-current" strokeWidth={2} />
          ) : (
            <span className="inline-flex h-5 w-5 items-center justify-center rounded-full border-[2.2px] border-white">
              <span className="h-2 w-2 rounded-full bg-white" />
            </span>
          )}
        </button>
      </nav>
    </div>
  );
}
