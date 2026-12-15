import { fmtUsd } from "../lib/format";
import type { SkuMetric } from "../types";

interface ShippingSlipObjectProps {
  sku: SkuMetric;
}

const BAR_WIDTHS = [2, 1, 3, 1, 2, 2, 1, 3, 1, 1, 2, 3, 1, 2, 1, 2, 3, 1, 2];

export function ShippingSlipObject({ sku }: ShippingSlipObjectProps) {
  const isLoss = sku.real_net_margin < 0;

  return (
    <div
      aria-hidden="true"
      className="pointer-events-none select-none rounded-xl border border-white/90 p-3 shadow-[0_14px_30px_rgba(15,23,42,0.10),inset_0_1px_0_rgba(255,255,255,0.98)]"
      style={{
        width: "208px",
        transform: "rotate(-4deg)",
        background: "linear-gradient(145deg, rgba(255,255,255,0.92) 0%, rgba(241,247,255,0.78) 100%)",
      }}
    >
      <div className="flex items-center justify-between border-b border-slate-900/10 pb-2">
        <span className="font-mono text-xs font-medium text-ink">{sku.sku_id}</span>
        <span
          className={`rounded px-2 py-0.5 font-mono text-[11px] font-medium ${
            isLoss ? "bg-leak/15 text-leak" : "bg-gain/15 text-gain"
          }`}
        >
          {isLoss ? "Fuga" : "Sano"}
        </span>
      </div>

      <p className="mt-2 truncate text-[11px] text-secondary">{sku.dominant_carrier_region}</p>

      <div className="mt-2.5 space-y-1">
        <div className="flex items-baseline justify-between">
          <span className="text-[11px] text-muted">Aparente (ERP)</span>
          <span className="font-mono text-xs tabular-nums text-secondary">
            {fmtUsd(sku.apparent_gross_margin, true)}
          </span>
        </div>
        <div className="flex items-baseline justify-between">
          <span className="text-[11px] text-muted">Margen real</span>
          <span
            className={`font-mono text-sm font-semibold tabular-nums ${
              isLoss ? "text-leak" : "text-gain"
            }`}
          >
            {fmtUsd(sku.real_net_margin)}
          </span>
        </div>
      </div>

      {/* Código de barras vectorial real de guía de envío */}
      <div className="mt-3 flex items-end gap-[2px] border-t border-slate-900/10 pt-2">
        {BAR_WIDTHS.map((w, idx) => (
          <span
            key={idx}
            className="block h-3.5 bg-ink/75"
            style={{ width: `${w}px`, opacity: idx % 3 === 0 ? 0.85 : 0.45 }}
          />
        ))}
        <span className="ml-auto font-mono text-[11px] text-muted">
          {sku.orders} órd.
        </span>
      </div>
    </div>
  );
}
