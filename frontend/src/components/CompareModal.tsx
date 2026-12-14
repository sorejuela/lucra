import { X } from "lucide-react";
import { fmtPct, fmtUsd } from "../lib/format";
import type { RunSummary } from "../types";

interface CompareModalProps {
  open: boolean;
  runs: RunSummary[];
  onClose: () => void;
}

export function CompareModal({ open, runs, onClose }: CompareModalProps) {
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
    { label: "Margen bruto aparente", a: fmtUsd(k1.apparent_gross_margin), b: fmtUsd(k2.apparent_gross_margin) },
    { label: "Margen neto real", a: fmtUsd(k1.real_net_margin), b: fmtUsd(k2.real_net_margin), emphasize: true },
    { label: "% Margen neto real", a: fmtPct(k1.real_margin_pct), b: fmtPct(k2.real_margin_pct) },
    { label: "SKUs destruyendo margen", a: String(k1.leaking_skus_count), b: String(k2.leaking_skus_count) },
    { label: "Entregas tardías", a: fmtPct(k1.late_delivery_rate_pct), b: fmtPct(k2.late_delivery_rate_pct) },
    { label: "Tasa de devolución", a: fmtPct(k1.return_rate_pct), b: fmtPct(k2.return_rate_pct) },
  ];

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-ink/40 p-4 backdrop-blur-[1px]">
      <div className="w-full max-w-2xl border border-line bg-surface p-6">
        <div className="flex items-start justify-between gap-4 border-b border-line pb-4">
          <div>
            <p className="text-[11px] font-mono uppercase tracking-[0.14em] text-muted">
              Comparativa verificada entre corridas en DynamoDB
            </p>
            <h2 className="font-serif text-3xl text-ink">Antes vs. Después de las correcciones</h2>
          </div>
          <button type="button" onClick={onClose} className="p-1 text-muted hover:text-ink">
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="mt-4 flex items-center justify-between border border-gain/30 bg-gain/10 px-4 py-3">
          <span className="text-xs font-medium text-ink">
            Impacto neto mensual medido entre ambos lotes
          </span>
          <span className="font-mono text-xl font-semibold tabular-nums text-gain">
            {fmtUsd(marginDelta, true)} / mes
          </span>
        </div>

        <table className="mt-5 w-full text-left text-xs">
          <thead>
            <tr className="border-b border-line text-[11px] font-mono uppercase text-muted">
              <th className="py-2">Métrica</th>
              <th className="py-2 text-right">{before.label}</th>
              <th className="py-2 text-right">{after.label}</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr
                key={r.label}
                className={`border-b border-line/70 ${r.emphasize ? "bg-paper font-semibold" : ""}`}
              >
                <td className="py-2.5 text-ink">{r.label}</td>
                <td className="py-2.5 text-right font-mono tabular-nums text-muted">{r.a}</td>
                <td className="py-2.5 text-right font-mono tabular-nums text-ink">{r.b}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
