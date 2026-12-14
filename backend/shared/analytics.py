"""Motor determinístico de auditoría de margen neto real y simulador de recuperación."""

from __future__ import annotations

import csv
import io
from collections import defaultdict
from decimal import Decimal, ROUND_HALF_UP
from typing import Any

ROOT_CAUSE_LABELS = {
    "CARRIER_DELAY_RETURNS": "Retrasos de transportadora y devoluciones",
    "PRODUCT_DEFECT": "Falla de calidad / empaque frágil",
    "SHIPPING_SUBSIDY": "Subsidio de envío gratis sin umbral",
    "HEALTHY": "Margen neto saludable",
}


def _d(val: Any) -> Decimal:
    return Decimal(str(val))


def _r2(val: Decimal) -> float:
    return float(val.quantize(Decimal("0.01"), rounding=ROUND_HALF_UP))


def _pct(num: Decimal, den: Decimal) -> float:
    if den == 0:
        return 0.0
    return float(((num / den) * Decimal("100")).quantize(Decimal("0.1"), rounding=ROUND_HALF_UP))


def analyze_orders(
    clean_orders: list[dict[str, Any]],
    quality_summary: dict[str, Any],
    quarantine_issues: list[dict[str, Any]],
    use_bedrock: bool = True,
) -> dict[str, Any]:
    """Ejecuta el análisis completo por orden, SKU y matriz transportadora x región."""
    totals = {
        "orders_count": 0,
        "units_sold": 0,
        "gross_revenue": Decimal("0"),
        "discount": Decimal("0"),
        "net_sales": Decimal("0"),
        "product_cost": Decimal("0"),
        "payment_fee": Decimal("0"),
        "shipping_charged": Decimal("0"),
        "carrier_cost": Decimal("0"),
        "shipping_subsidy": Decimal("0"),
        "return_direct_cost": Decimal("0"),
        "apparent_gross_margin": Decimal("0"),
        "real_net_margin": Decimal("0"),
        "late_orders": 0,
        "returned_orders": 0,
    }

    sku_agg: dict[str, dict[str, Any]] = {}
    sku_cr_agg: dict[str, dict[tuple[str, str], Decimal]] = defaultdict(lambda: defaultdict(Decimal))
    sku_reason_counts: dict[str, dict[str, int]] = defaultdict(lambda: defaultdict(int))
    cr_agg: dict[tuple[str, str], dict[str, Any]] = {}
    bucket_agg: dict[tuple[str, str, str, bool], dict[str, Any]] = {}

    unified_orders: list[dict[str, Any]] = []

    for o in clean_orders:
        qty = int(o["quantity"])
        unit_price = _d(o["unit_price_usd"])
        discount = _d(o["discount_usd"])
        shipping_charged = _d(o["shipping_charged_usd"])
        payment_fee_pct = _d(o["payment_fee_pct"])
        unit_cost = _d(o["unit_cost_usd"])
        packaging_cost = _d(o["packaging_cost_usd"])
        fulfillment_cost = _d(o["fulfillment_cost_usd"])
        restock_loss_pct = _d(o["return_restock_loss_pct"])
        carrier_cost = _d(o["carrier_cost_usd"])
        refund_amount = _d(o["refund_amount_usd"])
        reverse_shipping = _d(o["reverse_shipping_usd"])
        return_flag = bool(o["return_flag"])
        is_late = bool(o["is_late"])

        gross_revenue = unit_price * qty
        net_sales = gross_revenue - discount
        product_cost = (unit_cost + packaging_cost) * qty + fulfillment_cost
        payment_fee = (net_sales + shipping_charged) * (payment_fee_pct / Decimal("100"))
        shipping_subsidy = carrier_cost - shipping_charged
        if return_flag:
            restock_loss = unit_cost * qty * (restock_loss_pct / Decimal("100"))
            return_direct_cost = refund_amount + reverse_shipping + restock_loss
        else:
            return_direct_cost = Decimal("0")

        apparent_gross_margin = net_sales - product_cost
        real_net_margin = (
            net_sales
            - product_cost
            - payment_fee
            - shipping_subsidy
            - return_direct_cost
        )

        # Guardar orden unificada para zona curated en S3
        unified_orders.append(
            {
                **o,
                "gross_revenue_usd": _r2(gross_revenue),
                "net_sales_usd": _r2(net_sales),
                "product_cost_usd": _r2(product_cost),
                "payment_fee_usd": _r2(payment_fee),
                "shipping_subsidy_usd": _r2(shipping_subsidy),
                "return_direct_cost_usd": _r2(return_direct_cost),
                "apparent_gross_margin_usd": _r2(apparent_gross_margin),
                "real_net_margin_usd": _r2(real_net_margin),
            }
        )

        # Totales globales
        totals["orders_count"] += 1
        totals["units_sold"] += qty
        totals["gross_revenue"] += gross_revenue
        totals["discount"] += discount
        totals["net_sales"] += net_sales
        totals["product_cost"] += product_cost
        totals["payment_fee"] += payment_fee
        totals["shipping_charged"] += shipping_charged
        totals["carrier_cost"] += carrier_cost
        totals["shipping_subsidy"] += shipping_subsidy
        totals["return_direct_cost"] += return_direct_cost
        totals["apparent_gross_margin"] += apparent_gross_margin
        totals["real_net_margin"] += real_net_margin
        if is_late:
            totals["late_orders"] += 1
        if return_flag:
            totals["returned_orders"] += 1

        # Agregado por SKU
        sku_id = o["sku_id"]
        if sku_id not in sku_agg:
            sku_agg[sku_id] = {
                "sku_id": sku_id,
                "product_name": o["product_name"],
                "category": o["category"],
                "orders": 0,
                "units": 0,
                "gross_revenue": Decimal("0"),
                "net_sales": Decimal("0"),
                "product_cost": Decimal("0"),
                "payment_fee": Decimal("0"),
                "shipping_subsidy": Decimal("0"),
                "return_cost": Decimal("0"),
                "apparent_gross_margin": Decimal("0"),
                "real_net_margin": Decimal("0"),
                "late_orders": 0,
                "returned_orders": 0,
                "free_shipping_orders": 0,
            }
        s = sku_agg[sku_id]
        s["orders"] += 1
        s["units"] += qty
        s["gross_revenue"] += gross_revenue
        s["net_sales"] += net_sales
        s["product_cost"] += product_cost
        s["payment_fee"] += payment_fee
        s["shipping_subsidy"] += shipping_subsidy
        s["return_cost"] += return_direct_cost
        s["apparent_gross_margin"] += apparent_gross_margin
        s["real_net_margin"] += real_net_margin
        if is_late:
            s["late_orders"] += 1
        if return_flag:
            s["returned_orders"] += 1
            sku_reason_counts[sku_id][o["reason_code"]] += 1
        if shipping_charged == 0:
            s["free_shipping_orders"] += 1

        cr_key = (o["carrier"], o["region"])
        sku_cr_agg[sku_id][cr_key] += real_net_margin

        # Agregado Transportadora x Región
        if cr_key not in cr_agg:
            cr_agg[cr_key] = {
                "carrier": o["carrier"],
                "region": o["region"],
                "orders": 0,
                "net_sales": Decimal("0"),
                "real_net_margin": Decimal("0"),
                "carrier_cost": Decimal("0"),
                "shipping_subsidy": Decimal("0"),
                "return_cost": Decimal("0"),
                "late_orders": 0,
                "returned_orders": 0,
                "delay_days_sum": 0,
            }
        cr = cr_agg[cr_key]
        cr["orders"] += 1
        cr["net_sales"] += net_sales
        cr["real_net_margin"] += real_net_margin
        cr["carrier_cost"] += carrier_cost
        cr["shipping_subsidy"] += shipping_subsidy
        cr["return_cost"] += return_direct_cost
        if is_late:
            cr["late_orders"] += 1
            cr["delay_days_sum"] += max(0, int(o["actual_days"]) - int(o["promised_days"]))
        if return_flag:
            cr["returned_orders"] += 1

        # Buckets compactos para simulación rápida
        is_free_ship = shipping_charged == 0
        bkey = (sku_id, o["region"], o["carrier"], is_free_ship)
        if bkey not in bucket_agg:
            bucket_agg[bkey] = {
                "sku_id": sku_id,
                "region": o["region"],
                "carrier": o["carrier"],
                "is_free_shipping": is_free_ship,
                "orders": 0,
                "net_sales": Decimal("0"),
                "product_cost": Decimal("0"),
                "payment_fee": Decimal("0"),
                "shipping_charged": Decimal("0"),
                "carrier_cost": Decimal("0"),
                "return_cost": Decimal("0"),
                "returned_orders": 0,
                "late_orders": 0,
            }
        bk = bucket_agg[bkey]
        bk["orders"] += 1
        bk["net_sales"] += net_sales
        bk["product_cost"] += product_cost
        bk["payment_fee"] += payment_fee
        bk["shipping_charged"] += shipping_charged
        bk["carrier_cost"] += carrier_cost
        bk["return_cost"] += return_direct_cost
        if return_flag:
            bk["returned_orders"] += 1
        if is_late:
            bk["late_orders"] += 1

    # Calcular benchmark carrier por región
    region_groups: dict[str, list[dict[str, Any]]] = defaultdict(list)
    matrix_rows: list[dict[str, Any]] = []
    for (_, _), cr in cr_agg.items():
        orders = cr["orders"]
        row = {
            "carrier": cr["carrier"],
            "region": cr["region"],
            "orders": orders,
            "net_sales": _r2(cr["net_sales"]),
            "real_net_margin": _r2(cr["real_net_margin"]),
            "real_margin_pct": _pct(cr["real_net_margin"], cr["net_sales"]),
            "late_rate_pct": _pct(Decimal(cr["late_orders"]), Decimal(orders)),
            "return_rate_pct": _pct(Decimal(cr["returned_orders"]), Decimal(orders)),
            "avg_carrier_cost": _r2(cr["carrier_cost"] / orders),
            "avg_delay_days": round(cr["delay_days_sum"] / max(1, cr["late_orders"]), 1),
            "avg_return_cost_per_return": _r2(
                cr["return_cost"] / max(1, cr["returned_orders"])
            ),
            "is_losing": cr["real_net_margin"] < 0 or _pct(Decimal(cr["late_orders"]), Decimal(orders)) >= 30.0,
        }
        matrix_rows.append(row)
        region_groups[cr["region"]].append(row)

    region_benchmarks: dict[str, dict[str, Any]] = {}
    for reg, items in region_groups.items():
        best = max(items, key=lambda x: (x["real_margin_pct"], -x["late_rate_pct"]))
        region_benchmarks[reg] = best

    for row in matrix_rows:
        bench = region_benchmarks[row["region"]]
        row["benchmark_carrier"] = bench["carrier"]
        row["benchmark_margin_pct"] = bench["real_margin_pct"]
        row["benchmark_avg_cost"] = bench["avg_carrier_cost"]
        row["benchmark_return_rate_pct"] = bench["return_rate_pct"]

    matrix_rows.sort(key=lambda x: (x["real_net_margin"], -x["late_rate_pct"]))

    # Clasificar SKUs y causa raíz
    skus_list: list[dict[str, Any]] = []
    leaking_skus_count = 0
    total_margin_leakage = Decimal("0")

    for sku_id, s in sku_agg.items():
        orders = s["orders"]
        real_pct = _pct(s["real_net_margin"], s["net_sales"])
        apparent_pct = _pct(s["apparent_gross_margin"], s["net_sales"])
        late_pct = _pct(Decimal(s["late_orders"]), Decimal(orders))
        ret_pct = _pct(Decimal(s["returned_orders"]), Decimal(orders))
        free_ship_pct = _pct(Decimal(s["free_shipping_orders"]), Decimal(orders))

        worst_cr, worst_cr_margin = min(sku_cr_agg[sku_id].items(), key=lambda x: x[1])
        dominant_cr_label = f"{worst_cr[0]} · {worst_cr[1]}"
        reasons = sku_reason_counts[sku_id]
        defect_returns = reasons.get("DEFECTIVE_PRODUCT", 0) + reasons.get("DAMAGED_IN_TRANSIT", 0)
        late_returns = reasons.get("LATE_DELIVERY", 0)

        if s["real_net_margin"] < 0 or real_pct < 5.0:
            leaking_skus_count += 1
            if s["real_net_margin"] < 0:
                total_margin_leakage += abs(s["real_net_margin"])

            # Determinar causa raíz dominante
            if late_pct >= 25.0 and late_returns >= defect_returns:
                root_cause = "CARRIER_DELAY_RETURNS"
                bench = region_benchmarks[worst_cr[1]]["carrier"]
                recommended_action = (
                    f"Reasignar envíos en {worst_cr[1]} de {worst_cr[0]} a {bench} "
                    f"y activar umbral de envío gratis"
                )
            elif defect_returns > late_returns and ret_pct >= 15.0:
                root_cause = "PRODUCT_DEFECT"
                recommended_action = (
                    "Reforzar empaque protector / auditoría de lote con proveedor "
                    "o pausar pauta hasta bajar devoluciones < 5 %"
                )
            elif s["shipping_subsidy"] >= s["apparent_gross_margin"] * Decimal("0.38"):
                root_cause = "SHIPPING_SUBSIDY"
                recommended_action = (
                    "Fijar umbral de envío gratis en $55 USD o vender en pack de 2+ unidades"
                )
            else:
                root_cause = "CARRIER_DELAY_RETURNS"
                recommended_action = "Optimizar ruteo de transportadora y política de envío"

            est_recovery = max(
                Decimal("0"),
                (s["apparent_gross_margin"] * Decimal("0.68")) - s["real_net_margin"],
            )
        else:
            root_cause = "HEALTHY"
            recommended_action = "Mantener operación y escalar pauta en regiones rentables"
            est_recovery = Decimal("0")

        skus_list.append(
            {
                "sku_id": sku_id,
                "product_name": s["product_name"],
                "category": s["category"],
                "orders": orders,
                "units": s["units"],
                "gross_revenue": _r2(s["gross_revenue"]),
                "net_sales": _r2(s["net_sales"]),
                "product_cost": _r2(s["product_cost"]),
                "payment_fee": _r2(s["payment_fee"]),
                "shipping_subsidy": _r2(s["shipping_subsidy"]),
                "return_cost": _r2(s["return_cost"]),
                "apparent_gross_margin": _r2(s["apparent_gross_margin"]),
                "apparent_margin_pct": apparent_pct,
                "real_net_margin": _r2(s["real_net_margin"]),
                "real_margin_pct": real_pct,
                "late_rate_pct": late_pct,
                "return_rate_pct": ret_pct,
                "free_shipping_pct": free_ship_pct,
                "root_cause": root_cause,
                "root_cause_label": ROOT_CAUSE_LABELS[root_cause],
                "dominant_carrier_region": dominant_cr_label,
                "worst_region_margin": _r2(worst_cr_margin),
                "recommended_action": recommended_action,
                "estimated_recovery_usd": _r2(est_recovery),
            }
        )

    skus_list.sort(key=lambda x: x["gross_revenue"], reverse=True)

    # Construir cascada financiera exacta (cuadra al centavo)
    net_sales_r = _r2(totals["net_sales"])
    prod_cost_r = _r2(totals["product_cost"])
    pay_fee_r = _r2(totals["payment_fee"])
    ship_sub_r = _r2(totals["shipping_subsidy"])
    ret_cost_r = _r2(totals["return_direct_cost"])
    real_net_r = round(net_sales_r - prod_cost_r - pay_fee_r - ship_sub_r - ret_cost_r, 2)
    apparent_r = round(net_sales_r - prod_cost_r, 2)

    waterfall = [
        {"step": "Ventas netas", "amount": net_sales_r, "type": "start"},
        {"step": "Costo de producto y empaque", "amount": -prod_cost_r, "type": "cost"},
        {"step": "Comisiones de pasarela", "amount": -pay_fee_r, "type": "cost"},
        {"step": "Subsidio de flete", "amount": -ship_sub_r, "type": "cost"},
        {"step": "Devoluciones y logística inversa", "amount": -ret_cost_r, "type": "cost"},
        {"step": "Margen neto real", "amount": real_net_r, "type": "end"},
    ]

    # Preparar palancas y buckets serializados para el simulador
    order_buckets: list[dict[str, Any]] = []
    for bk in bucket_agg.values():
        order_buckets.append(
            {
                "sku_id": bk["sku_id"],
                "region": bk["region"],
                "carrier": bk["carrier"],
                "is_free_shipping": bk["is_free_shipping"],
                "orders": bk["orders"],
                "net_sales": _r2(bk["net_sales"]),
                "product_cost": _r2(bk["product_cost"]),
                "payment_fee": _r2(bk["payment_fee"]),
                "shipping_charged": _r2(bk["shipping_charged"]),
                "carrier_cost": _r2(bk["carrier_cost"]),
                "return_cost": _r2(bk["return_cost"]),
                "returned_orders": bk["returned_orders"],
                "late_orders": bk["late_orders"],
            }
        )

    carrier_switches = []
    for row in matrix_rows:
        if row["carrier"] != row["benchmark_carrier"] and (
            row["real_net_margin"] < 0 or row["late_rate_pct"] >= 20.0
        ):
            carrier_switches.append(
                {
                    "id": f"{row['carrier']}|{row['region']}",
                    "from_carrier": row["carrier"],
                    "to_carrier": row["benchmark_carrier"],
                    "region": row["region"],
                    "orders": row["orders"],
                    "current_margin_usd": row["real_net_margin"],
                    "current_late_rate_pct": row["late_rate_pct"],
                    "benchmark_late_rate_pct": next(
                        (
                            m["late_rate_pct"]
                            for m in matrix_rows
                            if m["carrier"] == row["benchmark_carrier"] and m["region"] == row["region"]
                        ),
                        5.0,
                    ),
                }
            )

    defective_skus = [
        {
            "sku_id": s["sku_id"],
            "product_name": s["product_name"],
            "current_margin_usd": s["real_net_margin"],
            "return_rate_pct": s["return_rate_pct"],
            "root_cause": s["root_cause"],
        }
        for s in skus_list
        if s["root_cause"] in ("PRODUCT_DEFECT", "SHIPPING_SUBSIDY") or s["real_net_margin"] < 0
    ]

    levers_payload = {
        "carrier_switches": carrier_switches,
        "defective_skus": defective_skus,
        "region_benchmarks": {
            reg: {
                "carrier": b["carrier"],
                "avg_carrier_cost": b["avg_carrier_cost"],
                "return_rate_pct": b["return_rate_pct"],
                "avg_return_cost_per_return": b["avg_return_cost_per_return"],
            }
            for reg, b in region_benchmarks.items()
        },
        "order_buckets": order_buckets,
    }

    detail_stub = {
        "skus": skus_list,
        "carrier_region_matrix": matrix_rows,
        "levers": levers_payload,
    }

    # Calcular recuperación recomendada ejecutando el simulador con las palancas sugeridas
    recommended_switches = [sw["id"] for sw in carrier_switches]
    defect_fix_skus = [
        s["sku_id"] for s in skus_list if s["root_cause"] == "PRODUCT_DEFECT"
    ]
    sim_recommended = simulate_recovery(
        detail_stub,
        {
            "enabled_carrier_switches": recommended_switches,
            "free_shipping_threshold_usd": 55.0,
            "defect_fix_skus": defect_fix_skus,
            "paused_skus": [],
            "price_increase_pct": 0.0,
        },
    )

    kpis = {
        "orders_count": totals["orders_count"],
        "units_sold": totals["units_sold"],
        "gross_revenue": _r2(totals["gross_revenue"]),
        "net_sales": net_sales_r,
        "apparent_gross_margin": apparent_r,
        "apparent_margin_pct": _pct(totals["apparent_gross_margin"], totals["net_sales"]),
        "real_net_margin": real_net_r,
        "real_margin_pct": _pct(totals["real_net_margin"], totals["net_sales"]),
        "margin_gap_usd": round(apparent_r - real_net_r, 2),
        "total_margin_leakage": _r2(total_margin_leakage),
        "leaking_skus_count": leaking_skus_count,
        "recoverable_monthly_usd": sim_recommended["recovered_usd"],
        "projected_net_margin_usd": sim_recommended["projected_net_margin"],
        "late_delivery_rate_pct": _pct(Decimal(totals["late_orders"]), Decimal(max(1, totals["orders_count"]))),
        "return_rate_pct": _pct(Decimal(totals["returned_orders"]), Decimal(max(1, totals["orders_count"]))),
        "shipping_subsidy_usd": ship_sub_r,
        "return_direct_cost_usd": ret_cost_r,
    }

    finops = compute_finops_estimate(
        records_processed=quality_summary["total_raw_records"],
        raw_bytes=0,
        curated_bytes=0,
        lambda_ms_total=0,
        ddb_kb=80.0,
        bedrock_input_tokens=0,
        bedrock_output_tokens=0,
        bedrock_model_id="",
        use_bedrock=use_bedrock,
    )

    return {
        "kpis": kpis,
        "waterfall": waterfall,
        "skus": skus_list,
        "carrier_region_matrix": matrix_rows,
        "levers": levers_payload,
        "recommended_simulation": sim_recommended,
        "quarantine_sample": quarantine_issues[:30],
        "finops": finops,
        "unified_orders": unified_orders,
    }


