"""Step 1 de Step Functions: validación, normalización y cuarentena en S3."""

from __future__ import annotations

import sys
import time
from pathlib import Path
from typing import Any

BACKEND_DIR = str(Path(__file__).resolve().parent.parent)
if BACKEND_DIR not in sys.path:
    sys.path.insert(0, BACKEND_DIR)

from shared.quality import validate_and_clean
from shared.storage import Repository, sanitize_execution_id


def handler(event: dict[str, Any], context: Any = None) -> dict[str, Any]:
    t0 = time.perf_counter()
    run_id = event["run_id"]
    repo = Repository()
    start_updates: dict[str, Any] = {"status": "RUNNING", "stage": "CLEANING"}
    exec_id = sanitize_execution_id(event.get("execution_arn") or event.get("execution_id"))
    if exec_id:
        start_updates["execution_id"] = exec_id
    repo.update_run_meta(run_id, start_updates)

    sales_csv = repo.get_text(f"raw/{run_id}/ventas_ecommerce.csv")
    erp_json = repo.get_text(f"raw/{run_id}/costos_erp.json")
    shipments_csv = repo.get_text(f"raw/{run_id}/envios_logistica.csv")
    returns_json = repo.get_text(f"raw/{run_id}/devoluciones_soporte.json")

    raw_bytes = sum(
        len(t.encode("utf-8")) for t in (sales_csv, erp_json, shipments_csv, returns_json)
    )

    result = validate_and_clean(sales_csv, erp_json, shipments_csv, returns_json)

    quarantine_key = f"quarantine/{run_id}/issues.json"
    clean_stage_key = f"curated/{run_id}/clean_stage.json"
    repo.put_json(quarantine_key, {"run_id": run_id, "issues": result["quarantine_issues"]})
    repo.put_json(
        clean_stage_key,
        {
            "run_id": run_id,
            "quality_summary": result["quality_summary"],
            "clean_orders": result["clean_orders"],
        },
    )

    etl_ms = max(1, int((time.perf_counter() - t0) * 1000))

    repo.update_run_meta(
        run_id,
        {
            "stage": "ANALYZING",
            "quality_summary": result["quality_summary"],
            "quarantine_key": quarantine_key,
            "clean_stage_key": clean_stage_key,
            "raw_bytes": raw_bytes,
            "etl_ms": etl_ms,
        },
    )

    return {
        "run_id": run_id,
        "clean_stage_key": clean_stage_key,
        "quarantine_key": quarantine_key,
        "quality_summary": result["quality_summary"],
        "raw_bytes": raw_bytes,
        "etl_ms": etl_ms,
    }
