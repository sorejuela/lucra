import { useMemo, useState } from "react";
import { fmtPct, fmtUsd } from "../lib/format";
import type { CarrierRegionCell, RootCauseCode, SkuMetric } from "../types";

interface RootCauseSectionProps {
  skus: SkuMetric[];
  matrix: CarrierRegionCell[];
}

const CAUSE_FILTERS: { id: "ALL" | RootCauseCode; label: string }[] = [
  { id: "ALL", label: "Todos los SKUs" },
  { id: "CARRIER_DELAY_RETURNS", label: "Retraso transportadora" },
  { id: "PRODUCT_DEFECT", label: "Falla / Empaque" },
  { id: "SHIPPING_SUBSIDY", label: "Subsidio de envío" },
  { id: "HEALTHY", label: "Saludables" },
];

export function RootCauseSection({ skus, matrix }: RootCauseSectionProps) {
  const [causeFilter, setCauseFilter] = useState<"ALL" | RootCauseCode>("ALL");
  const [routeFilter, setRouteFilter] = useState<string | null>(null);

  const carriers = useMemo(
    () => Array.from(new Set(matrix.map((m) => m.carrier))).sort(),
    [matrix]
  );
  const regions = ["Norte", "Centro", "Sur", "Caribe"].filter((r) =>
    matrix.some((m) => m.region === r)
  );

  const cellMap = useMemo(() => {
    const map = new Map<string, CarrierRegionCell>();
    for (const c of matrix) {
      map.set(`${c.carrier}|${c.region}`, c);
    }
    return map;
  }, [matrix]);

  const filteredSkus = useMemo(() => {
    return skus.filter((s) => {
      if (causeFilter !== "ALL" && s.root_cause !== causeFilter) return false;
      if (routeFilter) {
        const [car, reg] = routeFilter.split("|");
        if (!s.dominant_carrier_region.includes(car) && !s.dominant_carrier_region.includes(reg)) {
          return false;
        }
      }
      return true;
    });
  }, [skus, causeFilter, routeFilter]);

  return (
    <section className="space-y-6 pt-4">
      <div>
        <p className="text-[11px] font-mono uppercase tracking-[0.14em] text-muted">
          Diagnóstico de causa raíz
        </p>
        <h2 className="mt-1 font-serif text-3xl text-ink">
          ¿Dónde se rompe exactamente el margen?
        </h2>
      </div>

      {/* Matriz Transportadora x Región */}
      <div className="border border-line bg-surface p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-bold text-ink">
              Matriz Transportadora × Región
            </h3>
            <p className="text-xs text-muted">
              Haz clic en cualquier celda para filtrar productos afectados en esa ruta.
            </p>
          </div>
          {routeFilter && (
            <button
              type="button"
              onClick={() => setRouteFilter(null)}
              className="border border-line bg-paper px-2.5 py-1 text-xs font-mono text-ink hover:border-ink"
            >
              Filtro ruta: {routeFilter.replace("|", " · ")} ×
            </button>
          )}
        </div>

        <div className="mt-4 overflow-x-auto">
          <table className="w-full border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-line text-[11px] font-mono uppercase text-muted">
                <th className="py-2 pr-4">Transportadora</th>
                {regions.map((reg) => (
                  <th key={reg} className="px-3 py-2">
                    {reg}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {carriers.map((carrier) => (
                <tr key={carrier} className="border-b border-line/70">
                  <td className="py-3 pr-4 font-semibold text-ink">{carrier}</td>
                  {regions.map((reg) => {
                    const key = `${carrier}|${reg}`;
                    const cell = cellMap.get(key);
                    if (!cell) {
                      return (
                        <td key={key} className="px-3 py-3 text-muted">
                          —
                        </td>
                      );
                    }
                    const selected = routeFilter === key;
                    const bad = cell.is_losing || cell.real_margin_pct < 0;
                    return (
                      <td key={key} className="p-1.5">
                        <button
                          type="button"
                          onClick={() => setRouteFilter(selected ? null : key)}
                          className={`w-full border p-2.5 text-left transition ${
                            selected
                              ? "border-ink bg-paper"
                              : bad
                              ? "border-leak/35 bg-leak/[0.06] hover:border-leak"
                              : "border-line bg-paper/40 hover:border-ink/50"
                          }`}
                        >
                          <div className="flex items-baseline justify-between gap-2">
                            <span
                              className={`whitespace-nowrap font-mono text-sm font-semibold tabular-nums ${
                                cell.real_net_margin < 0 ? "text-leak" : "text-gain"
                              }`}
                            >
                              {fmtPct(cell.real_margin_pct)}
                            </span>
                            <span className="whitespace-nowrap font-mono text-[10px] text-muted">
                              {cell.orders} env.
                            </span>
                          </div>
                          <div className="mt-1 flex items-center justify-between gap-2 text-[10px] font-mono text-muted">
                            <span className={`whitespace-nowrap ${cell.late_rate_pct >= 25 ? "font-semibold text-leak" : ""}`}>
                              Tarde {cell.late_rate_pct}%
                            </span>
                            <span className="whitespace-nowrap">Dev. {cell.return_rate_pct}%</span>
                          </div>
                        </button>
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Libro mayor por SKU */}
      <div className="border border-line bg-surface p-5">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line pb-4">
          <h3 className="text-sm font-bold text-ink">
            Libro mayor de rentabilidad por SKU ({filteredSkus.length})
          </h3>
          <div className="flex flex-wrap gap-1.5">
            {CAUSE_FILTERS.map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => setCauseFilter(f.id)}
                className={`border px-2.5 py-1 text-xs font-medium transition ${
                  causeFilter === f.id
                    ? "border-ink bg-ink text-paper"
                    : "border-line bg-paper text-muted hover:text-ink"
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>
        </div>

        <div className="mt-3 overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-line text-[11px] font-mono uppercase text-muted">
                <th className="py-2.5 pr-3">SKU / Producto</th>
                <th className="px-2 py-2.5 text-right">Ventas</th>
                <th className="px-2 py-2.5 text-right">M. Aparente</th>
                <th className="px-2 py-2.5 text-right">Flete + Dev.</th>
                <th className="px-2 py-2.5 text-right">M. Neto Real</th>
                <th className="px-3 py-2.5">Diagnóstico</th>
                <th className="py-2.5 pl-2">Acción sugerida</th>
              </tr>
            </thead>
            <tbody>
              {filteredSkus.map((s) => {
                const isLoss = s.real_net_margin < 0;
                const badgeStyle =
                  s.root_cause === "HEALTHY"
                    ? "border-gain/30 bg-gain/10 text-gain"
                    : "border-leak/30 bg-leak/10 text-leak";

                return (
                  <tr key={s.sku_id} className="border-b border-line/70 align-top">
                    <td className="py-3 pr-3">
                      <p className="font-semibold text-ink">{s.product_name}</p>
                      <p className="font-mono text-[11px] text-muted">
                        {s.sku_id} · {s.orders} órd. · {s.dominant_carrier_region}
                      </p>
                    </td>
                    <td className="px-2 py-3 text-right font-mono tabular-nums text-ink">
                      {fmtUsd(s.gross_revenue)}
                    </td>
                    <td className="px-2 py-3 text-right font-mono tabular-nums text-muted">
                      {fmtUsd(s.apparent_gross_margin)}
                    </td>
                    <td className="px-2 py-3 text-right font-mono tabular-nums text-leak">
                      -{fmtUsd(s.shipping_subsidy + s.return_cost)}
                    </td>
                    <td
                      className={`px-2 py-3 text-right font-mono font-semibold tabular-nums ${
                        isLoss ? "text-leak" : "text-gain"
                      }`}
                    >
                      {fmtUsd(s.real_net_margin)}
                      <span className="block text-[10px] font-normal text-muted">
                        {fmtPct(s.real_margin_pct)}
                      </span>
                    </td>
                    <td className="px-3 py-3">
                      <span
                        className={`inline-block border px-2 py-0.5 text-[10px] font-mono font-semibold ${badgeStyle}`}
                      >
                        {s.root_cause_label}
                      </span>
                    </td>
                    <td className="py-3 pl-2 text-[11px] leading-relaxed text-muted">
                      {s.recommended_action}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </section>
  );
}
