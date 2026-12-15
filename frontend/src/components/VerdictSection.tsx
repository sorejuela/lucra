import { ArrowRight } from "lucide-react";
import { fmtPct, fmtUsd, fmtUsdExact } from "../lib/format";
import type { RunDetail, RunMeta } from "../types";
import { MarginDivergenceChart } from "./MarginDivergenceChart";
import { MarginWaterfallChart } from "./MarginWaterfallChart";
import { ShippingSlipObject } from "./ShippingSlipObject";
import type { ActiveTab } from "./Sidebar";

interface VerdictSectionProps {
  meta: RunMeta;
  detail: RunDetail;
  onNavigateTab: (tab: ActiveTab) => void;
  onInspectSku: (skuId: string) => void;
  onOpenNewAudit: () => void;
}

export function VerdictSection({
  meta,
  detail,
  onNavigateTab,
  onInspectSku,
  onOpenNewAudit,
}: VerdictSectionProps) {
  const kpis = meta.kpis!;
  const leaking = detail.skus.filter((s) => s.real_net_margin < 0);
  const topSku = leaking[0] || detail.skus[0];
  const worstRoute = detail.carrier_region_matrix[0];
  const q = meta.quality_summary;
  const isCustom = meta.scenario === "custom_upload";

  const titleLine =
    leaking.length > 0 && topSku
      ? `Vendes ${fmtUsd(kpis.gross_revenue)}, pero ${leaking.length} productos estrella pierden ${fmtUsd(
          kpis.total_margin_leakage
        )} netos`
      : `Operación saludable: ${fmtUsd(kpis.real_net_margin)} de margen neto real`;

  return (
    <section className="space-y-5">
      {/* Banda de contexto inmediato: explica el producto en 3 segundos */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-line bg-surface/60 px-4 py-3">
        <p className="text-xs leading-relaxed text-secondary">
          <span className="font-medium text-ink">Qué hace Lucra:</span> cruza 4 fuentes de tu
          tienda (<span className="font-mono text-ink">Ventas CSV</span>,{" "}
          <span className="font-mono text-ink">Costos ERP</span>,{" "}
          <span className="font-mono text-ink">Envíos</span> y{" "}
          <span className="font-mono text-ink">Devoluciones</span>) en AWS para revelar qué
          productos estrella pierden margen real
        </p>
        <div className="flex shrink-0 items-center gap-3">
          <span className="rounded-md border border-line bg-canvas px-2 py-1 font-mono text-[11px] text-muted">
            {isCustom ? "Lote propio en S3" : "Demo · datos sintéticos"}
          </span>
          <button
            type="button"
            onClick={onOpenNewAudit}
            className="inline-flex items-center gap-1 text-xs font-medium text-ink transition-colors duration-150 hover:text-gain focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink/25"
          >
            <span>Subir tus archivos</span>
            <ArrowRight size={14} strokeWidth={1.5} className="text-secondary" />
          </button>
        </div>
      </div>

      {/* Encabezado limpio estilo consola */}
      <div>
        <h1 className="text-2xl font-medium tracking-[-0.02em] text-ink sm:text-3xl">
          {titleLine}
        </h1>
        <p className="mt-2 text-sm text-secondary">
          {kpis.orders_count.toLocaleString("en-US")} órdenes auditadas en 4 fuentes · Margen
          aparente {fmtUsd(kpis.apparent_gross_margin)} ({fmtPct(kpis.apparent_margin_pct)}) frente
          a {fmtUsd(kpis.real_net_margin)} reales ({fmtPct(kpis.real_margin_pct)})
        </p>
      </div>

      {/* Fila de KPIs asimétrica: holgura para guía táctil y tarjetas equilibradas */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        {topSku && (
          <div className="relative flex min-h-[156px] items-center justify-between gap-4 overflow-hidden rounded-xl border border-line bg-surface p-5 shadow-card lg:col-span-6">
            <div className="z-10 min-w-0 flex-1 pr-2">
              <p className="text-xs text-muted">
                {topSku.real_net_margin < 0 ? "Fuga en producto #1" : "Producto líder"}
              </p>
              <p
                className={`mt-2 font-mono text-[32px] font-medium leading-none tabular-nums ${
                  topSku.real_net_margin < 0 ? "text-leak" : "text-gain"
                }`}
              >
                {fmtUsd(topSku.real_net_margin)}
              </p>
              <p className="mt-3 truncate text-sm font-medium text-ink">
                {topSku.product_name}
              </p>
              <p className="mt-1 text-xs text-secondary">
                {fmtUsd(topSku.gross_revenue)} en ventas · {fmtUsd(topSku.apparent_gross_margin)}{" "}
                aparentes
              </p>
            </div>

            <div className="-mr-2 hidden shrink-0 sm:block">
              <ShippingSlipObject sku={topSku} />
            </div>
          </div>
        )}

        <div className="flex flex-col justify-center gap-3 rounded-xl border border-line bg-surface p-5 shadow-card lg:col-span-3">
          <div>
            <p className="text-xs text-muted">Margen neto real</p>
            <p
              className={`mt-2 font-mono text-[32px] font-medium leading-none tabular-nums ${
                kpis.real_net_margin >= 0 ? "text-ink" : "text-leak"
              }`}
            >
              {fmtUsd(kpis.real_net_margin)}
            </p>
          </div>
          <div className="space-y-1 border-t border-line pt-3 text-xs">
            <p className="font-mono text-leak">
              -{fmtUsd(kpis.margin_gap_usd)} vs. aparente
            </p>
            <p className="text-secondary">
              {fmtPct(kpis.real_margin_pct)} tras fletes y devoluciones
            </p>
          </div>
        </div>

        <div className="flex flex-col justify-center gap-3 rounded-xl border border-line bg-surface p-5 shadow-card lg:col-span-3">
          <div>
            <p className="text-xs text-muted">Recuperable hoy</p>
            <p className="mt-2 font-mono text-[32px] font-medium leading-none tabular-nums text-gain">
              {fmtUsd(kpis.recoverable_monthly_usd, true)}
            </p>
            <p className="mt-2 text-xs text-secondary">
              Al mes frente al periodo actual
            </p>
          </div>

          <button
            type="button"
            onClick={() => onNavigateTab("simulator")}
            className="inline-flex w-fit items-center gap-2 border-t border-line pt-3 text-xs font-medium text-ink transition-colors duration-150 hover:text-gain focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink/25"
          >
            <span>Abrir simulador</span>
            <ArrowRight size={16} strokeWidth={1.5} className="text-secondary" />
          </button>
        </div>
      </div>

      {/* Gráfica protagonista espejada + cascada financiera */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        <div className="lg:col-span-8">
          <MarginDivergenceChart skus={detail.skus} onSelectSku={onInspectSku} />
        </div>
        <div className="lg:col-span-4">
          <MarginWaterfallChart waterfall={meta.waterfall || []} />
        </div>
      </div>

      {/* Accesos directos a Causa raíz y Trazabilidad AWS */}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        {worstRoute && (
          <div className="flex items-center justify-between gap-4 rounded-xl border border-line bg-surface p-4 shadow-card">
            <div>
              <p className="text-xs text-muted">Ruta logística más crítica</p>
              <p className="mt-1 text-sm font-medium text-ink">
                {worstRoute.carrier} en {worstRoute.region} ({fmtPct(worstRoute.real_margin_pct)})
              </p>
              <p className="mt-1 text-xs text-secondary">
                {fmtPct(worstRoute.late_rate_pct)} entregas tardías ·{" "}
                {fmtPct(worstRoute.return_rate_pct)} devoluciones
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigateTab("routes")}
              className="inline-flex h-9 shrink-0 items-center gap-2 rounded-lg border border-line bg-raised px-3 text-xs font-medium text-ink shadow-raised transition-colors duration-150 hover:bg-raised/70"
            >
              <span>Ver matriz</span>
              <ArrowRight size={16} strokeWidth={1.5} className="text-secondary" />
            </button>
          </div>
        )}

        <div className="flex items-center justify-between gap-4 rounded-xl border border-line bg-surface p-4 shadow-card">
          <div>
            <p className="text-xs text-muted">Gobernanza y FinOps en AWS</p>
            <p className="mt-1 text-sm font-medium text-ink">
              {q?.quarantined_count ?? 0} anomalías en S3 quarantine ·{" "}
              {meta.finops ? fmtUsdExact(meta.finops.total_run_usd) : "$0.0028"} por corrida
            </p>
            <p className="mt-1 text-xs text-secondary">
              {q?.valid_orders.toLocaleString("en-US") || 0} órdenes limpias en Step Functions
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigateTab("aws")}
            className="inline-flex h-9 shrink-0 items-center gap-2 rounded-lg border border-line bg-raised px-3 text-xs font-medium text-ink shadow-raised transition-colors duration-150 hover:bg-raised/70"
          >
            <span>Ver AWS</span>
            <ArrowRight size={16} strokeWidth={1.5} className="text-secondary" />
          </button>
        </div>
      </div>
    </section>
  );
}
