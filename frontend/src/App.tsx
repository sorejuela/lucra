import { useCallback, useEffect, useState } from "react";
import { Loader2 } from "lucide-react";
import { AwsPipelineSection } from "./components/AwsPipelineSection";
import { CompareModal } from "./components/CompareModal";
import { Header } from "./components/Header";
import { NewAuditDrawer } from "./components/NewAuditDrawer";
import { RootCauseSection } from "./components/RootCauseSection";
import { SimulatorSection } from "./components/SimulatorSection";
import { VerdictSection } from "./components/VerdictSection";
import { fetchRun, fetchRuns, startDemoScenario } from "./lib/api";
import type { FullRunResponse, RunSummary } from "./types";

export function App() {
  const [runs, setRuns] = useState<RunSummary[]>([]);
  const [selectedRunId, setSelectedRunId] = useState<string>("");
  const [currentRun, setCurrentRun] = useState<FullRunResponse | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string>("");
  const [drawerOpen, setDrawerOpen] = useState<boolean>(false);
  const [compareOpen, setCompareOpen] = useState<boolean>(false);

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

  return (
    <div className="min-h-screen bg-paper text-ink">
      <Header
        runs={runs}
        selectedRunId={selectedRunId}
        currentMeta={currentRun?.meta || null}
        onSelectRun={(id) => {
          setSelectedRunId(id);
          loadRunDetail(id);
        }}
        onOpenNewAudit={() => setDrawerOpen(true)}
        onOpenCompare={() => setCompareOpen(true)}
      />

      <main className="mx-auto max-w-[1440px] space-y-12 px-6 py-8">
        {error && (
          <div className="rounded-xl border border-leak/30 bg-leak/10 p-4 text-xs text-leak">
            {error}
          </div>
        )}

        {loading ? (
          <div className="flex min-h-[55vh] flex-col items-center justify-center gap-3 text-muted">
            <Loader2 size={16} strokeWidth={1.5} className="animate-spin text-ink" />
            <p className="font-mono text-xs text-secondary">
              Cargando auditoría desde AWS DynamoDB…
            </p>
          </div>
        ) : !currentRun || !currentRun.detail || !currentRun.meta.kpis ? (
          <div className="rounded-xl border border-line bg-surface p-8 text-center shadow-card">
            <h1 className="font-serif text-3xl font-normal text-ink">
              Aún no hay auditorías cargadas
            </h1>
            <p className="mx-auto mt-2 max-w-md text-sm text-secondary">
              Ejecuta el lote de muestra en el pipeline serverless de AWS para ver el
              diagnóstico completo de margen neto real.
            </p>
            <button
              type="button"
              onClick={handleSeedFirstRun}
              className="mt-5 h-9 rounded-lg bg-ink px-4 text-xs font-medium text-paper transition-colors duration-150 hover:bg-ink/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink/25"
            >
              Ejecutar escenario inicial en AWS
            </button>
          </div>
        ) : (
          <>
            <VerdictSection meta={currentRun.meta} detail={currentRun.detail} />
            <RootCauseSection
              skus={currentRun.detail.skus}
              matrix={currentRun.detail.carrier_region_matrix}
            />
            <SimulatorSection meta={currentRun.meta} detail={currentRun.detail} />
            <AwsPipelineSection
              meta={currentRun.meta}
              quarantineSample={currentRun.detail.quarantine_sample}
            />
          </>
        )}
      </main>

      <footer className="border-t border-line py-6 text-center text-xs font-mono text-muted">
        Lucra · Reto 2 Inteligencia de Datos · Hackathon AWS desde Cero · Serverless en AWS
      </footer>

      <NewAuditDrawer
        open={drawerOpen}
        onClose={() => setDrawerOpen(false)}
        onRunCompleted={(id) => refreshRuns(id)}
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
