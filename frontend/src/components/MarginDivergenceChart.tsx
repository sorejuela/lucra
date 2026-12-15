import { useState } from "react";
import { fmtPct, fmtUsd } from "../lib/format";
import type { SkuMetric } from "../types";

interface MarginDivergenceChartProps {
  skus: SkuMetric[];
  onSelectSku: (skuId: string) => void;
}

function shortProductName(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return "";
  const first = words[0];
  if (first.toLowerCase() === "set" && words[1]) {
    return words[1].slice(0, 10);
  }
  if (first.toLowerCase() === "hub" && words[1]) {
    return "Hub USB";
  }
  return first.length > 10 ? `${first.slice(0, 9)}…` : first;
}

function buildSmoothCurve(points: { x: number; y: number }[]): string {
  if (points.length === 0) return "";
  if (points.length === 1) return `M ${points[0].x} ${points[0].y}`;
  let d = `M ${points[0].x} ${points[0].y}`;
  for (let i = 0; i < points.length - 1; i++) {
    const p0 = points[i];
    const p1 = points[i + 1];
    const cx = (p0.x + p1.x) / 2;
    d += ` C ${cx} ${p0.y}, ${cx} ${p1.y}, ${p1.x} ${p1.y}`;
  }
  return d;
}

export function MarginDivergenceChart({ skus, onSelectSku }: MarginDivergenceChartProps) {
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);
  const items = skus.slice(0, 8);

  const W = 760;
  const H = 324;
  const padLeft = 60;
  const padRight = 24;
  const padTop = 20;
  const padBottom = 58;
  const plotW = W - padLeft - padRight;
  const plotH = H - padTop - padBottom;

  const maxPos = Math.max(
    1000,
    ...items.map((s) => Math.max(s.apparent_gross_margin, s.real_net_margin, 0))
  );
  const rawMinNeg = Math.min(0, ...items.map((s) => s.real_net_margin));
  const yMax = Math.ceil((maxPos * 1.12) / 1000) * 1000;
  const yMin =
    rawMinNeg < 0
      ? Math.floor((rawMinNeg * 1.32) / 1000) * 1000
      : -Math.round(yMax * 0.16);

  const mapY = (val: number) =>
    padTop + ((yMax - val) / Math.max(1, yMax - yMin)) * plotH;
  const zeroY = mapY(0);

  const stepX = plotW / Math.max(1, items.length);
  const points = items.map((s, idx) => {
    const x = padLeft + stepX * idx + stepX / 2;
    return {
      sku: s,
      x,
      apparentY: mapY(s.apparent_gross_margin),
      realY: mapY(s.real_net_margin),
    };
  });

  const apparentCurve = buildSmoothCurve(points.map((p) => ({ x: p.x, y: p.apparentY })));
  const apparentArea =
    points.length > 0
      ? `${apparentCurve} L ${points[points.length - 1].x} ${zeroY} L ${points[0].x} ${zeroY} Z`
      : "";

  const ticks = [yMax, Math.round(yMax * 0.5), 0];
  if (rawMinNeg < 0) {
    ticks.push(yMin);
  }

  const hovered = hoveredIdx !== null ? points[hoveredIdx] : null;

  return (
    <div className="relative rounded-xl border border-line bg-surface p-5 shadow-card">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <div>
          <p className="text-xs text-muted">Top 8 productos por ventas brutas</p>
          <h2 className="mt-1 text-base font-medium text-ink">
            Margen aparente frente a margen neto real
          </h2>
          <p className="mt-1 text-xs text-muted">
            Línea gris: lo que muestra el ERP · Barras: margen real tras fletes y devoluciones (clic para inspeccionar)
          </p>
        </div>
        <div className="flex items-center gap-4 text-xs text-secondary">
          <span className="inline-flex items-center gap-2">
            <span className="h-2 w-3 rounded-sm bg-ink/40" /> Aparente
          </span>
          <span className="inline-flex items-center gap-2">
            <span className="h-2 w-2 rounded-full bg-gain" /> Neto positivo
          </span>
          <span className="inline-flex items-center gap-2">
            <span className="h-2 w-2 rounded-full bg-leak" /> Fuga bajo $0
          </span>
        </div>
      </div>

      {/* Scroll horizontal suave en móvil para conservar legibilidad sin comprimir textos */}
      <div className="relative mt-4 overflow-x-auto pb-1">
        <div className="relative min-w-[640px]">
          <svg
            viewBox={`0 0 ${W} ${H}`}
            className="h-auto w-full select-none overflow-visible"
            role="img"
            aria-label="Comparativa de margen aparente y margen neto real por producto"
          >
            <defs>
              <linearGradient id="lucra-apparent-fill" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#EDEDED" stopOpacity="0.14" />
                <stop offset="100%" stopColor="#EDEDED" stopOpacity="0.01" />
              </linearGradient>
              <linearGradient id="lucra-gain-bar" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#4CC38A" stopOpacity="0.95" />
                <stop offset="100%" stopColor="#4CC38A" stopOpacity="0.25" />
              </linearGradient>
              <linearGradient id="lucra-leak-bar" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#E5484D" stopOpacity="0.45" />
                <stop offset="100%" stopColor="#E5484D" stopOpacity="0.95" />
              </linearGradient>
            </defs>

            {/* Líneas de referencia horizontales */}
            {ticks.map((t) => {
              const y = mapY(t);
              const isZero = t === 0;
              return (
                <g key={t}>
                  <line
                    x1={padLeft}
                    y1={y}
                    x2={W - padRight}
                    y2={y}
                    stroke={isZero ? "rgba(237, 237, 237, 0.42)" : "rgba(237, 237, 237, 0.07)"}
                    strokeWidth={isZero ? 1.5 : 1}
                    strokeDasharray={isZero ? undefined : "3 4"}
                  />
                  <text
                    x={padLeft - 10}
                    y={y + 4}
                    textAnchor="end"
                    fill={isZero ? "#EDEDED" : "#85858B"}
                    fontSize="12"
                    fontFamily="JetBrains Mono, monospace"
                  >
                    {t === 0 ? "$0" : `${t < 0 ? "-" : ""}$${Math.round(Math.abs(t) / 1000)}k`}
                  </text>
                </g>
              );
            })}

            {/* Envolvente de margen aparente */}
            {apparentArea && <path d={apparentArea} fill="url(#lucra-apparent-fill)" />}
            {apparentCurve && (
              <path
                d={apparentCurve}
                fill="none"
                stroke="rgba(237, 237, 237, 0.38)"
                strokeWidth="1.5"
              />
            )}

            {/* Columnas por SKU */}
            {points.map((pt, idx) => {
              const isLoss = pt.sku.real_net_margin < 0;
              const barW = 20;
              const barY = isLoss ? zeroY : pt.realY;
              const barH = Math.max(3, Math.abs(pt.realY - zeroY));
              const isHovered = hoveredIdx === idx;

              return (
                <g
                  key={pt.sku.sku_id}
                  className="cursor-pointer"
                  onMouseEnter={() => setHoveredIdx(idx)}
                  onMouseLeave={() => setHoveredIdx(null)}
                  onClick={() => onSelectSku(pt.sku.sku_id)}
                >
                  <rect
                    x={pt.x - stepX / 2}
                    y={padTop}
                    width={stepX}
                    height={plotH + padBottom}
                    fill={isHovered ? "rgba(237, 237, 237, 0.03)" : "transparent"}
                    rx={6}
                  />

                  <line
                    x1={pt.x}
                    y1={zeroY}
                    x2={pt.x}
                    y2={pt.apparentY}
                    stroke={isHovered ? "rgba(237, 237, 237, 0.45)" : "rgba(237, 237, 237, 0.16)"}
                    strokeWidth={1}
                  />
                  <circle
                    cx={pt.x}
                    cy={pt.apparentY}
                    r={isHovered ? 4 : 3}
                    fill="#A1A1A6"
                  />

                  <rect
                    x={pt.x - barW / 2}
                    y={barY}
                    width={barW}
                    height={barH}
                    rx={3}
                    fill={isLoss ? "url(#lucra-leak-bar)" : "url(#lucra-gain-bar)"}
                    opacity={hoveredIdx !== null && !isHovered ? 0.55 : 1}
                  />

                  {isLoss && (
                    <text
                      x={pt.x}
                      y={barY + barH + 14}
                      textAnchor="middle"
                      fill="#E5484D"
                      fontSize="12"
                      fontWeight="500"
                      fontFamily="JetBrains Mono, monospace"
                    >
                      {fmtUsd(pt.sku.real_net_margin)}
                    </text>
                  )}

                  {/* SKU ID + nombre corto en 2 líneas claras */}
                  <text
                    x={pt.x}
                    y={H - 22}
                    textAnchor="middle"
                    fill={isHovered ? "#EDEDED" : "#A1A1A6"}
                    fontSize="12"
                    fontFamily="JetBrains Mono, monospace"
                  >
                    {pt.sku.sku_id}
                  </text>
                  <text
                    x={pt.x}
                    y={H - 6}
                    textAnchor="middle"
                    fill="#85858B"
                    fontSize="11"
                    fontFamily="Plus Jakarta Sans, sans-serif"
                  >
                    {shortProductName(pt.sku.product_name)}
                  </text>
                </g>
              );
            })}
          </svg>

          {hovered && (
            <div
              className="pointer-events-none absolute top-2 z-20 w-64 rounded-xl border border-line bg-raised p-3 text-xs shadow-float"
              style={{
                left: hovered.x > W * 0.6 ? undefined : `${Math.min(72, (hovered.x / W) * 100)}%`,
                right: hovered.x > W * 0.6 ? "16px" : undefined,
              }}
            >
              <p className="font-medium text-ink">
                {hovered.sku.sku_id} · {hovered.sku.product_name}
              </p>
              <div className="mt-2 space-y-1 font-mono tabular-nums">
                <div className="flex justify-between text-muted">
                  <span>Ventas brutas</span>
                  <span className="text-secondary">{fmtUsd(hovered.sku.gross_revenue)}</span>
                </div>
                <div className="flex justify-between text-muted">
                  <span>Margen aparente</span>
                  <span className="text-ink">{fmtUsd(hovered.sku.apparent_gross_margin)}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-muted">Margen neto real</span>
                  <span
                    className={
                      hovered.sku.real_net_margin < 0
                        ? "font-medium text-leak"
                        : "font-medium text-gain"
                    }
                  >
                    {fmtUsd(hovered.sku.real_net_margin)} ({fmtPct(hovered.sku.real_margin_pct)})
                  </span>
                </div>
              </div>
              <p className="mt-2 border-t border-line pt-2 text-xs text-secondary">
                {hovered.sku.root_cause_label}
              </p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
