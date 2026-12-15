"""Capa de persistencia unificada (S3 + DynamoDB en AWS, archivos en modo local)."""

from __future__ import annotations

import json
import os
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

from shared.ddb import from_ddb, to_ddb

_LOCAL_RATE_COUNTERS: dict[str, int] = {}


def reset_local_rate_limits() -> None:
    _LOCAL_RATE_COUNTERS.clear()

BACKEND_DIR = Path(__file__).resolve().parent.parent
SAMPLE_DATA_DIR = BACKEND_DIR / "sample_data"
LOCAL_RUNTIME_DIR = Path(
    os.environ.get(
        "LUCRA_LOCAL_RUNTIME_DIR",
        str(BACKEND_DIR.parent / ".local_runtime"),
    )
)

REQUIRED_FILES = (
    "ventas_ecommerce.csv",
    "costos_erp.json",
    "envios_logistica.csv",
    "devoluciones_soporte.json",
)


def is_local_mode() -> bool:
    return os.environ.get("LUCRA_LOCAL_MODE", "0") == "1"


def sanitize_execution_id(val: str | None) -> str:
    """Extrae únicamente el nombre de ejecución sin exponer ARN ni Account ID."""
    if not val:
        return ""
    return str(val).rsplit(":", 1)[-1].strip()


