import { CheckCircle2, Folder, FolderOpen } from "lucide-react";
import { RecordingResult } from "../types";

interface RecordDockProps {
  saveDir: string;
  recording: boolean;
  lastResult: RecordingResult | null;
  onPickFolder: () => void;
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
  recording,
  lastResult,
  onPickFolder,
  onOpenFile,
}: RecordDockProps) {
  const primaryFile = lastResult?.files[0] ?? null;

  return (
    <section
      aria-label="Last recording and output folder"
      className="rounded-[24px] bg-[#2F2A50] p-4 shadow-[0_12px_28px_-12px_rgba(18,14,38,0.65)]"
    >
      {/* Top row: Last Recording receipt vibe */}
      <div className="flex items-center justify-between gap-3">
        <div className="flex min-w-0 flex-1 items-center gap-2.5">
          <span
            className={`inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-2xl ${
              primaryFile
                ? "bg-[#F4C98E] text-[#2B2549]"
                : "bg-[#3C3663] text-[#CFC8EC]"
            }`}
          >
            <CheckCircle2 className="h-4 w-4" strokeWidth={2.2} />
          </span>
          <div className="min-w-0">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-[#B7B0D6]">
              Last Recording
            </p>
            <p className="truncate text-xs font-semibold text-[#F7F5FF]">
              {primaryFile ? fileBasename(primaryFile) : "No recording yet"}
            </p>
            {primaryFile && lastResult && (
              <p className="font-mono text-[11px] tabular-nums text-[#F4C98E]">
                {formatDuration(lastResult.duration_ms)}
                {lastResult.files.length > 1
                  ? ` · +${lastResult.files.length - 1} separate tracks`
                  : ""}
              </p>
            )}
          </div>
        </div>

        {primaryFile && (
          <button
            type="button"
            onClick={() => onOpenFile(primaryFile)}
            className="inline-flex shrink-0 items-center gap-1.5 rounded-xl bg-[#F4C98E] px-3 py-2 text-xs font-semibold text-[#2B2549] shadow-sm transition-colors hover:bg-[#F8D7A7] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
          >
            <FolderOpen className="h-3.5 w-3.5" strokeWidth={2.2} />
            Show
          </button>
        )}
      </div>

      {/* Dashed receipt perforation */}
      <div className="my-3 border-t border-dashed border-white/15" />

      {/* Bottom row: Output folder selector */}
      <div className="flex items-center justify-between gap-2">
        <button
          type="button"
          disabled={recording}
          onClick={onPickFolder}
          title={`Output folder: ${saveDir}`}
          className="inline-flex min-w-0 flex-1 items-center gap-2 rounded-xl bg-[#262144] px-3 py-2 text-left text-xs text-[#D8D3EE] transition-colors hover:bg-[#36305A] hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F4C98E] disabled:opacity-50"
        >
          <Folder className="h-3.5 w-3.5 shrink-0 text-[#F4C98E]" strokeWidth={2} />
          <span className="truncate font-medium">{shortenPath(saveDir)}</span>
        </button>

        <button
          type="button"
          disabled={recording}
          onClick={onPickFolder}
          className="shrink-0 rounded-xl bg-[#3D3766] px-3 py-2 text-[11px] font-semibold text-[#F7F5FF] transition-colors hover:bg-[#494278] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F4C98E] disabled:opacity-50"
        >
          Change
        </button>
      </div>
    </section>
  );
}