def compute_finops_estimate(
    records_processed: int,
    raw_bytes: int,
    curated_bytes: int,
    lambda_ms_total: int,
    ddb_kb: float,
    bedrock_input_tokens: int,
    bedrock_output_tokens: int,
    bedrock_model_id: str,
    use_bedrock: bool = True,
) -> dict[str, Any]:
    """Calcula el costo estimado en USD con tarifas públicas AWS us-east-1 y métricas reales medidas."""
    # S3 Standard us-east-1: PUT $0.005/1k ($0.000005), GET $0.0004/1k ($0.0000004), Storage $0.023/GB-mes
    total_gb = (raw_bytes + curated_bytes) / (1024**3)
    s3_requests = 8 * 0.000005 + 6 * 0.0000004
    s3_usd = round(s3_requests + (total_gb * 0.023), 6)

    # Step Functions Standard: $0.025 por 1,000 transiciones (5 transiciones por corrida)
    sfn_usd = round(5 * 0.000025, 6)

    # AWS Lambda arm64 (Graviton): $0.0000133334 por GB-segundo + $0.20/1M requests (512 MB = 0.5 GB)
    gb_seconds = (max(100, lambda_ms_total) / 1000.0) * 0.5
    lambda_usd = round((gb_seconds * 0.0000133334) + (4 * 0.0000002), 6)

    # DynamoDB On-Demand: ~$1.25/1M WRU (1 KB), ~$0.25/1M RRU (4 KB)
    wru_units = max(4, round(ddb_kb))
    rru_units = 6
    dynamodb_usd = round((wru_units * 0.00000125) + (rru_units * 0.00000025), 6)

    # Amazon Bedrock Nova (us-east-1): Nova Lite $0.06/1M in, $0.24/1M out; Nova Micro $0.035/1M in, $0.14/1M out
    if use_bedrock and (bedrock_input_tokens > 0 or bedrock_output_tokens > 0):
        is_lite = "lite" in (bedrock_model_id or "").lower()
        in_rate = 0.06 / 1_000_000 if is_lite else 0.035 / 1_000_000
        out_rate = 0.24 / 1_000_000 if is_lite else 0.14 / 1_000_000
        bedrock_usd = round(
            (bedrock_input_tokens * in_rate) + (bedrock_output_tokens * out_rate), 6
        )
    else:
        bedrock_usd = 0.0

    total_run_usd = round(s3_usd + sfn_usd + lambda_usd + dynamodb_usd + bedrock_usd, 6)

    return {
        "s3_usd": s3_usd,
        "step_functions_usd": sfn_usd,
        "lambda_usd": lambda_usd,
        "dynamodb_usd": dynamodb_usd,
        "bedrock_usd": bedrock_usd,
        "total_run_usd": total_run_usd,
        "traditional_bi_monthly_usd": 185.0,
        "records_processed": records_processed,
        "usage_metrics": {
            "raw_kb": round(raw_bytes / 1024.0, 1),
            "curated_kb": round(curated_bytes / 1024.0, 1),
            "lambda_ms_total": lambda_ms_total,
            "bedrock_input_tokens": bedrock_input_tokens,
            "bedrock_output_tokens": bedrock_output_tokens,
            "pricing_basis": "Tarifas públicas AWS us-east-1 (pay-per-use sin Free Tier)",
        },
    }


