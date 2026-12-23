import { useEffect, useRef, useState } from "react";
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
  const base = exeName.replace(/\.exe$/i, "").toLowerCase();
  if (base === "msedge") return "edge";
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
    <section className="border-b border-[#26262B] px-5 py-4">
      <div className="mb-3 flex items-center justify-between">
        <span className="text-[11px] uppercase tracking-[0.12em] text-[#8E8E96]">
          Target Window
        </span>

        <div className="flex items-center gap-4 text-[11px] text-[#8E8E96]">
          {browsers.length > 0 && (
            <div className="relative" ref={menuRef}>
              <button
                type="button"
                disabled={disabled}
                aria-expanded={menuOpen}
                aria-haspopup="menu"
                onClick={() => setMenuOpen((o) => !o)}
                className="uppercase tracking-[0.06em] transition-colors hover:text-[#E8E8EC] focus-visible:outline-1 focus-visible:outline-[#E8E8EC] disabled:opacity-40"
              >
                Isolated {menuOpen ? "▴" : "▾"}
              </button>

              {menuOpen && (
                <div
                  role="menu"
                  className="absolute right-0 z-30 mt-2 w-48 border border-[#323238] bg-[#161619]"
                >
                  <div className="border-b border-[#26262B] px-3 py-2 text-[10px] uppercase tracking-[0.08em] text-[#7A7A84]">
                    Separate profile
                  </div>
                  {browsers.map((b) => (
                    <button
                      key={b.id}
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setMenuOpen(false);
                        onLaunchBrowser(b.id);
                      }}
                      className="flex w-full items-center justify-between border-b border-[#202025] px-3 py-2 text-left text-[11px] text-[#D8D8DE] last:border-b-0 hover:bg-[#232329] hover:text-[#E8E8EC]"
                    >
                      <span className="truncate">{b.name}</span>
                      <span className="text-[#7A7A84]">↗</span>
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
            className="uppercase tracking-[0.06em] transition-colors hover:text-[#E8E8EC] focus-visible:outline-1 focus-visible:outline-[#E8E8EC] disabled:opacity-40"
          >
            {loading ? "..." : "Refresh"}
          </button>
        </div>
      </div>

      <div className="h-[146px] space-y-0.5 overflow-y-auto pr-1">
        {windows.length === 0 ? (
          <div className="flex h-full items-center justify-center border border-dashed border-[#26262B] text-[11px] text-[#6B6B73]">
            No active windows detected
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
                className={`flex w-full items-center justify-between gap-2.5 border-l-2 px-2.5 py-2 text-left text-[11.5px] transition-colors focus-visible:outline-1 focus-visible:outline-[#E8E8EC] disabled:opacity-50 ${
                  isSelected
                    ? "border-[#E8E8EC] bg-[#1B1B1F] text-[#E8E8EC]"
                    : "border-transparent text-[#8E8E96] hover:bg-[#17171B] hover:text-[#C8C8D0]"
                }`}
              >
                <div className="flex min-w-0 flex-1 items-center gap-2.5">
                  <span
                    className={`w-12 shrink-0 truncate text-[10.5px] uppercase ${
                      isSelected ? "text-[#B4B4BC]" : "text-[#63636B]"
                    }`}
                  >
                    {cleanExeLabel(w.exe_name)}
                  </span>
                  <span className="truncate">{w.title}</span>
                </div>

                {w.audio_active && (
                  <span
                    title="Audio active"
                    className="h-1.5 w-1.5 shrink-0 bg-[#E8E8EC]"
                  />
                )}
              </button>
            );
          })
        )}
      </div>

      {showProcessHint && (
        <p className="mt-2 border-l-2 border-[#63636B] pl-2.5 text-[10.5px] text-[#8E8E96]">
          Shared browser process. Use ISOLATED above for clean tab audio.
        </p>
      )}
    </section>
  );
}
