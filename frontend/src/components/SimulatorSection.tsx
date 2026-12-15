import { useEffect, useRef, useState } from "react";
import { Download, Loader2, RotateCcw, Send } from "lucide-react";
import { askBedrock, exportSimulationCsv, simulateRun } from "../lib/api";
import { fmtDuration, fmtPct, fmtUsd, fmtUsdExact } from "../lib/format";
import type {
  AskBedrockResponse,
  RunDetail,
  RunMeta,
  SimulationParams,
  SimulationResult,
} from "../types";
import { VerifiedBadge } from "./VerifiedBadge";

const QUICK_PROMPTS = [
  "¿Por qué pierde dinero el SKU #1?",
  "Redacta correo para renegociar la ruta crítica",
  "Resume el impacto de mi simulación actual",
] as const;

interface SimulatorSectionProps {
  meta: RunMeta;
  detail: RunDetail;
}

export function SimulatorSection({ meta, detail }: SimulatorSectionProps) {
  const recommendedSwitches = detail.levers.carrier_switches.map((sw) => sw.id);
  const recommendedDefectFix = detail.levers.defective_skus
    .filter((d) => d.root_cause === "PRODUCT_DEFECT")
    .map((d) => d.sku_id);

  const [params, setParams] = useState<SimulationParams>({
    enabled_carrier_switches: recommendedSwitches,
    free_shipping_threshold_usd: 55,
    defect_fix_skus: recommendedDefectFix,
    paused_skus: [],
    price_increase_pct: 0,
  });
  const [simResult, setSimResult] = useState<SimulationResult>(
    detail.recommended_simulation
  );
  const [loading, setLoading] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [exportError, setExportError] = useState<string>("");
  const [question, setQuestion] = useState<string>("");
  const [asking, setAsking] = useState<boolean>(false);
  const [askError, setAskError] = useState<string>("");
  const [askResponse, setAskResponse] = useState<AskBedrockResponse | null>(null);
  const userDirtyRef = useRef(false);

  useEffect(() => {
    const nextSwitches = detail.levers.carrier_switches.map((sw) => sw.id);
    const nextFixes = detail.levers.defective_skus
      .filter((d) => d.root_cause === "PRODUCT_DEFECT")
      .map((d) => d.sku_id);

    userDirtyRef.current = false;
    setParams({
      enabled_carrier_switches: nextSwitches,
      free_shipping_threshold_usd: 55,
      defect_fix_skus: nextFixes,
      paused_skus: [],
      price_increase_pct: 0,
    });
    setSimResult(detail.recommended_simulation);
    setAskResponse(null);
    setAskError("");
  }, [meta.run_id, detail]);

  useEffect(() => {
    if (!userDirtyRef.current) return;
    let cancelled = false;
    const timer = setTimeout(async () => {
      setLoading(true);
      try {
        const res = await simulateRun(meta.run_id, params);
        if (!cancelled) setSimResult(res);
      } catch {
        // Mantener resultado previo ante error transitorio
      } finally {
        if (!cancelled) setLoading(false);
      }
    }, 120);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [meta.run_id, params]);

  function toggleSwitch(id: string) {
    userDirtyRef.current = true;
    setParams((prev) => ({
      ...prev,
      enabled_carrier_switches: prev.enabled_carrier_switches.includes(id)
        ? prev.enabled_carrier_switches.filter((x) => x !== id)
        : [...prev.enabled_carrier_switches, id],
    }));
  }

  function toggleDefectFix(skuId: string) {
    userDirtyRef.current = true;
    setParams((prev) => ({
      ...prev,
      defect_fix_skus: prev.defect_fix_skus.includes(skuId)
        ? prev.defect_fix_skus.filter((x) => x !== skuId)
        : [...prev.defect_fix_skus, skuId],
    }));
  }

  function togglePauseSku(skuId: string) {
    userDirtyRef.current = true;
    setParams((prev) => ({
      ...prev,
      paused_skus: prev.paused_skus.includes(skuId)
        ? prev.paused_skus.filter((x) => x !== skuId)
        : [...prev.paused_skus, skuId],
    }));
  }

  function resetAll() {
    userDirtyRef.current = true;
    setParams({
      enabled_carrier_switches: [],
      free_shipping_threshold_usd: 0,
      defect_fix_skus: [],
      paused_skus: [],
      price_increase_pct: 0,
    });
  }

  async function handleExportCsv() {
    setExportError("");
    setExporting(true);
    try {
      const blob = await exportSimulationCsv(meta.run_id, params);
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `lucra-plan-simulado-${meta.run_id}.csv`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } catch (err) {
      setExportError(
        err instanceof Error ? err.message : "No se pudo descargar el plan simulado"
      );
    } finally {
      setExporting(false);
    }
  }

  async function handleAskBedrock(promptText: string) {
    const clean = promptText.trim();
    if (!clean || asking) return;
    setQuestion(clean);
    setAskError("");
    setAsking(true);
    try {
      const res = await askBedrock(meta.run_id, clean, params);
      setAskResponse(res);
    } catch (err) {
      setAskError(
        err instanceof Error ? err.message : "No se pudo consultar a Amazon Bedrock"
      );
    } finally {
      setAsking(false);
    }
  }

  const maxBar = Math.max(
    1,
    Math.abs(simResult.baseline_net_margin),
    Math.abs(simResult.projected_net_margin)
  );
  const baseRatio = Math.max(0.03, Math.min(1, Math.abs(simResult.baseline_net_margin) / maxBar));
  const projRatio = Math.max(0.03, Math.min(1, Math.abs(simResult.projected_net_margin) / maxBar));

  const brief = meta.executive_brief;
  const isBedrock = (meta.brief_source || "").startsWith("bedrock");

  return (
    <section className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-3xl font-medium tracking-[-0.02em] text-ink">
            ¿Cuánto margen recuperas si actúas hoy?
          </h1>
          <p className="mt-2 text-sm text-secondary">
            Ajusta transportadoras, envío gratis o calidad y recalcula en vivo sobre los datos del
            periodo
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={resetAll}
            className="inline-flex h-9 items-center gap-2 rounded-lg border border-line bg-surface px-3 text-xs font-medium text-secondary shadow-card transition-colors duration-150 hover:bg-raised hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink/25"
          >
            <RotateCcw size={16} strokeWidth={1.5} className="text-secondary" />
            <span>Ver línea base ($0)</span>
          </button>
          <button
            type="button"
            onClick={handleExportCsv}
            disabled={exporting}
            className="inline-flex h-9 items-center gap-2 rounded-lg bg-ink px-4 text-xs font-medium text-canvas transition-colors duration-150 hover:bg-ink/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink/25 disabled:opacity-60"
          >
            {exporting ? (
              <Loader2 size={16} strokeWidth={1.5} className="animate-spin text-canvas" />
            ) : (
              <Download size={16} strokeWidth={1.5} className="text-canvas" />
            )}
            <span>{exporting ? "Exportando…" : "Descargar plan CSV"}</span>
          </button>
        </div>
      </div>

      {exportError && (
        <div className="rounded-lg border border-leak/30 bg-leak/10 px-3 py-2 text-xs text-leak">
          {exportError}
        </div>
      )}

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        {/* Controles */}
        <div className="space-y-5 rounded-xl border border-line bg-surface p-5 shadow-card lg:col-span-6">
          <div>
            <p className="text-xs font-medium text-ink">
              1. Reasignación de transportadoras con fuga
            </p>
            <div className="mt-3 space-y-2">
              {detail.levers.carrier_switches.length === 0 ? (
                <p className="rounded-lg border border-line bg-canvas p-3 text-xs text-muted">
                  Sin rutas en pérdida crítica para reasignar en este lote
                </p>
              ) : (
                detail.levers.carrier_switches.map((sw) => {
                  const active = params.enabled_carrier_switches.includes(sw.id);
                  return (
                    <label
                      key={sw.id}
                      className={`flex cursor-pointer items-start justify-between gap-3 rounded-lg border p-3 transition-colors duration-150 ${
                        active
                          ? "border-gain/35 bg-gain/[0.06]"
                          : "border-line bg-canvas/80 hover:bg-raised/50"
                      }`}
                    >
                      <div className="flex items-start gap-3">
                        <input
                          type="checkbox"
                          checked={active}
                          onChange={() => toggleSwitch(sw.id)}
                          className="mt-1 h-4 w-4 accent-[#4CC38A]"
                        />
                        <div>
                          <p className="text-xs font-medium text-ink">
                            Migrar {sw.region}: {sw.from_carrier} → {sw.to_carrier}
                          </p>
                          <p className="mt-1 font-mono text-xs text-muted">
                            {sw.orders} envíos · Retraso baja de {fmtPct(sw.current_late_rate_pct)} a{" "}
                            {fmtPct(sw.benchmark_late_rate_pct)}
                          </p>
                        </div>
                      </div>
                      <span className="whitespace-nowrap font-mono text-xs font-medium text-leak">
                        {fmtUsd(sw.current_margin_usd)}
                      </span>
                    </label>
                  );
                })
              )}
            </div>
          </div>

          <div className="border-t border-line pt-4">
            <div className="flex items-center justify-between text-xs">
              <span className="font-medium text-ink">2. Umbral mínimo de envío gratis</span>
              <span className="font-mono font-medium text-ink">
                {params.free_shipping_threshold_usd === 0
                  ? "Desactivado ($0)"
                  : `$${params.free_shipping_threshold_usd} USD`}
              </span>
            </div>
            <input
              type="range"
              min={0}
              max={80}
              step={5}
              value={params.free_shipping_threshold_usd}
              onChange={(e) => {
                userDirtyRef.current = true;
                setParams((prev) => ({
                  ...prev,
                  free_shipping_threshold_usd: Number(e.target.value),
                }));
              }}
              className="mt-3 w-full accent-[#EDEDED]"
            />
            <p className="mt-2 text-xs text-muted">
              Órdenes por debajo del umbral pasan a cobrar flete parcial al comprador en vez de
              subsidiar el 100%
            </p>
          </div>

          <div className="border-t border-line pt-4">
            <p className="text-xs font-medium text-ink">3. Intervención sobre SKUs críticos</p>
            <div className="mt-3 space-y-2">
              {detail.levers.defective_skus.length === 0 ? (
                <p className="rounded-lg border border-line bg-canvas p-3 text-xs text-muted">
                  Ningún SKU requiere remediación urgente de empaque o pausa
                </p>
              ) : (
                detail.levers.defective_skus.map((d) => {
                  const fixOn = params.defect_fix_skus.includes(d.sku_id);
                  const pauseOn = params.paused_skus.includes(d.sku_id);
                  return (
                    <div
                      key={d.sku_id}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-line bg-canvas/80 p-3"
                    >
                      <div>
                        <p className="text-xs font-medium text-ink">
                          {d.sku_id} · {d.product_name}
                        </p>
                        <p className="mt-1 font-mono text-xs text-muted">
                          Margen actual {fmtUsd(d.current_margin_usd)} · Dev.{" "}
                          {fmtPct(d.return_rate_pct)}
                        </p>
                      </div>
                      <div className="flex items-center gap-2 text-xs font-medium">
                        <button
                          type="button"
                          onClick={() => toggleDefectFix(d.sku_id)}
                          className={`h-8 rounded-lg border px-3 transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink/25 ${
                            fixOn
                              ? "border-gain/50 bg-gain/20 text-gain"
                              : "border-line bg-raised text-secondary hover:text-ink"
                          }`}
                        >
                          Corregir empaque
                        </button>
                        <button
                          type="button"
                          onClick={() => togglePauseSku(d.sku_id)}
                          className={`h-8 rounded-lg border px-3 transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink/25 ${
                            pauseOn
                              ? "border-leak/50 bg-leak/20 text-leak"
                              : "border-line bg-raised text-muted hover:text-ink"
                          }`}
                        >
                          Pausar SKU
                        </button>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>

          <div className="border-t border-line pt-4">
            <div className="flex items-center justify-between text-xs">
              <span className="font-medium text-ink">4. Ajuste selectivo de precio</span>
              <span className="font-mono font-medium text-ink">
                +{params.price_increase_pct}%
              </span>
            </div>
            <input
              type="range"
              min={0}
              max={15}
              step={1}
              value={params.price_increase_pct}
              onChange={(e) => {
                userDirtyRef.current = true;
                setParams((prev) => ({
                  ...prev,
                  price_increase_pct: Number(e.target.value),
                }));
              }}
              className="mt-3 w-full accent-[#EDEDED]"
            />
          </div>
        </div>

        {/* Proyección + Memo Ejecutivo */}
        <div className="space-y-4 lg:col-span-6">
          <div className="rounded-xl border border-line bg-surface p-5 shadow-card">
            <div className="flex items-baseline justify-between gap-2">
              <p className="text-xs text-muted">
                Impacto proyectado en tiempo real {loading ? "· calculando…" : ""}
              </p>
              <span className="font-mono text-xs font-medium text-gain">
                {fmtPct(simResult.margin_pts_delta, true)} pts margen
              </span>
            </div>

            <p className="mt-2 font-mono text-4xl font-medium tabular-nums text-gain">
              {fmtUsd(simResult.recovered_usd, true)}{" "}
              <span className="text-base font-normal text-muted">/ mes</span>
            </p>
            <p className="mt-1 text-xs text-muted">
              Estimación sin elasticidad de demanda · techo teórico
            </p>

            {/* Comparativa con firma del eje $0 */}
            <div className="relative mt-4 space-y-3 border-l-2 border-ink/60 pl-3">
              <div>
                <div className="flex justify-between text-xs">
                  <span className="text-secondary">Margen neto actual</span>
                  <span className="font-mono font-medium tabular-nums text-ink">
                    {fmtUsd(simResult.baseline_net_margin)} ({fmtPct(simResult.baseline_margin_pct)})
                  </span>
                </div>
                <div className="mt-2 h-2 w-full overflow-hidden rounded-sm bg-canvas">
                  <div
                    className="lucra-bar h-full w-full rounded-sm bg-secondary/60"
                    style={{ transform: `scaleX(${baseRatio})` }}
                  />
                </div>
              </div>

              <div>
                <div className="flex justify-between text-xs">
                  <span className="font-medium text-ink">Margen neto proyectado</span>
                  <span className="font-mono font-medium tabular-nums text-gain">
                    {fmtUsd(simResult.projected_net_margin)} (
                    {fmtPct(simResult.projected_margin_pct)})
                  </span>
                </div>
                <div className="mt-2 h-2 w-full overflow-hidden rounded-sm bg-canvas">
                  <div
                    className="lucra-bar h-full w-full rounded-sm bg-gain"
                    style={{ transform: `scaleX(${projRatio})` }}
                  />
                </div>
              </div>
            </div>

            <div className="mt-4 grid grid-cols-2 gap-3 border-t border-line pt-4 text-xs sm:grid-cols-4">
              <div>
                <p className="text-xs text-muted">Rutas</p>
                <p className="mt-1 font-mono font-medium tabular-nums text-ink">
                  {fmtUsd(simResult.breakdown_by_lever.carrier_optimization_usd, true)}
                </p>
              </div>
              <div>
                <p className="text-xs text-muted">Envío gratis</p>
                <p className="mt-1 font-mono font-medium tabular-nums text-ink">
                  {fmtUsd(simResult.breakdown_by_lever.free_shipping_threshold_usd, true)}
                </p>
              </div>
              <div>
                <p className="text-xs text-muted">Calidad</p>
                <p className="mt-1 font-mono font-medium tabular-nums text-ink">
                  {fmtUsd(simResult.breakdown_by_lever.defect_remediation_usd, true)}
                </p>
              </div>
              <div>
                <p className="text-xs text-muted">Precio / pausa</p>
                <p className="mt-1 font-mono font-medium tabular-nums text-ink">
                  {fmtUsd(simResult.breakdown_by_lever.price_and_pause_usd, true)}
                </p>
              </div>
            </div>
          </div>

          {/* Panel interactivo anclado a DynamoDB con Amazon Bedrock (visible sin scroll) */}
          <div className="rounded-xl border border-line bg-surface p-5 shadow-card">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line pb-3">
              <h2 className="text-sm font-medium text-ink">Consultar a Amazon Bedrock</h2>
              <span className="rounded-md border border-line bg-canvas px-2 py-1 text-xs font-mono text-muted">
                Anclado a DynamoDB
              </span>
            </div>

            <div className="mt-3 flex flex-wrap gap-2">
              {QUICK_PROMPTS.map((qText) => (
                <button
                  key={qText}
                  type="button"
                  disabled={asking}
                  onClick={() => handleAskBedrock(qText)}
                  className="rounded-lg border border-line bg-canvas px-3 py-1.5 text-left text-xs text-secondary transition-colors duration-150 hover:border-ink/30 hover:bg-raised hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink/25 disabled:opacity-50"
                >
                  {qText}
                </button>
              ))}
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                handleAskBedrock(question);
              }}
              className="mt-3 flex items-center gap-2"
            >
              <input
                type="text"
                maxLength={400}
                value={question}
                onChange={(e) => setQuestion(e.target.value)}
                placeholder="Pregunta sobre SKUs, rutas, devoluciones o redacción de reclamo…"
                className="h-9 min-w-0 flex-1 rounded-lg border border-line bg-canvas px-3 text-xs text-ink placeholder:text-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink/25"
              />
              <button
                type="submit"
                disabled={asking || !question.trim()}
                className="inline-flex h-9 shrink-0 items-center gap-2 rounded-lg bg-ink px-3 text-xs font-medium text-canvas transition-colors duration-150 hover:bg-ink/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink/25 disabled:opacity-50"
              >
                {asking ? (
                  <Loader2 size={14} strokeWidth={1.5} className="animate-spin text-canvas" />
                ) : (
                  <Send size={14} strokeWidth={1.5} className="text-canvas" />
                )}
                <span>{asking ? "Consultando…" : "Consultar"}</span>
              </button>
            </form>

            {askError && (
              <div className="mt-3 rounded-lg border border-leak/30 bg-leak/10 px-3 py-2 text-xs text-leak">
                {askError}
              </div>
            )}

            {askResponse && (
              <div className="mt-4 rounded-lg border border-line bg-canvas p-4">
                {askResponse.verification && askResponse.verification.total > 0 && (
                  <div className="mb-3">
                    <VerifiedBadge verification={askResponse.verification} />
                  </div>
                )}
                <p className="whitespace-pre-line text-xs leading-relaxed text-secondary">
                  {askResponse.answer}
                </p>
                <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-line pt-2 font-mono text-xs text-muted">
                  <span>
                    {askResponse.model_source.startsWith("bedrock")
                      ? askResponse.model_source.includes("lite")
                        ? "Amazon Bedrock · Nova Lite"
                        : "Amazon Bedrock · Nova Micro"
                      : "Motor determinístico"}
                  </span>
                  <span>
                    {askResponse.input_tokens}/{askResponse.output_tokens} tokens ·{" "}
                    {fmtUsdExact(askResponse.estimated_cost_usd)} ·{" "}
                    {fmtDuration(askResponse.latency_ms)}
                  </span>
                </div>
              </div>
            )}
          </div>

          {brief && (
            <div className="rounded-xl border border-line bg-surface p-5 shadow-card">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line pb-3">
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="text-sm font-medium text-ink">Memo ejecutivo</h2>
                  <VerifiedBadge verification={meta.brief_verification} />
                </div>
                <span className="rounded-md border border-line bg-canvas px-2 py-1 text-xs font-mono text-muted">
                  {isBedrock
                    ? meta.brief_source?.includes("lite")
                      ? "Amazon Bedrock · Nova Lite"
                      : "Amazon Bedrock · Nova Micro"
                    : "Motor determinístico verificado"}
                </span>
              </div>

              <p className="mt-3 text-sm font-medium leading-snug text-ink">{brief.verdict}</p>

              <ul className="mt-3 space-y-2 text-xs leading-relaxed text-secondary">
                {brief.findings.map((f, idx) => (
                  <li key={idx}>• {f}</li>
                ))}
              </ul>

              <div className="mt-4 border-t border-line pt-3">
                <p className="text-xs font-medium text-ink">Plan inmediato</p>
                <ul className="mt-2 space-y-2 text-xs leading-relaxed text-secondary">
                  {brief.action_plan.map((act, idx) => (
                    <li key={idx}>{act}</li>
                  ))}
                </ul>
              </div>

              <p className="mt-4 rounded-lg border border-leak/25 bg-leak/10 px-3 py-2 text-xs leading-relaxed text-leak">
                {brief.inaction_risk}
              </p>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