def simulate_recovery(detail_payload: dict[str, Any], params: dict[str, Any]) -> dict[str, Any]:
    """Calcula determinísticamente la recuperación de margen neto según palancas activadas."""
    levers = detail_payload.get("levers", {})
    buckets = levers.get("order_buckets", [])
    benchmarks = levers.get("region_benchmarks", {})
    base_skus = {s["sku_id"]: s for s in detail_payload.get("skus", [])}

    enabled_switches = set(params.get("enabled_carrier_switches") or [])
    free_ship_threshold = float(params.get("free_shipping_threshold_usd") or 0.0)
    paused_skus = set(params.get("paused_skus") or [])
    defect_fix_skus = set(params.get("defect_fix_skus") or [])
    price_increase_pct = max(0.0, min(25.0, float(params.get("price_increase_pct") or 0.0)))

    baseline_total = 0.0
    projected_total = 0.0
    baseline_net_sales_total = 0.0
    projected_net_sales_total = 0.0

    carrier_delta_sum = 0.0
    shipping_delta_sum = 0.0
    defect_delta_sum = 0.0
    price_pause_delta_sum = 0.0

    sku_proj: dict[str, dict[str, float]] = defaultdict(
        lambda: {"baseline_margin": 0.0, "projected_margin": 0.0, "net_sales": 0.0}
    )

    for b in buckets:
        sku_id = b["sku_id"]
        orders = max(1, int(b["orders"]))
        net_sales = float(b["net_sales"])
        product_cost = float(b["product_cost"])
        payment_fee = float(b["payment_fee"])
        shipping_charged = float(b["shipping_charged"])
        carrier_cost = float(b["carrier_cost"])
        return_cost = float(b["return_cost"])

        base_margin = (
            net_sales
            - product_cost
            - payment_fee
            - (carrier_cost - shipping_charged)
            - return_cost
        )
        baseline_total += base_margin
        baseline_net_sales_total += net_sales

        # Empezamos desde la línea base
        new_net_sales = net_sales
        new_product_cost = product_cost
        new_payment_fee = payment_fee
        new_shipping_charged = shipping_charged
        new_carrier_cost = carrier_cost
        new_return_cost = return_cost

        # 1. Si el SKU está pausado, eliminamos su pérdida/operación
        if sku_id in paused_skus:
            delta_pause = 0.0 - base_margin
            price_pause_delta_sum += delta_pause
            sku_proj[sku_id]["baseline_margin"] += base_margin
            sku_proj[sku_id]["projected_margin"] += 0.0
            continue

        # 2. Palanca de cambio de transportadora en región con fuga
        sw_id = f"{b['carrier']}|{b['region']}"
        if sw_id in enabled_switches and b["region"] in benchmarks:
            bench = benchmarks[b["region"]]
            if bench["carrier"] != b["carrier"]:
                target_carrier_cost = orders * float(bench["avg_carrier_cost"])
                target_return_rate = float(bench["return_rate_pct"]) / 100.0
                avg_ret_cost = float(bench["avg_return_cost_per_return"])
                current_ret_rate = float(b["returned_orders"]) / orders
                if target_return_rate < current_ret_rate:
                    ratio = target_return_rate / max(0.001, current_ret_rate)
                    target_return_cost = min(new_return_cost, new_return_cost * ratio)
                else:
                    target_return_cost = min(new_return_cost, orders * target_return_rate * avg_ret_cost)
                carrier_saving = (new_carrier_cost - target_carrier_cost) + (
                    new_return_cost - target_return_cost
                )
                carrier_delta_sum += carrier_saving
                new_carrier_cost = target_carrier_cost
                new_return_cost = target_return_cost

        # 3. Palanca de corrección de empaque/defecto (baja devoluciones a 3.5 %)
        if sku_id in defect_fix_skus:
            current_ret_rate = float(b["returned_orders"]) / orders
            if current_ret_rate > 0.04:
                ratio = 0.035 / current_ret_rate
                target_return_cost = new_return_cost * ratio
                defect_delta_sum += new_return_cost - target_return_cost
                new_return_cost = target_return_cost

        # 4. Palanca de umbral de envío gratis
        avg_order_net = net_sales / orders
        if free_ship_threshold > 0 and b["is_free_shipping"] and avg_order_net < free_ship_threshold:
            charge_per_order = min(7.50, (new_carrier_cost / orders) * 0.85)
            extra_shipping_rev = orders * charge_per_order
            fee_on_shipping = extra_shipping_rev * 0.035
            new_shipping_charged += extra_shipping_rev
            new_payment_fee += fee_on_shipping
            shipping_delta_sum += extra_shipping_rev - fee_on_shipping

        # 5. Ajuste de precio opcional
        if price_increase_pct > 0:
            extra_rev = new_net_sales * (price_increase_pct / 100.0)
            extra_fee = extra_rev * 0.035
            new_net_sales += extra_rev
            new_payment_fee += extra_fee
            price_pause_delta_sum += extra_rev - extra_fee

        proj_margin = (
            new_net_sales
            - new_product_cost
            - new_payment_fee
            - (new_carrier_cost - new_shipping_charged)
            - new_return_cost
        )
        projected_total += proj_margin
        projected_net_sales_total += new_net_sales

        sku_proj[sku_id]["baseline_margin"] += base_margin
        sku_proj[sku_id]["projected_margin"] += proj_margin
        sku_proj[sku_id]["net_sales"] += new_net_sales

    baseline_total_r = round(baseline_total, 2)
    projected_total_r = round(projected_total, 2)
    recovered_r = round(projected_total_r - baseline_total_r, 2)

    base_pct = round((baseline_total / max(1.0, baseline_net_sales_total)) * 100.0, 1)
    proj_pct = round((projected_total / max(1.0, projected_net_sales_total)) * 100.0, 1)

    projected_skus = []
    for sku_id, orig in base_skus.items():
        sp = sku_proj.get(sku_id, {"baseline_margin": orig["real_net_margin"], "projected_margin": orig["real_net_margin"], "net_sales": orig["net_sales"]})
        projected_skus.append(
            {
                "sku_id": sku_id,
                "product_name": orig["product_name"],
                "gross_revenue": orig["gross_revenue"],
                "baseline_real_margin": round(sp["baseline_margin"], 2),
                "projected_real_margin": round(sp["projected_margin"], 2),
                "delta_usd": round(sp["projected_margin"] - sp["baseline_margin"], 2),
                "paused": sku_id in paused_skus,
            }
        )
    projected_skus.sort(key=lambda x: x["gross_revenue"], reverse=True)

    return {
        "baseline_net_margin": baseline_total_r,
        "projected_net_margin": projected_total_r,
        "recovered_usd": recovered_r,
        "baseline_margin_pct": base_pct,
        "projected_margin_pct": proj_pct,
        "margin_pts_delta": round(proj_pct - base_pct, 1),
        "breakdown_by_lever": {
            "carrier_optimization_usd": round(carrier_delta_sum, 2),
            "free_shipping_threshold_usd": round(shipping_delta_sum, 2),
            "defect_remediation_usd": round(defect_delta_sum, 2),
            "price_and_pause_usd": round(price_pause_delta_sum, 2),
        },
        "projected_skus": projected_skus,
    }


