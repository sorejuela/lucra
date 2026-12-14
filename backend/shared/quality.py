"""Capa de validación, normalización y cuarentena para las 4 fuentes de Lucra."""

from __future__ import annotations

import csv
import io
import json
from datetime import date
from typing import Any

REGION_CANONICAL = {
    "norte": "Norte",
    "centro": "Centro",
    "sur": "Sur",
    "caribe": "Caribe",
}


def normalize_region(raw_value: str) -> tuple[str | None, bool]:
    """Normaliza variantes de región (' sur ', 'ZONA_SUR') a nombre canónico."""
    cleaned = (raw_value or "").strip()
    lower = cleaned.lower()
    if lower.startswith("zona_"):
        lower = lower[5:]
    elif lower.startswith("zona "):
        lower = lower[5:]
    lower = lower.strip()
    canonical = REGION_CANONICAL.get(lower)
    if canonical is None:
        return None, False
    return canonical, (cleaned != canonical or raw_value != canonical)


def _parse_float(value: Any, default: float | None = None) -> float | None:
    try:
        return float(str(value).strip())
    except (TypeError, ValueError):
        return default


def _parse_int(value: Any, default: int | None = None) -> int | None:
    try:
        return int(float(str(value).strip()))
    except (TypeError, ValueError):
        return default


def _is_valid_iso_date(value: str) -> bool:
    try:
        date.fromisoformat((value or "").strip())
        return True
    except ValueError:
        return False


