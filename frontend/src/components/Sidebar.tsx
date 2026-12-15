import { useEffect, useRef, useState } from "react";
import {
  ArrowLeftRight,
  Check,
  ChevronDown,
  LayoutGrid,
  Plus,
  SlidersHorizontal,
  TableProperties,
  Workflow,
  X,
} from "lucide-react";
import { BRAND } from "../config/brand";
import { fmtDuration, fmtUsd } from "../lib/format";
import type { RunMeta, RunSummary, SkuMetric } from "../types";

export type ActiveTab = "overview" | "routes" | "simulator" | "aws";

interface SidebarProps {
  activeTab: ActiveTab;
  onSelectTab: (tab: ActiveTab) => void;
  onGoHome: () => void;
  runs: RunSummary[];
  selectedRunId: string;
  currentMeta: RunMeta | null;
  skus: SkuMetric[];
  onSelectRun: (runId: string) => void;
  onInspectSku: (skuId: string) => void;
  onOpenNewAudit: () => void;
  onOpenCompare: () => void;
  mobileOpen: boolean;
  onCloseMobile: () => void;
}

const NAV_ITEMS: { id: ActiveTab; step: string; label: string; icon: typeof LayoutGrid }[] = [
  { id: "overview", step: "1", label: "Resumen", icon: LayoutGrid },
  { id: "routes", step: "2", label: "Rutas y productos", icon: TableProperties },
  { id: "simulator", step: "3", label: "Simulador e IA", icon: SlidersHorizontal },
  { id: "aws", step: "4", label: "Pipeline AWS", icon: Workflow },
];

