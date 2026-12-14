import { useState } from "react";
import { CheckCircle2, Download, Loader2, Play, UploadCloud, X } from "lucide-react";
import {
  fetchRun,
  getSampleFileUrl,
  requestUploadUrls,
  startDemoScenario,
  startUploadedRun,
  uploadFileToPresignedUrl,
} from "../lib/api";

const REQUIRED_FILES = [
  { key: "ventas_ecommerce.csv", label: "Ventas POS / E-commerce (CSV)", accept: ".csv" },
  { key: "costos_erp.json", label: "Maestro de Costos ERP (JSON)", accept: ".json" },
  { key: "envios_logistica.csv", label: "Entregas y Fletes Logística (CSV)", accept: ".csv" },
  { key: "devoluciones_soporte.json", label: "Devoluciones y Reclamos CRM (JSON)", accept: ".json" },
] as const;

const PIPELINE_STAGES = [
  { key: "CLEANING", label: "1. Validación & S3 Quarantine" },
  { key: "ANALYZING", label: "2. Cruce de 4 fuentes & Margen Neto" },
  { key: "GENERATING_BRIEF", label: "3. Memo Ejecutivo (Bedrock / Motor)" },
  { key: "COMPLETED", label: "4. Publicado en DynamoDB" },
];

interface NewAuditDrawerProps {
  open: boolean;
  onClose: () => void;
  onRunCompleted: (runId: string) => void;
}

