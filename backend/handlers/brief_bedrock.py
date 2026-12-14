"""Step 3 de Step Functions: memo ejecutivo en Amazon Bedrock + manejo de fallos."""

from __future__ import annotations

import sys
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

BACKEND_DIR = str(Path(__file__).resolve().parent.parent)
if BACKEND_DIR not in sys.path:
    sys.path.insert(0, BACKEND_DIR)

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

    brief, brief_source = generate_executive_brief(meta, detail)
    completed_at = _now_iso()
    duration_ms = _elapsed_ms(meta.get("created_at", completed_at), completed_at)

    # Ajustar costo FinOps real según si respondió Bedrock
    finops = dict(meta.get("finops") or {})
    if not brief_source.startswith("bedrock"):
        finops["bedrock_usd"] = 0.0
        finops["total_run_usd"] = round(
            float(finops.get("s3_usd", 0.0004))
            + float(finops.get("step_functions_usd", 0.0001))
            + float(finops.get("lambda_usd", 0.0008))
            + float(finops.get("dynamodb_usd", 0.0003)),
            4,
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

    return {
        "run_id": run_id,
        "status": "COMPLETED",
        "brief_source": brief_source,
        "duration_ms": duration_ms,
    }
