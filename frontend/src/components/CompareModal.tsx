import { useEffect, useRef } from "react";
import { X } from "lucide-react";
import { fmtPct, fmtUsd } from "../lib/format";
import type { RunSummary } from "../types";

interface CompareModalProps {
  open: boolean;
  runs: RunSummary[];
  onClose: () => void;
}

export function CompareModal({ open, runs, onClose }: CompareModalProps) {
  const closeBtnRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const prevFocused = document.activeElement as HTMLElement | null;
    closeBtnRef.current?.focus();
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") onClose();
    }
    window.addEventListener("keydown", handleKeyDown);
    return () => {
      window.removeEventListener("keydown", handleKeyDown);
      prevFocused?.focus();
    };
  }, [open, onClose]);

  if (!open) return null;

  const completed = runs.filter((r) => r.status === "COMPLETED" && r.kpis);
  if (completed.length < 2) return null;

  const before =
    completed.find((r) => r.scenario === "mes_actual_fuga") || completed[completed.length - 1];
  const after =
    completed.find((r) => r.scenario === "mes_optimizado" && r.run_id !== before.run_id) ||
    completed.find((r) => r.run_id !== before.run_id) ||
    completed[0];

  const k1 = before.kpis!;
  const k2 = after.kpis!;
  const marginDelta = k2.real_net_margin - k1.real_net_margin;

  const rows = [
    { label: "Ventas brutas", a: fmtUsd(k1.gross_revenue), b: fmtUsd(k2.gross_revenue) },
    {
      label: "Margen bruto aparente",
      a: fmtUsd(k1.apparent_gross_margin),
      b: fmtUsd(k2.apparent_gross_margin),
    },
    {
      label: "Margen neto real",
      a: fmtUsd(k1.real_net_margin),
      b: fmtUsd(k2.real_net_margin),
      emphasize: true,
    },
    {
      label: "Porcentaje de margen neto real",
      a: fmtPct(k1.real_margin_pct),
      b: fmtPct(k2.real_margin_pct),
    },
    {
      label: "SKUs destruyendo margen",
      a: String(k1.leaking_skus_count),
      b: String(k2.leaking_skus_count),
    },
    {
      label: "Entregas tardías",
      a: fmtPct(k1.late_delivery_rate_pct),
      b: fmtPct(k2.late_delivery_rate_pct),
    },
    {
      label: "Tasa de devolución",
      a: fmtPct(k1.return_rate_pct),
      b: fmtPct(k2.return_rate_pct),
    },
  ];

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="compare-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/25 p-4 backdrop-blur-md"
    >
      <div className="w-full max-w-2xl rounded-2xl border border-line bg-surface p-6 shadow-float">
        <div className="flex items-start justify-between gap-4 border-b border-line pb-4">
          <div>
            <p className="text-xs font-mono text-muted">
              Comparativa verificada entre corridas en DynamoDB
            </p>
            <h2 id="compare-modal-title" className="mt-1 text-2xl font-medium text-ink">
              Antes vs. después de las correcciones
            </h2>
          </div>
          <button
            ref={closeBtnRef}
            type="button"
            aria-label="Cerrar"
            onClick={onClose}
            className="rounded-lg p-2 text-muted transition-colors duration-150 hover:bg-raised hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink/25"
          >
            <X size={16} strokeWidth={1.5} />
          </button>
        </div>

        <div className="mt-4 flex items-center justify-between rounded-xl border border-gain/30 bg-gain/10 px-4 py-3">
          <span className="text-xs font-medium text-ink">
            Impacto neto mensual medido entre ambos lotes
          </span>
          <span className="font-mono text-xl font-medium tabular-nums text-gain">
            {fmtUsd(marginDelta, true)} / mes
          </span>
        </div>

        <table className="mt-5 w-full text-left text-xs">
          <thead>
            <tr className="border-b border-line text-xs text-muted">
              <th className="py-2 font-medium">Métrica</th>
              <th className="py-2 text-right font-medium">{before.label}</th>
              <th className="py-2 text-right font-medium">{after.label}</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr
                key={r.label}
                className={`border-b border-line ${r.emphasize ? "bg-raised/60 font-medium" : ""}`}
              >
                <td className="py-3 text-ink">{r.label}</td>
                <td className="py-3 text-right font-mono tabular-nums text-muted">{r.a}</td>
                <td className="py-3 text-right font-mono tabular-nums text-ink">{r.b}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
