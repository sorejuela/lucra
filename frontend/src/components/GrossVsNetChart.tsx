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
    shortName: `${s.sku_id} · ${
      s.product_name.length > 17 ? `${s.product_name.slice(0, 16)}…` : s.product_name
    }`,
    fullName: s.product_name,
    grossRevenue: s.gross_revenue,
    apparentMargin: s.apparent_gross_margin,
    realNetMargin: s.real_net_margin,
  }));

  return (
    <div className="border border-line bg-surface p-5">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <div>
          <p className="text-[11px] font-mono uppercase tracking-[0.12em] text-muted">
            Top 8 por ventas brutas
          </p>
          <h3 className="mt-0.5 text-base font-bold text-ink">
            Margen Bruto Aparente vs. Margen Neto Real (USD)
          </h3>
        </div>
        <div className="flex items-center gap-4 text-[11px] font-mono text-muted">
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 bg-[#2C3038]" /> Aparente
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 bg-gain" /> Neto positivo
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 bg-leak" /> Neto negativo
          </span>
        </div>
      </div>

      <div className="mt-4 h-[330px] w-full">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart
            data={top}
            layout="vertical"
            margin={{ top: 4, right: 20, left: 10, bottom: 4 }}
            barGap={2}
          >
            <CartesianGrid strokeDasharray="3 3" stroke="#E5E2D9" horizontal={false} />
            <XAxis
              type="number"
              tickFormatter={(v) => fmtUsd(Number(v))}
              tick={{ fontSize: 11, fill: "#5C606A", fontFamily: "JetBrains Mono" }}
              axisLine={{ stroke: "#E5E2D9" }}
              tickLine={false}
            />
            <YAxis
              type="category"
              dataKey="shortName"
              width={185}
              tick={{ fontSize: 11, fill: "#141518", fontFamily: "Plus Jakarta Sans" }}
              axisLine={false}
              tickLine={false}
            />
            <ReferenceLine x={0} stroke="#141518" strokeWidth={1} />
            <Tooltip
              cursor={{ fill: "#F6F5F1" }}
              content={({ active, payload }) => {
                if (!active || !payload?.length) return null;
                const d = payload[0].payload;
                return (
                  <div className="border border-line bg-surface p-3 text-xs shadow-sm">
                    <p className="font-bold text-ink">
                      {d.sku} · {d.fullName}
                    </p>
                    <div className="mt-2 space-y-1 font-mono tabular-nums">
                      <p className="text-muted">Ventas brutas: {fmtUsd(d.grossRevenue)}</p>
                      <p className="text-ink">Margen aparente: {fmtUsd(d.apparentMargin)}</p>
                      <p className={d.realNetMargin < 0 ? "font-semibold text-leak" : "font-semibold text-gain"}>
                        Margen neto real: {fmtUsd(d.realNetMargin)}
                      </p>
                    </div>
                  </div>
                );
              }}
            />
            <Bar dataKey="apparentMargin" name="Margen Aparente" fill="#2C3038" barSize={11} />
            <Bar dataKey="realNetMargin" name="Margen Neto Real" barSize={11}>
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
