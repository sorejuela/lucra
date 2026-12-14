import { useState } from "react";
import { ChevronDown, ChevronUp } from "lucide-react";
import { fmtDuration, fmtPct, fmtUsd, fmtUsdExact } from "../lib/format";
import type { QuarantineIssue, RunMeta } from "../types";

interface AwsPipelineSectionProps {
  meta: RunMeta;
  quarantineSample: QuarantineIssue[];
}

export function AwsPipelineSection({ meta, quarantineSample }: AwsPipelineSectionProps) {
  const [showQuarantine, setShowQuarantine] = useState(false);
  const q = meta.quality_summary;
  const finops = meta.finops;

  return (
    <section className="space-y-6 border-t border-line pt-8">
      <div>
        <p className="text-xs font-mono text-muted">Trazabilidad en AWS</p>
        <h2 className="mt-1 font-serif text-3xl font-normal text-ink">
          Linaje, calidad de datos y eficiencia FinOps
        </h2>
      </div>

      {/* 4 nodos reales del pipeline — todas en neutro uniforme */}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-4">
        <div className="rounded-xl border border-line bg-surface p-5 shadow-card">
          <p className="text-xs font-mono text-muted">01 · Amazon S3 (raw/)</p>
          <p className="mt-2 text-sm font-medium text-ink">4 fuentes heterogéneas</p>
          <p className="mt-2 font-mono text-xs text-secondary">
            {q?.total_raw_records.toLocaleString("en-US") || 0} registros en CSV y JSON
          </p>
        </div>

        <div className="rounded-xl border border-line bg-surface p-5 shadow-card">
          <p className="text-xs font-mono text-muted">02 · Step Functions y S3 quarantine/</p>
          <p className="mt-2 text-sm font-medium text-ink">
            Calidad: {fmtPct(q?.quality_score_pct ?? 100)}
          </p>
          <p className="mt-2 font-mono text-xs text-warn">
            {q?.quarantined_count ?? 0} aisladas · {q?.normalized_fields ?? 0} normalizadas
          </p>
        </div>

        <div className="rounded-xl border border-line bg-surface p-5 shadow-card">
          <p className="text-xs font-mono text-muted">03 · Lambda Python 3.13 arm64 + DDB</p>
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

      {/* Desglose FinOps + Auditoría de Cuarentena */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        <div className="rounded-xl border border-line bg-surface p-5 shadow-card lg:col-span-5">
          <h3 className="text-sm font-medium text-ink">Costo real por servicio AWS</h3>
          <p className="mt-1 text-xs leading-relaxed text-muted">
            Arquitectura serverless pay-per-use desplegada vía Terraform en{" "}
            <span className="whitespace-nowrap font-mono text-secondary">us-east-1</span>
          </p>
          {finops && (
            <dl className="mt-4 space-y-2 text-xs font-mono tabular-nums">
              <div className="flex justify-between border-b border-line pb-2">
                <dt className="text-muted">Amazon S3 (raw, curated y quarantine)</dt>
                <dd className="text-ink">{fmtUsdExact(finops.s3_usd)}</dd>
              </div>
              <div className="flex justify-between border-b border-line pb-2">
                <dt className="text-muted">AWS Step Functions (transiciones)</dt>
                <dd className="text-ink">{fmtUsdExact(finops.step_functions_usd)}</dd>
              </div>
              <div className="flex justify-between border-b border-line pb-2">
                <dt className="text-muted">AWS Lambda (Python 3.13 Graviton arm64)</dt>
                <dd className="text-ink">{fmtUsdExact(finops.lambda_usd)}</dd>
              </div>
              <div className="flex justify-between border-b border-line pb-2">
                <dt className="text-muted">Amazon DynamoDB (On-Demand single-table)</dt>
                <dd className="text-ink">{fmtUsdExact(finops.dynamodb_usd)}</dd>
              </div>
              <div className="flex justify-between border-b border-line pb-2">
                <dt className="text-muted">Amazon Bedrock (Converse Nova Micro)</dt>
                <dd className="text-ink">{fmtUsdExact(finops.bedrock_usd)}</dd>
              </div>
              <div className="flex justify-between pt-1 font-medium text-gain">
                <dt>Total de esta auditoría</dt>
                <dd>{fmtUsdExact(finops.total_run_usd)}</dd>
              </div>
            </dl>
          )}
        </div>

        <div className="rounded-xl border border-line bg-surface p-5 shadow-card lg:col-span-7">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-medium text-ink">
                Inspección de registros en S3 quarantine ({quarantineSample.length})
              </h3>
              <p className="mt-1 text-xs text-muted">
                Anomalías aisladas automáticamente antes de contaminar el margen financiero
              </p>
            </div>
            <button
              type="button"
              onClick={() => setShowQuarantine((v) => !v)}
              className="inline-flex h-8 items-center gap-2 rounded-lg border border-line bg-paper px-3 text-xs font-medium text-ink transition-colors duration-150 hover:border-ink/30 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink/25"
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
              <div className="rounded-lg border border-line bg-paper p-3">
                <p className="text-xs text-muted">Duplicados removidos</p>
                <p className="mt-2 font-mono text-lg font-medium text-ink">
                  {q?.duplicates_removed ?? 0}
                </p>
              </div>
              <div className="rounded-lg border border-line bg-paper p-3">
                <p className="text-xs text-muted">Regiones saneadas</p>
                <p className="mt-2 font-mono text-lg font-medium text-ink">
                  {q?.normalized_fields ?? 0}
                </p>
              </div>
              <div className="rounded-lg border border-line bg-paper p-3">
                <p className="text-xs text-muted">Aislados en S3</p>
                <p className="mt-2 font-mono text-lg font-medium text-warn">
                  {q?.quarantined_count ?? 0}
                </p>
              </div>
            </div>
          ) : quarantineSample.length === 0 ? (
            <p className="mt-4 rounded-lg border border-gain/25 bg-gain/[0.08] p-3 text-xs text-gain">
              Lote limpio: 0 registros enviados a cuarentena
            </p>
          ) : (
            <div className="mt-4 max-h-64 overflow-y-auto rounded-lg border border-line">
              <table className="w-full text-left text-xs">
                <thead className="sticky top-0 border-b border-line bg-paper text-xs text-muted">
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
