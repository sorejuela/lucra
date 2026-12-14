"""Step 3 de Step Functions: memo ejecutivo en Amazon Bedrock + FinOps y manejo de fallos."""

from __future__ import annotations

import sys
import time
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

BACKEND_DIR = str(Path(__file__).resolve().parent.parent)
if BACKEND_DIR not in sys.path:
    sys.path.insert(0, BACKEND_DIR)

from shared.analytics import compute_finops_estimate
from shared.brief import generate_executive_brief
from shared.storage import Repository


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
        error_msg = str(event.get("error", "Error en pipeline Step Functions"))[:400]
        repo.update_run_meta(
            run_id,
            {
                "status": "FAILED",
                "stage": "FAILED",
                "error": error_msg,
                "completed_at": _now_iso(),
            },
        )
        return {"run_id": run_id, "status": "FAILED"}

    meta = repo.get_run_meta(run_id)
    detail = repo.get_run_detail(run_id)
    if meta is None or detail is None:
        raise RuntimeError(f"Metadata o detalle incompleto para corrida {run_id}")

    brief, brief_source, usage = generate_executive_brief(meta, detail)
    brief_ms = max(1, int((time.perf_counter() - t0) * 1000))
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
            "executive_brief": brief,
            "brief_source": brief_source,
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
