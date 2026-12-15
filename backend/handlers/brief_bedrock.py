"""Step 3 de Step Functions: memo ejecutivo en Amazon Bedrock + FinOps y manejo de fallos."""

from __future__ import annotations

import json
import sys
import time
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

BACKEND_DIR = str(Path(__file__).resolve().parent.parent)
if BACKEND_DIR not in sys.path:
    sys.path.insert(0, BACKEND_DIR)

from shared.analytics import compute_finops_estimate
from shared.brief import generate_executive_brief, verify_executive_brief
from shared.storage import Repository


def _format_human_error(raw_error: Any) -> str:
    """Convierte errores técnicos de Step Functions / Python en mensajes legibles."""
    if isinstance(raw_error, dict):
        err_type = str(raw_error.get("Error") or "")
        cause_raw = raw_error.get("Cause")
        cause_msg = ""
        if isinstance(cause_raw, str):
            try:
                parsed_cause = json.loads(cause_raw)
                if isinstance(parsed_cause, dict):
                    cause_msg = str(parsed_cause.get("errorMessage") or "")
                    err_type = err_type or str(parsed_cause.get("errorType") or "")
            except json.JSONDecodeError:
                cause_msg = cause_raw
        if err_type == "DataValidationError" and cause_msg:
            return cause_msg[:300]
        if "JSONDecodeError" in err_type or "JSONDecodeError" in cause_msg:
            return (
                "Uno de los archivos JSON subidos no tiene un formato válido. "
                "Revisa costos_erp.json y devoluciones_soporte.json."
            )
        if "UnicodeDecodeError" in err_type:
            return "Uno de los archivos no está codificado en UTF-8 válido."
        if "NoSuchKey" in err_type or "NoSuchKey" in cause_msg:
            return "Falta uno de los 4 archivos requeridos en Amazon S3 para procesar la corrida."
        return "La auditoría no pudo completarse por un error de validación o procesamiento en AWS."

    text = str(raw_error or "").strip()
    if not text:
        return "La auditoría falló durante el procesamiento en AWS Step Functions."
    if "JSONDecodeError" in text:
        return (
            "Uno de los archivos JSON subidos no tiene un formato válido. "
            "Revisa costos_erp.json y devoluciones_soporte.json."
        )
    if text.startswith("{") and ("Error" in text or "Cause" in text):
        return "La auditoría no pudo completarse por un error de formato en los archivos de entrada."
    return text[:300]


def _now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


def _elapsed_ms(start_iso: str, end_iso: str) -> int:
    try:
        t0 = datetime.fromisoformat(start_iso.replace("Z", "+00:00"))
        t1 = datetime.fromisoformat(end_iso.replace("Z", "+00:00"))
        return max(1, int((t1 - t0).total_seconds() * 1000))
    except Exception:
        return 1200


def handler(event: dict[str, Any], context: Any = None) -> dict[str, Any]:
    t0 = time.perf_counter()
    run_id = event["run_id"]
    repo = Repository()

    if event.get("action") == "MARK_FAILED":
        error_msg = _format_human_error(event.get("error"))
        repo.update_run_meta(
            run_id,
            {
                "status": "FAILED",
                "stage": "FAILED",
                "error": error_msg,
                "completed_at": _now_iso(),
            },
        )
        return {"run_id": run_id, "status": "FAILED", "error": error_msg}

    meta = repo.get_run_meta(run_id)
    detail = repo.get_run_detail(run_id)
    if meta is None or detail is None:
        raise RuntimeError(f"Metadata o detalle incompleto para corrida {run_id}")

    brief, brief_source, usage = generate_executive_brief(meta, detail)
    brief_ms = max(1, int((time.perf_counter() - t0) * 1000))
    brief_verification = verify_executive_brief(brief, meta, detail)
    completed_at = _now_iso()
    duration_ms = _elapsed_ms(meta.get("created_at", completed_at), completed_at)

    raw_bytes = int(event.get("raw_bytes") or meta.get("raw_bytes") or 0)
    curated_bytes = int(event.get("curated_bytes") or meta.get("curated_bytes") or 0)
    etl_ms = int(event.get("etl_ms") or meta.get("etl_ms") or 0)
    analytics_ms = int(event.get("analytics_ms") or meta.get("analytics_ms") or 0)
    ddb_kb = float(event.get("ddb_kb") or meta.get("ddb_kb") or 80.0)
    records_processed = int((meta.get("quality_summary") or {}).get("total_raw_records", 0))

    use_bedrock = brief_source.startswith("bedrock:")
    model_used = brief_source.split(":", 1)[1] if use_bedrock else ""

    finops = compute_finops_estimate(
        records_processed=records_processed,
        raw_bytes=raw_bytes,
        curated_bytes=curated_bytes,
        lambda_ms_total=etl_ms + analytics_ms + brief_ms,
        ddb_kb=ddb_kb,
        bedrock_input_tokens=int(usage.get("inputTokens", 0)),
        bedrock_output_tokens=int(usage.get("outputTokens", 0)),
        bedrock_model_id=model_used,
        use_bedrock=use_bedrock,
    )

    repo.update_run_meta(
        run_id,
        {
            "status": "COMPLETED",
            "stage": "COMPLETED",
            "completed_at": completed_at,
            "duration_ms": duration_ms,
            "brief_ms": brief_ms,
            "executive_brief": brief,
            "brief_source": brief_source,
            "brief_verification": brief_verification,
            "finops": finops,
        },
    )

    kpis = meta.get("kpis") or {}
    return {
        "run_id": run_id,
        "label": str(meta.get("label") or run_id),
        "status": "COMPLETED",
        "brief_source": brief_source,
        "duration_ms": duration_ms,
        "total_margin_leakage": float(kpis.get("total_margin_leakage", 0)),
        "leaking_skus_count": int(kpis.get("leaking_skus_count", 0)),
        "recoverable_monthly_usd": float(kpis.get("recoverable_monthly_usd", 0)),
        "usage": usage,
    }
