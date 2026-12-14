import { useEffect, useRef, useState } from "react";
import { ArrowLeftRight, Check, ChevronDown, Plus } from "lucide-react";
import { BRAND } from "../config/brand";
import { fmtDuration } from "../lib/format";
import type { RunMeta, RunSummary } from "../types";

interface HeaderProps {
  runs: RunSummary[];
  selectedRunId: string;
  currentMeta: RunMeta | null;
  onSelectRun: (runId: string) => void;
  onOpenNewAudit: () => void;
  onOpenCompare: () => void;
}

export function Header({
  runs,
  selectedRunId,
  currentMeta,
  onSelectRun,
  onOpenNewAudit,
  onOpenCompare,
}: HeaderProps) {
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);
  const completedRuns = runs.filter((r) => r.status === "COMPLETED");
  const activeRun = runs.find((r) => r.run_id === selectedRunId) || runs[0];

  useEffect(() => {
    function handleOutside(e: MouseEvent) {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    }
    document.addEventListener("mousedown", handleOutside);
    return () => document.removeEventListener("mousedown", handleOutside);
  }, []);

  return (
    <header className="sticky top-0 z-30 h-16 border-b border-line bg-paper/95 backdrop-blur-sm">
      <div className="mx-auto flex h-full max-w-[1440px] items-center justify-between gap-4 px-6">
        <div className="flex items-center gap-4">
          <div className="flex items-baseline gap-3">
            <span className="text-[18px] font-semibold leading-none tracking-tight text-ink">
              {BRAND.wordmark}
            </span>
            <span className="hidden text-xs text-muted sm:inline">{BRAND.tagline}</span>
          </div>

          <div className="hidden items-center gap-2 rounded-md border border-line bg-surface px-3 py-1 text-xs font-mono text-secondary lg:flex">
            <span className="h-2 w-2 rounded-full bg-gain" />
            <span>
              {BRAND.regionLabel} · Step Functions · {fmtDuration(currentMeta?.duration_ms)}
            </span>
          </div>
        </div>

        <div className="flex items-center gap-2">
          {runs.length > 0 && activeRun && (
            <div ref={menuRef} className="relative">
              <button
                type="button"
                aria-label="Seleccionar auditoría"
                aria-expanded={menuOpen}
                onClick={() => setMenuOpen((v) => !v)}
                className="inline-flex h-9 max-w-[260px] items-center justify-between gap-2 rounded-lg border border-line bg-surface px-3 text-xs font-medium text-ink transition-colors duration-150 hover:bg-raised/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink/25"
              >
                <span className="truncate">
                  {activeRun.label} ({activeRun.status === "COMPLETED" ? "OK" : activeRun.stage})
                </span>
                <ChevronDown size={16} strokeWidth={1.5} className="shrink-0 text-muted" />
              </button>

              {menuOpen && (
                <div
                  role="listbox"
                  className="absolute right-0 mt-2 w-72 rounded-xl border border-line bg-surface p-2 shadow-float"
                >
                  {runs.map((r) => {
                    const selected = r.run_id === selectedRunId;
                    return (
                      <button
                        key={r.run_id}
                        type="button"
                        role="option"
                        aria-selected={selected}
                        onClick={() => {
                          onSelectRun(r.run_id);
                          setMenuOpen(false);
                        }}
                        className={`flex w-full items-center justify-between gap-2 rounded-lg px-3 py-2 text-left text-xs transition-colors duration-150 ${
                          selected
                            ? "bg-raised/70 font-medium text-ink"
                            : "text-secondary hover:bg-paper hover:text-ink"
                        }`}
                      >
                        <span className="truncate">
                          {r.label} ({r.status === "COMPLETED" ? "OK" : r.stage})
                        </span>
                        {selected && (
                          <Check size={16} strokeWidth={1.5} className="shrink-0 text-gain" />
                        )}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {completedRuns.length >= 2 && (
            <button
              type="button"
              onClick={onOpenCompare}
              className="hidden h-9 items-center gap-2 rounded-lg border border-line bg-surface px-3 text-xs font-medium text-ink transition-colors duration-150 hover:bg-raised/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink/25 sm:inline-flex"
            >
              <ArrowLeftRight size={16} strokeWidth={1.5} className="text-secondary" />
              <span>Antes vs. después</span>
            </button>
          )}

          <button
            type="button"
            onClick={onOpenNewAudit}
            className="inline-flex h-9 items-center gap-2 rounded-lg bg-ink px-4 text-xs font-medium text-paper transition-colors duration-150 hover:bg-ink/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink/25"
          >
            <Plus size={16} strokeWidth={1.5} className="text-paper" />
            <span>Nueva auditoría</span>
          </button>
        </div>
      </div>
    </header>
  );
}
