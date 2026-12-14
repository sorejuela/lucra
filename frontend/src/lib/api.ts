import type {
  AskBedrockResponse,
  FullRunResponse,
  RunSummary,
  SimulationParams,
  SimulationResult,
} from "../types";

const BASE_URL = (import.meta.env.VITE_API_URL || "/api").replace(/\/$/, "");

async function requestJson<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${BASE_URL}${path}`, {
    ...init,
    headers: {
      "Content-Type": "application/json",
      ...(init?.headers || {}),
    },
  });
  if (!res.ok) {
    const text = await res.text();
    throw new Error(text || `Error HTTP ${res.status}`);
  }
  return res.json() as Promise<T>;
}

export async function fetchRuns(): Promise<RunSummary[]> {
  const data = await requestJson<{ runs: RunSummary[] }>("/runs");
  return data.runs;
}

export async function fetchRun(runId: string): Promise<FullRunResponse> {
  return requestJson<FullRunResponse>(`/runs/${encodeURIComponent(runId)}`);
}

export async function startDemoScenario(
  scenario: "mes_actual_fuga" | "mes_optimizado",
  label?: string
): Promise<{ run_id: string; status: string; stage: string }> {
  return requestJson("/runs/demo-scenario", {
    method: "POST",
    body: JSON.stringify({ scenario, label }),
  });
}

export async function requestUploadUrls(label: string): Promise<{
  run_id: string;
  upload_urls: Record<string, string>;
}> {
  return requestJson("/runs/upload-urls", {
    method: "POST",
    body: JSON.stringify({ label }),
  });
}

export async function uploadFileToPresignedUrl(
  url: string,
  file: File,
  slotKey: string
): Promise<void> {
  const target = url.startsWith("/") ? `${BASE_URL}${url}` : url;
  const contentType = slotKey.endsWith(".json") ? "application/json" : "text/csv";
  const res = await fetch(target, {
    method: "PUT",
    headers: { "Content-Type": contentType },
    body: file,
  });
  if (!res.ok) {
    throw new Error(`No se pudo subir ${file.name} (HTTP ${res.status})`);
  }
}

export async function startUploadedRun(runId: string): Promise<{ run_id: string }> {
  return requestJson(`/runs/${encodeURIComponent(runId)}/start`, {
    method: "POST",
    body: "{}",
  });
}

export async function simulateRun(
  runId: string,
  params: SimulationParams
): Promise<SimulationResult> {
  return requestJson(`/runs/${encodeURIComponent(runId)}/simulate`, {
    method: "POST",
    body: JSON.stringify(params),
  });
}

export function getExportCsvUrl(runId: string): string {
  return `${BASE_URL}/runs/${encodeURIComponent(runId)}/export`;
}

export async function exportSimulationCsv(
  runId: string,
  params: SimulationParams
): Promise<Blob> {
  const res = await fetch(`${BASE_URL}/runs/${encodeURIComponent(runId)}/export`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(params),
  });
  if (!res.ok) {
    const text = await res.text();
    throw new Error(text || `No se pudo exportar el plan CSV (HTTP ${res.status})`);
  }
  return res.blob();
}

export async function askBedrock(
  runId: string,
  question: string,
  simulationParams: SimulationParams
): Promise<AskBedrockResponse> {
  return requestJson<AskBedrockResponse>(`/runs/${encodeURIComponent(runId)}/ask`, {
    method: "POST",
    body: JSON.stringify({
      question,
      simulation_params: simulationParams,
    }),
  });
}

export function getSampleFileUrl(
  scenario: "mes_actual_fuga" | "mes_optimizado",
  filename: string
): string {
  return `${BASE_URL}/samples/${scenario}/${filename}`;
}
