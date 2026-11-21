import { ExternalLink, RefreshCw } from "lucide-react";
import { WindowInfo } from "../types";

interface WindowPickerProps {
  windows: WindowInfo[];
  selectedHwnd: number | null;
  zenAvailable: boolean;
  disabled: boolean;
  loading: boolean;
  onSelect: (hwnd: number) => void;
  onRefresh: () => void;
  onLaunchZen: () => void;
}

const MULTI_WINDOW_BROWSERS = ["zen.exe", "firefox.exe", "chrome.exe", "msedge.exe"];

export function WindowPicker({
  windows,
  selectedHwnd,
  zenAvailable,
  disabled,
  loading,
  onSelect,
  onRefresh,
  onLaunchZen,
}: WindowPickerProps) {
  const selectedWindow = windows.find((w) => w.hwnd === selectedHwnd) ?? null;
  const showProcessHint =
    selectedWindow !== null &&
    selectedWindow.shares_process_with_other_windows &&
    MULTI_WINDOW_BROWSERS.includes(selectedWindow.exe_name.toLowerCase());

  return (
    <section className="space-y-2 rounded-xl border border-[#27272A] bg-[#121216] p-3">
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-xs font-semibold text-[#F4F4F5]">Target Window</h2>
        <div className="flex items-center gap-1.5">
          {zenAvailable && (
            <button
              type="button"
              disabled={disabled}
              onClick={onLaunchZen}
              title="Profil terpisah — login Google sekali di sini"
              className="inline-flex items-center gap-1 rounded-md border border-[#27272A] bg-[#09090B] px-2 py-1 text-xs font-medium text-[#A1A1AA] transition-colors hover:border-[#3F3F46] hover:text-[#F4F4F5] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F43F5E] disabled:opacity-50"
            >
              <ExternalLink className="h-3 w-3" strokeWidth={2} />
              + Buka Zen Terpisah
            </button>
          )}
          <button
            type="button"
            disabled={disabled || loading}
            onClick={onRefresh}
            aria-label="Segarkan daftar window"
            title="Segarkan daftar window"
            className="inline-flex items-center justify-center rounded-md border border-[#27272A] bg-[#09090B] p-1 text-[#A1A1AA] transition-colors hover:border-[#3F3F46] hover:text-[#F4F4F5] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F43F5E] disabled:opacity-50"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} strokeWidth={2} />
          </button>
        </div>
      </div>

      <div className="max-h-36 space-y-1 overflow-y-auto pr-1">
        {windows.length === 0 ? (
          <p className="py-4 text-center text-xs text-[#A1A1AA]">
            Tidak ada window terbuka yang terdeteksi.
          </p>
        ) : (
          windows.map((w) => {
            const isSelected = w.hwnd === selectedHwnd;
            return (
              <button
                key={w.hwnd}
                type="button"
                disabled={disabled}
                onClick={() => onSelect(w.hwnd)}
                className={`flex w-full items-center justify-between gap-2 rounded-lg border px-2.5 py-2 text-left text-xs transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F43F5E] disabled:opacity-60 ${
                  isSelected
                    ? "border-[#F43F5E]/70 bg-[#1A1418] text-[#F4F4F5]"
                    : "border-[#27272A] bg-[#09090B] text-[#F4F4F5] hover:border-[#3F3F46]"
                }`}
              >
                <div className="flex min-w-0 flex-1 items-center gap-2">
                  <span className="shrink-0 rounded bg-[#18181B] px-1.5 py-0.5 text-xs font-medium text-[#A1A1AA]">
                    {w.exe_name.replace(/\.exe$/i, "")}
                  </span>
                  <span className="truncate font-medium">{w.title}</span>
                </div>

                {w.audio_active && (
                  <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-[#34D399]/15 px-2 py-0.5 text-xs font-medium text-[#34D399]">
                    <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-[#34D399]" />
                    Audio Aktif
                  </span>
                )}
              </button>
            );
          })
        )}
      </div>

      {showProcessHint && (
        <p className="rounded-lg border border-amber-500/30 bg-amber-500/10 px-2.5 py-1.5 text-xs leading-snug text-amber-200">
          Window lain di proses yang sama ikut terekam. Pakai &apos;Buka Zen Terpisah&apos; untuk isolasi.
        </p>
      )}
    </section>
  );
}
