"""Generador determinístico de datasets calibrados sin PII para Lucra.

Produce dos escenarios realistas en backend/sample_data/:
1. mes_actual_fuga: ~1,200 órdenes, 12 SKUs, 4 regiones, 3 transportadoras,
   con anomalías de calidad inyectadas y fugas ocultas de margen neto en SKUs estrella.
2. mes_optimizado: misma demanda base tras aplicar las palancas de recuperación.
"""

from __future__ import annotations

import csv
import json
import random
from datetime import date, timedelta
from pathlib import Path

ROOT_DIR = Path(__file__).resolve().parent.parent
SAMPLE_DATA_DIR = ROOT_DIR / "backend" / "sample_data"

REGIONS = ["Norte", "Centro", "Sur", "Caribe"]
CHANNELS = ["Web Directo", "App Móvil", "Marketplace"]
CARRIERS = ["AndesCargo", "RapiEnvio Express", "LogiSur"]

SKUS = [
    {
        "sku_id": "SKU-101",
        "product_name": "Audífonos ANC Studio Pro",
        "category": "Audio",
        "unit_price_usd": 145.00,
        "unit_cost_usd": 74.00,
        "packaging_cost_usd": 4.00,
        "fulfillment_cost_usd": 4.50,
        "return_restock_loss_pct": 58.0,
        "is_free_shipping_promo": True,
        "weight": 17.5,
    },
    {
        "sku_id": "SKU-102",
        "product_name": "Teclado Mecánico Compacto TKL",
        "category": "Periféricos",
        "unit_price_usd": 118.00,
        "unit_cost_usd": 48.00,
        "packaging_cost_usd": 2.80,
        "fulfillment_cost_usd": 3.50,
        "return_restock_loss_pct": 18.0,
        "is_free_shipping_promo": False,
        "weight": 11.0,
    },
    {
        "sku_id": "SKU-103",
        "product_name": "Monitor Portátil USB-C 15\"",
        "category": "Pantallas",
        "unit_price_usd": 189.00,
        "unit_cost_usd": 92.00,
        "packaging_cost_usd": 4.50,
        "fulfillment_cost_usd": 4.50,
        "return_restock_loss_pct": 24.0,
        "is_free_shipping_promo": False,
        "weight": 8.5,
    },
    {
        "sku_id": "SKU-104",
        "product_name": "Lámpara Minimalista Vidrio",
        "category": "Iluminación",
        "unit_price_usd": 78.00,
        "unit_cost_usd": 38.00,
        "packaging_cost_usd": 3.50,
        "fulfillment_cost_usd": 3.50,
        "return_restock_loss_pct": 78.0,
        "is_free_shipping_promo": True,
        "weight": 9.5,
    },
    {
        "sku_id": "SKU-105",
        "product_name": "Mochila Ejecutiva Impermeable",
        "category": "Accesorios",
        "unit_price_usd": 92.00,
        "unit_cost_usd": 36.00,
        "packaging_cost_usd": 2.10,
        "fulfillment_cost_usd": 3.00,
        "return_restock_loss_pct": 14.0,
        "is_free_shipping_promo": False,
        "weight": 10.0,
    },
    {
        "sku_id": "SKU-106",
        "product_name": "Cámara Web 4K Enfoque Auto",
        "category": "Video",
        "unit_price_usd": 112.00,
        "unit_cost_usd": 45.00,
        "packaging_cost_usd": 2.40,
        "fulfillment_cost_usd": 3.20,
        "return_restock_loss_pct": 20.0,
        "is_free_shipping_promo": False,
        "weight": 8.0,
    },
    {
        "sku_id": "SKU-107",
        "product_name": "Set Termo Térmico 2-Pack",
        "category": "Hogar",
        "unit_price_usd": 34.00,
        "unit_cost_usd": 18.00,
        "packaging_cost_usd": 2.10,
        "fulfillment_cost_usd": 2.80,
        "return_restock_loss_pct": 25.0,
        "is_free_shipping_promo": True,
        "weight": 10.5,
    },
    {
        "sku_id": "SKU-108",
        "product_name": "Soporte Ergonómico Aluminio",
        "category": "Oficina",
        "unit_price_usd": 58.00,
        "unit_cost_usd": 21.00,
        "packaging_cost_usd": 1.90,
        "fulfillment_cost_usd": 2.60,
        "return_restock_loss_pct": 12.0,
        "is_free_shipping_promo": False,
        "weight": 7.5,
    },
    {
        "sku_id": "SKU-109",
        "product_name": "Hub USB-C 8 en 1 Gigabit",
        "category": "Conectividad",
        "unit_price_usd": 64.00,
        "unit_cost_usd": 24.00,
        "packaging_cost_usd": 1.60,
        "fulfillment_cost_usd": 2.40,
        "return_restock_loss_pct": 15.0,
        "is_free_shipping_promo": False,
        "weight": 6.5,
    },
    {
        "sku_id": "SKU-110",
        "product_name": "Mouse Ergonómico Vertical",
        "category": "Periféricos",
        "unit_price_usd": 68.00,
        "unit_cost_usd": 25.00,
        "packaging_cost_usd": 1.70,
        "fulfillment_cost_usd": 2.50,
        "return_restock_loss_pct": 15.0,
        "is_free_shipping_promo": False,
        "weight": 6.0,
    },
    {
        "sku_id": "SKU-111",
        "product_name": "Micrófono Condensador USB",
        "category": "Audio",
        "unit_price_usd": 129.00,
        "unit_cost_usd": 52.00,
        "packaging_cost_usd": 3.00,
        "fulfillment_cost_usd": 3.40,
        "return_restock_loss_pct": 19.0,
        "is_free_shipping_promo": False,
        "weight": 4.5,
    },
    {
        "sku_id": "SKU-112",
        "product_name": "Cargador GaN 100W Triple",
        "category": "Energía",
        "unit_price_usd": 54.00,
        "unit_cost_usd": 20.00,
        "packaging_cost_usd": 1.50,
        "fulfillment_cost_usd": 2.30,
        "return_restock_loss_pct": 14.0,
        "is_free_shipping_promo": False,
        "weight": 3.5,
    },
]

