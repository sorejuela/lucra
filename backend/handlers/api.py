"""API Gateway HTTP v2 router para Lucra."""

from __future__ import annotations

import json
import logging
import os
import re
import sys
import uuid
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Any, Callable

logger = logging.getLogger(__name__)
if not logger.handlers:
    logging.basicConfig(level=logging.INFO)

BACKEND_DIR = str(Path(__file__).resolve().parent.parent)
if BACKEND_DIR not in sys.path:
    sys.path.insert(0, BACKEND_DIR)

from shared.analytics import export_action_plan_csv, simulate_recovery
from shared.brief import answer_data_question
from shared.storage import (
    REQUIRED_FILES,
    SAMPLE_DATA_DIR,
    Repository,
    is_local_mode,
    sanitize_execution_id,
)

MAX_UPLOAD_BYTES = 2 * 1024 * 1024
MAX_RUNS_PER_HOUR = 25
MAX_ASK_PER_HOUR = 60


class BadRequestError(ValueError):
    """Petición mal formada o parámetros inválidos del cliente."""
ALLOWED_SCENARIOS = {
    "mes_actual_fuga": "Mes actual · Fuga oculta",
    "mes_optimizado": "Mes optimizado · Post-corrección",
}

_LOCAL_STARTER: Callable[[str], str] | None = None


def set_local_pipeline_starter(fn: Callable[[str], str] | None) -> None:
    global _LOCAL_STARTER
    _LOCAL_STARTER = fn


def _now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


def _cors_headers(
    event: dict[str, Any] | None = None, extra: dict[str, str] | None = None
) -> dict[str, str]:
    allowed_raw = os.environ.get("ALLOWED_ORIGINS", "").strip()
    origin_resp = "*"
    if allowed_raw and not is_local_mode():
        allowed = [o.strip().rstrip("/") for o in allowed_raw.split(",") if o.strip()]
        req_headers = (event or {}).get("headers") or {}
        req_origin = ""
        for k, v in req_headers.items():
            if k.lower() == "origin":
                req_origin = str(v).strip().rstrip("/")
                break
        if req_origin in allowed:
            origin_resp = req_origin
        elif allowed:
            origin_resp = allowed[0]

    headers = {
        "Access-Control-Allow-Origin": origin_resp,
        "Access-Control-Allow-Headers": "Content-Type,Authorization",
        "Access-Control-Allow-Methods": "GET,POST,PUT,OPTIONS",
        "Vary": "Origin",
    }
    if extra:
        headers.update(extra)
    return headers


def _json_resp(
    status: int, payload: Any, event: dict[str, Any] | None = None
) -> dict[str, Any]:
    return {
        "statusCode": status,
        "headers": _cors_headers(event, {"Content-Type": "application/json; charset=utf-8"}),
        "body": json.dumps(payload, ensure_ascii=False),
    }


def _sanitize_meta_for_client(meta: dict[str, Any]) -> dict[str, Any]:
    cleaned = dict(meta)
    arn = cleaned.pop("execution_arn", None)
    if arn and not cleaned.get("execution_id"):
        cleaned["execution_id"] = sanitize_execution_id(arn)
    return cleaned


def _check_hourly_run_limit(repo: Repository) -> bool:
    """Devuelve True si aún hay cupo; False si se alcanzó el tope anti-abuso."""
    recent = repo.list_runs(limit=MAX_RUNS_PER_HOUR + 5)
    cutoff = datetime.now(timezone.utc) - timedelta(hours=1)
    count = 0
    for r in recent:
        created = r.get("created_at")
        if not created:
            continue
        try:
            dt = datetime.fromisoformat(str(created).replace("Z", "+00:00"))
            if dt >= cutoff:
                count += 1
        except ValueError:
            continue
    return count < MAX_RUNS_PER_HOUR


def _start_pipeline(run_id: str, scenario: str, label: str) -> str:
    if is_local_mode():
        if _LOCAL_STARTER is not None:
            return _LOCAL_STARTER(run_id)
        from handlers.analytics_engine import handler as analytics_handler
        from handlers.brief_bedrock import handler as brief_handler
        from handlers.etl_quality import handler as etl_handler

        s1 = etl_handler({"run_id": run_id})
        s2 = analytics_handler(s1)
        brief_handler(s2)
        return f"local-execution-{run_id}"

    import boto3

    sfn_arn = os.environ["STEP_FUNCTIONS_ARN"]
    sfn = boto3.client("stepfunctions")
    resp = sfn.start_execution(
        stateMachineArn=sfn_arn,
        name=f"lucra-{run_id}-{uuid.uuid4().hex[:6]}",
        input=json.dumps({"run_id": run_id, "scenario": scenario, "label": label}),
    )
    return sanitize_execution_id(str(resp["executionArn"]))


