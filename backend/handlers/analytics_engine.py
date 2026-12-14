"""Step 2 de Step Functions: motor determinístico de margen neto real y causa raíz."""

from __future__ import annotations

import json
import os
import sys
import time
from pathlib import Path
from typing import Any

BACKEND_DIR = str(Path(__file__).resolve().parent.parent)
if BACKEND_DIR not in sys.path:
    sys.path.insert(0, BACKEND_DIR)

from shared.analytics import analyze_orders, compute_finops_estimate
from shared.storage import Repository


def handler(event: dict[str, Any], context: Any = None) -> dict[str, Any]:
    t0 = time.perf_counter()
    run_id = event["run_id"]
    repo = Repository()

    clean_stage_key = event.get("clean_stage_key", f"curated/{run_id}/clean_stage.json")
    quarantine_key = event.get("quarantine_key", f"quarantine/{run_id}/issues.json")

    clean_stage = repo.get_json(clean_stage_key)
    quarantine_doc = repo.get_json(quarantine_key)
    issues = quarantine_doc.get("issues", [])
    quality_summary = clean_stage["quality_summary"]
    clean_orders = clean_stage["clean_orders"]

    use_bedrock = os.environ.get("ENABLE_BEDROCK", "1") == "1"
    analysis = analyze_orders(
        clean_orders=clean_orders,
        quality_summary=quality_summary,
        quarantine_issues=issues,
        use_bedrock=use_bedrock,
    )

    unified_orders = analysis.pop("unified_orders")
    unified_jsonl = "\n".join(json.dumps(row, ensure_ascii=False) for row in unified_orders)
    analysis_json_text = json.dumps(analysis, ensure_ascii=False)

    unified_key = f"curated/{run_id}/unified_orders.jsonl"
    analysis_key = f"curated/{run_id}/analysis.json"

    repo.put_text(unified_key, unified_jsonl, content_type="application/x-ndjson")
    repo.put_json(analysis_key, analysis)

    curated_bytes = len(unified_jsonl.encode("utf-8")) + len(analysis_json_text.encode("utf-8"))

    detail_payload = {
        "skus": analysis["skus"],
        "carrier_region_matrix": analysis["carrier_region_matrix"],
        "levers": analysis["levers"],
        "recommended_simulation": analysis["recommended_simulation"],
        "quarantine_sample": analysis["quarantine_sample"],
    }
    ddb_kb = len(json.dumps(detail_payload, ensure_ascii=False).encode("utf-8")) / 1024.0
    repo.put_run_detail(run_id, detail_payload)

    analytics_ms = max(1, int((time.perf_counter() - t0) * 1000))
    existing_meta = repo.get_run_meta(run_id) or {}
    raw_bytes = int(event.get("raw_bytes") or existing_meta.get("raw_bytes") or 0)
    etl_ms = int(event.get("etl_ms") or existing_meta.get("etl_ms") or 0)

    finops = compute_finops_estimate(
        records_processed=quality_summary["total_raw_records"],
        raw_bytes=raw_bytes,
        curated_bytes=curated_bytes,
        lambda_ms_total=etl_ms + analytics_ms,
        ddb_kb=ddb_kb,
        bedrock_input_tokens=0,
        bedrock_output_tokens=0,
        bedrock_model_id="",
        use_bedrock=use_bedrock,
    )

    repo.update_run_meta(
        run_id,
        {
            "stage": "GENERATING_BRIEF",
            "kpis": analysis["kpis"],
            "waterfall": analysis["waterfall"],
            "finops": finops,
            "curated_key": unified_key,
            "analysis_key": analysis_key,
            "raw_bytes": raw_bytes,
            "curated_bytes": curated_bytes,
            "etl_ms": etl_ms,
            "analytics_ms": analytics_ms,
            "ddb_kb": round(ddb_kb, 1),
        },
    )

    return {
        "run_id": run_id,
        "analysis_key": analysis_key,
        "curated_key": unified_key,
        "raw_bytes": raw_bytes,
        "curated_bytes": curated_bytes,
        "etl_ms": etl_ms,
        "analytics_ms": analytics_ms,
        "ddb_kb": round(ddb_kb, 1),
    }
