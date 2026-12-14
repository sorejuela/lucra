"""Step 1 de Step Functions: validación, normalización y cuarentena en S3."""

from __future__ import annotations

import os
import sys
from pathlib import Path
from typing import Any

BACKEND_DIR = str(Path(__file__).resolve().parent.parent)
if BACKEND_DIR not in sys.path:
    sys.path.insert(0, BACKEND_DIR)

from shared.quality import validate_and_clean
from shared.storage import Repository


def handler(event: dict[str, Any], context: Any = None) -> dict[str, Any]:
    run_id = event["run_id"]
    repo = Repository()
    start_updates: dict[str, Any] = {"status": "RUNNING", "stage": "CLEANING"}
    if event.get("execution_arn"):
        start_updates["execution_arn"] = str(event["execution_arn"])
    repo.update_run_meta(run_id, start_updates)

    sales_csv = repo.get_text(f"raw/{run_id}/ventas_ecommerce.csv")
    erp_json = repo.get_text(f"raw/{run_id}/costos_erp.json")
    shipments_csv = repo.get_text(f"raw/{run_id}/envios_logistica.csv")
    returns_json = repo.get_text(f"raw/{run_id}/devoluciones_soporte.json")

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

    repo.update_run_meta(
        run_id,
        {
            "stage": "ANALYZING",
            "quality_summary": result["quality_summary"],
            "quarantine_key": quarantine_key,
            "clean_stage_key": clean_stage_key,
        },
    )

    return {
        "run_id": run_id,
        "clean_stage_key": clean_stage_key,
        "quarantine_key": quarantine_key,
        "quality_summary": result["quality_summary"],
    }
