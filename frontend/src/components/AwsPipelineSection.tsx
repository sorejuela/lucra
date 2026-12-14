import { useState } from "react";
import { ChevronDown, ChevronUp } from "lucide-react";
import { fmtDuration, fmtUsdExact } from "../lib/format";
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
        <p className="text-[11px] font-mono uppercase tracking-[0.14em] text-muted">
          Acto 3 · Radiografía Serverless en AWS
        </p>
        <h2 className="mt-1 font-serif text-3xl text-ink">
          Linaje, calidad de datos y eficiencia FinOps
        </h2>
      </div>

      {/* 4 nodos reales del pipeline */}
      <div className="grid grid-cols-1 gap-3 md:grid-cols-4">
        <div className="border border-line bg-surface p-4">
          <p className="text-[10px] font-mono uppercase tracking-[0.12em] text-muted">
            01 · Amazon S3 (raw/)
          </p>
          <p className="mt-1.5 text-sm font-bold text-ink">4 fuentes heterogéneas</p>
          <p className="mt-1 font-mono text-xs text-muted">
            {q?.total_raw_records.toLocaleString("en-US") || 0} registros crudos (CSV + JSON)
          </p>
        </div>

        <div className="border border-line bg-surface p-4">
          <p className="text-[10px] font-mono uppercase tracking-[0.12em] text-muted">
            02 · Step Functions + S3 quarantine/
          </p>
          <p className="mt-1.5 text-sm font-bold text-ink">
            Calidad: {q?.quality_score_pct ?? 100}%
          </p>
          <p className="mt-1 font-mono text-xs text-warn">
            {q?.quarantined_count ?? 0} anomalías aisladas · {q?.normalized_fields ?? 0} normalizados
          </p>
        </div>

        <div className="border border-line bg-surface p-4">
          <p className="text-[10px] font-mono uppercase tracking-[0.12em] text-muted">
            03 · Lambda Python 3.13 arm64 + DDB
          </p>
          <p className="mt-1.5 text-sm font-bold text-ink">
            {q?.valid_orders.toLocaleString("en-US") || 0} órdenes unificadas
          </p>
          <p className="mt-1 font-mono text-xs text-muted">
            Latencia total: {fmtDuration(meta.duration_ms)}
          </p>
        </div>

        <div className="border border-gain/40 bg-gain/[0.06] p-4">
          <p className="text-[10px] font-mono uppercase tracking-[0.12em] text-gain">
            04 · FinOps Serverless
          </p>
          <p className="mt-1.5 font-mono text-lg font-bold text-ink">
            {finops ? fmtUsdExact(finops.total_run_usd) : "$0.0016"} / corrida
          </p>
          <p className="mt-1 text-xs text-muted">
            vs. ${finops?.traditional_bi_monthly_usd ?? 185}/mes en servidor BI 24/7
          </p>
        </div>
      </div>

      {/* Desglose FinOps + Auditoría de Cuarentena */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        <div className="border border-line bg-surface p-5 lg:col-span-5">
          <h3 className="text-sm font-bold text-ink">Costo real por servicio AWS</h3>
          <p className="mt-0.5 text-xs text-muted">
            Arquitectura serverless 100 % pay-per-use desplegada vía Terraform en{" "}
            <span className="font-mono">us-east-1</span>.
          </p>
          {finops && (
            <dl className="mt-4 space-y-2 text-xs font-mono tabular-nums">
              <div className="flex justify-between border-b border-line/60 pb-1.5">
                <dt className="text-muted">Amazon S3 (raw + curated + quarantine)</dt>
                <dd className="text-ink">{fmtUsdExact(finops.s3_usd)}</dd>
              </div>
              <div className="flex justify-between border-b border-line/60 pb-1.5">
                <dt className="text-muted">AWS Step Functions (transiciones)</dt>
                <dd className="text-ink">{fmtUsdExact(finops.step_functions_usd)}</dd>
              </div>
              <div className="flex justify-between border-b border-line/60 pb-1.5">
                <dt className="text-muted">AWS Lambda (Python 3.13 Graviton arm64)</dt>
                <dd className="text-ink">{fmtUsdExact(finops.lambda_usd)}</dd>
              </div>
              <div className="flex justify-between border-b border-line/60 pb-1.5">
                <dt className="text-muted">Amazon DynamoDB (On-Demand single-table)</dt>
                <dd className="text-ink">{fmtUsdExact(finops.dynamodb_usd)}</dd>
              </div>
              <div className="flex justify-between border-b border-line/60 pb-1.5">
                <dt className="text-muted">Amazon Bedrock (Converse Nova Micro)</dt>
                <dd className="text-ink">{fmtUsdExact(finops.bedrock_usd)}</dd>
              </div>
              <div className="flex justify-between pt-1 font-bold text-gain">
                <dt>Total de esta auditoría</dt>
                <dd>{fmtUsdExact(finops.total_run_usd)}</dd>
              </div>
            </dl>
          )}
        </div>

        <div className="border border-line bg-surface p-5 lg:col-span-7">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-bold text-ink">
                Inspección de registros en S3 Quarantine ({quarantineSample.length})
              </h3>
              <p className="text-xs text-muted">
                Anomalías aisladas automáticamente antes de contaminar el margen financiero.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setShowQuarantine((v) => !v)}
              className="inline-flex items-center gap-1 border border-line bg-paper px-3 py-1.5 text-xs font-medium text-ink hover:border-ink"
            >
              <span>{showQuarantine ? "Ocultar detalle" : "Inspeccionar registros"}</span>
              {showQuarantine ? (
                <ChevronUp className="h-3.5 w-3.5" />
              ) : (
                <ChevronDown className="h-3.5 w-3.5" />
              )}
            </button>
          </div>

          {!showQuarantine ? (
            <div className="mt-4 grid grid-cols-2 gap-3 text-xs sm:grid-cols-3">
              <div className="border border-line bg-paper p-3">
                <p className="font-mono text-[10px] uppercase text-muted">Duplicados</p>
                <p className="mt-1 font-mono text-lg font-semibold text-ink">
                  {q?.duplicates_removed ?? 0}
                </p>
              </div>
              <div className="border border-line bg-paper p-3">
                <p className="font-mono text-[10px] uppercase text-muted">Regiones saneadas</p>
                <p className="mt-1 font-mono text-lg font-semibold text-ink">
                  {q?.normalized_fields ?? 0}
                </p>
              </div>
              <div className="border border-line bg-paper p-3">
                <p className="font-mono text-[10px] uppercase text-muted">Aislados en S3</p>
                <p className="mt-1 font-mono text-lg font-semibold text-warn">
                  {q?.quarantined_count ?? 0}
                </p>
              </div>
            </div>
          ) : quarantineSample.length === 0 ? (
            <p className="mt-4 border border-gain/30 bg-gain/10 p-3 text-xs text-gain">
              Lote limpio: 0 registros enviados a cuarentena.
            </p>
          ) : (
            <div className="mt-4 max-h-60 overflow-y-auto border border-line">
              <table className="w-full text-left text-xs">
                <thead className="sticky top-0 border-b border-line bg-paper text-[10px] font-mono uppercase text-muted">
                  <tr>
                    <th className="px-3 py-2">Fuente</th>
                    <th className="px-3 py-2">ID</th>
                    <th className="px-3 py-2">Motivo</th>
                    <th className="px-3 py-2">Detalle</th>
                  </tr>
                </thead>
                <tbody>
                  {quarantineSample.map((iss, idx) => (
                    <tr key={`${iss.record_id}-${idx}`} className="border-b border-line/60">
                      <td className="px-3 py-2 font-mono text-[11px] text-muted">
                        {iss.source}
                      </td>
                      <td className="px-3 py-2 font-mono text-[11px] font-semibold text-ink">
                        {iss.record_id}
                      </td>
                      <td className="px-3 py-2">
                        <span className="border border-warn/40 bg-warn/10 px-1.5 py-0.5 font-mono text-[10px] text-warn">
                          {iss.reason}
                        </span>
                      </td>
                      <td className="px-3 py-2 text-[11px] text-muted">{iss.detail}</td>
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
