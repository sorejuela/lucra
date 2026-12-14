"""Servidor HTTP local que replica API Gateway v2 + Step Functions + S3 presigned PUT."""

from __future__ import annotations

import json
import os
import sys
import threading
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import urlparse

os.environ.setdefault("LUCRA_LOCAL_MODE", "1")
os.environ.setdefault("ENABLE_BEDROCK", "0")

BACKEND_DIR = str(Path(__file__).resolve().parent)
if BACKEND_DIR not in sys.path:
    sys.path.insert(0, BACKEND_DIR)

from handlers.analytics_engine import handler as analytics_handler
from handlers.api import handler as api_handler, set_local_pipeline_starter
from handlers.brief_bedrock import handler as brief_handler
from handlers.etl_quality import handler as etl_handler
from shared.storage import Repository


def _run_pipeline_async(run_id: str) -> str:
    def worker() -> None:
        try:
            time.sleep(0.25)
            s1 = etl_handler({"run_id": run_id})
            time.sleep(0.25)
            s2 = analytics_handler(s1)
            time.sleep(0.25)
            brief_handler(s2)
        except Exception as exc:
            brief_handler({"run_id": run_id, "action": "MARK_FAILED", "error": str(exc)})

    t = threading.Thread(target=worker, daemon=True)
    t.start()
    return f"local:sfn:execution:{run_id}"


def _seed_initial_run_if_empty() -> None:
    repo = Repository()
    if repo.list_runs(limit=1):
        return
    resp = api_handler(
        {
            "requestContext": {"http": {"method": "POST"}},
            "rawPath": "/runs/demo-scenario",
            "body": json.dumps({"scenario": "mes_actual_fuga"}),
        }
    )
    if resp["statusCode"] in (200, 202):
        run_id = json.loads(resp["body"])["run_id"]
        # Esperar a que termine la corrida semilla inicial
        for _ in range(30):
            meta = repo.get_run_meta(run_id)
            if meta and meta.get("status") in ("COMPLETED", "FAILED"):
                print(f"[local_server] Escenario semilla listo: {run_id} ({meta.get('status')})")
                break
            time.sleep(0.15)


class LucraLocalHandler(BaseHTTPRequestHandler):
    def log_message(self, format: str, *args) -> None:
        sys.stdout.write(f"[local_api] {format % args}\n")

    def _read_body(self) -> str:
        length = int(self.headers.get("Content-Length") or "0")
        if length <= 0:
            return ""
        return self.rfile.read(length).decode("utf-8")

    def _dispatch(self, method: str) -> None:
        parsed = urlparse(self.path)
        body_text = self._read_body()

        # Soporte para PUT directo de subida simulada (/local-upload/raw/...)
        if method == "PUT" and parsed.path.startswith("/local-upload/"):
            key = parsed.path[len("/local-upload/") :]
            repo = Repository()
            ctype = self.headers.get("Content-Type", "text/plain")
            repo.put_text(key, body_text, content_type=ctype)
            self.send_response(200)
            self.send_header("Access-Control-Allow-Origin", "*")
            self.end_headers()
            return

        event = {
            "requestContext": {"http": {"method": method}},
            "rawPath": parsed.path,
            "body": body_text if body_text else None,
            "isBase64Encoded": False,
        }
        resp = api_handler(event)
        status = int(resp.get("statusCode", 200))
        headers = resp.get("headers", {})
        resp_body = resp.get("body", "")

        self.send_response(status)
        for k, v in headers.items():
            self.send_header(k, v)
        self.end_headers()
        if resp_body:
            self.wfile.write(resp_body.encode("utf-8"))

    def do_OPTIONS(self) -> None:
        self._dispatch("OPTIONS")

    def do_GET(self) -> None:
        self._dispatch("GET")

    def do_POST(self) -> None:
        self._dispatch("POST")

    def do_PUT(self) -> None:
        self._dispatch("PUT")


def main() -> None:
    set_local_pipeline_starter(_run_pipeline_async)
    _seed_initial_run_if_empty()
    port = int(os.environ.get("PORT", "8000"))
    server = ThreadingHTTPServer(("127.0.0.1", port), LucraLocalHandler)
    print(f"[local_server] Lucra API escuchando en http://127.0.0.1:{port}")
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        server.shutdown()


if __name__ == "__main__":
    main()
