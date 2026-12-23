import { useEffect, useRef, useState } from "react";
import { ChevronDown, ExternalLink, Globe, Info, RefreshCw } from "lucide-react";
import { BrowserInfo, WindowInfo } from "../types";

interface WindowPickerProps {
  windows: WindowInfo[];
  browsers: BrowserInfo[];
  selectedHwnd: number | null;
  disabled: boolean;
  loading: boolean;
  onSelect: (hwnd: number) => void;
  onRefresh: () => void;
  onLaunchBrowser: (browserId: string) => void;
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
  browsers,
  selectedHwnd,
  disabled,
  loading,
  onSelect,
  onRefresh,
  onLaunchBrowser,
}: WindowPickerProps) {
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  const selectedWindow = windows.find((w) => w.hwnd === selectedHwnd) ?? null;
  const showProcessHint =
    selectedWindow !== null &&
    selectedWindow.shares_process_with_other_windows &&
    KNOWN_BROWSER_EXES.has(selectedWindow.exe_name.toLowerCase());

  useEffect(() => {
    if (!menuOpen) return;
    function handleOutside(e: MouseEvent) {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    }
    function handleEsc(e: KeyboardEvent) {
      if (e.key === "Escape") setMenuOpen(false);
    }
    document.addEventListener("mousedown", handleOutside);
    document.addEventListener("keydown", handleEsc);
    return () => {
      document.removeEventListener("mousedown", handleOutside);
      document.removeEventListener("keydown", handleEsc);
    };
  }, [menuOpen]);

  return (
    <section className="space-y-2.5 rounded-2xl border border-white/[0.07] bg-[#111116] p-3.5">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <h2 className="text-xs font-semibold tracking-tight text-[#F4F4F5]">
            Target Window
          </h2>
          <span className="rounded-md bg-white/[0.05] px-1.5 py-0.5 text-[11px] font-medium tabular-nums text-[#9090A0]">
            {windows.length}
          </span>
        </div>

        <div className="flex items-center gap-1.5">
          {browsers.length > 0 && (
            <div className="relative" ref={menuRef}>
              <button
                type="button"
                disabled={disabled}
                aria-expanded={menuOpen}
                aria-haspopup="menu"
                onClick={() => setMenuOpen((o) => !o)}
                title="Open a clean browser window with a separate profile"
                className="inline-flex items-center gap-1.5 rounded-lg border border-white/[0.08] bg-[#0B0B0F] px-2.5 py-1.5 text-[11px] font-medium text-[#D4D4DC] transition-colors hover:border-white/[0.16] hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F43F5E] disabled:opacity-50"
              >
                <Globe className="h-3.5 w-3.5 text-[#9090A0]" strokeWidth={2} />
                Isolated Window
                <ChevronDown
                  className={`h-3 w-3 text-[#9090A0] transition-transform duration-150 ${
                    menuOpen ? "rotate-180" : ""
                  }`}
                  strokeWidth={2}
                />
              </button>

              {menuOpen && (
                <div
                  role="menu"
                  className="absolute right-0 z-30 mt-1.5 w-52 overflow-hidden rounded-xl border border-white/[0.1] bg-[#16161D] p-1 shadow-[0_14px_34px_rgba(0,0,0,0.65)]"
                >
                  <p className="px-2.5 py-1.5 text-[11px] leading-snug text-[#9090A0]">
                    Launch a separate profile to isolate meeting audio
                  </p>
                  <div className="my-1 h-px bg-white/[0.06]" />
                  {browsers.map((b) => (
                    <button
                      key={b.id}
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setMenuOpen(false);
                        onLaunchBrowser(b.id);
                      }}
                      className="flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-left text-xs font-medium text-[#E4E4E7] transition-colors hover:bg-white/[0.07] hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F43F5E]"
                    >
                      <span className="truncate">{b.name}</span>
                      <ExternalLink className="h-3 w-3 shrink-0 text-[#7A7A8C]" strokeWidth={2} />
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}

          <button
            type="button"
            disabled={disabled || loading}
            onClick={onRefresh}
            aria-label="Refresh window list"
            title="Refresh window list"
            className="inline-flex h-7 w-7 items-center justify-center rounded-lg border border-white/[0.08] bg-[#0B0B0F] text-[#9090A0] transition-colors hover:border-white/[0.16] hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F43F5E] disabled:opacity-50"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} strokeWidth={2} />
          </button>
        </div>
      </div>

      <div className="max-h-44 space-y-1 overflow-y-auto pr-0.5">
        {windows.length === 0 ? (
          <div className="rounded-xl border border-dashed border-white/[0.09] bg-[#0B0B0F] px-3 py-6 text-center">
            <p className="text-xs font-medium text-[#A1A1B0]">No active windows found</p>
            <p className="mt-1 text-[11px] text-[#737384]">
              Open your meeting app or browser, then click Refresh
            </p>
          </div>
        ) : (
          windows.map((w) => {
            const isSelected = w.hwnd === selectedHwnd;
            return (
              <button
                key={w.hwnd}
                type="button"
                disabled={disabled}
                onClick={() => onSelect(w.hwnd)}
                className={`group flex w-full items-center justify-between gap-2.5 rounded-xl border px-3 py-2.5 text-left text-xs transition-all duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F43F5E] disabled:opacity-55 ${
                  isSelected
                    ? "border-[#F43F5E]/55 bg-[#1B1217] text-white shadow-[inset_0_1px_0_rgba(244,63,94,0.18)]"
                    : "border-transparent bg-[#0B0B0F] text-[#D4D4DC] hover:border-white/[0.1] hover:bg-[#13131A] hover:text-white"
                }`}
              >
                <div className="flex min-w-0 flex-1 items-center gap-2.5">
                  <span
                    className={`h-2 w-2 shrink-0 rounded-full transition-colors ${
                      isSelected
                        ? "bg-[#F43F5E]"
                        : "bg-white/[0.14] group-hover:bg-white/[0.28]"
                    }`}
                  />
                  <span className="shrink-0 rounded-md bg-white/[0.06] px-1.5 py-0.5 text-[11px] font-medium text-[#A1A1B0]">
                    {cleanExeLabel(w.exe_name)}
                  </span>
                  <span className="truncate font-medium">{w.title}</span>
                </div>

                {w.audio_active && (
                  <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-[#2DD4BF]/12 px-2 py-0.5 text-[11px] font-medium text-[#2DD4BF]">
                    <span className="inline-flex h-2.5 items-end gap-[2px]" aria-hidden="true">
                      <span className="audio-bar h-full w-[2px] rounded-full bg-[#2DD4BF]" />
                      <span className="audio-bar audio-bar-2 h-full w-[2px] rounded-full bg-[#2DD4BF]" />
                      <span className="audio-bar audio-bar-3 h-full w-[2px] rounded-full bg-[#2DD4BF]" />
                    </span>
                    Live
                  </span>
                )}
              </button>
            );
          })
        )}
      </div>

      {showProcessHint && (
        <div className="flex items-start gap-2 rounded-xl border border-amber-400/20 bg-amber-400/[0.07] px-3 py-2 text-[11px] leading-snug text-amber-200/90">
          <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-300" strokeWidth={2} />
          <span>
            Other windows in this browser share the same audio process. Use{" "}
            <strong className="font-semibold text-amber-100">Isolated Window</strong> above to
            record only this meeting.
          </span>
        </div>
      )}
    </section>
  );
}