class Repository:
    """Abstrae lectura/escritura en S3 y DynamoDB con soporte transparente local."""

    def __init__(self) -> None:
        self.local = is_local_mode()
        self.bucket = os.environ.get("DATALAKE_BUCKET", "")
        self.table_name = os.environ.get("RUNS_TABLE", "")
        self._s3 = None
        self._table = None

        if self.local:
            (LOCAL_RUNTIME_DIR / "s3").mkdir(parents=True, exist_ok=True)
            (LOCAL_RUNTIME_DIR / "ddb").mkdir(parents=True, exist_ok=True)

    @property
    def s3(self):
        if self._s3 is None:
            import boto3

            self._s3 = boto3.client("s3")
        return self._s3

    @property
    def table(self):
        if self._table is None:
            import boto3

            ddb = boto3.resource("dynamodb")
            self._table = ddb.Table(self.table_name)
        return self._table

    # --- S3 / Data Lake ---

    def _local_s3_path(self, key: str) -> Path:
        safe_key = key.lstrip("/")
        path = (LOCAL_RUNTIME_DIR / "s3" / safe_key).resolve()
        root = (LOCAL_RUNTIME_DIR / "s3").resolve()
        if not str(path).startswith(str(root)):
            raise ValueError(f"Ruta S3 inválida: {key}")
        return path

    def put_text(self, key: str, content: str, content_type: str = "text/plain") -> None:
        if self.local:
            path = self._local_s3_path(key)
            path.parent.mkdir(parents=True, exist_ok=True)
            path.write_text(content, encoding="utf-8")
            return
        self.s3.put_object(
            Bucket=self.bucket,
            Key=key,
            Body=content.encode("utf-8"),
            ContentType=content_type,
        )

    def put_json(self, key: str, data: Any) -> None:
        self.put_text(
            key,
            json.dumps(data, ensure_ascii=False, indent=2),
            content_type="application/json",
        )

    def get_text(self, key: str) -> str:
        if self.local:
            return self._local_s3_path(key).read_text(encoding="utf-8")
        resp = self.s3.get_object(Bucket=self.bucket, Key=key)
        return resp["Body"].read().decode("utf-8")

    def get_json(self, key: str) -> Any:
        return json.loads(self.get_text(key))

    def head_object_size(self, key: str) -> int | None:
        if self.local:
            path = self._local_s3_path(key)
            return path.stat().st_size if path.exists() else None
        try:
            resp = self.s3.head_object(Bucket=self.bucket, Key=key)
            return int(resp["ContentLength"])
        except Exception:
            return None

    def generate_presigned_put_url(
        self, key: str, content_type: str, expires_in: int = 900
    ) -> str:
        if self.local:
            return f"/local-upload/{key}"
        return self.s3.generate_presigned_url(
            ClientMethod="put_object",
            Params={
                "Bucket": self.bucket,
                "Key": key,
                "ContentType": content_type,
            },
            ExpiresIn=expires_in,
        )

    def stage_sample_scenario(self, run_id: str, scenario: str) -> list[str]:
        scenario_dir = SAMPLE_DATA_DIR / scenario
        if not scenario_dir.exists():
            raise FileNotFoundError(f"Escenario no encontrado: {scenario}")
        staged_keys: list[str] = []
        for filename in REQUIRED_FILES:
            src = scenario_dir / filename
            content = src.read_text(encoding="utf-8")
            ctype = "application/json" if filename.endswith(".json") else "text/csv"
            key = f"raw/{run_id}/{filename}"
            self.put_text(key, content, content_type=ctype)
            staged_keys.append(key)
        return staged_keys

    # --- DynamoDB / Índice de corridas ---

    def _local_meta_path(self, run_id: str) -> Path:
        return LOCAL_RUNTIME_DIR / "ddb" / f"meta_{run_id}.json"

    def _local_detail_path(self, run_id: str) -> Path:
        return LOCAL_RUNTIME_DIR / "ddb" / f"detail_{run_id}.json"

    @staticmethod
    def _build_index_item(meta: dict[str, Any]) -> dict[str, Any]:
        return {
            "PK": "RUNS",
            "SK": f"{meta['created_at']}#{meta['run_id']}",
            "run_id": meta["run_id"],
            "label": meta.get("label", meta["run_id"]),
            "scenario": meta.get("scenario", "custom"),
            "status": meta.get("status", "PENDING"),
            "stage": meta.get("stage", "PENDING"),
            "created_at": meta["created_at"],
            "completed_at": meta.get("completed_at"),
            "duration_ms": meta.get("duration_ms"),
            "brief_source": meta.get("brief_source"),
            "kpis": meta.get("kpis"),
            "quality_summary": meta.get("quality_summary"),
        }

    def put_run_meta(self, meta: dict[str, Any]) -> None:
        clean_meta = dict(meta)
        if "execution_arn" in clean_meta:
            clean_meta["execution_id"] = sanitize_execution_id(clean_meta.pop("execution_arn"))
        run_id = clean_meta["run_id"]
        item = {"PK": f"RUN#{run_id}", "SK": "META", **clean_meta}
        index_item = self._build_index_item(clean_meta)
        if self.local:
            self._local_meta_path(run_id).write_text(
                json.dumps(item, ensure_ascii=False, indent=2), encoding="utf-8"
            )
            return
        self.table.put_item(Item=to_ddb(item))
        self.table.put_item(Item=to_ddb(index_item))

    def get_run_meta(self, run_id: str) -> dict[str, Any] | None:
        if self.local:
            path = self._local_meta_path(run_id)
            if not path.exists():
                return None
            return json.loads(path.read_text(encoding="utf-8"))
        resp = self.table.get_item(Key={"PK": f"RUN#{run_id}", "SK": "META"})
        item = resp.get("Item")
        return from_ddb(item) if item else None

    def update_run_meta(self, run_id: str, updates: dict[str, Any]) -> dict[str, Any]:
        current = self.get_run_meta(run_id)
        if current is None:
            raise KeyError(f"Corrida no encontrada: {run_id}")
        merged = {**current, **updates}
        self.put_run_meta(merged)
        return merged

    def put_run_detail(self, run_id: str, detail: dict[str, Any]) -> None:
        item = {"PK": f"RUN#{run_id}", "SK": "DETAIL", "run_id": run_id, **detail}
        if self.local:
            self._local_detail_path(run_id).write_text(
                json.dumps(item, ensure_ascii=False, indent=2), encoding="utf-8"
            )
            return
        self.table.put_item(Item=to_ddb(item))

    def get_run_detail(self, run_id: str) -> dict[str, Any] | None:
        if self.local:
            path = self._local_detail_path(run_id)
            if not path.exists():
                return None
            return json.loads(path.read_text(encoding="utf-8"))
        resp = self.table.get_item(Key={"PK": f"RUN#{run_id}", "SK": "DETAIL"})
        item = resp.get("Item")
        return from_ddb(item) if item else None

    def list_runs(self, limit: int = 20) -> list[dict[str, Any]]:
        if self.local:
            items: list[dict[str, Any]] = []
            ddb_dir = LOCAL_RUNTIME_DIR / "ddb"
            for path in ddb_dir.glob("meta_*.json"):
                meta = json.loads(path.read_text(encoding="utf-8"))
                items.append(self._build_index_item(meta))
            items.sort(key=lambda x: x["SK"], reverse=True)
            return items[:limit]

        from boto3.dynamodb.conditions import Key

        resp = self.table.query(
            KeyConditionExpression=Key("PK").eq("RUNS"),
            ScanIndexForward=False,
            Limit=limit,
        )
        return [from_ddb(it) for it in resp.get("Items", [])]

    def increment_hourly_counter(self, scope: str, limit: int) -> bool:
        """Incrementa un contador atómico por hora y devuelve True si sigue dentro del límite."""
        hour_bucket = datetime.now(timezone.utc).strftime("%Y%m%d%H")
        if self.local:
            key = f"{scope}:{hour_bucket}"
            new_val = _LOCAL_RATE_COUNTERS.get(key, 0) + 1
            _LOCAL_RATE_COUNTERS[key] = new_val
            return new_val <= limit

        resp = self.table.update_item(
            Key={"PK": f"RATELIMIT#{scope}", "SK": hour_bucket},
            UpdateExpression="ADD #c :inc",
            ExpressionAttributeNames={"#c": "count"},
            ExpressionAttributeValues={":inc": 1},
            ReturnValues="UPDATED_NEW",
        )
        new_val = int(resp["Attributes"]["count"])
        return new_val <= limit