# Costo base de envío por (carrier, region) y comportamiento logístico
CARRIER_MATRIX = {
    ("AndesCargo", "Norte"): {"cost": 7.20, "promised": 3, "late_prob": 0.04, "extra_days": (1, 2)},
    ("AndesCargo", "Centro"): {"cost": 6.50, "promised": 2, "late_prob": 0.03, "extra_days": (1, 2)},
    ("AndesCargo", "Sur"): {"cost": 9.40, "promised": 4, "late_prob": 0.06, "extra_days": (1, 2)},
    ("AndesCargo", "Caribe"): {"cost": 10.20, "promised": 4, "late_prob": 0.07, "extra_days": (1, 2)},
    ("RapiEnvio Express", "Norte"): {"cost": 8.40, "promised": 3, "late_prob": 0.08, "extra_days": (1, 3)},
    ("RapiEnvio Express", "Centro"): {"cost": 7.80, "promised": 2, "late_prob": 0.07, "extra_days": (1, 2)},
    ("RapiEnvio Express", "Sur"): {"cost": 15.80, "promised": 3, "late_prob": 0.62, "extra_days": (3, 7)},
    ("RapiEnvio Express", "Caribe"): {"cost": 16.90, "promised": 3, "late_prob": 0.58, "extra_days": (3, 6)},
    ("LogiSur", "Norte"): {"cost": 8.90, "promised": 4, "late_prob": 0.09, "extra_days": (1, 2)},
    ("LogiSur", "Centro"): {"cost": 7.90, "promised": 3, "late_prob": 0.06, "extra_days": (1, 2)},
    ("LogiSur", "Sur"): {"cost": 11.20, "promised": 4, "late_prob": 0.11, "extra_days": (1, 3)},
    ("LogiSur", "Caribe"): {"cost": 12.10, "promised": 4, "late_prob": 0.12, "extra_days": (1, 3)},
}


