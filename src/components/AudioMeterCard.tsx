import { AlertTriangle, Mic, MicOff, Volume2, VolumeX } from "lucide-react";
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

  const accentHex = kind === "window" ? "#2DD4BF" : "#60A5FA";
  const barGradient = isHot
    ? `linear-gradient(to right, ${accentHex} 0%, ${accentHex} 78%, #F59E0B 100%)`
    : accentHex;

  const sliderPct = Math.round((gain / 1.5) * 100);
  const sliderTrack = `linear-gradient(to right, ${
    muted ? "#3F3F4B" : accentHex
  } ${sliderPct}%, #23232C ${sliderPct}%)`;

  const Icon =
    kind === "mic" ? (muted ? MicOff : Mic) : muted ? VolumeX : Volume2;

  return (
    <div className="space-y-2.5 px-3.5 py-3">
      <div className="flex items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-2.5">
          <button
            type="button"
            onClick={onMuteToggle}
            aria-label={muted ? `Unmute ${title}` : `Mute ${title}`}
            title={muted ? "Unmute" : "Mute"}
            className={`inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F43F5E] ${
              muted
                ? "border-[#F43F5E]/40 bg-[#F43F5E]/12 text-[#F43F5E]"
                : "border-white/[0.08] bg-[#0B0B0F] text-[#E4E4E7] hover:border-white/[0.16] hover:text-white"
            }`}
          >
            <Icon className="h-3.5 w-3.5" strokeWidth={2} />
          </button>
          <span className="truncate text-xs font-semibold text-[#F4F4F5]">{title}</span>
        </div>

        <span
          className={`shrink-0 font-mono text-[11px] font-medium tabular-nums ${
            muted
              ? "text-[#F43F5E]"
              : kind === "window" && !hasTarget
                ? "text-[#7A7A8C]"
                : isHot
                  ? "text-amber-300"
                  : "text-[#9A9AAA]"
          }`}
        >
          {kind === "window" && !hasTarget
            ? "Select window"
            : muted
              ? "Muted"
              : `${Math.round(peakDb)} dB`}
        </span>
      </div>

      {kind === "mic" && mics && onMicDeviceChange && (
        <select
          aria-label="Microphone device"
          disabled={disabledGain}
          value={selectedMicId ?? ""}
          onChange={(e) => onMicDeviceChange(e.target.value || null)}
          className="w-full rounded-lg border border-white/[0.08] bg-[#0B0B0F] px-2.5 py-1.5 text-xs text-[#E4E4E7] transition-colors hover:border-white/[0.15] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F43F5E] disabled:opacity-55"
        >
          <option value="">Default System Microphone</option>
          {mics.map((m) => (
            <option key={m.id} value={m.id}>
              {m.name} {m.is_default ? "(Default)" : ""}
            </option>
          ))}
        </select>
      )}

      {/* Segmented broadcast level meter */}
      <div className="meter-segments relative h-2.5 w-full overflow-hidden rounded-sm bg-white/[0.07]">
        <div
          className="h-full transition-[width] duration-75 ease-out"
          style={{ width: `${pct}%`, background: barGradient }}
        />
        <div
          className="absolute inset-y-0 left-0 bg-white/25 transition-[width] duration-100 ease-out"
          style={{ width: `${rmsPct}%` }}
        />
      </div>

      {/* Volume slider */}
      <div className="flex items-center gap-3">
        <span className="text-[11px] text-[#88889A]">Gain</span>
        <input
          type="range"
          min={0}
          max={1.5}
          step={0.05}
          value={gain}
          aria-label={`${title} gain`}
          onChange={(e) => onGainChange(parseFloat(e.target.value))}
          className="studio-slider flex-1"
          style={{ background: sliderTrack }}
        />
        <span className="w-10 text-right font-mono text-[11px] tabular-nums text-[#D4D4DC]">
          {Math.round(gain * 100)}%
        </span>
      </div>

      {silentWarning && (
        <div className="flex items-center gap-2 rounded-lg border border-amber-400/20 bg-amber-400/[0.07] px-2.5 py-1.5 text-[11px] text-amber-200/90">
          <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-amber-300" strokeWidth={2} />
          <span>No audio detected from this window — check your source.</span>
        </div>
      )}
    </div>
  );
}
