import { ArrowLeftRight, Plus } from "lucide-react";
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
  const completedRuns = runs.filter((r) => r.status === "COMPLETED");

  return (
    <header className="sticky top-0 z-30 h-14 border-b border-line bg-paper/95 backdrop-blur">
      <div className="mx-auto flex h-full max-w-[1280px] items-center justify-between gap-4 px-5">
        <div className="flex items-center gap-4">
          <div className="flex items-baseline gap-2.5">
            <span className="font-serif text-2xl tracking-tight text-ink">
              {BRAND.wordmark}
            </span>
            <span className="hidden text-xs font-medium uppercase tracking-[0.14em] text-muted sm:inline">
              {BRAND.tagline}
            </span>
          </div>

          <div className="hidden items-center gap-2 border border-line bg-surface px-2.5 py-1 text-[11px] font-mono text-muted lg:flex">
            <span className="h-1.5 w-1.5 rounded-full bg-gain" />
            <span>
              {BRAND.regionLabel} · Step Functions ·{" "}
              {fmtDuration(currentMeta?.duration_ms)}
            </span>
          </div>
        </div>

        <div className="flex items-center gap-2.5">
          {runs.length > 0 && (
            <select
              aria-label="Seleccionar auditoría"
              value={selectedRunId}
              onChange={(e) => onSelectRun(e.target.value)}
              className="h-9 max-w-[240px] border border-line bg-surface px-2.5 py-0 text-xs font-medium leading-none text-ink focus:border-ink focus:outline-none"
            >
              {runs.map((r) => (
                <option key={r.run_id} value={r.run_id}>
                  {r.label} ({r.status === "COMPLETED" ? "OK" : r.stage})
                </option>
              ))}
            </select>
          )}

          {completedRuns.length >= 2 && (
            <button
              type="button"
              onClick={onOpenCompare}
              className="hidden h-9 items-center gap-1.5 border border-line bg-surface px-3 text-xs font-medium text-ink transition hover:border-ink sm:inline-flex"
            >
              <ArrowLeftRight className="h-3.5 w-3.5" />
              <span>Antes vs. Después</span>
            </button>
          )}

          <button
            type="button"
            onClick={onOpenNewAudit}
            className="inline-flex h-9 items-center gap-1.5 bg-ink px-3.5 text-xs font-semibold text-paper transition hover:bg-ink/90"
          >
            <Plus className="h-3.5 w-3.5" />
            <span>Nueva auditoría</span>
          </button>
        </div>
      </div>
    </header>
  );
}