def validate_and_clean(
    sales_csv_text: str,
    erp_json_text: str,
    shipments_csv_text: str,
    returns_json_text: str,
) -> dict[str, Any]:
    """Valida, normaliza y cruza las 4 fuentes enviando anomalías a cuarentena."""
    quarantine_issues: list[dict[str, Any]] = []
    normalized_fields = 0
    duplicates_removed = 0

    def add_issue(source: str, record_id: str, reason: str, detail: str) -> None:
        quarantine_issues.append(
            {
                "source": source,
                "record_id": record_id,
                "reason": reason,
                "detail": detail,
            }
        )

    # 1. Cargar costos ERP
    erp_data = json.loads(erp_json_text)
    erp_items_raw = erp_data.get("items", []) if isinstance(erp_data, dict) else []
    erp_map: dict[str, dict[str, Any]] = {}
    for item in erp_items_raw:
        sku_id = str(item.get("sku_id", "")).strip()
        if not sku_id:
            continue
        erp_map[sku_id] = {
            "sku_id": sku_id,
            "product_name": str(item.get("product_name", sku_id)).strip(),
            "category": str(item.get("category", "General")).strip(),
            "unit_cost_usd": float(item.get("unit_cost_usd", 0.0)),
            "packaging_cost_usd": float(item.get("packaging_cost_usd", 0.0)),
            "fulfillment_cost_usd": float(item.get("fulfillment_cost_usd", 0.0)),
            "return_restock_loss_pct": float(item.get("return_restock_loss_pct", 0.0)),
            "is_free_shipping_promo": bool(item.get("is_free_shipping_promo", False)),
        }

    # 2. Cargar envíos logística
    shipments_reader = list(csv.DictReader(io.StringIO(shipments_csv_text)))
    shipments_map: dict[str, dict[str, Any]] = {}
    for row in shipments_reader:
        order_id = (row.get("order_id") or "").strip()
        shipment_id = (row.get("shipment_id") or order_id or "SIN_ID").strip()
        if not order_id:
            add_issue("envios_logistica.csv", shipment_id, "MISSING_ORDER_ID", "Envío sin order_id")
            continue
        if order_id in shipments_map:
            duplicates_removed += 1
            add_issue(
                "envios_logistica.csv",
                shipment_id,
                "DUPLICATE_SHIPMENT",
                f"Envío duplicado para {order_id}",
            )
            continue

        carrier_cost = _parse_float(row.get("carrier_cost_usd"))
        promised_days = _parse_int(row.get("promised_days"))
        actual_days = _parse_int(row.get("actual_days"))
        region_norm, changed = normalize_region(row.get("region", ""))
        if changed:
            normalized_fields += 1

        if (
            carrier_cost is None
            or carrier_cost < 0
            or promised_days is None
            or promised_days <= 0
            or actual_days is None
            or actual_days < 0
            or region_norm is None
        ):
            add_issue(
                "envios_logistica.csv",
                shipment_id,
                "INVALID_SHIPMENT_METRICS",
                f"Datos logísticos inválidos en orden {order_id}",
            )
            continue

        shipments_map[order_id] = {
            "shipment_id": shipment_id,
            "carrier": (row.get("carrier") or "").strip(),
            "region": region_norm,
            "promised_days": promised_days,
            "actual_days": actual_days,
            "carrier_cost_usd": carrier_cost,
            "delivery_status": (row.get("delivery_status") or "").strip().upper() or (
                "LATE" if actual_days > promised_days else "ON_TIME"
            ),
        }

    # 3. Cargar devoluciones CRM
    returns_data = json.loads(returns_json_text)
    returns_raw = returns_data.get("records", []) if isinstance(returns_data, dict) else []
    returns_map: dict[str, dict[str, Any]] = {}
    for rec in returns_raw:
        order_id = str(rec.get("order_id", "")).strip()
        ticket_id = str(rec.get("ticket_id", order_id or "SIN_TICKET")).strip()
        if not order_id:
            add_issue("devoluciones_soporte.json", ticket_id, "MISSING_ORDER_ID", "Ticket sin order_id")
            continue
        returns_map[order_id] = {
            "ticket_id": ticket_id,
            "return_flag": bool(rec.get("return_flag", False)),
            "refund_amount_usd": float(rec.get("refund_amount_usd", 0.0)),
            "reverse_shipping_usd": float(rec.get("reverse_shipping_usd", 0.0)),
            "reason_code": str(rec.get("reason_code", "NONE")).strip(),
        }

    # 4. Validar y cruzar ventas e-commerce
    sales_reader = list(csv.DictReader(io.StringIO(sales_csv_text)))
    seen_orders: set[str] = set()
    clean_orders: list[dict[str, Any]] = []

    for row in sales_reader:
        order_id = (row.get("order_id") or "").strip()
        if not order_id:
            add_issue("ventas_ecommerce.csv", "SIN_ID", "MISSING_ORDER_ID", "Orden sin identificador")
            continue

        if order_id in seen_orders:
            duplicates_removed += 1
            add_issue(
                "ventas_ecommerce.csv",
                order_id,
                "DUPLICATE_ORDER_ID",
                f"Orden duplicada en ventas: {order_id}",
            )
            continue
        seen_orders.add(order_id)

        order_date = (row.get("order_date") or "").strip()
        sku_id = (row.get("sku_id") or "").strip()
        qty = _parse_int(row.get("quantity"))
        unit_price = _parse_float(row.get("unit_price_usd"))
        discount = _parse_float(row.get("discount_usd"), 0.0)
        shipping_charged = _parse_float(row.get("shipping_charged_usd"), 0.0)
        payment_fee_pct = _parse_float(row.get("payment_fee_pct"), 3.5)
        region_norm, changed = normalize_region(row.get("region", ""))
        if changed:
            normalized_fields += 1

        if not _is_valid_iso_date(order_date):
            add_issue("ventas_ecommerce.csv", order_id, "INVALID_DATE", f"Fecha inválida: {order_date}")
            continue
        if qty is None or qty <= 0 or unit_price is None or unit_price <= 0:
            add_issue(
                "ventas_ecommerce.csv",
                order_id,
                "INVALID_QUANTITY_OR_PRICE",
                f"Cantidad ({row.get('quantity')}) o precio ({row.get('unit_price_usd')}) inválido",
            )
            continue
        if discount is None or discount < 0 or shipping_charged is None or shipping_charged < 0:
            add_issue("ventas_ecommerce.csv", order_id, "INVALID_MONETARY_FIELD", "Descuento o flete negativo")
            continue
        if region_norm is None:
            add_issue("ventas_ecommerce.csv", order_id, "INVALID_REGION", f"Región desconocida: {row.get('region')}")
            continue

        erp = erp_map.get(sku_id)
        if erp is None:
            add_issue(
                "ventas_ecommerce.csv",
                order_id,
                "MISSING_ERP_COST",
                f"SKU '{sku_id}' sin maestro de costos en costos_erp.json",
            )
            continue

        shipment = shipments_map.get(order_id)
        if shipment is None:
            add_issue(
                "ventas_ecommerce.csv",
                order_id,
                "MISSING_SHIPMENT",
                f"Orden {order_id} sin registro válido en envios_logistica.csv",
            )
            continue

        ret = returns_map.get(order_id)
        clean_orders.append(
            {
                "order_id": order_id,
                "order_date": order_date,
                "sku_id": sku_id,
                "product_name": (row.get("product_name") or erp["product_name"]).strip(),
                "category": (row.get("category") or erp["category"]).strip(),
                "channel": (row.get("channel") or "Web Directo").strip(),
                "region": region_norm,
                "quantity": qty,
                "unit_price_usd": unit_price,
                "discount_usd": discount,
                "shipping_charged_usd": shipping_charged,
                "payment_fee_pct": payment_fee_pct,
                "unit_cost_usd": erp["unit_cost_usd"],
                "packaging_cost_usd": erp["packaging_cost_usd"],
                "fulfillment_cost_usd": erp["fulfillment_cost_usd"],
                "return_restock_loss_pct": erp["return_restock_loss_pct"],
                "is_free_shipping_promo": erp["is_free_shipping_promo"],
                "carrier": shipment["carrier"],
                "promised_days": shipment["promised_days"],
                "actual_days": shipment["actual_days"],
                "carrier_cost_usd": shipment["carrier_cost_usd"],
                "is_late": shipment["actual_days"] > shipment["promised_days"],
                "return_flag": bool(ret["return_flag"]) if ret else False,
                "refund_amount_usd": ret["refund_amount_usd"] if ret and ret["return_flag"] else 0.0,
                "reverse_shipping_usd": ret["reverse_shipping_usd"] if ret and ret["return_flag"] else 0.0,
                "reason_code": ret["reason_code"] if ret and ret["return_flag"] else "NONE",
            }
        )

    # 5. Detectar tickets de devolución huérfanos en CRM
    valid_order_ids = {o["order_id"] for o in clean_orders}
    for order_id, ret in returns_map.items():
        if ret["return_flag"] and order_id not in valid_order_ids:
            add_issue(
                "devoluciones_soporte.json",
                ret["ticket_id"],
                "ORPHAN_RETURN_TICKET",
                f"Devolución asociada a orden ausente o rechazada ({order_id})",
            )

    total_raw_records = len(sales_reader) + len(erp_items_raw) + len(shipments_reader) + len(returns_raw)
    quarantined_count = len(quarantine_issues)
    sales_total = max(1, len(sales_reader))
    quality_score_pct = round(max(0.0, min(100.0, (len(clean_orders) / sales_total) * 100.0)), 2)

    return {
        "clean_orders": clean_orders,
        "quarantine_issues": quarantine_issues,
        "quality_summary": {
            "total_raw_records": total_raw_records,
            "sales_rows": len(sales_reader),
            "erp_items": len(erp_items_raw),
            "shipments_rows": len(shipments_reader),
            "returns_records": len(returns_raw),
            "valid_orders": len(clean_orders),
            "normalized_fields": normalized_fields,
            "duplicates_removed": duplicates_removed,
            "quarantined_count": quarantined_count,
            "quality_score_pct": quality_score_pct,
        },
    }