def _parse_body(event: dict[str, Any]) -> dict[str, Any]:
    raw_body = event.get("body")
    if not raw_body:
        return {}
    try:
        if event.get("isBase64Encoded"):
            import base64

            raw_body = base64.b64decode(raw_body).decode("utf-8")
        if isinstance(raw_body, dict):
            return raw_body
        parsed = json.loads(raw_body)
    except Exception as exc:
        raise BadRequestError("El cuerpo de la petición no es un JSON válido") from exc
    if not isinstance(parsed, dict):
        raise BadRequestError("El cuerpo JSON debe ser un objeto")
    return parsed


def handler(event: dict[str, Any], context: Any = None) -> dict[str, Any]:
    http_ctx = event.get("requestContext", {}).get("http", {})
    method = (http_ctx.get("method") or event.get("httpMethod") or "GET").upper()
    path = event.get("rawPath") or event.get("path") or "/"
    if len(path) > 1 and path.endswith("/"):
        path = path[:-1]

    if method == "OPTIONS":
        return {"statusCode": 204, "headers": _cors_headers(event), "body": ""}

    repo = Repository()

    try:
        # GET /health
        if method == "GET" and path == "/health":
            return _json_resp(
                200,
                {
                    "ok": True,
                    "service": "lucra-api",
                    "mode": "local" if is_local_mode() else "aws",
                    "region": os.environ.get("AWS_REGION", "us-east-1"),
                },
                event,
            )

        # GET /runs
        if method == "GET" and path == "/runs":
            runs = repo.list_runs(limit=20)
            return _json_resp(200, {"runs": runs}, event)

        # POST /runs/upload-urls
        if method == "POST" and path == "/runs/upload-urls":
            body = _parse_body(event)
            run_id = f"run-{datetime.now(timezone.utc).strftime('%Y%m%d-%H%M%S')}-{uuid.uuid4().hex[:6]}"
            label = str(body.get("label") or f"Lote personalizado · {run_id[-6:]}").strip()
            now_iso = _now_iso()
            meta = {
                "run_id": run_id,
                "label": label,
                "scenario": "custom_upload",
                "status": "PENDING",
                "stage": "AWAITING_UPLOAD",
                "created_at": now_iso,
            }
            repo.put_run_meta(meta)
            upload_urls = {
                fn: repo.generate_presigned_put_url(
                    key=f"raw/{run_id}/{fn}",
                    content_type="application/json" if fn.endswith(".json") else "text/csv",
                )
                for fn in REQUIRED_FILES
            }
            return _json_resp(
                201, {"run_id": run_id, "label": label, "upload_urls": upload_urls}, event
            )

        # POST /runs/demo-scenario
        if method == "POST" and path == "/runs/demo-scenario":
            if not _check_hourly_run_limit(repo):
                return _json_resp(
                    429,
                    {"error": "Límite horario de ejecuciones alcanzado. Intenta más tarde."},
                    event,
                )

            body = _parse_body(event)
            scenario = str(body.get("scenario") or "mes_actual_fuga").strip()
            if scenario not in ALLOWED_SCENARIOS:
                return _json_resp(
                    400,
                    {"error": f"Escenario no válido. Opciones: {sorted(ALLOWED_SCENARIOS)}"},
                    event,
                )

            run_id = f"run-{datetime.now(timezone.utc).strftime('%Y%m%d-%H%M%S')}-{uuid.uuid4().hex[:6]}"
            label = str(body.get("label") or ALLOWED_SCENARIOS[scenario]).strip()
            now_iso = _now_iso()

            repo.put_run_meta(
                {
                    "run_id": run_id,
                    "label": label,
                    "scenario": scenario,
                    "status": "RUNNING",
                    "stage": "STAGING",
                    "created_at": now_iso,
                }
            )
            repo.stage_sample_scenario(run_id, scenario)
            exec_id = _start_pipeline(run_id, scenario, label)
            return _json_resp(
                202,
                {
                    "run_id": run_id,
                    "label": label,
                    "scenario": scenario,
                    "status": "RUNNING",
                    "stage": "CLEANING",
                    "execution_id": exec_id,
                },
                event,
            )

        # POST /runs/{run_id}/start
        m_start = re.fullmatch(r"/runs/([A-Za-z0-9_-]+)/start", path)
        if method == "POST" and m_start:
            if not _check_hourly_run_limit(repo):
                return _json_resp(
                    429,
                    {"error": "Límite horario de ejecuciones alcanzado. Intenta más tarde."},
                    event,
                )

            run_id = m_start.group(1)
            meta = repo.get_run_meta(run_id)
            if meta is None:
                return _json_resp(404, {"error": f"Corrida no encontrada: {run_id}"}, event)

            missing: list[str] = []
            oversized: list[str] = []
            for fn in REQUIRED_FILES:
                size = repo.head_object_size(f"raw/{run_id}/{fn}")
                if size is None or size == 0:
                    missing.append(fn)
                elif size > MAX_UPLOAD_BYTES:
                    oversized.append(fn)

            if missing or oversized:
                return _json_resp(
                    400,
                    {
                        "error": "Faltan archivos requeridos o exceden 2 MB",
                        "missing_files": missing,
                        "oversized_files": oversized,
                    },
                    event,
                )

            repo.update_run_meta(run_id, {"status": "RUNNING", "stage": "CLEANING"})
            exec_id = _start_pipeline(
                run_id, meta.get("scenario", "custom_upload"), meta.get("label", run_id)
            )
            return _json_resp(
                202,
                {
                    "run_id": run_id,
                    "status": "RUNNING",
                    "stage": "CLEANING",
                    "execution_id": exec_id,
                },
                event,
            )

        # POST /runs/{run_id}/simulate
        m_sim = re.fullmatch(r"/runs/([A-Za-z0-9_-]+)/simulate", path)
        if method == "POST" and m_sim:
            run_id = m_sim.group(1)
            detail = repo.get_run_detail(run_id)
            if detail is None:
                return _json_resp(404, {"error": f"Detalle no disponible para {run_id}"}, event)
            params = _parse_body(event)
            sim = simulate_recovery(detail, params)
            return _json_resp(200, sim, event)

        # POST /runs/{run_id}/ask
        m_ask = re.fullmatch(r"/runs/([A-Za-z0-9_-]+)/ask", path)
        if method == "POST" and m_ask:
            if not repo.increment_hourly_counter("ask", MAX_ASK_PER_HOUR):
                return _json_resp(
                    429,
                    {"error": "Límite horario de consultas a Bedrock alcanzado. Intenta más tarde."},
                    event,
                )
            run_id = m_ask.group(1)
            body = _parse_body(event)
            question = str(body.get("question") or "").strip()
            if not question:
                return _json_resp(400, {"error": "Escribe una pregunta sobre la auditoría"}, event)
            meta = repo.get_run_meta(run_id)
            detail = repo.get_run_detail(run_id)
            if meta is None or detail is None:
                return _json_resp(404, {"error": f"No hay datos disponibles para {run_id}"}, event)
            sim_params = body.get("simulation_params")
            if not isinstance(sim_params, dict):
                sim_params = None
            ans = answer_data_question(meta, detail, question, sim_params=sim_params)
            return _json_resp(200, ans, event)

        # GET / POST /runs/{run_id}/export
        m_exp = re.fullmatch(r"/runs/([A-Za-z0-9_-]+)/export", path)
        if method in {"GET", "POST"} and m_exp:
            run_id = m_exp.group(1)
            meta = repo.get_run_meta(run_id)
            detail = repo.get_run_detail(run_id)
            if meta is None or detail is None:
                return _json_resp(404, {"error": f"No hay datos exportables para {run_id}"}, event)
            sim_params = _parse_body(event) if method == "POST" else None
            csv_text = export_action_plan_csv(meta, detail, sim_params=sim_params)
            return {
                "statusCode": 200,
                "headers": _cors_headers(
                    event,
                    {
                        "Content-Type": "text/csv; charset=utf-8",
                        "Content-Disposition": f'attachment; filename="lucra-plan-{run_id}.csv"',
                    },
                ),
                "body": csv_text,
            }

        # GET /runs/{run_id}
        m_get = re.fullmatch(r"/runs/([A-Za-z0-9_-]+)", path)
        if method == "GET" and m_get:
            run_id = m_get.group(1)
            meta = repo.get_run_meta(run_id)
            if meta is None:
                return _json_resp(404, {"error": f"Corrida no encontrada: {run_id}"}, event)
            detail = repo.get_run_detail(run_id)
            return _json_resp(200, {"meta": _sanitize_meta_for_client(meta), "detail": detail}, event)

        # GET /samples/{scenario}/{filename}
        m_samp = re.fullmatch(r"/samples/([A-Za-z0-9_-]+)/([A-Za-z0-9_.-]+)", path)
        if method == "GET" and m_samp:
            scenario, filename = m_samp.group(1), m_samp.group(2)
            if scenario not in ALLOWED_SCENARIOS or filename not in REQUIRED_FILES:
                return _json_resp(404, {"error": "Archivo de muestra no encontrado"}, event)
            file_path = SAMPLE_DATA_DIR / scenario / filename
            if not file_path.exists():
                return _json_resp(404, {"error": "Archivo de muestra no generado"}, event)
            ctype = (
                "application/json; charset=utf-8"
                if filename.endswith(".json")
                else "text/csv; charset=utf-8"
            )
            return {
                "statusCode": 200,
                "headers": _cors_headers(
                    event,
                    {
                        "Content-Type": ctype,
                        "Content-Disposition": f'attachment; filename="{filename}"',
                    },
                ),
                "body": file_path.read_text(encoding="utf-8"),
            }

        return _json_resp(404, {"error": f"Ruta no encontrada: {method} {path}"}, event)

    except BadRequestError as exc:
        return _json_resp(400, {"error": str(exc)}, event)
    except Exception:
        logger.exception("Error interno procesando %s %s", method, path)
        return _json_resp(500, {"error": "Error interno procesando la solicitud"}, event)