export function NewAuditDrawer({ open, onClose, onRunCompleted }: NewAuditDrawerProps) {
  const [tab, setTab] = useState<"scenario" | "upload">("scenario");
  const [label, setLabel] = useState("Auditoría personalizada · Diciembre");
  const [files, setFiles] = useState<Record<string, File | null>>({});
  const [running, setRunning] = useState(false);
  const [stage, setStage] = useState<string>("");
  const [error, setError] = useState<string>("");

  if (!open) return null;

  async function pollUntilDone(runId: string) {
    for (let i = 0; i < 60; i++) {
      const resp = await fetchRun(runId);
      setStage(resp.meta.stage);
      if (resp.meta.status === "COMPLETED") {
        setRunning(false);
        onRunCompleted(runId);
        onClose();
        return;
      }
      if (resp.meta.status === "FAILED") {
        throw new Error(resp.meta.error || "El pipeline falló en Step Functions.");
      }
      await new Promise((r) => setTimeout(r, 850));
    }
    throw new Error("Tiempo de espera excedido esperando la ejecución en AWS.");
  }

  async function handleRunScenario(scenario: "mes_actual_fuga" | "mes_optimizado") {
    setError("");
    setRunning(true);
    setStage("CLEANING");
    try {
      const res = await startDemoScenario(scenario);
      await pollUntilDone(res.run_id);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Error ejecutando escenario");
      setRunning(false);
    }
  }

  async function handleUploadAndRun() {
    setError("");
    for (const req of REQUIRED_FILES) {
      if (!files[req.key]) {
        setError(`Falta adjuntar el archivo ${req.key}`);
        return;
      }
    }
    setRunning(true);
    setStage("STAGING");
    try {
      const { run_id, upload_urls } = await requestUploadUrls(label);
      await Promise.all(
        REQUIRED_FILES.map((req) =>
          uploadFileToPresignedUrl(upload_urls[req.key], files[req.key] as File)
        )
      );
      setStage("CLEANING");
      await startUploadedRun(run_id);
      await pollUntilDone(run_id);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Error al subir archivos a S3");
      setRunning(false);
    }
  }

  const stageOrder = ["STAGING", "CLEANING", "ANALYZING", "GENERATING_BRIEF", "COMPLETED"];
  const currentIdx = stageOrder.indexOf(stage);

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-ink/35 backdrop-blur-[1px]">
      <div className="flex h-full w-full max-w-lg flex-col border-l border-line bg-surface">
        <div className="flex items-center justify-between border-b border-line px-6 py-4">
          <div>
            <p className="text-[11px] font-mono uppercase tracking-[0.14em] text-muted">
              Pipeline S3 → Step Functions → DynamoDB
            </p>
            <h2 className="font-serif text-2xl text-ink">Nueva auditoría de margen</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={running}
            className="p-1.5 text-muted hover:text-ink disabled:opacity-40"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="grid grid-cols-2 border-b border-line text-xs font-semibold">
          <button
            type="button"
            disabled={running}
            onClick={() => setTab("scenario")}
            className={`py-3 transition ${
              tab === "scenario"
                ? "border-b-2 border-ink bg-paper/60 text-ink"
                : "text-muted hover:text-ink"
            }`}
          >
            Escenario en vivo (1 clic)
          </button>
          <button
            type="button"
            disabled={running}
            onClick={() => setTab("upload")}
            className={`py-3 transition ${
              tab === "upload"
                ? "border-b-2 border-ink bg-paper/60 text-ink"
                : "text-muted hover:text-ink"
            }`}
          >
            Subir 4 archivos a S3
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-6">
          {tab === "scenario" ? (
            <div className="space-y-4">
              <p className="text-sm leading-relaxed text-muted">
                Carga 4 archivos reales de fuentes distintas en <span className="font-mono text-ink">S3 raw/</span> y
                ejecuta la máquina de estados completa en tiempo real.
              </p>

              <div className="border border-line bg-paper p-4">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <span className="inline-block border border-leak/30 bg-leak/10 px-2 py-0.5 text-[10px] font-mono font-semibold uppercase text-leak">
                      Escenario base
                    </span>
                    <h3 className="mt-2 text-sm font-bold text-ink">
                      Mes actual · Fuga oculta + 30 anomalías
                    </h3>
                    <p className="mt-1 text-xs leading-relaxed text-muted">
                      1,226 ventas con registros sucios (duplicados, huérfanos, precios inválidos).
                      SKU #1 parece rentable en bruto pero destruye margen en Sur y Caribe.
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  disabled={running}
                  onClick={() => handleRunScenario("mes_actual_fuga")}
                  className="mt-4 inline-flex w-full items-center justify-center gap-2 bg-ink px-4 py-2.5 text-xs font-semibold text-paper transition hover:bg-ink/90 disabled:opacity-50"
                >
                  <Play className="h-3.5 w-3.5" />
                  <span>Ejecutar mes actual en pipeline</span>
                </button>
              </div>

              <div className="border border-line bg-paper p-4">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <span className="inline-block border border-gain/30 bg-gain/10 px-2 py-0.5 text-[10px] font-mono font-semibold uppercase text-gain">
                      Escenario post-acción
                    </span>
                    <h3 className="mt-2 text-sm font-bold text-ink">
                      Mes optimizado · Post-corrección
                    </h3>
                    <p className="mt-1 text-xs leading-relaxed text-muted">
                      Misma demanda tras migrar rutas Sur/Caribe a AndesCargo, fijar umbral de
                      envío gratis de $55 USD y corregir empaque frágil. Ideal para comparar Antes vs. Después.
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  disabled={running}
                  onClick={() => handleRunScenario("mes_optimizado")}
                  className="mt-4 inline-flex w-full items-center justify-center gap-2 border border-ink bg-surface px-4 py-2.5 text-xs font-semibold text-ink transition hover:bg-paper disabled:opacity-50"
                >
                  <Play className="h-3.5 w-3.5" />
                  <span>Ejecutar mes optimizado en pipeline</span>
                </button>
              </div>
            </div>
          ) : (
            <div className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-ink">
                  Nombre de la auditoría
                </label>
                <input
                  type="text"
                  value={label}
                  onChange={(e) => setLabel(e.target.value)}
                  className="mt-1.5 w-full border border-line bg-paper px-3 py-2 text-xs text-ink focus:border-ink focus:outline-none"
                />
              </div>

              <div className="space-y-2.5">
                {REQUIRED_FILES.map((req) => (
                  <div key={req.key} className="border border-line bg-paper p-3">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-ink">{req.label}</span>
                      <a
                        href={getSampleFileUrl("mes_actual_fuga", req.key)}
                        download={req.key}
                        className="inline-flex items-center gap-1 text-[11px] font-mono text-muted underline hover:text-ink"
                      >
                        <Download className="h-3 w-3" />
                        ejemplo
                      </a>
                    </div>
                    <input
                      type="file"
                      accept={req.accept}
                      onChange={(e) =>
                        setFiles((prev) => ({
                          ...prev,
                          [req.key]: e.target.files?.[0] || null,
                        }))
                      }
                      className="mt-2 block w-full text-[11px] text-muted file:mr-3 file:border file:border-line file:bg-surface file:px-2.5 file:py-1 file:text-[11px] file:font-medium file:text-ink"
                    />
                  </div>
                ))}
              </div>

              <button
                type="button"
                disabled={running}
                onClick={handleUploadAndRun}
                className="inline-flex w-full items-center justify-center gap-2 bg-ink px-4 py-2.5 text-xs font-semibold text-paper transition hover:bg-ink/90 disabled:opacity-50"
              >
                <UploadCloud className="h-4 w-4" />
                <span>Subir a S3 presigned URLs y auditar</span>
              </button>
            </div>
          )}

          {running && (
            <div className="mt-6 border border-line bg-paper p-4">
              <div className="flex items-center gap-2 text-xs font-semibold text-ink">
                <Loader2 className="h-4 w-4 animate-spin" />
                <span>Ejecutando AWS Step Functions...</span>
              </div>
              <div className="mt-3 space-y-2">
                {PIPELINE_STAGES.map((st) => {
                  const stIdx = stageOrder.indexOf(st.key);
                  const done = currentIdx > stIdx || stage === "COMPLETED";
                  const active = stage === st.key && stage !== "COMPLETED";
                  return (
                    <div
                      key={st.key}
                      className="flex items-center justify-between text-xs font-mono"
                    >
                      <span className={done || active ? "text-ink" : "text-muted"}>
                        {st.label}
                      </span>
                      {done ? (
                        <CheckCircle2 className="h-3.5 w-3.5 text-gain" />
                      ) : active ? (
                        <span className="text-[10px] uppercase text-warn">En curso</span>
                      ) : (
                        <span className="text-[10px] text-muted">Pendiente</span>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {error && (
            <div className="mt-4 border border-leak/40 bg-leak/10 p-3 text-xs text-leak">
              {error}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
