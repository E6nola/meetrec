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
    <section className="space-y-3 rounded-[24px] bg-[#2F2A50] p-4 shadow-[0_12px_28px_-12px_rgba(18,14,38,0.65)]">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2.5">
          {/* Warm Apricot rounded square badge inspired by reference search pill */}
          <span className="inline-flex h-8 w-8 items-center justify-center rounded-xl bg-[#F4C98E] text-[#2B2549] shadow-sm">
            <Globe className="h-4 w-4" strokeWidth={2.2} />
          </span>
          <div>
            <h2 className="text-xs font-semibold text-[#F7F5FF]">Target Window</h2>
            <p className="text-[11px] text-[#B7B0D6]">
              {windows.length} active {windows.length === 1 ? "window" : "windows"}
            </p>
          </div>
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
                title="Open a clean browser window with its own profile"
                className="inline-flex items-center gap-1 rounded-xl bg-[#3D3766] px-2.5 py-2 text-[11px] font-semibold text-[#F4C98E] transition-colors hover:bg-[#494278] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F4C98E] disabled:opacity-50"
              >
                Isolated
                <ChevronDown
                  className={`h-3.5 w-3.5 transition-transform duration-150 ${
                    menuOpen ? "rotate-180" : ""
                  }`}
                  strokeWidth={2.2}
                />
              </button>

              {menuOpen && (
                <div
                  role="menu"
                  className="absolute right-0 z-30 mt-2 w-52 overflow-hidden rounded-2xl border border-white/10 bg-[#272244] p-1.5 shadow-[0_18px_40px_rgba(10,8,26,0.75)]"
                >
                  <p className="px-2.5 py-1.5 text-[11px] leading-snug text-[#B7B0D6]">
                    Open a separate profile to isolate meeting audio
                  </p>
                  <div className="my-1 h-px bg-white/10" />
                  {browsers.map((b) => (
                    <button
                      key={b.id}
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setMenuOpen(false);
                        onLaunchBrowser(b.id);
                      }}
                      className="flex w-full items-center justify-between gap-2 rounded-xl px-2.5 py-2 text-left text-xs font-medium text-[#F7F5FF] transition-colors hover:bg-[#3B3561] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F4C98E]"
                    >
                      <span className="truncate">{b.name}</span>
                      <ExternalLink className="h-3 w-3 shrink-0 text-[#F4C98E]" strokeWidth={2} />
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
            className="inline-flex h-8 w-8 items-center justify-center rounded-xl bg-[#3D3766] text-[#D8D3EE] transition-colors hover:bg-[#494278] hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F4C98E] disabled:opacity-50"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} strokeWidth={2} />
          </button>
        </div>
      </div>

      <div className="max-h-40 space-y-1.5 overflow-y-auto pr-1">
        {windows.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-white/15 bg-[#262144] px-3 py-5 text-center">
            <p className="text-xs font-semibold text-[#DED9F2]">No active windows found</p>
            <p className="mt-0.5 text-[11px] text-[#A8A0C9]">
              Open your meeting app or browser, then tap Refresh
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
                className={`flex w-full items-center justify-between gap-2.5 rounded-2xl px-3 py-2.5 text-left text-xs transition-all duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F4C98E] disabled:opacity-55 ${
                  isSelected
                    ? "bg-[#F4C98E]/20 text-white ring-1 ring-[#F4C98E]/70"
                    : "bg-[#262144] text-[#DFDAF3] hover:bg-[#36305A] hover:text-white"
                }`}
              >
                <div className="flex min-w-0 flex-1 items-center gap-2">
                  <span
                    className={`shrink-0 rounded-lg px-2 py-0.5 text-[11px] font-semibold ${
                      isSelected
                        ? "bg-[#F4C98E] text-[#2B2549]"
                        : "bg-[#3A3460] text-[#CFC8EC]"
                    }`}
                  >
                    {cleanExeLabel(w.exe_name)}
                  </span>
                  <span className="truncate font-medium">{w.title}</span>
                </div>

                {w.audio_active && (
                  <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-[#8EC5FC]/20 px-2 py-0.5 text-[11px] font-semibold text-[#9FD0FF]">
                    <span className="inline-flex h-2.5 items-end gap-[2px]" aria-hidden="true">
                      <span className="audio-bar h-full w-[2px] rounded-full bg-[#9FD0FF]" />
                      <span className="audio-bar audio-bar-2 h-full w-[2px] rounded-full bg-[#9FD0FF]" />
                      <span className="audio-bar audio-bar-3 h-full w-[2px] rounded-full bg-[#9FD0FF]" />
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
        <div className="flex items-start gap-2 rounded-2xl bg-[#F4C98E]/12 px-3 py-2 text-[11px] leading-snug text-[#F7DCBA]">
          <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#F4C98E]" strokeWidth={2} />
          <span>
            Other tabs in this browser share the same audio process. Tap{" "}
            <strong className="font-semibold text-white">Isolated</strong> above to record just
            this meeting.
          </span>
        </div>
      )}
    </section>
  );
}
