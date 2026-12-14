import { fmtUsd } from "../lib/format";
import type { WaterfallStep } from "../types";

interface MarginWaterfallChartProps {
  waterfall: WaterfallStep[];
}

export function MarginWaterfallChart({ waterfall }: MarginWaterfallChartProps) {
  const startVal = Math.max(1, waterfall[0]?.amount || 1);

  return (
    <div className="flex h-full flex-col justify-between border border-line bg-surface p-5">
      <div>
        <p className="text-[11px] font-mono uppercase tracking-[0.12em] text-muted">
          Puente financiero completo
        </p>
        <h3 className="mt-0.5 text-base font-bold text-ink">
          Cascada de erosión del margen
        </h3>
      </div>

      <div className="mt-4 space-y-3">
        {waterfall.map((w) => {
          const absPct = Math.min(100, (Math.abs(w.amount) / startVal) * 100);
          const shareOfSales = ((w.amount / startVal) * 100).toFixed(1);
          const barColor =
            w.type === "start"
              ? "bg-ink"
              : w.type === "end"
              ? w.amount >= 0
                ? "bg-gain"
                : "bg-leak"
              : w.step.includes("Subsidio") || w.step.includes("Devoluciones")
              ? "bg-leak"
              : "bg-[#6B707B]";

          return (
            <div key={w.step} className={w.type === "end" ? "border-t border-line pt-3" : ""}>
              <div className="flex items-baseline justify-between gap-2 text-xs">
                <span className={w.type === "end" ? "font-bold text-ink" : "text-ink"}>
                  {w.step}
                </span>
                <span
                  className={`font-mono tabular-nums ${
                    w.type === "end"
                      ? w.amount >= 0
                        ? "font-bold text-gain"
                        : "font-bold text-leak"
                      : w.amount < 0 &&
                        (w.step.includes("Subsidio") || w.step.includes("Devoluciones"))
                      ? "font-semibold text-leak"
                      : "text-ink"
                  }`}
                >
                  {fmtUsd(w.amount)}
                  <span className="ml-1.5 text-[10px] text-muted">({shareOfSales}%)</span>
                </span>
              </div>
              <div className="mt-1.5 h-2 w-full bg-paper">
                <div
                  className={`h-full transition-all ${barColor}`}
                  style={{ width: `${Math.max(2, absPct)}%` }}
                />
              </div>
            </div>
          );
        })}
      </div>

      <p className="mt-4 border-t border-line pt-3 text-[11px] leading-relaxed text-muted">
        El subsidio de fletes y las devoluciones explican la brecha invisible que el ERP de costos
        por sí solo no registra.
      </p>
    </div>
  );
}
