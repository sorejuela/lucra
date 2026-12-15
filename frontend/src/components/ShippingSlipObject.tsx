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
      className="pointer-events-none select-none rounded-xl border border-white/15 p-3 shadow-[0_18px_36px_rgba(0,0,0,0.55),inset_0_1px_0_rgba(255,255,255,0.14)]"
      style={{
        width: "208px",
        transform: "rotate(-4deg)",
        background: "linear-gradient(145deg, #2B2B2F 0%, #1B1B1E 58%, #141416 100%)",
      }}
    >
      <div className="flex items-center justify-between border-b border-white/10 pb-2">
        <span className="font-mono text-xs text-ink">{sku.sku_id}</span>
        <span
          className={`rounded px-2 py-0.5 font-mono text-[11px] ${
            isLoss ? "bg-leak/20 text-leak" : "bg-gain/20 text-gain"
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
            className={`font-mono text-sm font-medium tabular-nums ${
              isLoss ? "text-leak" : "text-gain"
            }`}
          >
            {fmtUsd(sku.real_net_margin)}
          </span>
        </div>
      </div>

      {/* Código de barras vectorial real de guía de envío */}
      <div className="mt-3 flex items-end gap-[2px] border-t border-white/10 pt-2">
        {BAR_WIDTHS.map((w, idx) => (
          <span
            key={idx}
            className="block h-3.5 bg-ink/60"
            style={{ width: `${w}px`, opacity: idx % 3 === 0 ? 0.8 : 0.45 }}
          />
        ))}
        <span className="ml-auto font-mono text-[11px] text-muted">
          {sku.orders} órd.
        </span>
      </div>
    </div>
  );
}
