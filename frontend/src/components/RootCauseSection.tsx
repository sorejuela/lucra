import { useMemo, useState } from "react";
import { fmtPct, fmtUsd } from "../lib/format";
import type { CarrierRegionCell, RootCauseCode, SkuMetric } from "../types";

interface RootCauseSectionProps {
  skus: SkuMetric[];
  matrix: CarrierRegionCell[];
  highlightedSkuId?: string | null;
  onClearHighlight?: () => void;
}

const CAUSE_FILTERS: { id: "ALL" | RootCauseCode; label: string }[] = [
  { id: "ALL", label: "Todos los SKUs" },
  { id: "CARRIER_DELAY_RETURNS", label: "Retraso transportadora" },
  { id: "PRODUCT_DEFECT", label: "Falla / Empaque" },
  { id: "SHIPPING_SUBSIDY", label: "Subsidio de envío" },
  { id: "HEALTHY", label: "Saludables" },
];

export function RootCauseSection({
  skus,
  matrix,
  highlightedSkuId,
  onClearHighlight,
}: RootCauseSectionProps) {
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
        if (!s.dominant_carrier_region.includes(car) || !s.dominant_carrier_region.includes(reg)) {
          return false;
        }
      }
      return true;
    });
  }, [skus, causeFilter, routeFilter]);

  return (
    <section className="space-y-6">
      <div>
        <h1 className="text-3xl font-medium tracking-[-0.02em] text-ink">
          ¿Dónde se rompe exactamente el margen?
        </h1>
        <p className="mt-2 text-sm text-secondary">
          Cruce de rentabilidad real por transportadora, región y SKU
        </p>
      </div>

      {/* Matriz Transportadora x Región */}
      <div className="rounded-xl border border-line bg-surface p-5 shadow-card">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-medium text-ink">Matriz transportadora × región</h2>
            <p className="mt-1 text-xs text-muted">
              Haz clic en una celda para filtrar los productos afectados en esa ruta
            </p>
          </div>
          {routeFilter && (
            <button
              type="button"
              onClick={() => setRouteFilter(null)}
              className="rounded-lg border border-line bg-raised px-3 py-1 text-xs font-mono text-ink transition-colors duration-150 hover:border-ink/30 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink/25"
            >
              Filtro ruta: {routeFilter.replace("|", " · ")} ×
            </button>
          )}
        </div>

        <div className="mt-4 overflow-x-auto">
          <table className="w-full border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-line text-xs text-muted">
                <th className="py-2 pr-4 font-medium">Transportadora</th>
                {regions.map((reg) => (
                  <th key={reg} className="px-2 py-2 font-medium">
                    {reg}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {carriers.map((carrier) => (
                <tr key={carrier} className="border-b border-line">
                  <td className="py-3 pr-4 font-medium text-ink">{carrier}</td>
                  {regions.map((reg) => {
                    const key = `${carrier}|${reg}`;
                    const cell = cellMap.get(key);
                    if (!cell) {
                      return (
                        <td key={key} className="px-2 py-3 text-muted">
                          —
                        </td>
                      );
                    }
                    const selected = routeFilter === key;
                    const bad = cell.is_losing || cell.real_margin_pct < 0;
                    return (
                      <td key={key} className="p-2">
                        <button
                          type="button"
                          onClick={() => setRouteFilter(selected ? null : key)}
                          className={`w-full rounded-lg border p-3 text-left transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink/25 ${
                            selected
                              ? "border-ink/40 bg-raised shadow-raised"
                              : bad
                              ? "border-leak/30 bg-leak/[0.08] hover:border-leak/50"
                              : "border-line bg-canvas/70 hover:bg-raised/60"
                          }`}
                        >
                          <div className="flex items-baseline justify-between gap-2">
                            <span
                              className={`whitespace-nowrap font-mono text-sm font-medium tabular-nums ${
                                cell.real_net_margin < 0 ? "text-leak" : "text-gain"
                              }`}
                            >
                              {fmtPct(cell.real_margin_pct)}
                            </span>
                            <span className="whitespace-nowrap font-mono text-xs text-muted">
                              {cell.orders} env.
                            </span>
                          </div>
                          <div className="mt-2 flex items-center justify-between gap-2 font-mono text-xs text-secondary">
                            <span
                              className={`whitespace-nowrap ${
                                cell.late_rate_pct >= 25 ? "font-medium text-leak" : ""
                              }`}
                            >
                              Tarde {fmtPct(cell.late_rate_pct)}
                            </span>
                            <span className="whitespace-nowrap">
                              Dev. {fmtPct(cell.return_rate_pct)}
                            </span>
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
      <div className="rounded-xl border border-line bg-surface p-5 shadow-card">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line pb-4">
          <div className="flex items-center gap-3">
            <h2 className="text-sm font-medium text-ink">
              Libro mayor de rentabilidad por SKU ({filteredSkus.length})
            </h2>
            {highlightedSkuId && onClearHighlight && (
              <button
                type="button"
                onClick={onClearHighlight}
                className="rounded-md border border-line bg-raised px-2 py-1 font-mono text-xs text-ink"
              >
                Enfocado: {highlightedSkuId} ×
              </button>
            )}
          </div>
          <div className="flex flex-wrap gap-2">
            {CAUSE_FILTERS.map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => setCauseFilter(f.id)}
                className={`h-8 rounded-lg border px-3 text-xs font-medium transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink/25 ${
                  causeFilter === f.id
                    ? "border-line bg-raised text-ink shadow-raised"
                    : "border-transparent bg-canvas text-secondary hover:bg-raised/60 hover:text-ink"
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
              <tr className="border-b border-line text-xs text-muted">
                <th className="py-3 pr-3 font-medium">SKU / Producto</th>
                <th className="px-3 py-3 text-right font-medium">Ventas</th>
                <th className="px-3 py-3 text-right font-medium">Margen aparente</th>
                <th className="px-3 py-3 text-right font-medium">Flete y dev.</th>
                <th className="px-3 py-3 text-right font-medium">Margen neto real</th>
                <th className="px-3 py-3 font-medium">Diagnóstico</th>
                <th className="py-3 pl-3 font-medium">Acción sugerida</th>
              </tr>
            </thead>
            <tbody>
              {filteredSkus.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-4 py-8 text-center">
                    <p className="text-xs text-secondary">
                      Ningún SKU tiene esta combinación exacta de ruta y causa raíz como foco dominante.
                    </p>
                    <button
                      type="button"
                      onClick={() => {
                        setRouteFilter(null);
                        setCauseFilter("ALL");
                      }}
                      className="mt-3 inline-flex h-8 items-center rounded-lg border border-line bg-raised px-3 text-xs font-medium text-ink shadow-raised transition-colors duration-150 hover:bg-raised/70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink/25"
                    >
                      Limpiar filtros
                    </button>
                  </td>
                </tr>
              ) : (
                filteredSkus.map((s) => {
                  const isLoss = s.real_net_margin < 0;
                  const isHighlighted = highlightedSkuId === s.sku_id;
                  const badgeStyle =
                    s.root_cause === "HEALTHY"
                      ? "border-gain/25 bg-gain/10 text-gain"
                      : "border-leak/25 bg-leak/10 text-leak";

                  return (
                    <tr
                      key={s.sku_id}
                      className={`border-b border-line align-top transition-colors duration-150 ${
                        isHighlighted ? "bg-raised" : "hover:bg-raised/50"
                      }`}
                    >
                      <td className="py-3 pr-3">
                        <p className="font-medium text-ink">{s.product_name}</p>
                        <p className="mt-1 font-mono text-xs text-muted">
                          {s.sku_id} · {s.orders} órd. · {s.dominant_carrier_region}
                        </p>
                      </td>
                      <td className="px-3 py-3 text-right font-mono tabular-nums text-ink">
                        {fmtUsd(s.gross_revenue)}
                      </td>
                      <td className="px-3 py-3 text-right font-mono tabular-nums text-secondary">
                        {fmtUsd(s.apparent_gross_margin)}
                      </td>
                      <td className="px-3 py-3 text-right font-mono tabular-nums text-leak">
                        -{fmtUsd(s.shipping_subsidy + s.return_cost)}
                      </td>
                      <td
                        className={`px-3 py-3 text-right font-mono font-medium tabular-nums ${
                          isLoss ? "text-leak" : "text-gain"
                        }`}
                      >
                        {fmtUsd(s.real_net_margin)}
                        <span className="mt-1 block text-xs font-normal text-muted">
                          {fmtPct(s.real_margin_pct)}
                        </span>
                      </td>
                      <td className="px-3 py-3">
                        <span
                          className={`inline-block rounded-md border px-2 py-1 text-xs font-medium ${badgeStyle}`}
                        >
                          {s.root_cause_label}
                        </span>
                      </td>
                      <td className="py-3 pl-3 text-xs leading-relaxed text-secondary">
                        {s.recommended_action}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
    </section>
  );
}
