import { ArrowRight, CheckCircle2, Database, FileSpreadsheet, Sparkles, UploadCloud } from "lucide-react";
import { fmtPct, fmtUsd, fmtUsdExact } from "../lib/format";
import type { FullRunResponse } from "../types";

interface LandingHeroProps {
  currentRun: FullRunResponse | null;
  onEnterApp: () => void;
  onOpenNewAudit: () => void;
}

const SOURCE_FILES = [
  { name: "ventas_ecommerce.csv", desc: "Órdenes y precios" },
  { name: "costos_erp.json", desc: "Costos y empaque" },
  { name: "envios_logistica.csv", desc: "Fletes y retrasos" },
  { name: "devoluciones_soporte.json", desc: "Reembolsos CRM" },
];

const AWS_SERVICES = [
  "Amazon S3",
  "Step Functions",
  "Lambda arm64",
  "DynamoDB",
  "Amazon Bedrock",
  "Amazon SNS",
  "CloudWatch",
  "AWS X-Ray",
  "API Gateway",
  "CloudFront",
];

export function LandingHero({
  currentRun,
  onEnterApp,
  onOpenNewAudit,
}: LandingHeroProps) {
  const meta = currentRun?.meta;
  const kpis = meta?.kpis;
  const detail = currentRun?.detail;
  const topLeak = detail?.skus.find((s) => s.real_net_margin < 0);
  const q = meta?.quality_summary;
  const ver = meta?.brief_verification;

  return (
    <div className="min-h-screen px-5 py-6 sm:px-8 lg:px-12">
      <div className="mx-auto flex max-w-[1240px] flex-col gap-8">
        {/* Barra superior Liquid Glass */}
        <header className="liquid-glass flex flex-wrap items-center justify-between gap-4 rounded-2xl px-5 py-3">
          <div className="flex items-center gap-3">
            <svg
              width="22"
              height="22"
              viewBox="0 0 18 18"
              fill="none"
              aria-hidden="true"
              className="shrink-0"
            >
              <line x1="2" y1="9" x2="16" y2="9" stroke="#64748B" strokeWidth="1.4" />
              <rect x="4" y="3" width="4" height="5" rx="1" fill="#0F172A" />
              <rect x="10" y="10" width="4" height="5" rx="1" fill="#DC263E" />
            </svg>
            <div>
              <span className="block text-base font-semibold leading-tight tracking-tight text-ink">
                Lucra
              </span>
              <span className="block text-[11px] leading-tight text-muted">
                Auditor de margen e-commerce en AWS
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={onOpenNewAudit}
              className="inline-flex h-9 items-center gap-2 rounded-xl border border-white/80 bg-white/70 px-3.5 text-xs font-medium text-ink shadow-raised transition-colors duration-150 hover:bg-white"
            >
              <UploadCloud size={15} strokeWidth={1.6} className="text-secondary" />
              <span>Subir mis archivos</span>
            </button>
            <button
              type="button"
              onClick={onEnterApp}
              className="liquid-pill-dark inline-flex h-9 items-center gap-2 rounded-xl px-4 text-xs font-medium transition-colors duration-150"
            >
              <span>Abrir consola</span>
              <ArrowRight size={15} strokeWidth={1.6} />
            </button>
          </div>
        </header>

        {/* Hero principal Liquid Glass */}
        <section className="liquid-glass relative overflow-hidden rounded-3xl px-6 py-10 sm:px-10 sm:py-12">
          <div className="grid grid-cols-1 items-center gap-8 lg:grid-cols-12">
            <div className="lg:col-span-7">
              <div className="inline-flex items-center gap-2 rounded-full border border-white/80 bg-white/75 px-3 py-1 font-mono text-[11px] text-secondary shadow-raised">
                <span className="h-2 w-2 rounded-full bg-gain" />
                <span>
                  10 servicios AWS serverless ·{" "}
                  {meta?.finops ? fmtUsdExact(meta.finops.total_run_usd) : "$0.0006"} por auditoría
                </span>
              </div>

              <h1 className="mt-5 text-3xl font-semibold leading-[1.12] tracking-[-0.025em] text-ink sm:text-5xl">
                Tus productos más vendidos pueden estar perdiendo dinero real
              </h1>

              <p className="mt-4 max-w-xl text-sm leading-relaxed text-secondary sm:text-base">
                Lucra cruza automáticamente 4 fuentes de tu tienda —{" "}
                <strong className="font-medium text-ink">
                  Ventas, Costos ERP, Envíos y Devoluciones
                </strong>{" "}
                — en AWS para detectar fugas ocultas de margen neto, simular cuánto recuperas hoy y
                consultar cifras verificadas con Amazon Bedrock.
              </p>

              <div className="mt-7 flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  onClick={onEnterApp}
                  className="liquid-pill-dark inline-flex h-11 items-center gap-2 rounded-2xl px-6 text-sm font-medium transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink/30"
                >
                  <span>Explorar auditoría en vivo</span>
                  <ArrowRight size={16} strokeWidth={1.75} />
                </button>
                <button
                  type="button"
                  onClick={onOpenNewAudit}
                  className="inline-flex h-11 items-center gap-2 rounded-2xl border border-white/85 bg-white/75 px-5 text-sm font-medium text-ink shadow-raised transition-colors duration-150 hover:bg-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink/25"
                >
                  <UploadCloud size={16} strokeWidth={1.6} className="text-secondary" />
                  <span>Subir mis 4 archivos a S3</span>
                </button>
              </div>
            </div>

            {/* Tarjeta de contraste vivo en vidrio */}
            <div className="lg:col-span-5">
              <div className="rounded-2xl border border-white/85 bg-white/75 p-5 shadow-float">
                <div className="flex items-center justify-between border-b border-line pb-3">
                  <div>
                    <p className="font-mono text-[11px] text-muted">AUDITORÍA EN VIVO · DYNAMODB</p>
                    <p className="mt-0.5 text-sm font-semibold text-ink">
                      {meta?.label || "Escenario e-commerce · Diciembre"}
                    </p>
                  </div>
                  <span className="rounded-full border border-leak/25 bg-leak/10 px-2.5 py-0.5 font-mono text-[11px] font-medium text-leak">
                    {kpis ? `${kpis.leaking_skus_count} SKUs en fuga` : "Fuga detectada"}
                  </span>
                </div>

                <div className="mt-4 grid grid-cols-2 gap-3">
                  <div className="rounded-xl border border-line bg-white/70 p-3">
                    <p className="text-[11px] text-muted">Margen aparente (ERP)</p>
                    <p className="mt-1 font-mono text-xl font-semibold tabular-nums text-ink">
                      {kpis ? fmtUsd(kpis.apparent_gross_margin) : "$71,244"}
                    </p>
                    <p className="mt-0.5 font-mono text-[11px] text-secondary">
                      {kpis ? fmtPct(kpis.apparent_margin_pct) : "48.0%"} en papel
                    </p>
                  </div>
                  <div className="rounded-xl border border-leak/20 bg-leak/[0.06] p-3">
                    <p className="text-[11px] text-muted">Margen neto real</p>
                    <p className="mt-1 font-mono text-xl font-semibold tabular-nums text-leak">
                      {kpis ? fmtUsd(kpis.real_net_margin) : "$22,553"}
                    </p>
                    <p className="mt-0.5 font-mono text-[11px] text-leak">
                      {kpis ? `-${fmtUsd(kpis.margin_gap_usd)} ocultos` : "-$48,691 ocultos"}
                    </p>
                  </div>
                </div>

                {topLeak && (
                  <div className="mt-3 rounded-xl border border-line bg-white/70 p-3">
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="font-medium text-ink">
                        #1 en ventas: {topLeak.product_name}
                      </span>
                      <span className="font-mono font-semibold text-leak">
                        {fmtUsd(topLeak.real_net_margin)}
                      </span>
                    </div>
                    <p className="mt-1 text-[11px] text-secondary">
                      Vende {fmtUsd(topLeak.gross_revenue)}, pero pierde dinero por{" "}
                      {topLeak.root_cause_label.toLowerCase()} en {topLeak.dominant_carrier_region}
                    </p>
                  </div>
                )}

                <div className="mt-3 flex items-center justify-between rounded-xl border border-gain/25 bg-gain/10 px-3.5 py-2.5">
                  <span className="text-xs font-medium text-ink">Recuperación simulada hoy</span>
                  <span className="font-mono text-base font-semibold tabular-nums text-gain">
                    {kpis ? `${fmtUsd(kpis.recoverable_monthly_usd, true)}/mes` : "+$24,701/mes"}
                  </span>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Flujo visual en 3 pasos claros de cómo funciona Lucra */}
        <section className="grid grid-cols-1 gap-4 md:grid-cols-3">
          <div className="liquid-glass rounded-2xl p-5">
            <div className="flex items-center gap-2 text-xs font-mono text-muted">
              <FileSpreadsheet size={15} strokeWidth={1.6} className="text-ink" />
              <span>01 · INGESTA Y CUARENTENA S3</span>
            </div>
            <h2 className="mt-2 text-base font-semibold text-ink">
              4 fuentes distintas, un solo modelo limpio
            </h2>
            <p className="mt-1.5 text-xs leading-relaxed text-secondary">
              Sube archivos CSV y JSON por URL prefirmada a Amazon S3. Step Functions detecta
              duplicados, normaliza regiones y aísla{" "}
              <span className="font-mono font-medium text-ink">
                {q?.quarantined_count ?? 30} anomalías
              </span>{" "}
              sin contaminar el cálculo.
            </p>
            <div className="mt-3 grid grid-cols-2 gap-1.5">
              {SOURCE_FILES.map((f) => (
                <div
                  key={f.name}
                  className="rounded-lg border border-line bg-white/65 px-2.5 py-1.5"
                >
                  <p className="truncate font-mono text-[10.5px] font-medium text-ink">{f.name}</p>
                  <p className="text-[10.5px] text-muted">{f.desc}</p>
                </div>
              ))}
            </div>
          </div>

          <div className="liquid-glass rounded-2xl p-5">
            <div className="flex items-center gap-2 text-xs font-mono text-muted">
              <Database size={15} strokeWidth={1.6} className="text-ink" />
              <span>02 · DIAGNÓSTICO AL CENTAVO</span>
            </div>
            <h2 className="mt-2 text-base font-semibold text-ink">
              Descubre exactamente dónde se fuga el dinero
            </h2>
            <p className="mt-1.5 text-xs leading-relaxed text-secondary">
              Lambda <span className="font-mono">arm64</span> calcula margen neto real con{" "}
              <span className="font-mono">Decimal</span>, construye la matriz interactiva{" "}
              <strong className="font-medium text-ink">Transportadora × Región</strong> y dispara
              alertas automáticas por <strong className="font-medium text-ink">Amazon SNS</strong>{" "}
              si la fuga supera $5,000 USD.
            </p>
            <button
              type="button"
              onClick={onEnterApp}
              className="mt-4 inline-flex items-center gap-1.5 text-xs font-medium text-ink transition-colors hover:text-gain"
            >
              <span>Ver gráfica y matriz en vivo</span>
              <ArrowRight size={14} strokeWidth={1.6} />
            </button>
          </div>

          <div className="liquid-glass rounded-2xl p-5">
            <div className="flex items-center gap-2 text-xs font-mono text-muted">
              <Sparkles size={15} strokeWidth={1.6} className="text-ink" />
              <span>03 · SIMULADOR + BEDROCK VERIFICADO</span>
            </div>
            <h2 className="mt-2 text-base font-semibold text-ink">
              Simula decisiones y consulta a la IA sin alucinaciones
            </h2>
            <p className="mt-1.5 text-xs leading-relaxed text-secondary">
              Ajusta transportadoras, umbral de envío gratis o empaque, descarga tu plan en CSV y
              pregunta libremente a{" "}
              <strong className="font-medium text-ink">Amazon Bedrock (Nova Lite)</strong> con
              verificación automática de cada cifra contra DynamoDB.
            </p>
            {ver && ver.total > 0 && (
              <div className="mt-4 inline-flex items-center gap-1.5 rounded-lg border border-gain/30 bg-gain/10 px-2.5 py-1 font-mono text-[11px] font-medium text-gain">
                <CheckCircle2 size={13} strokeWidth={1.75} />
                <span>
                  {ver.verified}/{ver.total} cifras verificadas en DynamoDB
                </span>
              </div>
            )}
          </div>
        </section>

        {/* Banda final discreta de servicios AWS */}
        <footer className="flex flex-wrap items-center justify-between gap-3 px-2 text-[11px] text-muted">
          <div className="flex flex-wrap items-center gap-2">
            {AWS_SERVICES.map((svc) => (
              <span
                key={svc}
                className="rounded-full border border-white/80 bg-white/60 px-2.5 py-0.5 font-mono text-[11px] text-secondary"
              >
                {svc}
              </span>
            ))}
          </div>
          <span className="font-mono">Datos sintéticos sin PII · Terraform IaC</span>
        </footer>
      </div>
    </div>
  );
}
