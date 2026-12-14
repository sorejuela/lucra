"""Tests unitarios e integración local del pipeline serverless de Lucra."""

from __future__ import annotations

import json
import os
import re
import shutil
import sys
import tempfile
import unittest
from decimal import Decimal
from pathlib import Path

BACKEND_DIR = Path(__file__).resolve().parent.parent
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from shared.analytics import analyze_orders, simulate_recovery
from shared.ddb import from_ddb, to_ddb
from shared.quality import validate_and_clean


class TestLucraPipeline(unittest.TestCase):
    def setUp(self) -> None:
        self.tmp_dir = tempfile.mkdtemp(prefix="lucra_test_")
        os.environ["LUCRA_LOCAL_MODE"] = "1"
        os.environ["ENABLE_BEDROCK"] = "0"
        os.environ["LUCRA_LOCAL_RUNTIME_DIR"] = self.tmp_dir
        import shared.storage as st

        st.LOCAL_RUNTIME_DIR = Path(self.tmp_dir)

    def tearDown(self) -> None:
        shutil.rmtree(self.tmp_dir, ignore_errors=True)

    def test_ddb_roundtrip(self) -> None:
        payload = {"a": 12.34, "b": [{"c": 0.5}, {"d": 100}]}
        ddb_item = to_ddb(payload)
        self.assertIsInstance(ddb_item["a"], Decimal)
        back = from_ddb(ddb_item)
        self.assertAlmostEqual(back["a"], 12.34, places=2)
        self.assertEqual(back["b"][1]["d"], 100)

    def test_quality_quarantine_and_normalization(self) -> None:
        sample_dir = BACKEND_DIR / "sample_data" / "mes_actual_fuga"
        res = validate_and_clean(
            (sample_dir / "ventas_ecommerce.csv").read_text(encoding="utf-8"),
            (sample_dir / "costos_erp.json").read_text(encoding="utf-8"),
            (sample_dir / "envios_logistica.csv").read_text(encoding="utf-8"),
            (sample_dir / "devoluciones_soporte.json").read_text(encoding="utf-8"),
        )
        qs = res["quality_summary"]
        self.assertEqual(qs["valid_orders"], 1200)
        self.assertGreaterEqual(qs["duplicates_removed"], 8)
        self.assertGreaterEqual(qs["normalized_fields"], 10)
        self.assertEqual(qs["quarantined_count"], 30)
        reasons = {q["reason"] for q in res["quarantine_issues"]}
        self.assertIn("DUPLICATE_ORDER_ID", reasons)
        self.assertIn("INVALID_QUANTITY_OR_PRICE", reasons)
        self.assertIn("MISSING_ERP_COST", reasons)
        self.assertIn("MISSING_SHIPMENT", reasons)
        self.assertIn("ORPHAN_RETURN_TICKET", reasons)

    def test_analytics_waterfall_root_cause_and_simulator(self) -> None:
        sample_dir = BACKEND_DIR / "sample_data" / "mes_actual_fuga"
        qres = validate_and_clean(
            (sample_dir / "ventas_ecommerce.csv").read_text(encoding="utf-8"),
            (sample_dir / "costos_erp.json").read_text(encoding="utf-8"),
            (sample_dir / "envios_logistica.csv").read_text(encoding="utf-8"),
            (sample_dir / "devoluciones_soporte.json").read_text(encoding="utf-8"),
        )
        analysis = analyze_orders(
            qres["clean_orders"], qres["quality_summary"], qres["quarantine_issues"], use_bedrock=False
        )

        # Invariante exacto de la cascada en sentence case
        wf = {step["step"]: step["amount"] for step in analysis["waterfall"]}
        reconstructed = round(
            wf["Ventas netas"]
            + wf["Costo de producto y empaque"]
            + wf["Comisiones de pasarela"]
            + wf["Subsidio de flete"]
            + wf["Devoluciones y logística inversa"],
            2,
        )
        self.assertAlmostEqual(reconstructed, wf["Margen neto real"], places=2)
        self.assertAlmostEqual(wf["Margen neto real"], analysis["kpis"]["real_net_margin"], places=2)

        # SKU-101 estrella en ventas pero margen neto negativo por transportadora/retrasos
        top_sku = analysis["skus"][0]
        self.assertEqual(top_sku["sku_id"], "SKU-101")
        self.assertGreater(top_sku["apparent_gross_margin"], 15000)
        self.assertLess(top_sku["real_net_margin"], 0)
        self.assertEqual(top_sku["root_cause"], "CARRIER_DELAY_RETURNS")

        # Simulador de recuperación
        sim = simulate_recovery(
            analysis,
            {
                "enabled_carrier_switches": ["RapiEnvio Express|Sur", "RapiEnvio Express|Caribe"],
                "free_shipping_threshold_usd": 55,
                "defect_fix_skus": ["SKU-104"],
                "paused_skus": [],
                "price_increase_pct": 0,
            },
        )
        self.assertGreater(sim["projected_net_margin"], sim["baseline_net_margin"])
        self.assertGreater(sim["recovered_usd"], 15000)
        lever_sum = round(sum(sim["breakdown_by_lever"].values()), 2)
        self.assertAlmostEqual(lever_sum, sim["recovered_usd"], delta=0.5)

    def test_full_api_and_step_handlers(self) -> None:
        from handlers.api import handler as api_handler, set_local_pipeline_starter
        from handlers.brief_bedrock import handler as brief_handler

        set_local_pipeline_starter(None)

        # 1. Lanzar escenario demo
        resp_demo = api_handler(
            {
                "requestContext": {"http": {"method": "POST"}},
                "rawPath": "/runs/demo-scenario",
                "body": json.dumps({"scenario": "mes_actual_fuga"}),
            }
        )
        self.assertEqual(resp_demo["statusCode"], 202)
        run_id = json.loads(resp_demo["body"])["run_id"]

        # 2. Listar corridas
        resp_list = api_handler(
            {"requestContext": {"http": {"method": "GET"}}, "rawPath": "/runs"}
        )
        self.assertEqual(resp_list["statusCode"], 200)
        runs = json.loads(resp_list["body"])["runs"]
        self.assertEqual(len(runs), 1)
        self.assertEqual(runs[0]["status"], "COMPLETED")

        # 3. Consultar detalle completo
        resp_get = api_handler(
            {"requestContext": {"http": {"method": "GET"}}, "rawPath": f"/runs/{run_id}"}
        )
        self.assertEqual(resp_get["statusCode"], 200)
        data = json.loads(resp_get["body"])
        self.assertEqual(data["meta"]["brief_source"], "deterministic_fallback")
        self.assertIn("verdict", data["meta"]["executive_brief"])
        self.assertGreater(len(data["detail"]["skus"]), 10)
        self.assertIn("usage_metrics", data["meta"]["finops"])
        self.assertGreater(data["meta"]["finops"]["usage_metrics"]["raw_kb"], 0)
        self.assertGreater(data["meta"]["finops"]["usage_metrics"]["lambda_ms_total"], 0)

        # 4. Simular vía API
        resp_sim = api_handler(
            {
                "requestContext": {"http": {"method": "POST"}},
                "rawPath": f"/runs/{run_id}/simulate",
                "body": json.dumps(
                    {
                        "enabled_carrier_switches": ["RapiEnvio Express|Sur"],
                        "free_shipping_threshold_usd": 55,
                    }
                ),
            }
        )
        self.assertEqual(resp_sim["statusCode"], 200)
        sim_data = json.loads(resp_sim["body"])
        self.assertGreater(sim_data["recovered_usd"], 5000)

        # 5. Exportar CSV (GET base + POST con simulación personalizada)
        resp_exp = api_handler(
            {"requestContext": {"http": {"method": "GET"}}, "rawPath": f"/runs/{run_id}/export"}
        )
        self.assertEqual(resp_exp["statusCode"], 200)
        self.assertIn("SKU-101", resp_exp["body"])
        self.assertIn("Margen_Proyectado_USD", resp_exp["body"])

        resp_exp_sim = api_handler(
            {
                "requestContext": {"http": {"method": "POST"}},
                "rawPath": f"/runs/{run_id}/export",
                "body": json.dumps(
                    {
                        "paused_skus": ["SKU-101"],
                        "free_shipping_threshold_usd": 60,
                        "enabled_carrier_switches": ["RapiEnvio Express|Caribe"],
                    }
                ),
            }
        )
        self.assertEqual(resp_exp_sim["statusCode"], 200)
        csv_body = resp_exp_sim["body"]
        self.assertIn("Margen_Proyectado_USD", csv_body)
        self.assertIn("Delta_Simulacion_USD", csv_body)
        self.assertIn("Estado_Simulacion", csv_body)
        sku_101_line = next(
            (ln for ln in csv_body.splitlines() if ln.startswith("SKU-101,")), ""
        )
        self.assertIn(",PAUSADO,", sku_101_line)
        self.assertIn(",0.0,", sku_101_line)

        # 5b. Consultar a Bedrock / fallback determinístico vía /ask
        resp_ask_empty = api_handler(
            {
                "requestContext": {"http": {"method": "POST"}},
                "rawPath": f"/runs/{run_id}/ask",
                "body": json.dumps({"question": "   "}),
            }
        )
        self.assertEqual(resp_ask_empty["statusCode"], 400)

        resp_ask = api_handler(
            {
                "requestContext": {"http": {"method": "POST"}},
                "rawPath": f"/runs/{run_id}/ask",
                "body": json.dumps(
                    {
                        "question": "¿Por qué pierde dinero SKU-101?",
                        "simulation_params": {
                            "enabled_carrier_switches": ["RapiEnvio Express|Caribe"],
                            "free_shipping_threshold_usd": 55,
                            "defect_fix_skus": ["SKU-104"],
                            "paused_skus": [],
                            "price_increase_pct": 0,
                        },
                    }
                ),
            }
        )
        self.assertEqual(resp_ask["statusCode"], 200)
        ask_data = json.loads(resp_ask["body"])
        self.assertIn("SKU-101", ask_data["answer"])
        self.assertEqual(ask_data["model_source"], "deterministic_fallback")
        self.assertEqual(ask_data["estimated_cost_usd"], 0.0)

        # 5c. Validar salida para Choice -> PublishMarginAlert de Step Functions
        brief_out = brief_handler({"run_id": run_id})
        self.assertGreater(brief_out["total_margin_leakage"], 5000)
        self.assertGreaterEqual(brief_out["leaking_skus_count"], 1)
        self.assertGreater(brief_out["recoverable_monthly_usd"], 0)

        # 6. Descargar muestra
        resp_samp = api_handler(
            {
                "requestContext": {"http": {"method": "GET"}},
                "rawPath": "/samples/mes_actual_fuga/costos_erp.json",
            }
        )
        self.assertEqual(resp_samp["statusCode"], 200)
        self.assertIn("erp_maestro_costos", resp_samp["body"])

        # 7. Probar estado de fallo (Catch)
        fail_res = brief_handler({"run_id": run_id, "action": "MARK_FAILED", "error": "Boom"})
        self.assertEqual(fail_res["status"], "FAILED")

    def test_custom_upload_flow_and_no_account_leak(self) -> None:
        from handlers.api import handler as api_handler, set_local_pipeline_starter
        from shared.storage import REQUIRED_FILES, Repository

        set_local_pipeline_starter(None)
        repo = Repository()

        # 1. Solicitar presigned URLs
        resp_urls = api_handler(
            {
                "requestContext": {"http": {"method": "POST"}},
                "rawPath": "/runs/upload-urls",
                "body": json.dumps({"label": "Lote manual de prueba"}),
            }
        )
        self.assertEqual(resp_urls["statusCode"], 201)
        payload = json.loads(resp_urls["body"])
        run_id = payload["run_id"]
        self.assertEqual(set(payload["upload_urls"].keys()), set(REQUIRED_FILES))

        # 2. Subir los 4 archivos manualmente al bucket raw/{run_id}/
        sample_dir = BACKEND_DIR / "sample_data" / "mes_actual_fuga"
        for fn in REQUIRED_FILES:
            ctype = "application/json" if fn.endswith(".json") else "text/csv"
            repo.put_text(f"raw/{run_id}/{fn}", (sample_dir / fn).read_text(encoding="utf-8"), ctype)

        # Simular ARN heredado con Account ID para confirmar sanitización en GET
        repo.update_run_meta(
            run_id,
            {"execution_arn": "arn:aws:states:us-east-1:123456789012:execution:lucra:exec-test"},
        )

        # 3. Iniciar procesamiento tras subida
        resp_start = api_handler(
            {
                "requestContext": {"http": {"method": "POST"}},
                "rawPath": f"/runs/{run_id}/start",
                "body": "{}",
            }
        )
        self.assertEqual(resp_start["statusCode"], 202)

        # 4. Consultar corrida y asegurar cero exposición de Account ID de 12 dígitos
        resp_get = api_handler(
            {"requestContext": {"http": {"method": "GET"}}, "rawPath": f"/runs/{run_id}"}
        )
        self.assertEqual(resp_get["statusCode"], 200)
        raw_body = resp_get["body"]
        self.assertNotIn("execution_arn", raw_body)
        self.assertIsNone(re.search(r"arn:aws:[^:]*:[^:]*:\d{12}:", raw_body))

        parsed = json.loads(raw_body)
        self.assertEqual(parsed["meta"]["status"], "COMPLETED")
        self.assertIn("usage_metrics", parsed["meta"]["finops"])
        self.assertGreater(parsed["meta"]["finops"]["usage_metrics"]["curated_kb"], 0)


if __name__ == "__main__":
    unittest.main()