export function Sidebar({
  activeTab,
  onSelectTab,
  onGoHome,
  runs,
  selectedRunId,
  currentMeta,
  skus,
  onSelectRun,
  onInspectSku,
  onOpenNewAudit,
  onOpenCompare,
  mobileOpen,
  onCloseMobile,
}: SidebarProps) {
  const [runMenuOpen, setRunMenuOpen] = useState(false);
  const runMenuRef = useRef<HTMLDivElement>(null);

  const completedRuns = runs.filter((r) => r.status === "COMPLETED");
  const activeRun = runs.find((r) => r.run_id === selectedRunId) || runs[0];
  const leakingSkus = skus.filter((s) => s.real_net_margin < 0);
  const healthyCount = skus.length - leakingSkus.length;

  useEffect(() => {
    function handleOutside(e: MouseEvent) {
      if (runMenuRef.current && !runMenuRef.current.contains(e.target as Node)) {
        setRunMenuOpen(false);
      }
    }
    document.addEventListener("mousedown", handleOutside);
    return () => document.removeEventListener("mousedown", handleOutside);
  }, []);

  useEffect(() => {
    if (!mobileOpen) return;
    function handleKey(e: KeyboardEvent) {
      if (e.key === "Escape") onCloseMobile();
    }
    document.addEventListener("keydown", handleKey);
    return () => document.removeEventListener("keydown", handleKey);
  }, [mobileOpen, onCloseMobile]);

  const content = (
    <div className="flex h-full w-[252px] flex-col justify-between bg-sidebar px-4 py-5">
      <div>
        {/* Logo plano propio de Lucra: clic regresa a la portada */}
        <div className="flex items-center justify-between px-2">
          <button
            type="button"
            onClick={() => {
              onGoHome();
              onCloseMobile();
            }}
            className="flex min-w-0 items-center gap-3 rounded-lg text-left transition-opacity hover:opacity-80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink/25"
          >
            <svg
              width="18"
              height="18"
              viewBox="0 0 18 18"
              fill="none"
              aria-hidden="true"
              className="shrink-0"
            >
              <line x1="2" y1="9" x2="16" y2="9" stroke="#64748B" strokeWidth="1.25" />
              <rect x="4" y="3" width="4" height="5" rx="1" fill="#0F172A" />
              <rect x="10" y="10" width="4" height="5" rx="1" fill="#DC263E" />
            </svg>
            <div className="min-w-0">
              <span className="block text-base font-semibold leading-tight tracking-tight text-ink">
                {BRAND.wordmark}
              </span>
              <span className="block truncate text-[11px] leading-tight text-muted">
                Auditor de margen e-commerce
              </span>
            </div>
          </button>
          <button
            type="button"
            aria-label="Cerrar menú"
            onClick={onCloseMobile}
            className="rounded-lg p-1 text-muted hover:text-ink xl:hidden"
          >
            <X size={16} strokeWidth={1.5} />
          </button>
        </div>

        {/* Selector de corrida compacto */}
        {runs.length > 0 && activeRun && (
          <div ref={runMenuRef} className="relative mt-5">
            <button
              type="button"
              aria-label="Seleccionar auditoría"
              aria-expanded={runMenuOpen}
              onClick={() => setRunMenuOpen((v) => !v)}
              className="flex h-9 w-full items-center justify-between gap-2 rounded-lg border border-line bg-canvas px-3 text-left text-xs text-ink transition-colors duration-150 hover:bg-raised/70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink/25"
            >
              <span className="truncate font-medium">{activeRun.label}</span>
              <ChevronDown size={16} strokeWidth={1.5} className="shrink-0 text-muted" />
            </button>

            {runMenuOpen && (
              <div
                role="listbox"
                className="absolute left-0 right-0 z-40 mt-2 rounded-xl border border-line bg-surface p-2 shadow-float"
              >
                {runs.map((r) => {
                  const selected = r.run_id === selectedRunId;
                  return (
                    <button
                      key={r.run_id}
                      type="button"
                      role="option"
                      aria-selected={selected}
                      onClick={() => {
                        onSelectRun(r.run_id);
                        setRunMenuOpen(false);
                      }}
                      className={`flex w-full items-center justify-between gap-2 rounded-lg px-2 py-2 text-left text-xs transition-colors duration-150 ${
                        selected
                          ? "bg-raised text-ink shadow-raised"
                          : "text-secondary hover:bg-canvas hover:text-ink"
                      }`}
                    >
                      <span className="truncate">{r.label}</span>
                      {selected && (
                        <Check size={16} strokeWidth={1.5} className="shrink-0 text-gain" />
                      )}
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* Grupo Navegación */}
        <div className="mt-6">
          <p className="px-2 pb-2 text-xs text-muted">Navegación</p>
          <nav className="space-y-1">
            {NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    onSelectTab(item.id);
                    onCloseMobile();
                  }}
                  className={`flex h-9 w-full items-center gap-3 rounded-lg px-2 text-left text-sm transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink/25 ${
                    active
                      ? "border border-line bg-raised font-medium text-ink shadow-raised"
                      : "border border-transparent text-secondary hover:bg-surface hover:text-ink"
                  }`}
                >
                  <Icon
                    size={16}
                    strokeWidth={1.5}
                    className={active ? "shrink-0 text-ink" : "shrink-0 text-muted"}
                  />
                  <span className="truncate">
                    <span className="mr-1.5 font-mono text-xs text-muted">{item.step}.</span>
                    {item.label}
                  </span>
                </button>
              );
            })}
          </nav>
        </div>

        {/* Grupo Fugas activas */}
        <div className="mt-6 border-t border-line pt-5">
          <p className="px-2 pb-2 text-xs text-muted">Fugas activas</p>
          <div className="space-y-1">
            {leakingSkus.slice(0, 4).map((s) => (
              <button
                key={s.sku_id}
                type="button"
                onClick={() => {
                  onInspectSku(s.sku_id);
                  onCloseMobile();
                }}
                className="flex h-8 w-full items-center justify-between gap-2 rounded-lg px-2 text-xs transition-colors duration-150 hover:bg-surface focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink/25"
              >
                <span className="flex min-w-0 items-center gap-2 text-secondary">
                  <span className="h-2 w-2 shrink-0 rounded-full bg-leak" />
                  <span className="truncate">{s.sku_id}</span>
                </span>
                <span className="shrink-0 font-mono tabular-nums text-leak">
                  {fmtUsd(s.real_net_margin)}
                </span>
              </button>
            ))}

            {skus.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  onSelectTab("routes");
                  onCloseMobile();
                }}
                className="flex h-8 w-full items-center justify-between gap-2 rounded-lg px-2 text-xs transition-colors duration-150 hover:bg-surface focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink/25"
              >
                <span className="flex min-w-0 items-center gap-2 text-secondary">
                  <span className="h-2 w-2 shrink-0 rounded-full bg-gain" />
                  <span className="truncate">SKUs rentables</span>
                </span>
                <span className="shrink-0 font-mono tabular-nums text-muted">
                  {healthyCount}
                </span>
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Pie del sidebar: telemetría y acciones */}
      <div className="space-y-3 border-t border-line pt-4">
        <div className="flex items-center justify-between px-1 text-xs font-mono text-muted">
          <span className="inline-flex items-center gap-2">
            <span className="h-2 w-2 rounded-full bg-gain" />
            <span>{BRAND.regionLabel}</span>
          </span>
          <span>{fmtDuration(currentMeta?.duration_ms)}</span>
        </div>

        {completedRuns.length >= 2 && (
          <button
            type="button"
            onClick={() => {
              onOpenCompare();
              onCloseMobile();
            }}
            className="flex h-9 w-full items-center justify-center gap-2 rounded-lg border border-line bg-surface px-3 text-xs font-medium text-ink shadow-card transition-colors duration-150 hover:bg-raised focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink/25"
          >
            <ArrowLeftRight size={16} strokeWidth={1.5} className="text-secondary" />
            <span>Antes vs. después</span>
          </button>
        )}

        <button
          type="button"
          onClick={() => {
            onOpenNewAudit();
            onCloseMobile();
          }}
          className="liquid-pill-dark flex h-9 w-full items-center justify-center gap-2 rounded-lg px-3 text-xs font-medium transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink/25"
        >
          <Plus size={16} strokeWidth={1.5} className="text-white" />
          <span>Nueva auditoría</span>
        </button>
      </div>
    </div>
  );

  return (
    <>
      {/* Desktop sidebar (solo >= 1280px para mantener holgura en 1024px) */}
      <aside className="hidden shrink-0 border-r border-line xl:sticky xl:top-0 xl:block xl:h-screen">
        {content}
      </aside>

      {/* Mobile & tablet drawer */}
      {mobileOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Menú de navegación"
          className="fixed inset-0 z-50 flex xl:hidden"
        >
          <button
            type="button"
            aria-label="Cerrar menú"
            onClick={onCloseMobile}
            className="fixed inset-0 cursor-default bg-slate-900/30 backdrop-blur-md"
          />
          <div className="relative z-10 h-full border-r border-line">{content}</div>
        </div>
      )}
    </>
  );
}
