import { useCallback, useEffect, useState } from "react";
import { Loader2, Menu, Plus } from "lucide-react";
import { AwsPipelineSection } from "./components/AwsPipelineSection";
import { CompareModal } from "./components/CompareModal";
import { LandingHero } from "./components/LandingHero";
import { NewAuditDrawer } from "./components/NewAuditDrawer";
import { RootCauseSection } from "./components/RootCauseSection";
import { Sidebar, type ActiveTab } from "./components/Sidebar";
import { SimulatorSection } from "./components/SimulatorSection";
import { VerdictSection } from "./components/VerdictSection";
import { fetchRun, fetchRuns, startDemoScenario } from "./lib/api";
import type { FullRunResponse, RunSummary } from "./types";

const TAB_LABELS: Record<ActiveTab, string> = {
  overview: "1. Resumen",
  routes: "2. Rutas y productos",
  simulator: "3. Simulador e IA",
  aws: "4. Pipeline AWS",
};

export function App() {
  const [runs, setRuns] = useState<RunSummary[]>([]);
  const [selectedRunId, setSelectedRunId] = useState<string>("");
  const [currentRun, setCurrentRun] = useState<FullRunResponse | null>(null);
  const [activeTab, setActiveTab] = useState<ActiveTab>("overview");
  const [showLanding, setShowLanding] = useState<boolean>(true);
  const [highlightedSkuId, setHighlightedSkuId] = useState<string | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string>("");
  const [drawerOpen, setDrawerOpen] = useState<boolean>(false);
  const [compareOpen, setCompareOpen] = useState<boolean>(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState<boolean>(false);

  const loadRunDetail = useCallback(async (runId: string) => {
    setLoading(true);
    setError("");
    try {
      const data = await fetchRun(runId);
      setCurrentRun(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Error cargando corrida");
    } finally {
      setLoading(false);
    }
  }, []);

  const refreshRuns = useCallback(
    async (preferRunId?: string) => {
      try {
        const list = await fetchRuns();
        setRuns(list);
        const target =
          preferRunId ||
          list.find((r) => r.status === "COMPLETED" && r.scenario === "mes_actual_fuga")?.run_id ||
          list.find((r) => r.status === "COMPLETED")?.run_id ||
          list[0]?.run_id ||
          "";
        if (target) {
          setSelectedRunId(target);
          await loadRunDetail(target);
        } else {
          setLoading(false);
        }
      } catch (err) {
        setError(err instanceof Error ? err.message : "Error conectando con la API de Lucra");
        setLoading(false);
      }
    },
    [loadRunDetail]
  );

  useEffect(() => {
    refreshRuns();
  }, [refreshRuns]);

  async function handleSeedFirstRun() {
    setLoading(true);
    setError("");
    try {
      const res = await startDemoScenario("mes_actual_fuga");
      for (let i = 0; i < 45; i++) {
        const data = await fetchRun(res.run_id);
        if (data.meta.status === "COMPLETED") {
          await refreshRuns(res.run_id);
          return;
        }
        await new Promise((r) => setTimeout(r, 800));
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "No se pudo iniciar escenario demo");
      setLoading(false);
    }
  }

  function handleInspectSku(skuId: string) {
    setHighlightedSkuId(skuId);
    setActiveTab("routes");
  }

  if (showLanding) {
    return (
      <>
        <LandingHero
          currentRun={currentRun}
          onEnterApp={() => setShowLanding(false)}
          onOpenNewAudit={() => setDrawerOpen(true)}
        />
        <NewAuditDrawer
          open={drawerOpen}
          onClose={() => setDrawerOpen(false)}
          onRunCompleted={(id) => {
            setShowLanding(false);
            setActiveTab("overview");
            refreshRuns(id);
          }}
        />
      </>
    );
  }

  return (
    <div className="flex min-h-screen text-ink">
      <Sidebar
        activeTab={activeTab}
        onSelectTab={(tab) => {
          setActiveTab(tab);
          if (tab !== "routes") setHighlightedSkuId(null);
        }}
        onGoHome={() => setShowLanding(true)}
        runs={runs}
        selectedRunId={selectedRunId}
        currentMeta={currentRun?.meta || null}
        skus={currentRun?.detail?.skus || []}
        onSelectRun={(id) => {
          setSelectedRunId(id);
          setHighlightedSkuId(null);
          loadRunDetail(id);
        }}
        onInspectSku={handleInspectSku}
        onOpenNewAudit={() => setDrawerOpen(true)}
        onOpenCompare={() => setCompareOpen(true)}
        mobileOpen={mobileMenuOpen}
        onCloseMobile={() => setMobileMenuOpen(false)}
      />

      <div className="flex min-w-0 flex-1 flex-col">
        {/* Barra superior de contexto Liquid Glass */}
        <header className="sticky top-0 z-20 flex h-14 items-center justify-between border-b border-white/70 bg-surface px-6 backdrop-blur-xl xl:px-8">
          <div className="flex items-center gap-3">
            <button
              type="button"
              aria-label="Abrir menú"
              onClick={() => setMobileMenuOpen(true)}
              className="rounded-lg p-1 text-secondary hover:bg-surface hover:text-ink xl:hidden"
            >
              <Menu size={16} strokeWidth={1.5} />
            </button>
            <span className="text-sm font-medium text-ink">{TAB_LABELS[activeTab]}</span>
            {currentRun?.meta && (
              <span className="hidden font-mono text-xs text-muted sm:inline">
                · {currentRun.meta.label}
              </span>
            )}
          </div>

          <div className="flex items-center gap-3">
            {currentRun?.meta?.brief_source && (
              <span className="hidden text-xs font-mono text-muted md:inline">
                {currentRun.meta.brief_source.startsWith("bedrock")
                  ? currentRun.meta.brief_source.includes("lite")
                    ? "Amazon Bedrock · Nova Lite"
                    : "Amazon Bedrock · Nova Micro"
                  : "Motor determinístico"}
              </span>
            )}
            <button
              type="button"
              onClick={() => setDrawerOpen(true)}
              className="inline-flex h-8 items-center gap-2 rounded-lg border border-line bg-surface px-3 text-xs font-medium text-ink shadow-card transition-colors duration-150 hover:bg-raised xl:hidden"
            >
              <Plus size={16} strokeWidth={1.5} className="text-secondary" />
              <span>Nueva auditoría</span>
            </button>
          </div>
        </header>

        <main className="mx-auto w-full max-w-[1360px] flex-1 px-6 py-6 xl:px-8">
          {error && (
            <div className="mb-6 rounded-xl border border-leak/30 bg-leak/10 p-4 text-xs text-leak">
              {error}
            </div>
          )}

          {loading ? (
            <div className="flex min-h-[60vh] flex-col items-center justify-center gap-3 text-muted">
              <Loader2 size={16} strokeWidth={1.5} className="animate-spin text-ink" />
              <p className="font-mono text-xs text-secondary">
                Cargando auditoría desde AWS DynamoDB…
              </p>
            </div>
          ) : !currentRun || !currentRun.detail || !currentRun.meta.kpis ? (
            <div className="rounded-xl border border-line bg-surface p-8 text-center shadow-card">
              <h1 className="text-2xl font-medium text-ink">
                Aún no hay auditorías cargadas
              </h1>
              <p className="mx-auto mt-2 max-w-md text-sm text-secondary">
                Ejecuta el lote de muestra en el pipeline serverless de AWS para ver el
                diagnóstico completo de margen neto real.
              </p>
              <button
                type="button"
                onClick={handleSeedFirstRun}
                className="liquid-pill-dark mt-5 h-9 rounded-lg px-4 text-xs font-medium text-white transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink/25"
              >
                Ejecutar escenario inicial en AWS
              </button>
            </div>
          ) : activeTab === "overview" ? (
            <VerdictSection
              meta={currentRun.meta}
              detail={currentRun.detail}
              onNavigateTab={setActiveTab}
              onInspectSku={handleInspectSku}
              onOpenNewAudit={() => setDrawerOpen(true)}
            />
          ) : activeTab === "routes" ? (
            <RootCauseSection
              skus={currentRun.detail.skus}
              matrix={currentRun.detail.carrier_region_matrix}
              highlightedSkuId={highlightedSkuId}
              onClearHighlight={() => setHighlightedSkuId(null)}
            />
          ) : activeTab === "simulator" ? (
            <SimulatorSection meta={currentRun.meta} detail={currentRun.detail} />
          ) : (
            <AwsPipelineSection
              meta={currentRun.meta}
              quarantineSample={currentRun.detail.quarantine_sample}
            />
          )}
        </main>
      </div>

      <NewAuditDrawer
        open={drawerOpen}
        onClose={() => setDrawerOpen(false)}
        onRunCompleted={(id) => {
          setActiveTab("overview");
          refreshRuns(id);
        }}
      />

      <CompareModal
        open={compareOpen}
        runs={runs}
        onClose={() => setCompareOpen(false)}
      />
    </div>
  );
}

export default App;