def generate_scenario(scenario_name: str, seed: int = 42) -> dict:
    rng = random.Random(seed)
    optimized = scenario_name == "mes_optimizado"

    out_dir = SAMPLE_DATA_DIR / scenario_name
    out_dir.mkdir(parents=True, exist_ok=True)

    sales_rows: list[dict] = []
    shipments_rows: list[dict] = []
    returns_records: list[dict] = []

    start_date = date(2026, 11, 14) if not optimized else date(2026, 12, 1)
    sku_weights = [s["weight"] for s in SKUS]

    total_clean_orders = 1200
    ticket_counter = 1

    # Estadísticas rápidas para verificar calibración al generar
    sku_check: dict[str, dict] = {
        s["sku_id"]: {"gross": 0.0, "apparent": 0.0, "real_net": 0.0, "orders": 0}
        for s in SKUS
    }

    for idx in range(1, total_clean_orders + 1):
        order_id = f"ORD-{20260000 + idx}"
        order_date = start_date + timedelta(days=rng.randint(0, 29))
        sku = rng.choices(SKUS, weights=sku_weights, k=1)[0]
        sku_id = sku["sku_id"]

        # Distribución de región según SKU para hacer muy nítido el diagnóstico
        if sku_id == "SKU-101":
            region = rng.choices(REGIONS, weights=[10, 12, 46, 32], k=1)[0]
            qty = rng.choices([1, 2, 3], weights=[52, 34, 14], k=1)[0]
        elif sku_id == "SKU-107":
            region = rng.choices(REGIONS, weights=[12, 16, 38, 34], k=1)[0]
            qty = rng.choices([1, 2], weights=[88, 12], k=1)[0]
        else:
            region = rng.choices(REGIONS, weights=[24, 32, 24, 20], k=1)[0]
            qty = rng.choices([1, 2], weights=[82, 18], k=1)[0]

        channel = rng.choices(CHANNELS, weights=[48, 27, 25], k=1)[0]
        unit_price = sku["unit_price_usd"]
        gross = round(qty * unit_price, 2)

        # Descuento promocional realista
        discount = round(gross * rng.choice([0.0, 0.0, 0.0, 0.05, 0.08]), 2)
        net_sales = round(gross - discount, 2)

        # Política de envío cobrado al cliente
        if optimized:
            # Umbral de envío gratis en $55 USD
            shipping_charged = 0.0 if net_sales >= 55.0 else 7.50
        else:
            if sku["is_free_shipping_promo"]:
                shipping_charged = 0.0
            else:
                shipping_charged = 0.0 if net_sales >= 130.0 else 6.00

        payment_fee_pct = 3.2 if channel == "Web Directo" else (3.4 if channel == "App Móvil" else 4.5)

        # Asignación de transportadora
        if optimized:
            if region in ("Sur", "Caribe"):
                carrier = rng.choices(["AndesCargo", "LogiSur"], weights=[78, 22], k=1)[0]
            else:
                carrier = rng.choices(["AndesCargo", "LogiSur", "RapiEnvio Express"], weights=[50, 30, 20], k=1)[0]
        else:
            if sku_id == "SKU-101" and region in ("Sur", "Caribe"):
                carrier = rng.choices(["RapiEnvio Express", "LogiSur", "AndesCargo"], weights=[82, 12, 6], k=1)[0]
            elif region in ("Sur", "Caribe"):
                carrier = rng.choices(["RapiEnvio Express", "LogiSur", "AndesCargo"], weights=[45, 35, 20], k=1)[0]
            else:
                carrier = rng.choices(["AndesCargo", "RapiEnvio Express", "LogiSur"], weights=[45, 30, 25], k=1)[0]

        profile = CARRIER_MATRIX[(carrier, region)]
        carrier_cost = round(profile["cost"] + (qty - 1) * 1.45 + rng.uniform(-0.4, 0.8), 2)

        # Retraso logístico
        is_late = rng.random() < profile["late_prob"]
        if sku_id == "SKU-101" and carrier == "RapiEnvio Express" and region in ("Sur", "Caribe") and not optimized:
            is_late = rng.random() < 0.78
        if is_late:
            delay = rng.randint(*profile["extra_days"])
            actual_days = profile["promised"] + delay
            delivery_status = "LATE"
        else:
            actual_days = max(1, profile["promised"] - rng.choice([0, 0, 1]))
            delivery_status = "ON_TIME"

        # Probabilidad y motivo de devolución
        return_flag = False
        reason_code = "NONE"
        if sku_id == "SKU-104":
            defect_prob = 0.035 if optimized else 0.34
            if rng.random() < defect_prob:
                return_flag = True
                reason_code = rng.choice(["DEFECTIVE_PRODUCT", "DAMAGED_IN_TRANSIT"])
        elif sku_id == "SKU-101" and carrier == "RapiEnvio Express" and region in ("Sur", "Caribe") and not optimized:
            if is_late and rng.random() < 0.72:
                return_flag = True
                reason_code = rng.choices(["LATE_DELIVERY", "DAMAGED_IN_TRANSIT"], weights=[72, 28], k=1)[0]
        elif is_late and rng.random() < 0.24:
            return_flag = True
            reason_code = "LATE_DELIVERY"
        elif rng.random() < 0.025:
            return_flag = True
            reason_code = "SIZE_OR_FIT"

        refund_amount = round(net_sales, 2) if return_flag else 0.0
        reverse_shipping = round(carrier_cost * 0.92, 2) if return_flag else 0.0

        # Inyectar variaciones sucias normalizables (espacios / mayúsculas en región) en mes_actual_fuga
        raw_region = region
        if not optimized and idx % 37 == 0:
            raw_region = f" {region.lower()} "
        elif not optimized and idx % 53 == 0:
            raw_region = f"ZONA_{region.upper()}"

        sales_rows.append(
            {
                "order_id": order_id,
                "order_date": order_date.isoformat(),
                "sku_id": sku_id,
                "product_name": sku["product_name"],
                "category": sku["category"],
                "channel": channel,
                "region": raw_region,
                "quantity": qty,
                "unit_price_usd": f"{unit_price:.2f}",
                "discount_usd": f"{discount:.2f}",
                "shipping_charged_usd": f"{shipping_charged:.2f}",
                "payment_fee_pct": f"{payment_fee_pct:.2f}",
            }
        )

        shipments_rows.append(
            {
                "shipment_id": f"SHP-{40000 + idx}",
                "order_id": order_id,
                "carrier": carrier,
                "region": raw_region,
                "promised_days": profile["promised"],
                "actual_days": actual_days,
                "carrier_cost_usd": f"{carrier_cost:.2f}",
                "delivery_status": delivery_status,
            }
        )

        if return_flag or idx % 9 == 0:
            returns_records.append(
                {
                    "ticket_id": f"TCK-{70000 + ticket_counter}",
                    "order_id": order_id,
                    "return_flag": return_flag,
                    "refund_amount_usd": refund_amount,
                    "reverse_shipping_usd": reverse_shipping,
                    "reason_code": reason_code if return_flag else "INQUIRY_RESOLVED",
                    "created_at": (order_date + timedelta(days=actual_days + 1)).isoformat(),
                }
            )
            ticket_counter += 1

        # Acumular control interno
        prod_cost = qty * (sku["unit_cost_usd"] + sku["packaging_cost_usd"]) + sku["fulfillment_cost_usd"]
        pay_fee = (net_sales + shipping_charged) * (payment_fee_pct / 100.0)
        ship_sub = carrier_cost - shipping_charged
        ret_cost = (
            refund_amount + reverse_shipping + (qty * sku["unit_cost_usd"] * sku["return_restock_loss_pct"] / 100.0)
            if return_flag
            else 0.0
        )
        sku_check[sku_id]["gross"] += gross
        sku_check[sku_id]["apparent"] += net_sales - prod_cost
        sku_check[sku_id]["real_net"] += net_sales - prod_cost - pay_fee - ship_sub - ret_cost
        sku_check[sku_id]["orders"] += 1

    # Inyectar anomalías reales para la capa de Calidad / Cuarentena en mes_actual_fuga
    anomalies_injected = 0
    if not optimized:
        # 1) 8 duplicados exactos de order_id
        for dup_i in range(8):
            sales_rows.append(dict(sales_rows[dup_i * 40]))
            anomalies_injected += 1

        # 2) 7 filas con cantidad <= 0 o unit_price <= 0
        for bad_i in range(7):
            sales_rows.append(
                {
                    "order_id": f"ORD-BAD-{9000 + bad_i}",
                    "order_date": "2026-11-22",
                    "sku_id": "SKU-102",
                    "product_name": "Teclado Mecánico Compacto TKL",
                    "category": "Periféricos",
                    "channel": "Web Directo",
                    "region": "Centro",
                    "quantity": -1 if bad_i % 2 == 0 else 1,
                    "unit_price_usd": "118.00" if bad_i % 2 == 0 else "0.00",
                    "discount_usd": "0.00",
                    "shipping_charged_usd": "6.00",
                    "payment_fee_pct": "3.20",
                }
            )
            anomalies_injected += 1

        # 3) 6 SKUs huérfanos sin maestro de costos en ERP
        for orph_i in range(6):
            oid = f"ORD-ORPH-{9100 + orph_i}"
            sales_rows.append(
                {
                    "order_id": oid,
                    "order_date": "2026-11-25",
                    "sku_id": f"SKU-LEGACY-{90 + orph_i}",
                    "product_name": "Accesorio Descontinuado",
                    "category": "Legacy",
                    "channel": "Marketplace",
                    "region": "Norte",
                    "quantity": 1,
                    "unit_price_usd": "49.00",
                    "discount_usd": "0.00",
                    "shipping_charged_usd": "6.00",
                    "payment_fee_pct": "4.50",
                }
            )
            shipments_rows.append(
                {
                    "shipment_id": f"SHP-ORPH-{9100 + orph_i}",
                    "order_id": oid,
                    "carrier": "AndesCargo",
                    "region": "Norte",
                    "promised_days": 3,
                    "actual_days": 3,
                    "carrier_cost_usd": "7.20",
                    "delivery_status": "ON_TIME",
                }
            )
            anomalies_injected += 1

        # 4) 5 órdenes sin registro de envío en logística
        for noship_i in range(5):
            sales_rows.append(
                {
                    "order_id": f"ORD-NOSHIP-{9200 + noship_i}",
                    "order_date": "2026-11-28",
                    "sku_id": "SKU-105",
                    "product_name": "Mochila Ejecutiva Impermeable",
                    "category": "Accesorios",
                    "channel": "App Móvil",
                    "region": "Sur",
                    "quantity": 1,
                    "unit_price_usd": "92.00",
                    "discount_usd": "0.00",
                    "shipping_charged_usd": "6.00",
                    "payment_fee_pct": "3.40",
                }
            )
            anomalies_injected += 1

        # 5) 4 registros de devolución huérfanos en CRM
        for ret_i in range(4):
            returns_records.append(
                {
                    "ticket_id": f"TCK-ORPH-{9900 + ret_i}",
                    "order_id": f"ORD-UNKNOWN-{9900 + ret_i}",
                    "return_flag": True,
                    "refund_amount_usd": 55.00,
                    "reverse_shipping_usd": 8.50,
                    "reason_code": "ORPHAN_CRM_TICKET",
                    "created_at": "2026-11-29",
                }
            )
            anomalies_injected += 1

    # Escribir ventas_ecommerce.csv
    sales_path = out_dir / "ventas_ecommerce.csv"
    with sales_path.open("w", newline="", encoding="utf-8") as f:
        writer = csv.DictWriter(
            f,
            fieldnames=[
                "order_id",
                "order_date",
                "sku_id",
                "product_name",
                "category",
                "channel",
                "region",
                "quantity",
                "unit_price_usd",
                "discount_usd",
                "shipping_charged_usd",
                "payment_fee_pct",
            ],
        )
        writer.writeheader()
        writer.writerows(sales_rows)

    # Escribir costos_erp.json
    erp_items = [
        {
            "sku_id": s["sku_id"],
            "product_name": s["product_name"],
            "category": s["category"],
            "unit_cost_usd": s["unit_cost_usd"],
            "packaging_cost_usd": s["packaging_cost_usd"],
            "fulfillment_cost_usd": s["fulfillment_cost_usd"],
            "return_restock_loss_pct": s["return_restock_loss_pct"],
            "is_free_shipping_promo": s["is_free_shipping_promo"] if not optimized else False,
        }
        for s in SKUS
    ]
    erp_path = out_dir / "costos_erp.json"
    erp_path.write_text(
        json.dumps(
            {
                "currency": "USD",
                "source": "erp_maestro_costos",
                "scenario": scenario_name,
                "items": erp_items,
            },
            indent=2,
            ensure_ascii=False,
        ),
        encoding="utf-8",
    )

    # Escribir envios_logistica.csv
    ship_path = out_dir / "envios_logistica.csv"
    with ship_path.open("w", newline="", encoding="utf-8") as f:
        writer = csv.DictWriter(
            f,
            fieldnames=[
                "shipment_id",
                "order_id",
                "carrier",
                "region",
                "promised_days",
                "actual_days",
                "carrier_cost_usd",
                "delivery_status",
            ],
        )
        writer.writeheader()
        writer.writerows(shipments_rows)

    # Escribir devoluciones_soporte.json
    ret_path = out_dir / "devoluciones_soporte.json"
    ret_path.write_text(
        json.dumps(
            {
                "source": "crm_soporte",
                "scenario": scenario_name,
                "records": returns_records,
            },
            indent=2,
            ensure_ascii=False,
        ),
        encoding="utf-8",
    )

    return {
        "scenario": scenario_name,
        "sales_rows": len(sales_rows),
        "shipments_rows": len(shipments_rows),
        "returns_records": len(returns_records),
        "anomalies_injected": anomalies_injected,
        "sku_check": sku_check,
    }


def main() -> None:
    for name, seed in [("mes_actual_fuga", 42), ("mes_optimizado", 42)]:
        res = generate_scenario(name, seed=seed)
        ranked = sorted(res["sku_check"].items(), key=lambda x: x[1]["gross"], reverse=True)
        total_real = sum(v["real_net"] for v in res["sku_check"].values())
        print(
            f"[{name}] sales={res['sales_rows']} shipments={res['shipments_rows']} "
            f"returns={res['returns_records']} anomalies={res['anomalies_injected']} "
            f"total_real_net=${total_real:,.2f}"
        )
        for rank_idx, (sku_id, stats) in enumerate(ranked[:4], start=1):
            print(
                f"  #{rank_idx} {sku_id}: gross=${stats['gross']:,.2f} "
                f"apparent=${stats['apparent']:,.2f} real_net=${stats['real_net']:,.2f}"
            )
        for check_id in ("SKU-101", "SKU-104", "SKU-107"):
            st = res["sku_check"][check_id]
            print(
                f"  [check {check_id}] gross=${st['gross']:,.2f} "
                f"apparent=${st['apparent']:,.2f} real_net=${st['real_net']:,.2f}"
            )


if __name__ == "__main__":
    main()
