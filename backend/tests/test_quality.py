"""Tests de validación robusta, verificación de cifras, rate limit y simulador."""

from __future__ import annotations

import json
import os
import shutil
import sys
import tempfile
import unittest
from pathlib import Path

BACKEND_DIR = Path(__file__).resolve().parent.parent
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from shared.analytics import analyze_orders, export_action_plan_csv, simulate_recovery
from shared.quality import DataValidationError, validate_and_clean
from shared.storage import reset_local_rate_limits
from shared.verify import verify_text_numbers


def _minimal_valid_inputs() -> tuple[str, dict, str, dict]:
    sales_csv = (
        "order_id,order_date,sku_id,product_name,category,channel,region,quantity,"
        "unit_price_usd,discount_usd,shipping_charged_usd,payment_fee_pct\n"
        "ORD-1,2026-12-01,SKU-1,Producto Uno,Audio,Web,Caribe,1,100,0,0,3.5\n"
        "ORD-2,2026-12-02,SKU-BAD,Producto Malo,Audio,Web,Sur,1,80,0,0,3.5\n"
    )
    erp_obj = {
        "items": [
            {
                "sku_id": "SKU-1",
                "product_name": "Producto Uno",
                "category": "Audio",
                "unit_cost_usd": 40.0,
                "packaging_cost_usd": 2.0,
                "fulfillment_cost_usd": 3.0,
                "return_restock_loss_pct": 10.0,
                "is_free_shipping_promo": "true",
            },
            {
                "sku_id": "SKU-BAD",
                "product_name": "Producto Malo",
                "category": "Audio",
                "unit_cost_usd": "abc",
                "packaging_cost_usd": 2.0,
                "fulfillment_cost_usd": 3.0,
                "return_restock_loss_pct": 10.0,
                "is_free_shipping_promo": "false",
            },
        ]
    }
    shipments_csv = (
        "shipment_id,order_id,carrier,region,promised_days,actual_days,carrier_cost_usd,delivery_status\n"
        "SHP-1,ORD-1,LogiSur,Caribe,3,3,6.0,ON_TIME\n"
        "SHP-2,ORD-2,LogiSur,Sur,3,3,6.0,ON_TIME\n"
    )
    returns_obj = {
        "records": [
            {
                "ticket_id": "T-1",
                "order_id": "ORD-1",
                "return_flag": "false",
                "refund_amount_usd": 100.0,
                "reverse_shipping_usd": 8.0,
                "reason_code": "NONE",
            },
            {
                "ticket_id": "T-1-DUP",
                "order_id": "ORD-1",
                "return_flag": "true",
                "refund_amount_usd": 100.0,
                "reverse_shipping_usd": 8.0,
                "reason_code": "LATE_DELIVERY",
            },
        ]
    }
    return sales_csv, erp_obj, shipments_csv, returns_obj


