import { useEffect, useRef, useState } from "react";
import { ChevronDown, Info, RefreshCw } from "lucide-react";
import { WindowInfo } from "../types";

interface WindowPickerProps {
  windows: WindowInfo[];
  selectedHwnd: number | null;
  disabled: boolean;
  loading: boolean;
  onSelect: (hwnd: number) => void;
  onRefresh: () => void;
}

const KNOWN_BROWSER_EXES = new Set([
  "chrome.exe",
  "msedge.exe",
  "brave.exe",
  "firefox.exe",
  "zen.exe",
  "vivaldi.exe",
  "opera.exe",
]);

function cleanExeLabel(exeName: string): string {
  const base = exeName.replace(/\.exe$/i, "");
  const lower = base.toLowerCase();
  if (lower === "msedge") return "Edge";
  if (lower === "chrome") return "Chrome";
  if (lower === "brave") return "Brave";
  if (lower === "firefox") return "Firefox";
  if (lower === "zen") return "Zen";
  return base;
}

export function WindowPicker({
  windows,
  selectedHwnd,
  disabled,
  loading,
  onSelect,
  onRefresh,
}: WindowPickerProps) {
  const [open, setOpen] = useState(false);
  const wrapRef = useRef<HTMLDivElement>(null);

  const selectedWindow = windows.find((w) => w.hwnd === selectedHwnd) ?? null;
  const showProcessHint =
    selectedWindow !== null &&
    selectedWindow.shares_process_with_other_windows &&
    KNOWN_BROWSER_EXES.has(selectedWindow.exe_name.toLowerCase());

  useEffect(() => {
    if (!open) return;
    function handleOutside(e: MouseEvent) {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    }
    function handleEsc(e: KeyboardEvent) {
      if (e.key === "Escape") setOpen(false);
    }
    document.addEventListener("mousedown", handleOutside);
    document.addEventListener("keydown", handleEsc);
    return () => {
      document.removeEventListener("mousedown", handleOutside);
      document.removeEventListener("keydown", handleEsc);
    };
  }, [open]);

  return (
    <div className="relative space-y-1.5" ref={wrapRef}>
      <button
        type="button"
        disabled={disabled}
        aria-expanded={open}
        aria-haspopup="listbox"
        onClick={() => {
          onRefresh();
          setOpen((o) => !o);
        }}
        className="flex w-full items-center justify-between gap-2 rounded-xl border border-[#CBD7BF] bg-white px-3.5 py-2.5 text-left text-xs shadow-[0_2px_8px_-4px_rgba(45,74,31,0.12)] transition-colors hover:border-[#8FAF73] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#6F9E4A] disabled:opacity-60"
      >
        <div className="flex min-w-0 flex-1 items-center gap-2">
          {selectedWindow ? (
            <>
              <span className="shrink-0 rounded-md bg-[#E6EFE0] px-1.5 py-0.5 text-[11px] font-semibold text-[#3B5F2A]">
                {cleanExeLabel(selectedWindow.exe_name)}
              </span>
              <span className="truncate font-medium text-[#1D241B]">
                {selectedWindow.title}
              </span>
              {selectedWindow.audio_active && (
                <span className="h-2 w-2 shrink-0 rounded-full bg-[#6F9E4A]" title="Audio active" />
              )}
            </>
          ) : (
            <span className="font-medium text-[#5D6B57]">Select a target window...</span>
          )}
        </div>

        <ChevronDown
          className={`h-4 w-4 shrink-0 text-[#4F6148] transition-transform duration-150 ${
            open ? "rotate-180" : ""
          }`}
          strokeWidth={2}
        />
      </button>

      {open && (
        <div
          role="listbox"
          className="absolute left-0 right-0 z-40 mt-1 overflow-hidden rounded-2xl border border-[#D4DFC9] bg-white shadow-[0_14px_34px_-10px_rgba(32,52,24,0.28)]"
        >
          <div className="flex items-center justify-between border-b border-[#EBF1E5] bg-[#F6F9F3] px-3 py-2">
            <span className="text-[11px] font-semibold text-[#4A5B43]">
              Active windows ({windows.length})
            </span>
            <button
              type="button"
              onClick={onRefresh}
              disabled={loading}
              aria-label="Refresh windows"
              className="inline-flex items-center gap-1 rounded-lg bg-white px-2 py-1 text-[11px] font-medium text-[#3B5F2A] ring-1 ring-[#D4DFC9] transition-colors hover:bg-[#EBF2E4] disabled:opacity-50"
            >
              <RefreshCw className={`h-3 w-3 ${loading ? "animate-spin" : ""}`} strokeWidth={2} />
              Refresh
            </button>
          </div>

          <div className="max-h-56 space-y-1 overflow-y-auto p-1.5">
            {windows.length === 0 ? (
              <p className="px-3 py-5 text-center text-xs text-[#64735D]">
                No open windows found.
              </p>
            ) : (
              windows.map((w) => {
                const isSelected = w.hwnd === selectedHwnd;
                return (
                  <button
                    key={w.hwnd}
                    type="button"
                    role="option"
                    aria-selected={isSelected}
                    onClick={() => {
                      onSelect(w.hwnd);
                      setOpen(false);
                    }}
                    className={`flex w-full items-center justify-between gap-2 rounded-xl px-2.5 py-2 text-left text-xs transition-colors ${
                      isSelected
                        ? "bg-[#E6EFE0] font-semibold text-[#233919]"
                        : "text-[#2A3327] hover:bg-[#F3F7EF]"
                    }`}
                  >
                    <div className="flex min-w-0 flex-1 items-center gap-2">
                      <span className="shrink-0 rounded-md bg-white px-1.5 py-0.5 text-[10px] font-semibold text-[#4A5B43] ring-1 ring-[#DCE6D3]">
                        {cleanExeLabel(w.exe_name)}
                      </span>
                      <span className="truncate">{w.title}</span>
                    </div>

                    {w.audio_active && (
                      <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-[#6F9E4A]/15 px-1.5 py-0.5 text-[10px] font-semibold text-[#3B5F2A]">
                        <span className="inline-flex h-2 items-end gap-[1.5px]" aria-hidden="true">
                          <span className="audio-bar h-full w-[1.5px] rounded-full bg-[#5A8738]" />
                          <span className="audio-bar audio-bar-2 h-full w-[1.5px] rounded-full bg-[#5A8738]" />
                          <span className="audio-bar audio-bar-3 h-full w-[1.5px] rounded-full bg-[#5A8738]" />
                        </span>
                        Live
                      </span>
                    )}
                  </button>
                );
              })
            )}
          </div>
        </div>
      )}

      {showProcessHint && (
        <div className="flex items-center gap-1.5 px-1 text-[11px] leading-tight text-[#4D5E45]">
          <Info className="h-3 w-3 shrink-0 text-[#6F9E4A]" strokeWidth={2.2} />
          <span className="truncate">
            Shared browser audio — tap <strong>Isolated</strong> below for clean capture
          </span>
        </div>
      )}
    </div>
  );
}
