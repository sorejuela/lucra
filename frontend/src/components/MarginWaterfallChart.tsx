import { fmtPct, fmtUsd } from "../lib/format";
import type { WaterfallStep } from "../types";

interface MarginWaterfallChartProps {
  waterfall: WaterfallStep[];
}

export function MarginWaterfallChart({ waterfall }: MarginWaterfallChartProps) {
  const startVal = Math.max(1, waterfall[0]?.amount || 1);

  return (
    <div className="flex h-full flex-col justify-between rounded-xl border border-line bg-surface p-5 shadow-card">
      <div>
        <p className="text-xs text-muted">Puente financiero completo</p>
        <h2 className="mt-1 text-base font-medium text-ink">
          Cascada de erosión del margen
        </h2>
      </div>

      <div className="mt-4 space-y-3">
        {waterfall.map((w) => {
          const ratio = Math.max(0.02, Math.min(1, Math.abs(w.amount) / startVal));
          const sharePct = (w.amount / startVal) * 100;
          const isLeakDriver =
            w.amount < 0 && (w.step.includes("Subsidio") || w.step.includes("Devoluciones"));
          const barColor =
            w.type === "start"
              ? "bg-ink"
              : w.type === "end"
              ? w.amount >= 0
                ? "bg-gain"
                : "bg-leak"
              : isLeakDriver
              ? "bg-leak"
              : "bg-[#B5ACA0]";

          return (
            <div key={w.step} className={w.type === "end" ? "border-t border-line pt-3" : ""}>
              <div className="flex items-baseline justify-between gap-2 text-xs">
                <span className={w.type === "end" ? "font-medium text-ink" : "text-secondary"}>
                  {w.step}
                </span>
                <span
                  className={`font-mono tabular-nums ${
                    w.type === "end"
                      ? w.amount >= 0
                        ? "font-medium text-gain"
                        : "font-medium text-leak"
                      : isLeakDriver
                      ? "font-medium text-leak"
                      : "text-ink"
                  }`}
                >
                  {fmtUsd(w.amount)}
                  <span className="ml-2 text-muted">({fmtPct(sharePct)})</span>
                </span>
              </div>
              <div className="mt-2 h-2 w-full overflow-hidden rounded-sm bg-paper">
                <div
                  className={`lucra-bar h-full w-full rounded-sm ${barColor}`}
                  style={{ transform: `scaleX(${ratio})` }}
                />
              </div>
            </div>
          );
        })}
      </div>

      <p className="mt-4 border-t border-line pt-3 text-xs leading-relaxed text-muted">
        El subsidio de fletes y las devoluciones explican la brecha invisible que el ERP de costos
        por sí solo no registra.
      </p>
    </div>
  );
}
