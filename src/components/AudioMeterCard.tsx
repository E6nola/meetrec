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

  // Reference-inspired pastel sky blue (window) & soft lavender (mic)
  const fillHex = kind === "window" ? "#8EC5FC" : "#B197FC";
  const meterBg = isHot
    ? `linear-gradient(to right, ${fillHex} 0%, ${fillHex} 75%, #F4C98E 100%)`
    : fillHex;

  const sliderPct = Math.round((gain / 1.5) * 100);
  const sliderBg = `linear-gradient(to right, ${
    muted ? "#585178" : fillHex
  } ${sliderPct}%, #231E3E ${sliderPct}%)`;

  const Icon =
    kind === "mic" ? (muted ? MicOff : Mic) : muted ? VolumeX : Volume2;

  return (
    <div className="space-y-2.5 p-3.5">
      <div className="flex items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-2.5">
          <button
            type="button"
            onClick={onMuteToggle}
            aria-label={muted ? `Unmute ${title}` : `Mute ${title}`}
            title={muted ? "Unmute" : "Mute"}
            className={`inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-2xl transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F4C98E] ${
              muted
                ? "bg-[#F43F5E]/20 text-[#FF8FA3]"
                : "bg-[#3C3663] text-[#F7F5FF] hover:bg-[#494278]"
            }`}
          >
            <Icon className="h-4 w-4" strokeWidth={2.1} />
          </button>
          <div>
            <span className="block truncate text-xs font-semibold text-[#F7F5FF]">
              {title}
            </span>
            <span
              className={`block font-mono text-[11px] tabular-nums ${
                muted
                  ? "text-[#FF9EB0]"
                  : kind === "window" && !hasTarget
                    ? "text-[#9A93BE]"
                    : isHot
                      ? "text-[#F4C98E]"
                      : "text-[#B7B0D6]"
              }`}
            >
              {kind === "window" && !hasTarget
                ? "Select window"
                : muted
                  ? "Muted"
                  : `${Math.round(peakDb)} dB`}
            </span>
          </div>
        </div>

        <span className="rounded-xl bg-[#262144] px-2.5 py-1 font-mono text-xs font-bold tabular-nums text-[#F4C98E]">
          {Math.round(gain * 100)}%
        </span>
      </div>

      {kind === "mic" && mics && onMicDeviceChange && (
        <select
          aria-label="Microphone device"
          disabled={disabledGain}
          value={selectedMicId ?? ""}
          onChange={(e) => onMicDeviceChange(e.target.value || null)}
          className="w-full rounded-xl border border-white/10 bg-[#262144] px-3 py-2 text-xs text-[#F7F5FF] transition-colors hover:border-[#F4C98E]/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F4C98E] disabled:opacity-55"
        >
          <option value="">Default System Microphone</option>
          {mics.map((m) => (
            <option key={m.id} value={m.id}>
              {m.name} {m.is_default ? "(Default)" : ""}
            </option>
          ))}
        </select>
      )}

      {/* Smooth pastel level bar */}
      <div className="relative h-2 w-full overflow-hidden rounded-full bg-[#231E3E]">
        <div
          className="h-full rounded-full transition-[width] duration-75 ease-out"
          style={{ width: `${pct}%`, background: meterBg }}
        />
        <div
          className="absolute inset-y-0 left-0 rounded-full bg-white/30 transition-[width] duration-100 ease-out"
          style={{ width: `${rmsPct}%` }}
        />
      </div>

      {/* Dotted chunky tactile gain slider (inspired directly by reference!) */}
      <div className="relative flex items-center py-1">
        <input
          type="range"
          min={0}
          max={1.5}
          step={0.05}
          value={gain}
          disabled={disabledGain}
          aria-label={`${title} gain`}
          onChange={(e) => onGainChange(parseFloat(e.target.value))}
          className="plum-slider relative z-10 w-full"
          style={{ background: sliderBg }}
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-3 flex items-center justify-between"
        >
          {[0, 1, 2, 3, 4, 5, 6].map((dot) => (
            <span key={dot} className="h-1 w-1 rounded-full bg-white/45" />
          ))}
        </div>
      </div>

      {silentWarning && (
        <div className="flex items-center gap-2 rounded-xl bg-[#F4C98E]/15 px-2.5 py-1.5 text-[11px] text-[#F7DCBA]">
          <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-[#F4C98E]" strokeWidth={2} />
          <span>No audio detected from this window — check your source.</span>
        </div>
      )}
    </div>
  );
}
