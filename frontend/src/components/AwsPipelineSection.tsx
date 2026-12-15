import { useState } from "react";
import { ChevronDown, ChevronUp } from "lucide-react";
import { fmtDuration, fmtPct, fmtUsd, fmtUsdExact } from "../lib/format";
import type { QuarantineIssue, RunMeta } from "../types";
import { PipelineFlowDiagram } from "./PipelineFlowDiagram";

interface AwsPipelineSectionProps {
  meta: RunMeta;
  quarantineSample: QuarantineIssue[];
}

export function AwsPipelineSection({ meta, quarantineSample }: AwsPipelineSectionProps) {
  const [showQuarantine, setShowQuarantine] = useState(true);
  const q = meta.quality_summary;
  const finops = meta.finops;

  const briefLabel = meta.brief_source
    ? meta.brief_source.startsWith("bedrock")
      ? meta.brief_source.includes("lite")
        ? "Amazon Bedrock · Nova Lite"
        : "Amazon Bedrock · Nova Micro"
      : "Motor determinístico"
    : "No generado";

  return (
    <section className="space-y-6">
      <div>
        <h1 className="text-3xl font-medium tracking-[-0.02em] text-ink">
          Linaje, calidad de datos y eficiencia FinOps
        </h1>
        <p className="mt-2 text-sm text-secondary">
          Trazabilidad de la ejecución en AWS Step Functions y registros aislados en S3 quarantine
        </p>
      </div>

      {/* 4 nodos reales del pipeline — todas en superficie uniforme */}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-4">
        <div className="rounded-xl border border-line bg-surface p-5 shadow-card">
          <p className="text-xs font-mono text-muted">01 · Amazon S3 (raw/)</p>
          <p className="mt-2 text-sm font-medium text-ink">4 fuentes heterogéneas</p>
          <p className="mt-2 font-mono text-xs text-secondary">
            {q?.total_raw_records.toLocaleString("en-US") || 0} registros en CSV y JSON
          </p>
        </div>

        <div className="rounded-xl border border-line bg-surface p-5 shadow-card">
          <p className="text-xs font-mono text-muted">02 · Step Functions + S3</p>
          <p className="mt-2 text-sm font-medium text-ink">
            Calidad: {fmtPct(q?.quality_score_pct ?? 100)}
          </p>
          <p className="mt-2 font-mono text-xs text-warn">
            {q?.quarantined_count ?? 0} aisladas · {q?.normalized_fields ?? 0} normalizadas
          </p>
        </div>

        <div className="rounded-xl border border-line bg-surface p-5 shadow-card">
          <p className="text-xs font-mono text-muted">03 · Lambda arm64 + DynamoDB</p>
          <p className="mt-2 text-sm font-medium text-ink">
            {q?.valid_orders.toLocaleString("en-US") || 0} órdenes unificadas
          </p>
          <p className="mt-2 font-mono text-xs text-secondary">
            Latencia total: {fmtDuration(meta.duration_ms)}
          </p>
        </div>

        <div className="rounded-xl border border-line bg-surface p-5 shadow-card">
          <p className="text-xs font-mono text-muted">04 · FinOps serverless</p>
          <p className="mt-2 font-mono text-lg font-medium tabular-nums text-gain">
            {finops ? fmtUsdExact(finops.total_run_usd) : "$0.0016"}{" "}
            <span className="text-xs font-normal text-secondary">/ corrida</span>
          </p>
          <p className="mt-2 text-xs text-secondary">
            vs. {fmtUsd(finops?.traditional_bi_monthly_usd ?? 185)}/mes en servidor BI 24/7
          </p>
        </div>
      </div>

      {/* Diagrama vivo del flujo ejecutado en Step Functions */}
      <PipelineFlowDiagram meta={meta} />

      {/* Identificadores y linaje verificable de ejecución en AWS */}
      <div className="rounded-xl border border-line bg-surface p-5 shadow-card">
        <h2 className="text-sm font-medium text-ink">Identificadores y linaje de ejecución</h2>
        <p className="mt-1 text-xs text-muted">
          Referencias trazables en Amazon DynamoDB, AWS Step Functions y Amazon S3 (sin datos sensibles)
        </p>
        <dl className="mt-4 grid grid-cols-1 gap-3 font-mono text-xs md:grid-cols-2">
          <div className="rounded-lg border border-line bg-canvas p-3">
            <dt className="text-muted">Run ID</dt>
            <dd className="mt-1 break-all text-ink">{meta.run_id}</dd>
          </div>
          <div className="rounded-lg border border-line bg-canvas p-3">
            <dt className="text-muted">Step Functions Execution ID</dt>
            <dd className="mt-1 break-all text-ink">
              {meta.execution_id || "Ejecución directa"}
            </dd>
          </div>
          <div className="rounded-lg border border-line bg-canvas p-3">
            <dt className="text-muted">Modelo IA / Memo ejecutivo</dt>
            <dd className="mt-1 break-all text-ink">
              {briefLabel}
              {meta.brief_source ? ` (${meta.brief_source})` : ""}
            </dd>
          </div>
          <div className="rounded-lg border border-line bg-canvas p-3">
            <dt className="text-muted">Artefactos S3 (curated / quarantine)</dt>
            <dd className="mt-1 space-y-1 break-all text-secondary">
              {meta.curated_key || meta.quarantine_key ? (
                <>
                  {meta.curated_key && <span className="block text-ink">{meta.curated_key}</span>}
                  {meta.quarantine_key && <span className="block">{meta.quarantine_key}</span>}
                </>
              ) : (
                <span>Almacenamiento en Amazon S3</span>
              )}
            </dd>
          </div>
          <div className="rounded-lg border border-line bg-canvas p-3 md:col-span-2">
            <dt className="text-muted">Alerta automática (Amazon SNS)</dt>
            <dd
              className={`mt-1 break-all ${
                (meta.kpis?.total_margin_leakage ?? 0) >= 5000 ? "text-warn" : "text-gain"
              }`}
            >
              {(meta.kpis?.total_margin_leakage ?? 0) >= 5000
                ? "Publicada en lucra-margin-alerts (fuga crítica ≥ $5,000 USD · rama Choice → PublishMarginAlert)"
                : "No requerida — sin fuga crítica (rama Choice → AuditComplete)"}
            </dd>
          </div>
        </dl>
      </div>

      <div className="space-y-4">
        <div className="rounded-xl border border-line bg-surface p-5 shadow-card">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <div>
              <h2 className="text-sm font-medium text-ink">
                Costo estimado con tarifas públicas AWS (<span className="font-mono">us-east-1</span>)
              </h2>
              <p className="mt-1 text-xs leading-relaxed text-muted">
                {finops?.usage_metrics
                  ? `Calculado sobre ${finops.usage_metrics.raw_kb} KB entrada · ${finops.usage_metrics.curated_kb} KB salida · ${finops.usage_metrics.lambda_ms_total} ms Lambda · ${finops.usage_metrics.bedrock_input_tokens}/${finops.usage_metrics.bedrock_output_tokens} tokens Bedrock`
                  : "Arquitectura serverless pay-per-use desplegada vía Terraform"}
              </p>
            </div>
          </div>
          {finops && (
            <dl className="mt-4 grid grid-cols-1 gap-3 text-xs font-mono tabular-nums sm:grid-cols-2 lg:grid-cols-3">
              <div className="flex justify-between rounded-lg border border-line bg-canvas p-3">
                <dt className="text-muted">Amazon S3</dt>
                <dd className="text-ink">{fmtUsdExact(finops.s3_usd)}</dd>
              </div>
              <div className="flex justify-between rounded-lg border border-line bg-canvas p-3">
                <dt className="text-muted">AWS Step Functions</dt>
                <dd className="text-ink">{fmtUsdExact(finops.step_functions_usd)}</dd>
              </div>
              <div className="flex justify-between rounded-lg border border-line bg-canvas p-3">
                <dt className="text-muted">AWS Lambda (Python 3.13 arm64)</dt>
                <dd className="text-ink">{fmtUsdExact(finops.lambda_usd)}</dd>
              </div>
              <div className="flex justify-between rounded-lg border border-line bg-canvas p-3">
                <dt className="text-muted">Amazon DynamoDB</dt>
                <dd className="text-ink">{fmtUsdExact(finops.dynamodb_usd)}</dd>
              </div>
              <div className="flex justify-between rounded-lg border border-line bg-canvas p-3">
                <dt className="text-muted">Amazon Bedrock (Nova)</dt>
                <dd className="text-ink">{fmtUsdExact(finops.bedrock_usd)}</dd>
              </div>
              <div className="flex justify-between rounded-lg border border-gain/30 bg-gain/10 p-3 font-medium text-gain">
                <dt>Total estimado de corrida</dt>
                <dd>{fmtUsdExact(finops.total_run_usd)}</dd>
              </div>
            </dl>
          )}
        </div>

        <div className="rounded-xl border border-line bg-surface p-5 shadow-card">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-medium text-ink">
                Inspección de registros en S3 quarantine ({quarantineSample.length})
              </h2>
              <p className="mt-1 text-xs text-muted">
                Anomalías aisladas automáticamente antes de contaminar el margen financiero
              </p>
            </div>
            <button
              type="button"
              onClick={() => setShowQuarantine((v) => !v)}
              className="inline-flex h-8 items-center gap-2 rounded-lg border border-line bg-raised px-3 text-xs font-medium text-ink shadow-raised transition-colors duration-150 hover:bg-raised/70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink/25"
            >
              <span>{showQuarantine ? "Ocultar detalle" : "Inspeccionar registros"}</span>
              {showQuarantine ? (
                <ChevronUp size={16} strokeWidth={1.5} className="text-secondary" />
              ) : (
                <ChevronDown size={16} strokeWidth={1.5} className="text-secondary" />
              )}
            </button>
          </div>

          {!showQuarantine ? (
            <div className="mt-4 grid grid-cols-2 gap-3 text-xs sm:grid-cols-3">
              <div className="rounded-lg border border-line bg-canvas p-3">
                <p className="text-xs text-muted">Duplicados removidos</p>
                <p className="mt-2 font-mono text-lg font-medium text-ink">
                  {q?.duplicates_removed ?? 0}
                </p>
              </div>
              <div className="rounded-lg border border-line bg-canvas p-3">
                <p className="text-xs text-muted">Regiones saneadas</p>
                <p className="mt-2 font-mono text-lg font-medium text-ink">
                  {q?.normalized_fields ?? 0}
                </p>
              </div>
              <div className="rounded-lg border border-line bg-canvas p-3">
                <p className="text-xs text-muted">Aislados en S3</p>
                <p className="mt-2 font-mono text-lg font-medium text-warn">
                  {q?.quarantined_count ?? 0}
                </p>
              </div>
            </div>
          ) : quarantineSample.length === 0 ? (
            <p className="mt-4 rounded-lg border border-gain/25 bg-gain/10 p-3 text-xs text-gain">
              Lote limpio: 0 registros enviados a cuarentena
            </p>
          ) : (
            <div className="mt-4 max-h-72 overflow-y-auto rounded-lg border border-line">
              <table className="w-full text-left text-xs">
                <thead className="sticky top-0 border-b border-line bg-sidebar text-xs text-muted">
                  <tr>
                    <th className="px-3 py-2 font-medium">Fuente</th>
                    <th className="px-3 py-2 font-medium">ID</th>
                    <th className="px-3 py-2 font-medium">Motivo</th>
                    <th className="px-3 py-2 font-medium">Detalle</th>
                  </tr>
                </thead>
                <tbody>
                  {quarantineSample.map((iss, idx) => (
                    <tr key={`${iss.record_id}-${idx}`} className="border-b border-line">
                      <td className="whitespace-nowrap px-3 py-2 font-mono text-xs text-secondary">
                        {iss.source}
                      </td>
                      <td className="whitespace-nowrap px-3 py-2 font-mono text-xs font-medium text-ink">
                        {iss.record_id}
                      </td>
                      <td className="whitespace-nowrap px-3 py-2">
                        <span className="rounded-md border border-warn/30 bg-warn/10 px-2 py-1 font-mono text-xs text-warn">
                          {iss.reason}
                        </span>
                      </td>
                      <td className="px-3 py-2 text-xs text-secondary">{iss.detail}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
