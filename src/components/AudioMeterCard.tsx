import { Mic, MicOff, Volume2, VolumeX } from "lucide-react";
import { MicDeviceInfo } from "../types";

interface AudioMeterCardProps {
  title: string;
  kind: "window" | "mic";
  peakDb: number;
  rmsDb: number;
  gain: number;
  muted: boolean;
  hasTarget: boolean;
  silentWarning?: boolean;
  mics?: MicDeviceInfo[];
  selectedMicId?: string | null;
  disabledGain?: boolean;
  onGainChange: (val: number) => void;
  onMuteToggle: () => void;
  onMicDeviceChange?: (id: string | null) => void;
}

function dbToPercent(db: number): number {
  const clamped = Math.max(-60, Math.min(0, db));
  return Math.round(((clamped + 60) / 60) * 100);
}

export function AudioMeterCard({
  title,
  kind,
  peakDb,
  rmsDb,
  gain,
  muted,
  hasTarget,
  silentWarning = false,
  mics,
  selectedMicId,
  disabledGain = false,
  onGainChange,
  onMuteToggle,
  onMicDeviceChange,
}: AudioMeterCardProps) {
  const pct = muted || (kind === "window" && !hasTarget) ? 0 : dbToPercent(peakDb);
  const rmsPct = muted || (kind === "window" && !hasTarget) ? 0 : dbToPercent(rmsDb);
  const barColor =
    pct > 92 ? "bg-amber-400" : kind === "window" ? "bg-[#34D399]" : "bg-[#38BDF8]";

  const Icon =
    kind === "mic" ? (muted ? MicOff : Mic) : muted ? VolumeX : Volume2;

  return (
    <div className="space-y-2 rounded-xl border border-[#27272A] bg-[#121216] p-3">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <button
            type="button"
            onClick={onMuteToggle}
            aria-label={muted ? `Unmute ${title}` : `Mute ${title}`}
            title={muted ? "Nyalakan suara" : "Bisukan suara"}
            className={`inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F43F5E] ${
              muted
                ? "border-[#F43F5E]/50 bg-[#F43F5E]/15 text-[#F43F5E]"
                : "border-[#27272A] bg-[#09090B] text-[#F4F4F5] hover:border-[#3F3F46]"
            }`}
          >
            <Icon className="h-3.5 w-3.5" strokeWidth={2} />
          </button>
          <span className="truncate text-xs font-semibold text-[#F4F4F5]">{title}</span>
        </div>

        <span className="shrink-0 font-mono text-xs tabular-nums text-[#A1A1AA]">
          {kind === "window" && !hasTarget
            ? "Pilih window dulu"
            : muted
              ? "Muted"
              : `${Math.round(peakDb)} dB`}
        </span>
      </div>

      {kind === "mic" && mics && onMicDeviceChange && (
        <select
          aria-label="Pilih Perangkat Microphone"
          disabled={disabledGain}
          value={selectedMicId ?? ""}
          onChange={(e) => onMicDeviceChange(e.target.value || null)}
          className="w-full rounded-lg border border-[#27272A] bg-[#09090B] px-2.5 py-1.5 text-xs text-[#F4F4F5] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F43F5E] disabled:opacity-60"
        >
          <option value="">Default Microphone (Sistem)</option>
          {mics.map((m) => (
            <option key={m.id} value={m.id}>
              {m.name} {m.is_default ? "(Default)" : ""}
            </option>
          ))}
        </select>
      )}

      {/* Meter track */}
      <div className="relative h-2.5 w-full overflow-hidden rounded-full bg-[#09090B] border border-[#27272A]">
        <div
          className={`h-full transition-[width] duration-75 ease-out ${barColor}`}
          style={{ width: `${pct}%` }}
        />
        <div
          className="absolute inset-y-0 left-0 bg-white/15 transition-[width] duration-100 ease-out"
          style={{ width: `${rmsPct}%` }}
        />
      </div>

      {/* Volume slider */}
      <div className="flex items-center justify-between gap-3">
        <span className="text-xs text-[#A1A1AA]">Volume</span>
        <input
          type="range"
          min={0}
          max={1.5}
          step={0.05}
          value={gain}
          aria-label={`Volume ${title}`}
          onChange={(e) => onGainChange(parseFloat(e.target.value))}
          className="h-1.5 flex-1 cursor-pointer rounded-lg bg-[#27272A]"
        />
        <span className="w-10 text-right font-mono text-xs tabular-nums text-[#F4F4F5]">
          {Math.round(gain * 100)}%
        </span>
      </div>

      {silentWarning && (
        <p className="rounded-lg border border-amber-500/30 bg-amber-500/10 px-2.5 py-1.5 text-xs text-amber-200">
          Tidak ada suara dari window ini — cek window yang dipilih
        </p>
      )}
    </div>
  );
}