def export_action_plan_csv(
    meta: dict[str, Any],
    detail: dict[str, Any],
    sim_params: dict[str, Any] | None = None,
) -> str:
    """Genera un CSV descargable con el plan de acción priorizado y simulación por SKU."""
    if sim_params is not None:
        sim = simulate_recovery(detail, sim_params)
        paused_set = {str(s) for s in (sim_params.get("paused_skus") or [])}
        defect_fix_set = {str(s) for s in (sim_params.get("defect_fix_skus") or [])}
    else:
        rec = detail.get("recommended_simulation")
        if isinstance(rec, dict) and isinstance(rec.get("projected_skus"), list):
            sim = rec
        else:
            sim = simulate_recovery(detail, {})
        paused_set = set()
        defect_fix_set = {
            str(d.get("sku_id"))
            for d in detail.get("levers", {}).get("defective_skus", [])
            if d.get("root_cause") == "PRODUCT_DEFECT" and d.get("sku_id")
        }

    proj_by_sku = {
        str(p.get("sku_id")): p for p in sim.get("projected_skus", []) if p.get("sku_id")
    }

    buf = io.StringIO()
    buf.write("\ufeff")  # BOM UTF-8 para Excel
    writer = csv.writer(buf)
    writer.writerow(
        [
            "SKU",
            "Producto",
            "Categoria",
            "Ordenes",
            "Ventas_Brutas_USD",
            "Margen_Aparente_USD",
            "Margen_Neto_Real_USD",
            "Margen_Neto_Pct",
            "Margen_Proyectado_USD",
            "Delta_Simulacion_USD",
            "Estado_Simulacion",
            "Subsidio_Flete_USD",
            "Costo_Devoluciones_USD",
            "Tasa_Retraso_Pct",
            "Tasa_Devolucion_Pct",
            "Causa_Raiz",
            "Par_Dominante",
            "Recuperacion_Estimada_USD",
            "Accion_Recomendada",
        ]
    )
    for sku in detail.get("skus", []):
        sku_id = str(sku["sku_id"])
        proj = proj_by_sku.get(sku_id, {})
        proj_margin = proj.get("projected_real_margin", sku["real_net_margin"])
        delta_usd = proj.get("delta_usd", 0.0)
        if sku_id in paused_set or proj.get("paused"):
            sim_status = "PAUSADO"
        elif sku_id in defect_fix_set:
            sim_status = "EMPAQUE_CORREGIDO"
        else:
            sim_status = "ACTIVO"

        writer.writerow(
            [
                sku_id,
                sku["product_name"],
                sku["category"],
                sku["orders"],
                sku["gross_revenue"],
                sku["apparent_gross_margin"],
                sku["real_net_margin"],
                sku["real_margin_pct"],
                proj_margin,
                delta_usd,
                sim_status,
                sku["shipping_subsidy"],
                sku["return_cost"],
                sku["late_rate_pct"],
                sku["return_rate_pct"],
                sku["root_cause_label"],
                sku["dominant_carrier_region"],
                sku["estimated_recovery_usd"],
                sku["recommended_action"],
            ]
        )
    return buf.getvalue()
