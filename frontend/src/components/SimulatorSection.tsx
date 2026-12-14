import { useEffect, useState } from "react";
import { Download, RotateCcw, Sparkles } from "lucide-react";
import { getExportCsvUrl, simulateRun } from "../lib/api";
import { fmtPct, fmtUsd } from "../lib/format";
import type {
  RunDetail,
  RunMeta,
  SimulationParams,
  SimulationResult,
} from "../types";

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

  // Reiniciar controles al cambiar de corrida
  useEffect(() => {
    const nextSwitches = detail.levers.carrier_switches.map((sw) => sw.id);
    const nextFixes = detail.levers.defective_skus
      .filter((d) => d.root_cause === "PRODUCT_DEFECT")
      .map((d) => d.sku_id);

    setParams({
      enabled_carrier_switches: nextSwitches,
      free_shipping_threshold_usd: 55,
      defect_fix_skus: nextFixes,
      paused_skus: [],
      price_increase_pct: 0,
    });
    setSimResult(detail.recommended_simulation);
  }, [meta.run_id, detail]);

  useEffect(() => {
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
    setParams((prev) => ({
      ...prev,
      enabled_carrier_switches: prev.enabled_carrier_switches.includes(id)
        ? prev.enabled_carrier_switches.filter((x) => x !== id)
        : [...prev.enabled_carrier_switches, id],
    }));
  }

  function toggleDefectFix(skuId: string) {
    setParams((prev) => ({
      ...prev,
      defect_fix_skus: prev.defect_fix_skus.includes(skuId)
        ? prev.defect_fix_skus.filter((x) => x !== skuId)
        : [...prev.defect_fix_skus, skuId],
    }));
  }

  function togglePauseSku(skuId: string) {
    setParams((prev) => ({
      ...prev,
      paused_skus: prev.paused_skus.includes(skuId)
        ? prev.paused_skus.filter((x) => x !== skuId)
        : [...prev.paused_skus, skuId],
    }));
  }

  function resetAll() {
    setParams({
      enabled_carrier_switches: [],
      free_shipping_threshold_usd: 0,
      defect_fix_skus: [],
      paused_skus: [],
      price_increase_pct: 0,
    });
  }

  const maxBar = Math.max(
    1,
    Math.abs(simResult.baseline_net_margin),
    Math.abs(simResult.projected_net_margin)
  );
  const brief = meta.executive_brief;
  const isBedrock = (meta.brief_source || "").startsWith("bedrock");

  return (
    <section className="space-y-6 pt-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-[11px] font-mono uppercase tracking-[0.14em] text-muted">
            Acto 2 · Simulador de Decisión y Plan de Acción
          </p>
          <h2 className="mt-1 font-serif text-3xl text-ink">
            ¿Cuánto margen recuperas si actúas hoy?
          </h2>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={resetAll}
            className="inline-flex h-9 items-center gap-1.5 border border-line bg-surface px-3 text-xs font-medium text-muted hover:border-ink hover:text-ink"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            <span>Ver línea base ($0)</span>
          </button>
          <a
            href={getExportCsvUrl(meta.run_id)}
            download={`lucra-plan-${meta.run_id}.csv`}
            className="inline-flex h-9 items-center gap-1.5 bg-ink px-3.5 text-xs font-semibold text-paper transition hover:bg-ink/90"
          >
            <Download className="h-3.5 w-3.5" />
            <span>Descargar Plan CSV</span>
          </a>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        {/* Controles */}
        <div className="space-y-4 border border-line bg-surface p-5 lg:col-span-6">
          <div>
            <p className="text-xs font-bold uppercase tracking-[0.08em] text-ink">
              1. Reasignación de transportadoras con fuga
            </p>
            <div className="mt-2.5 space-y-2">
              {detail.levers.carrier_switches.length === 0 ? (
                <p className="border border-line bg-paper p-3 text-xs text-muted">
                  Sin rutas en pérdida crítica para reasignar en este lote.
                </p>
              ) : (
                detail.levers.carrier_switches.map((sw) => {
                  const active = params.enabled_carrier_switches.includes(sw.id);
                  return (
                    <label
                      key={sw.id}
                      className={`flex cursor-pointer items-start justify-between gap-3 border p-3 transition ${
                        active ? "border-gain/50 bg-gain/[0.05]" : "border-line bg-paper/50"
                      }`}
                    >
                      <div className="flex items-start gap-2.5">
                        <input
                          type="checkbox"
                          checked={active}
                          onChange={() => toggleSwitch(sw.id)}
                          className="mt-0.5 h-4 w-4 accent-[#0E7459]"
                        />
                        <div>
                          <p className="text-xs font-semibold text-ink">
                            Migrar {sw.region}: {sw.from_carrier} → {sw.to_carrier}
                          </p>
                          <p className="mt-0.5 font-mono text-[11px] text-muted">
                            {sw.orders} envíos · Retraso baja de {sw.current_late_rate_pct}% a{" "}
                            {sw.benchmark_late_rate_pct}%
                          </p>
                        </div>
                      </div>
                      <span className="font-mono text-xs font-semibold text-leak">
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
              <span className="font-bold uppercase tracking-[0.08em] text-ink">
                2. Umbral mínimo de envío gratis
              </span>
              <span className="font-mono font-semibold text-ink">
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
              onChange={(e) =>
                setParams((prev) => ({
                  ...prev,
                  free_shipping_threshold_usd: Number(e.target.value),
                }))
              }
              className="mt-2.5 w-full accent-[#141518]"
            />
            <p className="mt-1 text-[11px] text-muted">
              Órdenes por debajo del umbral pasan a cobrar flete parcial al comprador en vez de
              subsidiar el 100 %.
            </p>
          </div>

          <div className="border-t border-line pt-4">
            <p className="text-xs font-bold uppercase tracking-[0.08em] text-ink">
              3. Intervención sobre SKUs críticos
            </p>
            <div className="mt-2.5 space-y-2">
              {detail.levers.defective_skus.length === 0 ? (
                <p className="border border-line bg-paper p-3 text-xs text-muted">
                  Ningún SKU requiere remediación urgente de empaque o pausa.
                </p>
              ) : (
                detail.levers.defective_skus.map((d) => {
                  const fixOn = params.defect_fix_skus.includes(d.sku_id);
                  const pauseOn = params.paused_skus.includes(d.sku_id);
                  return (
                    <div
                      key={d.sku_id}
                      className="flex flex-wrap items-center justify-between gap-2 border border-line bg-paper/50 p-3"
                    >
                      <div>
                        <p className="text-xs font-semibold text-ink">
                          {d.sku_id} · {d.product_name}
                        </p>
                        <p className="font-mono text-[11px] text-muted">
                          Margen actual {fmtUsd(d.current_margin_usd)} · Dev. {d.return_rate_pct}%
                        </p>
                      </div>
                      <div className="flex items-center gap-1.5 text-[11px] font-medium">
                        <button
                          type="button"
                          onClick={() => toggleDefectFix(d.sku_id)}
                          className={`border px-2.5 py-1 transition ${
                            fixOn
                              ? "border-gain bg-gain text-paper"
                              : "border-line bg-surface text-ink"
                          }`}
                        >
                          Corregir empaque
                        </button>
                        <button
                          type="button"
                          onClick={() => togglePauseSku(d.sku_id)}
                          className={`border px-2.5 py-1 transition ${
                            pauseOn
                              ? "border-leak bg-leak text-paper"
                              : "border-line bg-surface text-muted"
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
              <span className="font-bold uppercase tracking-[0.08em] text-ink">
                4. Ajuste selectivo de precio
              </span>
              <span className="font-mono font-semibold text-ink">
                +{params.price_increase_pct}%
              </span>
            </div>
            <input
              type="range"
              min={0}
              max={15}
              step={1}
              value={params.price_increase_pct}
              onChange={(e) =>
                setParams((prev) => ({
                  ...prev,
                  price_increase_pct: Number(e.target.value),
                }))
              }
              className="mt-2 w-full accent-[#141518]"
            />
          </div>
        </div>

        {/* Proyección + Memo Ejecutivo */}
        <div className="space-y-4 lg:col-span-6">
          <div className="border border-line bg-surface p-5">
            <div className="flex items-baseline justify-between gap-2">
              <p className="text-[11px] font-mono uppercase tracking-[0.12em] text-muted">
                Impacto proyectado en tiempo real {loading ? "· calculando…" : ""}
              </p>
              <span className="font-mono text-xs text-gain">
                {fmtPct(simResult.margin_pts_delta, true)} pts margen
              </span>
            </div>

            <p className="mt-2 font-mono text-4xl font-semibold tabular-nums text-gain">
              {fmtUsd(simResult.recovered_usd, true)}{" "}
              <span className="text-base font-normal text-muted">/ mes</span>
            </p>

            <div className="mt-4 space-y-2.5">
              <div>
                <div className="flex justify-between text-xs">
                  <span className="text-muted">Margen neto actual</span>
                  <span className="font-mono font-semibold tabular-nums text-ink">
                    {fmtUsd(simResult.baseline_net_margin)} ({fmtPct(simResult.baseline_margin_pct)})
                  </span>
                </div>
                <div className="mt-1 h-2.5 w-full bg-paper">
                  <div
                    className="h-full bg-[#4B505B]"
                    style={{
                      width: `${Math.max(4, (simResult.baseline_net_margin / maxBar) * 100)}%`,
                    }}
                  />
                </div>
              </div>

              <div>
                <div className="flex justify-between text-xs">
                  <span className="font-semibold text-ink">Margen neto proyectado</span>
                  <span className="font-mono font-semibold tabular-nums text-gain">
                    {fmtUsd(simResult.projected_net_margin)} ({fmtPct(simResult.projected_margin_pct)})
                  </span>
                </div>
                <div className="mt-1 h-2.5 w-full bg-paper">
                  <div
                    className="h-full bg-gain transition-all"
                    style={{
                      width: `${Math.max(4, (simResult.projected_net_margin / maxBar) * 100)}%`,
                    }}
                  />
                </div>
              </div>
            </div>

            <div className="mt-4 grid grid-cols-2 gap-2 border-t border-line pt-3 text-xs sm:grid-cols-4">
              <div>
                <p className="text-[10px] font-mono uppercase text-muted">Rutas</p>
                <p className="font-mono font-semibold tabular-nums text-ink">
                  {fmtUsd(simResult.breakdown_by_lever.carrier_optimization_usd, true)}
                </p>
              </div>
              <div>
                <p className="text-[10px] font-mono uppercase text-muted">Envío gratis</p>
                <p className="font-mono font-semibold tabular-nums text-ink">
                  {fmtUsd(simResult.breakdown_by_lever.free_shipping_threshold_usd, true)}
                </p>
              </div>
              <div>
                <p className="text-[10px] font-mono uppercase text-muted">Calidad</p>
                <p className="font-mono font-semibold tabular-nums text-ink">
                  {fmtUsd(simResult.breakdown_by_lever.defect_remediation_usd, true)}
                </p>
              </div>
              <div>
                <p className="text-[10px] font-mono uppercase text-muted">Precio/Pausa</p>
                <p className="font-mono font-semibold tabular-nums text-ink">
                  {fmtUsd(simResult.breakdown_by_lever.price_and_pause_usd, true)}
                </p>
              </div>
            </div>
          </div>

          {brief && (
            <div className="border border-line bg-surface p-5">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line pb-3">
                <div className="flex items-center gap-2">
                  <Sparkles className="h-4 w-4 text-ink" />
                  <h3 className="text-sm font-bold text-ink">Memo Ejecutivo</h3>
                </div>
                <span className="border border-line bg-paper px-2 py-0.5 text-[10px] font-mono text-muted">
                  {isBedrock ? "Amazon Bedrock · Nova Micro" : "Motor Determinístico Verificado"}
                </span>
              </div>

              <p className="mt-3 text-sm font-semibold leading-snug text-ink">
                {brief.verdict}
              </p>

              <ul className="mt-3 space-y-1.5 text-xs leading-relaxed text-muted">
                {brief.findings.map((f, idx) => (
                  <li key={idx}>• {f}</li>
                ))}
              </ul>

              <div className="mt-4 border-t border-line pt-3">
                <p className="text-[11px] font-mono uppercase tracking-[0.08em] text-ink">
                  Plan inmediato
                </p>
                <ul className="mt-1.5 space-y-1 text-xs leading-relaxed text-ink">
                  {brief.action_plan.map((act, idx) => (
                    <li key={idx}>{act}</li>
                  ))}
                </ul>
              </div>

              <p className="mt-3 border border-leak/25 bg-leak/[0.05] px-3 py-2 text-xs text-leak">
                {brief.inaction_risk}
              </p>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
