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

  const sliderPct = Math.round((gain / 1.5) * 100);
  const sliderTrack = `linear-gradient(to right, ${
    muted ? "#42424A" : "#8E8E96"
  } ${sliderPct}%, #2C2C32 ${sliderPct}%)`;

  const Icon = kind === "mic" ? (muted ? MicOff : Mic) : muted ? VolumeX : Volume2;

  return (
    <div className="space-y-3 py-4">
      <div className="flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={onMuteToggle}
          aria-label={muted ? `Unmute ${title}` : `Mute ${title}`}
          className={`inline-flex items-center gap-2.5 text-[11.5px] uppercase tracking-[0.1em] transition-colors focus-visible:outline-1 focus-visible:outline-[#E8E8EC] ${
            muted ? "text-[#63636B]" : "text-[#E8E8EC] hover:text-white"
          }`}
        >
          <Icon className="h-3.5 w-3.5" strokeWidth={1.75} />
          <span>{title}</span>
        </button>

        <span
          className={`text-[11px] tabular-nums ${
            muted ? "text-[#63636B]" : "text-[#8E8E96]"
          }`}
        >
          {kind === "window" && !hasTarget
            ? "NO TARGET"
            : muted
              ? "MUTED"
              : `${Math.round(peakDb)} DB`}
        </span>
      </div>

      {kind === "mic" && mics && onMicDeviceChange && (
        <select
          aria-label="Microphone device"
          disabled={disabledGain}
          value={selectedMicId ?? ""}
          onChange={(e) => onMicDeviceChange(e.target.value || null)}
          className="w-full border-0 border-b border-[#26262B] bg-[#121214] pb-1.5 text-[11px] text-[#9E9EA8] focus:border-[#E8E8EC] focus:outline-none disabled:opacity-45"
        >
          <option value="" className="bg-[#161619] text-[#E8E8EC]">
            Default system microphone
          </option>
          {mics.map((m) => (
            <option key={m.id} value={m.id} className="bg-[#161619] text-[#E8E8EC]">
              {m.name} {m.is_default ? "(default)" : ""}
            </option>
          ))}
        </select>
      )}

      {/* Flat 2D 3px level meter */}
      <div className="relative h-[3px] w-full bg-[#242429]">
        <div
          className="h-full bg-[#D8D8DE] transition-[width] duration-75 ease-linear"
          style={{ width: `${pct}%` }}
        />
        <div
          className="absolute inset-y-0 left-0 bg-white/25 transition-[width] duration-100 ease-linear"
          style={{ width: `${rmsPct}%` }}
        />
      </div>

      {/* Minimal hairline gain slider */}
      <div className="flex items-center gap-3">
        <span className="text-[10.5px] uppercase tracking-[0.08em] text-[#63636B]">
          Gain
        </span>
        <input
          type="range"
          min={0}
          max={1.5}
          step={0.05}
          value={gain}
          disabled={disabledGain}
          aria-label={`${title} gain`}
          onChange={(e) => onGainChange(parseFloat(e.target.value))}
          className="flat-slider flex-1"
          style={{ background: sliderTrack }}
        />
        <span className="w-9 text-right text-[11px] tabular-nums text-[#9E9EA8]">
          {Math.round(gain * 100)}%
        </span>
      </div>

      {silentWarning && (
        <p className="border-l-2 border-[#63636B] pl-2.5 text-[10.5px] text-[#8E8E96]">
          No audio detected from window. Check source.
        </p>
      )}
    </div>
  );
}