class TestLucraHardening(unittest.TestCase):
    def setUp(self) -> None:
        self.tmp_dir = tempfile.mkdtemp(prefix="lucra_hardening_")
        os.environ["LUCRA_LOCAL_MODE"] = "1"
        os.environ["ENABLE_BEDROCK"] = "0"
        os.environ["LUCRA_LOCAL_RUNTIME_DIR"] = self.tmp_dir
        import shared.storage as st

        st.LOCAL_RUNTIME_DIR = Path(self.tmp_dir)
        reset_local_rate_limits()

    def tearDown(self) -> None:
        shutil.rmtree(self.tmp_dir, ignore_errors=True)
        reset_local_rate_limits()

    def test_erp_bad_cost_and_string_false_and_dup_return(self) -> None:
        sales_csv, erp_obj, shipments_csv, returns_obj = _minimal_valid_inputs()
        res = validate_and_clean(
            sales_csv,
            json.dumps(erp_obj),
            shipments_csv,
            json.dumps(returns_obj),
        )
        # ORD-1 es válida y return_flag="false" NO debe marcarla como devolución
        self.assertEqual(len(res["clean_orders"]), 1)
        self.assertEqual(res["clean_orders"][0]["order_id"], "ORD-1")
        self.assertFalse(res["clean_orders"][0]["return_flag"])
        self.assertEqual(res["clean_orders"][0]["refund_amount_usd"], 0.0)

        reasons = {q["reason"] for q in res["quarantine_issues"]}
        self.assertIn("INVALID_ERP_RECORD", reasons)
        self.assertIn("DUPLICATE_RETURN_TICKET", reasons)
        self.assertIn("MISSING_ERP_COST", reasons)

    def test_malformed_json_raises_human_validation_error(self) -> None:
        sales_csv, erp_obj, shipments_csv, returns_obj = _minimal_valid_inputs()
        with self.assertRaises(DataValidationError) as ctx_erp:
            validate_and_clean(sales_csv, "{roto", shipments_csv, json.dumps(returns_obj))
        self.assertIn("costos_erp.json", str(ctx_erp.exception))

        with self.assertRaises(DataValidationError) as ctx_ret:
            validate_and_clean(sales_csv, json.dumps(erp_obj), shipments_csv, "{roto")
        self.assertIn("devoluciones_soporte.json", str(ctx_ret.exception))

    def test_verify_text_numbers_catches_hallucination(self) -> None:
        facts = {
            "resumen_tienda": {
                "gross_revenue_usd": 152655.0,
                "total_real_net_margin_usd": 22553.02,
                "real_margin_pct": 15.2,
            },
            "top_skus": [{"sku_id": "SKU-101", "real_net_margin": -4587.41}],
        }
        good_text = (
            "SKU-101 pierde -$4,587.41 netos dentro de $152,655 en ventas; "
            "el margen neto real total es $22,553 (15.2%)."
        )
        v_good = verify_text_numbers(good_text, facts)
        self.assertEqual(v_good["total"], 4)
        self.assertEqual(v_good["verified"], 4)
        self.assertEqual(v_good["unverified"], [])

        hallucinated = (
            "SKU-101 pierde $4,587.41 pero la tienda ahorraría $99,999 (88.8%)."
        )
        v_bad = verify_text_numbers(hallucinated, facts)
        self.assertEqual(v_bad["total"], 3)
        self.assertEqual(v_bad["verified"], 1)
        self.assertIn("$99,999", v_bad["unverified"])
        self.assertIn("88.8%", v_bad["unverified"])

    def test_api_400_on_bad_json_and_429_on_ask_limit_and_human_failed_error(self) -> None:
        from handlers.api import MAX_ASK_PER_HOUR, handler as api_handler, set_local_pipeline_starter
        from handlers.brief_bedrock import handler as brief_handler

        set_local_pipeline_starter(None)
        demo = api_handler(
            {
                "requestContext": {"http": {"method": "POST"}},
                "rawPath": "/runs/demo-scenario",
                "body": json.dumps({"scenario": "mes_actual_fuga"}),
            }
        )
        run_id = json.loads(demo["body"])["run_id"]

        # Verificar que brief_ms y brief_verification se guardaron
        meta = json.loads(
            api_handler(
                {"requestContext": {"http": {"method": "GET"}}, "rawPath": f"/runs/{run_id}"}
            )["body"]
        )["meta"]
        self.assertGreater(meta["brief_ms"], 0)
        self.assertIn("brief_verification", meta)
        self.assertGreater(meta["brief_verification"]["total"], 0)
        self.assertEqual(meta["brief_verification"]["unverified"], [])

        # Body JSON mal formado -> HTTP 400 (no 500)
        bad_resp = api_handler(
            {
                "requestContext": {"http": {"method": "POST"}},
                "rawPath": f"/runs/{run_id}/ask",
                "body": "{esto no es json",
            }
        )
        self.assertEqual(bad_resp["statusCode"], 400)
        self.assertNotIn("Expecting property name", bad_resp["body"])

        # Límite horario de /ask: la petición 61 debe devolver 429
        reset_local_rate_limits()
        for i in range(MAX_ASK_PER_HOUR):
            ok_r = api_handler(
                {
                    "requestContext": {"http": {"method": "POST"}},
                    "rawPath": f"/runs/{run_id}/ask",
                    "body": json.dumps({"question": "¿Por qué pierde dinero SKU-101?"}),
                }
            )
            self.assertEqual(ok_r["statusCode"], 200, f"Falló en iteración {i}")
            if i == 0:
                payload = json.loads(ok_r["body"])
                self.assertIn("verification", payload)
                self.assertGreater(payload["verification"]["total"], 0)

        limited_r = api_handler(
            {
                "requestContext": {"http": {"method": "POST"}},
                "rawPath": f"/runs/{run_id}/ask",
                "body": json.dumps({"question": "Una consulta más"}),
            }
        )
        self.assertEqual(limited_r["statusCode"], 429)

        # MARK_FAILED traduce JSON crudo de Step Functions a mensaje legible
        fail_out = brief_handler(
            {
                "run_id": run_id,
                "action": "MARK_FAILED",
                "error": {
                    "Error": "DataValidationError",
                    "Cause": json.dumps(
                        {
                            "errorMessage": "El archivo costos_erp.json no es un JSON válido",
                            "errorType": "DataValidationError",
                        }
                    ),
                },
            }
        )
        self.assertEqual(fail_out["status"], "FAILED")
        self.assertEqual(fail_out["error"], "El archivo costos_erp.json no es un JSON válido")

    def test_simulator_monotonicity_and_csv_export(self) -> None:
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
        base_sim = simulate_recovery(analysis, {})
        with_routes = simulate_recovery(
            analysis, {"enabled_carrier_switches": ["RapiEnvio Express|Caribe", "RapiEnvio Express|Sur"]}
        )
        with_threshold = simulate_recovery(
            analysis,
            {
                "enabled_carrier_switches": ["RapiEnvio Express|Caribe", "RapiEnvio Express|Sur"],
                "free_shipping_threshold_usd": 55,
            },
        )
        with_defect = simulate_recovery(
            analysis,
            {
                "enabled_carrier_switches": ["RapiEnvio Express|Caribe", "RapiEnvio Express|Sur"],
                "free_shipping_threshold_usd": 55,
                "defect_fix_skus": ["SKU-104"],
            },
        )
        self.assertGreaterEqual(with_routes["projected_net_margin"], base_sim["projected_net_margin"])
        self.assertGreaterEqual(
            with_threshold["projected_net_margin"], with_routes["projected_net_margin"]
        )
        self.assertGreaterEqual(
            with_defect["projected_net_margin"], with_threshold["projected_net_margin"]
        )

        csv_text = export_action_plan_csv(
            {"run_id": "test-run"}, analysis, sim_params={"defect_fix_skus": ["SKU-104"]}
        )
        self.assertIn("EMPAQUE_CORREGIDO", csv_text)
        self.assertIn("SKU-104", csv_text)


if __name__ == "__main__":
    unittest.main()
