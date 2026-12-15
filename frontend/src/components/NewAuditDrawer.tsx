import { useEffect, useRef, useState } from "react";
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
  { key: "costos_erp.json", label: "Maestro de costos ERP (JSON)", accept: ".json" },
  { key: "envios_logistica.csv", label: "Entregas y fletes logística (CSV)", accept: ".csv" },
  { key: "devoluciones_soporte.json", label: "Devoluciones y reclamos CRM (JSON)", accept: ".json" },
] as const;

const PIPELINE_STAGES = [
  { key: "CLEANING", label: "1. Validación y S3 quarantine" },
  { key: "ANALYZING", label: "2. Cruce de 4 fuentes y margen neto" },
  { key: "GENERATING_BRIEF", label: "3. Memo ejecutivo (Bedrock / motor)" },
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
  const closeBtnRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const prevFocused = document.activeElement as HTMLElement | null;
    closeBtnRef.current?.focus();
    return () => {
      prevFocused?.focus();
    };
  }, [open]);

  useEffect(() => {
    if (!open || running) return;
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") onClose();
    }
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [open, running, onClose]);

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
        throw new Error(resp.meta.error || "El pipeline falló en Step Functions");
      }
      await new Promise((r) => setTimeout(r, 850));
    }
    throw new Error("Tiempo de espera excedido esperando la ejecución en AWS");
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
          uploadFileToPresignedUrl(upload_urls[req.key], files[req.key] as File, req.key)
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
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="new-audit-drawer-title"
      onClick={(e) => {
        if (e.target === e.currentTarget && !running) onClose();
      }}
      className="fixed inset-0 z-50 flex justify-end bg-black/60 backdrop-blur-sm"
    >
      <div className="flex h-full w-full max-w-lg flex-col rounded-l-2xl border-l border-line bg-surface shadow-float">
        <div className="flex items-center justify-between border-b border-line px-6 py-4">
          <div>
            <p className="text-xs font-mono text-muted">
              Pipeline S3 → Step Functions → DynamoDB
            </p>
            <h2 id="new-audit-drawer-title" className="mt-1 text-xl font-medium text-ink">
              Nueva auditoría de margen
            </h2>
          </div>
          <button
            ref={closeBtnRef}
            type="button"
            aria-label="Cerrar"
            onClick={onClose}
            disabled={running}
            className="rounded-lg p-2 text-muted transition-colors duration-150 hover:bg-raised hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink/25 disabled:opacity-40"
          >
            <X size={16} strokeWidth={1.5} />
          </button>
        </div>

        <div className="grid grid-cols-2 border-b border-line text-xs font-medium">
          <button
            type="button"
            disabled={running}
            onClick={() => setTab("scenario")}
            className={`py-3 transition-colors duration-150 ${
              tab === "scenario"
                ? "border-b-2 border-ink bg-raised/50 text-ink"
                : "text-muted hover:text-ink"
            }`}
          >
            Escenario en vivo (1 clic)
          </button>
          <button
            type="button"
            disabled={running}
            onClick={() => setTab("upload")}
            className={`py-3 transition-colors duration-150 ${
              tab === "upload"
                ? "border-b-2 border-ink bg-raised/50 text-ink"
                : "text-muted hover:text-ink"
            }`}
          >
            Subir 4 archivos a S3
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-6">
          {tab === "scenario" ? (
            <div className="space-y-4">
              <p className="text-sm leading-relaxed text-secondary">
                Carga 4 archivos reales de fuentes distintas en{" "}
                <span className="font-mono text-ink">S3 raw/</span> y ejecuta la máquina de
                estados completa en tiempo real.
              </p>

              <div className="rounded-xl border border-line bg-canvas p-4">
                <span className="inline-block rounded-md border border-leak/25 bg-leak/10 px-2 py-1 text-xs font-medium text-leak">
                  Escenario base
                </span>
                <h3 className="mt-2 text-sm font-medium text-ink">
                  Mes actual · Fuga oculta y 30 anomalías
                </h3>
                <p className="mt-1 text-xs leading-relaxed text-secondary">
                  1,226 ventas con registros sucios (duplicados, huérfanos, precios inválidos).
                  El SKU #1 parece rentable en bruto pero destruye margen en Sur y Caribe.
                </p>
                <button
                  type="button"
                  disabled={running}
                  onClick={() => handleRunScenario("mes_actual_fuga")}
                  className="mt-4 inline-flex h-10 w-full items-center justify-center gap-2 rounded-lg bg-ink px-4 text-xs font-medium text-canvas transition-colors duration-150 hover:bg-ink/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink/25 disabled:opacity-50"
                >
                  <Play size={16} strokeWidth={1.5} className="text-canvas" />
                  <span>Ejecutar mes actual en pipeline</span>
                </button>
              </div>

              <div className="rounded-xl border border-line bg-canvas p-4">
                <span className="inline-block rounded-md border border-gain/25 bg-gain/10 px-2 py-1 text-xs font-medium text-gain">
                  Escenario post-acción
                </span>
                <h3 className="mt-2 text-sm font-medium text-ink">
                  Mes optimizado · Post-corrección
                </h3>
                <p className="mt-1 text-xs leading-relaxed text-secondary">
                  Misma demanda tras migrar rutas críticas de Sur y Caribe fuera de RapiEnvio Express
                  hacia transportadoras puntuales, fijar umbral de envío gratis de $55 USD y corregir
                  empaque frágil.
                </p>
                <button
                  type="button"
                  disabled={running}
                  onClick={() => handleRunScenario("mes_optimizado")}
                  className="mt-4 inline-flex h-10 w-full items-center justify-center gap-2 rounded-lg border border-line bg-raised px-4 text-xs font-medium text-ink shadow-raised transition-colors duration-150 hover:bg-raised/70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink/25 disabled:opacity-50"
                >
                  <Play size={16} strokeWidth={1.5} className="text-secondary" />
                  <span>Ejecutar mes optimizado en pipeline</span>
                </button>
              </div>
            </div>
          ) : (
            <div className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-ink">
                  Nombre de la auditoría
                </label>
                <input
                  type="text"
                  value={label}
                  onChange={(e) => setLabel(e.target.value)}
                  className="mt-2 h-10 w-full rounded-lg border border-line bg-canvas px-3 text-xs text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink/25"
                />
              </div>

              <div className="space-y-3">
                {REQUIRED_FILES.map((req) => (
                  <div key={req.key} className="rounded-xl border border-line bg-canvas p-3">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-medium text-ink">{req.label}</span>
                      <a
                        href={getSampleFileUrl("mes_actual_fuga", req.key)}
                        download={req.key}
                        className="inline-flex items-center gap-1 text-xs font-mono text-secondary underline hover:text-ink"
                      >
                        <Download size={16} strokeWidth={1.5} className="text-secondary" />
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
                      className="mt-2 block w-full text-xs text-secondary file:mr-3 file:rounded-lg file:border file:border-line file:bg-raised file:px-3 file:py-1 file:text-xs file:font-medium file:text-ink"
                    />
                  </div>
                ))}
              </div>

              <button
                type="button"
                disabled={running}
                onClick={handleUploadAndRun}
                className="inline-flex h-10 w-full items-center justify-center gap-2 rounded-lg bg-ink px-4 text-xs font-medium text-canvas transition-colors duration-150 hover:bg-ink/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink/25 disabled:opacity-50"
              >
                <UploadCloud size={16} strokeWidth={1.5} className="text-canvas" />
                <span>Subir a S3 y auditar</span>
              </button>
            </div>
          )}

          {running && (
            <div className="mt-6 rounded-xl border border-line bg-canvas p-4">
              <div className="flex items-center gap-2 text-xs font-medium text-ink">
                <Loader2 size={16} strokeWidth={1.5} className="animate-spin text-ink" />
                <span>Ejecutando AWS Step Functions…</span>
              </div>
              <div className="mt-3 space-y-2">
                {PIPELINE_STAGES.map((st) => {
                  const stIdx = stageOrder.indexOf(st.key);
                  const done = currentIdx > stIdx || stage === "COMPLETED";
                  const active = stage === st.key && stage !== "COMPLETED";
                  return (
                    <div
                      key={st.key}
                      className="flex items-center justify-between font-mono text-xs"
                    >
                      <span className={done || active ? "text-ink" : "text-muted"}>
                        {st.label}
                      </span>
                      {done ? (
                        <CheckCircle2 size={16} strokeWidth={1.5} className="text-gain" />
                      ) : active ? (
                        <span className="text-xs text-warn">En curso</span>
                      ) : (
                        <span className="text-xs text-muted">Pendiente</span>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {error && (
            <div className="mt-4 rounded-lg border border-leak/30 bg-leak/10 p-3 text-xs text-leak">
              {error}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
