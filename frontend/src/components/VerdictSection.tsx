import { fmtPct, fmtUsd } from "../lib/format";
import type { RunDetail, RunMeta } from "../types";
import { GrossVsNetChart } from "./GrossVsNetChart";
import { MarginWaterfallChart } from "./MarginWaterfallChart";

interface VerdictSectionProps {
  meta: RunMeta;
  detail: RunDetail;
}

export function VerdictSection({ meta, detail }: VerdictSectionProps) {
  const kpis = meta.kpis!;
  const leaking = detail.skus.filter((s) => s.real_net_margin < 0);
  const topLeak = leaking[0];

  const headline =
    leaking.length > 0 && topLeak
      ? `Vendes ${fmtUsd(kpis.gross_revenue)}, pero ${leaking.length} productos estrella destruyen ${fmtUsd(
          kpis.total_margin_leakage
        )} de margen real.`
      : `Operación sana: ${fmtUsd(kpis.gross_revenue)} en ventas generan ${fmtUsd(
          kpis.real_net_margin
        )} de margen neto real.`;

  const subhead =
    leaking.length > 0 && topLeak
      ? `${topLeak.product_name} (${topLeak.sku_id}) lidera en ventas brutas con ${fmtUsd(
          topLeak.gross_revenue
        )} (${fmtUsd(topLeak.apparent_gross_margin)} de margen aparente), pero pierde ${fmtUsd(
          Math.abs(topLeak.real_net_margin)
        )} netos tras fletes y devoluciones en ${topLeak.dominant_carrier_region}.`
      : `La reasignación logística y el umbral de envío mantienen la tasa de devolución en ${fmtPct(
          kpis.return_rate_pct
        )} y entregas tardías en ${fmtPct(kpis.late_delivery_rate_pct)}.`;

  return (
    <section className="space-y-6">
      <div className="border-b border-line pb-6">
        <p className="text-[11px] font-mono uppercase tracking-[0.14em] text-muted">
          Acto 1 · El Veredicto Financiero · {kpis.orders_count.toLocaleString("en-US")} órdenes auditadas
        </p>
        <h1 className="mt-2 max-w-4xl font-serif text-4xl leading-[1.08] tracking-tight text-ink sm:text-5xl">
          {headline}
        </h1>
        <p className="mt-3 max-w-3xl text-sm leading-relaxed text-muted">{subhead}</p>
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <div className="border border-line bg-surface p-4">
          <p className="text-[11px] font-mono uppercase tracking-[0.1em] text-muted">
            Ventas brutas
          </p>
          <p className="mt-2 font-mono text-2xl font-semibold tabular-nums text-ink">
            {fmtUsd(kpis.gross_revenue)}
          </p>
          <p className="mt-1 text-xs text-muted">
            {kpis.units_sold.toLocaleString("en-US")} unidades · 4 fuentes
          </p>
        </div>

        <div className="border border-line bg-surface p-4">
          <p className="text-[11px] font-mono uppercase tracking-[0.1em] text-muted">
            Margen bruto aparente
          </p>
          <p className="mt-2 font-mono text-2xl font-semibold tabular-nums text-ink">
            {fmtUsd(kpis.apparent_gross_margin)}
          </p>
          <p className="mt-1 text-xs text-muted">
            {fmtPct(kpis.apparent_margin_pct)} según ERP de costos
          </p>
        </div>

        <div className="border border-line bg-surface p-4">
          <div className="flex items-center justify-between gap-2">
            <p className="text-[11px] font-mono uppercase tracking-[0.1em] text-muted">
              Margen neto real
            </p>
            <span className="border border-leak/30 bg-leak/10 px-1.5 py-0.5 text-[10px] font-mono font-semibold text-leak">
              -{fmtUsd(kpis.margin_gap_usd)} brecha
            </span>
          </div>
          <p
            className={`mt-2 font-mono text-2xl font-semibold tabular-nums ${
              kpis.real_net_margin >= 0 ? "text-ink" : "text-leak"
            }`}
          >
            {fmtUsd(kpis.real_net_margin)}
          </p>
          <p className="mt-1 text-xs text-muted">
            {fmtPct(kpis.real_margin_pct)} tras flete, pasarela y devoluciones
          </p>
        </div>

        <div className="border border-gain/40 bg-gain/[0.06] p-4">
          <p className="text-[11px] font-mono uppercase tracking-[0.1em] text-gain">
            Recuperable hoy
          </p>
          <p className="mt-2 font-mono text-2xl font-semibold tabular-nums text-gain">
            {fmtUsd(kpis.recoverable_monthly_usd, true)}
          </p>
          <p className="mt-1 text-xs text-muted">
            Al mes activando palancas recomendadas
          </p>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        <div className="lg:col-span-7">
          <GrossVsNetChart skus={detail.skus} />
        </div>
        <div className="lg:col-span-5">
          <MarginWaterfallChart waterfall={meta.waterfall || []} />
        </div>
      </div>
    </section>
  );
}
