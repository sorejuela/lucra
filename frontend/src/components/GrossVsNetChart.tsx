import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { fmtUsd } from "../lib/format";
import type { SkuMetric } from "../types";

interface GrossVsNetChartProps {
  skus: SkuMetric[];
}

export function GrossVsNetChart({ skus }: GrossVsNetChartProps) {
  const top = skus.slice(0, 8).map((s) => ({
    sku: s.sku_id,
    label: s.product_name,
    grossRevenue: s.gross_revenue,
    apparentMargin: s.apparent_gross_margin,
    realNetMargin: s.real_net_margin,
  }));

  return (
    <div className="rounded-xl border border-line bg-surface p-5 shadow-card">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <div>
          <p className="text-xs text-muted">Top 8 por ventas brutas</p>
          <h2 className="mt-1 text-base font-medium text-ink">
            Margen bruto aparente frente a margen neto real (USD)
          </h2>
        </div>
        <div className="flex items-center gap-4 text-xs text-secondary">
          <span className="inline-flex items-center gap-2">
            <span className="h-2 w-2 rounded-sm bg-[#BEB6A9]" /> Aparente
          </span>
          <span className="inline-flex items-center gap-2">
            <span className="h-2 w-2 rounded-sm bg-gain" /> Neto positivo
          </span>
          <span className="inline-flex items-center gap-2">
            <span className="h-2 w-2 rounded-sm bg-leak" /> Neto negativo
          </span>
        </div>
      </div>

      <div className="mt-4 h-[352px] w-full">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart
            data={top}
            layout="vertical"
            margin={{ top: 4, right: 24, left: 8, bottom: 4 }}
            barGap={3}
          >
            <CartesianGrid
              strokeDasharray="3 3"
              stroke="rgba(31, 27, 22, 0.08)"
              horizontal={false}
            />
            <XAxis
              type="number"
              tickFormatter={(v) => fmtUsd(Number(v))}
              tick={{ fontSize: 12, fill: "#756B5F", fontFamily: "JetBrains Mono" }}
              axisLine={{ stroke: "rgba(31, 27, 22, 0.12)" }}
              tickLine={false}
            />
            <YAxis
              type="category"
              dataKey="label"
              width={256}
              tick={{ fontSize: 12, fill: "#1F1B16", fontFamily: "Plus Jakarta Sans" }}
              axisLine={false}
              tickLine={false}
            />
            <ReferenceLine x={0} stroke="#1F1B16" strokeWidth={1.5} />
            <Tooltip
              cursor={{ fill: "#F7F4EE" }}
              content={({ active, payload }) => {
                if (!active || !payload?.length) return null;
                const d = payload[0].payload;
                return (
                  <div className="rounded-lg border border-line bg-surface p-3 text-xs shadow-float">
                    <p className="font-medium text-ink">
                      {d.sku} · {d.label}
                    </p>
                    <div className="mt-2 space-y-1 font-mono tabular-nums">
                      <p className="text-muted">Ventas brutas: {fmtUsd(d.grossRevenue)}</p>
                      <p className="text-secondary">Margen aparente: {fmtUsd(d.apparentMargin)}</p>
                      <p
                        className={
                          d.realNetMargin < 0 ? "font-medium text-leak" : "font-medium text-gain"
                        }
                      >
                        Margen neto real: {fmtUsd(d.realNetMargin)}
                      </p>
                    </div>
                  </div>
                );
              }}
            />
            <Bar
              dataKey="apparentMargin"
              name="Margen aparente"
              fill="#BEB6A9"
              barSize={10}
              radius={[0, 3, 3, 0]}
            />
            <Bar dataKey="realNetMargin" name="Margen neto real" barSize={10}>
              {top.map((entry) => (
                <Cell
                  key={entry.sku}
                  fill={entry.realNetMargin < 0 ? "#C2352B" : "#0E7459"}
                />
              ))}
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}
