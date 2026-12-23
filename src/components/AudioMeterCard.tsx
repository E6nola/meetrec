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
  const inactive = muted || (kind === "window" && !hasTarget);
  const pct = inactive ? 0 : dbToPercent(peakDb);
  const rmsPct = inactive ? 0 : dbToPercent(rmsDb);
  const isHot = pct > 90;

  const sliderPct = Math.round((gain / 1.5) * 100);
  const sliderTrack = `linear-gradient(to right, ${
    muted ? "#B8C2B0" : "#6F9E4A"
  } ${sliderPct}%, #E3ECDA ${sliderPct}%)`;

  const barColor = isHot ? "#D97706" : kind === "window" ? "#6F9E4A" : "#3B5F2A";
  const Icon = kind === "mic" ? (muted ? MicOff : Mic) : muted ? VolumeX : Volume2;

  return (
    <div className="flex flex-col justify-between gap-2.5 rounded-2xl border border-[#DCE6D3] bg-white p-3.5 shadow-[0_6px_18px_-10px_rgba(38,60,28,0.18)]">
      {/* Top row: label + circular sage icon chip (click to mute) */}
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div
            className={`font-mono text-2xl font-bold leading-none tabular-nums ${
              muted
                ? "text-[#9AA594]"
                : isHot
                  ? "text-[#B45309]"
                  : "text-[#6F9E4A]"
            }`}
          >
            {kind === "window" && !hasTarget
              ? "—"
              : muted
                ? "Off"
                : `${Math.round(peakDb)}`}
            {!muted && hasTarget && (
              <span className="ml-0.5 text-[11px] font-semibold text-[#64735D]">dB</span>
            )}
          </div>
          <p className="mt-1 truncate text-xs font-semibold text-[#1D241B]">{title}</p>
        </div>

        <button
          type="button"
          onClick={onMuteToggle}
          aria-label={muted ? `Unmute ${title}` : `Mute ${title}`}
          title={muted ? `Unmute ${title}` : `Mute ${title}`}
          className={`inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#6F9E4A] ${
            muted
              ? "bg-[#FDECEC] text-[#C93B3B]"
              : "bg-[#E6EFE0] text-[#3B5F2A] hover:bg-[#D8E7CE]"
          }`}
        >
          <Icon className="h-4 w-4" strokeWidth={2.1} />
        </button>
      </div>

      {/* Subtle thin level meter */}
      <div className="relative h-1.5 w-full overflow-hidden rounded-full bg-[#EDF3E7]">
        <div
          className="h-full rounded-full transition-[width] duration-75 ease-out"
          style={{ width: `${pct}%`, backgroundColor: barColor }}
        />
        <div
          className="absolute inset-y-0 left-0 rounded-full bg-white/35 transition-[width] duration-100 ease-out"
          style={{ width: `${rmsPct}%` }}
        />
      </div>

      {/* Compact gain slider */}
      <div className="flex items-center gap-2">
        <input
          type="range"
          min={0}
          max={1.5}
          step={0.05}
          value={gain}
          disabled={disabledGain}
          aria-label={`${title} gain`}
          onChange={(e) => onGainChange(parseFloat(e.target.value))}
          className="sage-slider flex-1"
          style={{ background: sliderTrack }}
        />
        <span className="w-8 text-right font-mono text-[10px] font-semibold tabular-nums text-[#4E5F47]">
          {Math.round(gain * 100)}%
        </span>
      </div>

      {/* Compact mic selector (or silent warning on window card) */}
      {kind === "mic" && mics && onMicDeviceChange ? (
        <select
          aria-label="Microphone device"
          disabled={disabledGain}
          value={selectedMicId ?? ""}
          onChange={(e) => onMicDeviceChange(e.target.value || null)}
          className="w-full truncate rounded-lg border border-[#DCE6D3] bg-[#F7FAF4] px-2 py-1 text-[10px] font-medium text-[#354430] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#6F9E4A] disabled:opacity-55"
        >
          <option value="">Default Mic</option>
          {mics.map((m) => (
            <option key={m.id} value={m.id}>
              {m.name}
            </option>
          ))}
        </select>
      ) : (
        <p className="truncate text-[10px] font-medium text-[#6C7B65]">
          {silentWarning
            ? "No audio detected — check source"
            : hasTarget
              ? "Monitoring live"
              : "Pick a window above"}
        </p>
      )}
    </div>
  );
}
