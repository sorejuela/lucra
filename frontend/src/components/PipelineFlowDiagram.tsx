import { fmtDuration, fmtUsd } from "../lib/format";
import type { RunMeta } from "../types";

interface PipelineFlowDiagramProps {
  meta: RunMeta;
}

export function PipelineFlowDiagram({ meta }: PipelineFlowDiagramProps) {
  const isCompleted = meta.status === "COMPLETED";
  const isFailed = meta.status === "FAILED";
  const leak = meta.kpis?.total_margin_leakage ?? 0;
  const snsTriggered = isCompleted && leak >= 5000;
  const quarantined = meta.quality_summary?.quarantined_count ?? 0;
  const validOrders = meta.quality_summary?.valid_orders ?? 0;
  const isBedrock = (meta.brief_source || "").startsWith("bedrock");

  const activeStroke = "#4CC38A";
  const snsStroke = snsTriggered ? "#E5A037" : "rgba(237,237,237,0.16)";
  const directStroke = !snsTriggered && isCompleted ? "#4CC38A" : "rgba(237,237,237,0.16)";
  const endStroke = isFailed ? "#E5484D" : isCompleted ? "#4CC38A" : "rgba(237,237,237,0.22)";

  return (
    <div className="rounded-xl border border-line bg-surface p-5 shadow-card">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <div>
          <h2 className="text-sm font-medium text-ink">
            Flujo ejecutado en AWS Step Functions (<span className="font-mono">lucra-audit-pipeline</span>)
          </h2>
          <p className="mt-1 text-xs text-muted">
            Camino real de esta corrida con tiempos medidos por función Lambda y ramificación condicional a Amazon SNS
          </p>
        </div>
        <span
          className={`rounded-md border px-2 py-1 font-mono text-xs ${
            isFailed
              ? "border-leak/35 bg-leak/10 text-leak"
              : "border-gain/30 bg-gain/10 text-gain"
          }`}
        >
          {isFailed ? "FAILED · MarkFailed" : "SUCCEEDED · AuditComplete"}
        </span>
      </div>

      <div className="mt-4 overflow-x-auto pb-1">
        <svg
          viewBox="0 0 980 245"
          role="img"
          aria-label="Diagrama del pipeline serverless de Lucra en AWS Step Functions"
          className="h-auto w-full min-w-[780px]"
        >
          <defs>
            <marker id="arrow-gain" markerWidth="8" markerHeight="8" refX="7" refY="3" orient="auto">
              <path d="M0,0 L0,6 L7,3 z" fill="#4CC38A" />
            </marker>
            <marker id="arrow-warn" markerWidth="8" markerHeight="8" refX="7" refY="3" orient="auto">
              <path d="M0,0 L0,6 L7,3 z" fill="#E5A037" />
            </marker>
            <marker id="arrow-muted" markerWidth="8" markerHeight="8" refX="7" refY="3" orient="auto">
              <path d="M0,0 L0,6 L7,3 z" fill="rgba(237,237,237,0.28)" />
            </marker>
          </defs>

          {/* Conectores principales */}
          <line x1="126" y1="78" x2="156" y2="78" stroke={activeStroke} strokeWidth="1.75" markerEnd="url(#arrow-gain)" />
          <line x1="304" y1="78" x2="334" y2="78" stroke={activeStroke} strokeWidth="1.75" markerEnd="url(#arrow-gain)" />
          <line x1="482" y1="78" x2="512" y2="78" stroke={activeStroke} strokeWidth="1.75" markerEnd="url(#arrow-gain)" />
          <line x1="666" y1="78" x2="698" y2="78" stroke={activeStroke} strokeWidth="1.75" markerEnd="url(#arrow-gain)" />

          {/* Ramas laterales a S3 quarantine y S3 curated */}
          <line
            x1="230"
            y1="114"
            x2="230"
            y2="164"
            stroke={quarantined > 0 ? "#E5A037" : "rgba(237,237,237,0.2)"}
            strokeWidth="1.5"
            strokeDasharray="4 3"
            markerEnd={quarantined > 0 ? "url(#arrow-warn)" : "url(#arrow-muted)"}
          />
          <line
            x1="408"
            y1="114"
            x2="408"
            y2="164"
            stroke={activeStroke}
            strokeWidth="1.5"
            strokeDasharray="4 3"
            markerEnd="url(#arrow-gain)"
          />
          <line
            x1="589"
            y1="114"
            x2="589"
            y2="164"
            stroke={isBedrock ? activeStroke : "rgba(237,237,237,0.25)"}
            strokeWidth="1.5"
            strokeDasharray="4 3"
            markerEnd={isBedrock ? "url(#arrow-gain)" : "url(#arrow-muted)"}
          />

          {/* Ramas desde Choice (rombo en cx=748, cy=78) */}
          {/* Rama Sí -> PublishMarginAlert (arriba) */}
          <path
            d="M 796 78 L 826 78 L 826 48 L 842 48"
            fill="none"
            stroke={snsStroke}
            strokeWidth={snsTriggered ? "2" : "1.4"}
            markerEnd={snsTriggered ? "url(#arrow-warn)" : "url(#arrow-muted)"}
          />
          {/* PublishMarginAlert -> AuditComplete */}
          <path
            d="M 906 84 L 906 154"
            fill="none"
            stroke={snsStroke}
            strokeWidth={snsTriggered ? "1.75" : "1.2"}
            markerEnd={snsTriggered ? "url(#arrow-warn)" : "url(#arrow-muted)"}
          />
          {/* Rama No -> AuditComplete (directo) */}
          <path
            d="M 748 118 L 748 190 L 842 190"
            fill="none"
            stroke={directStroke}
            strokeWidth={!snsTriggered && isCompleted ? "2" : "1.4"}
            markerEnd={!snsTriggered && isCompleted ? "url(#arrow-gain)" : "url(#arrow-muted)"}
          />

          {/* Nodo 0: S3 raw/ */}
          <g>
            <rect x="12" y="42" width="114" height="72" rx="10" fill="#141415" stroke="rgba(237,237,237,0.16)" />
            <text x="24" y="64" fill="#85858B" fontSize="10" fontFamily="JetBrains Mono, monospace">AMAZON S3</text>
            <text x="24" y="83" fill="#EDEDED" fontSize="12" fontWeight="500">raw/ (4 fuentes)</text>
            <text x="24" y="101" fill="#A1A1A6" fontSize="10" fontFamily="JetBrains Mono, monospace">
              {meta.finops?.usage_metrics?.raw_kb ? `${meta.finops.usage_metrics.raw_kb} KB` : "CSV + JSON"}
            </text>
          </g>

          {/* Nodo 1: ValidateAndClean */}
          <g>
            <rect x="158" y="42" width="146" height="72" rx="10" fill="#141415" stroke={activeStroke} strokeOpacity="0.65" />
            <text x="170" y="64" fill="#4CC38A" fontSize="10" fontFamily="JetBrains Mono, monospace">PASO 1 · LAMBDA</text>
            <text x="170" y="83" fill="#EDEDED" fontSize="12" fontWeight="500">ValidateAndClean</text>
            <text x="170" y="101" fill="#A1A1A6" fontSize="10" fontFamily="JetBrains Mono, monospace">
              {meta.etl_ms ? fmtDuration(meta.etl_ms) : "ETL calidad"}
            </text>
          </g>

          {/* Subnodo 1b: S3 quarantine/ */}
          <g>
            <rect
              x="158"
              y="166"
              width="146"
              height="56"
              rx="10"
              fill="#141415"
              stroke={quarantined > 0 ? "rgba(229,160,55,0.55)" : "rgba(237,237,237,0.14)"}
            />
            <text x="170" y="187" fill={quarantined > 0 ? "#E5A037" : "#85858B"} fontSize="10" fontFamily="JetBrains Mono, monospace">
              S3 QUARANTINE/
            </text>
            <text x="170" y="206" fill="#EDEDED" fontSize="10" fontFamily="JetBrains Mono, monospace">
              {quarantined} anomalías aisladas
            </text>
          </g>

          {/* Nodo 2: AnalyzeMargins */}
          <g>
            <rect x="336" y="42" width="146" height="72" rx="10" fill="#141415" stroke={activeStroke} strokeOpacity="0.65" />
            <text x="348" y="64" fill="#4CC38A" fontSize="10" fontFamily="JetBrains Mono, monospace">PASO 2 · LAMBDA</text>
            <text x="348" y="83" fill="#EDEDED" fontSize="12" fontWeight="500">AnalyzeMargins</text>
            <text x="348" y="101" fill="#A1A1A6" fontSize="10" fontFamily="JetBrains Mono, monospace">
              {meta.analytics_ms ? fmtDuration(meta.analytics_ms) : `${validOrders} órdenes`}
            </text>
          </g>

          {/* Subnodo 2b: S3 curated + DynamoDB */}
          <g>
            <rect x="336" y="166" width="146" height="56" rx="10" fill="#141415" stroke="rgba(76,195,138,0.4)" />
            <text x="348" y="187" fill="#4CC38A" fontSize="10" fontFamily="JetBrains Mono, monospace">
              CURATED + DYNAMODB
            </text>
            <text x="348" y="206" fill="#EDEDED" fontSize="10" fontFamily="JetBrains Mono, monospace">
              {validOrders.toLocaleString("en-US")} órdenes limpias
            </text>
          </g>

          {/* Nodo 3: GenerateExecutiveBrief */}
          <g>
            <rect x="514" y="42" width="152" height="72" rx="10" fill="#141415" stroke={activeStroke} strokeOpacity="0.65" />
            <text x="526" y="64" fill="#4CC38A" fontSize="10" fontFamily="JetBrains Mono, monospace">PASO 3 · LAMBDA</text>
            <text x="526" y="83" fill="#EDEDED" fontSize="12" fontWeight="500">ExecutiveBrief</text>
            <text x="526" y="101" fill="#A1A1A6" fontSize="10" fontFamily="JetBrains Mono, monospace">
              {meta.brief_ms ? fmtDuration(meta.brief_ms) : "Bedrock + FinOps"}
            </text>
          </g>

          {/* Subnodo 3b: Amazon Bedrock */}
          <g>
            <rect x="514" y="166" width="152" height="56" rx="10" fill="#141415" stroke="rgba(76,195,138,0.4)" />
            <text x="526" y="187" fill="#4CC38A" fontSize="10" fontFamily="JetBrains Mono, monospace">
              AMAZON BEDROCK
            </text>
            <text x="526" y="206" fill="#EDEDED" fontSize="10" fontFamily="JetBrains Mono, monospace">
              {isBedrock ? "Nova Lite · Verificado" : "Fallback determinístico"}
            </text>
          </g>

          {/* Nodo 4: Choice diamond */}
          <g>
            <polygon
              points="748,38 796,78 748,118 700,78"
              fill="#141415"
              stroke={snsTriggered ? "#E5A037" : "#4CC38A"}
              strokeWidth="1.5"
            />
            <text x="748" y="74" textAnchor="middle" fill="#EDEDED" fontSize="10" fontWeight="500">Choice</text>
            <text x="748" y="88" textAnchor="middle" fill="#A1A1A6" fontSize="9" fontFamily="JetBrains Mono, monospace">
              ≥ $5,000?
            </text>
          </g>

          {/* Etiquetas de ramas Sí / No */}
          <text
            x="820"
            y="34"
            textAnchor="end"
            fill={snsTriggered ? "#E5A037" : "#85858B"}
            fontSize="10"
            fontFamily="JetBrains Mono, monospace"
          >
            Sí ({fmtUsd(leak)})
          </text>
          <text x="756" y="148" fill={!snsTriggered ? "#4CC38A" : "#85858B"} fontSize="10" fontFamily="JetBrains Mono, monospace">
            No
          </text>

          {/* Nodo 5: PublishMarginAlert (Amazon SNS) */}
          <g opacity={snsTriggered ? 1 : 0.45}>
            <rect
              x="844"
              y="14"
              width="124"
              height="70"
              rx="10"
              fill={snsTriggered ? "rgba(229,160,55,0.10)" : "#141415"}
              stroke={snsStroke}
            />
            <text x="854" y="36" fill={snsTriggered ? "#E5A037" : "#85858B"} fontSize="10" fontFamily="JetBrains Mono, monospace">
              AMAZON SNS
            </text>
            <text x="854" y="54" fill="#EDEDED" fontSize="11" fontWeight="500">PublishAlert</text>
            <text x="854" y="71" fill="#A1A1A6" fontSize="9.5" fontFamily="JetBrains Mono, monospace">
              {snsTriggered ? "Alerta enviada" : "Omitida"}
            </text>
          </g>

          {/* Nodo 6: AuditComplete */}
          <g>
            <rect
              x="844"
              y="156"
              width="124"
              height="66"
              rx="10"
              fill={isCompleted ? "rgba(76,195,138,0.10)" : "#141415"}
              stroke={endStroke}
            />
            <text x="854" y="178" fill={endStroke} fontSize="10" fontFamily="JetBrains Mono, monospace">
              FIN DE FLUJO
            </text>
            <text x="854" y="197" fill="#EDEDED" fontSize="11.5" fontWeight="500">
              {isFailed ? "MarkFailed" : "AuditComplete"}
            </text>
            <text x="854" y="213" fill="#A1A1A6" fontSize="9.5" fontFamily="JetBrains Mono, monospace">
              {fmtDuration(meta.duration_ms)} total
            </text>
          </g>
        </svg>
      </div>
    </div>
  );
}
