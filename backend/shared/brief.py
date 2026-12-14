"""Generador de memo ejecutivo con Amazon Bedrock (Converse API) y fallback determinístico."""

from __future__ import annotations

import json
import os
from typing import Any

from shared.storage import is_local_mode


def _build_deterministic_brief(meta: dict[str, Any], detail: dict[str, Any]) -> dict[str, Any]:
    kpis = meta.get("kpis", {})
    quality = meta.get("quality_summary", {})
    skus = detail.get("skus", [])
    matrix = detail.get("carrier_region_matrix", [])

    leaking = [s for s in skus if s["real_net_margin"] < 0]
    top_leak = leaking[0] if leaking else (skus[0] if skus else {})
    worst_cr = matrix[0] if matrix else {}

    gross_rev = float(kpis.get("gross_revenue", 0))
    apparent = float(kpis.get("apparent_gross_margin", 0))
    real_net = float(kpis.get("real_net_margin", 0))
    gap = float(kpis.get("margin_gap_usd", 0))
    recoverable = float(kpis.get("recoverable_monthly_usd", 0))

    if leaking:
        verdict = (
            f"De ${gross_rev:,.0f} en ventas brutas y ${apparent:,.0f} de margen aparente, "
            f"solo quedan ${real_net:,.0f} reales: {len(leaking)} SKUs destruyen margen por "
            f"${abs(sum(s['real_net_margin'] for s in leaking)):,.0f} mensuales."
        )
    else:
        verdict = (
            f"Operación saludable: las ventas de ${gross_rev:,.0f} generan ${real_net:,.0f} "
            f"de margen neto real ({kpis.get('real_margin_pct', 0)} %), tras corregir rutas y subsidios."
        )

    findings: list[str] = []
    if top_leak and top_leak.get("real_net_margin", 0) < 0:
        findings.append(
            f"{top_leak['product_name']} ({top_leak['sku_id']}) lidera en ventas "
            f"(${top_leak['gross_revenue']:,.0f}), pero pierde ${abs(top_leak['real_net_margin']):,.0f} "
            f"netos por {top_leak['root_cause_label'].lower()} en {top_leak['dominant_carrier_region']}."
        )
    if worst_cr and worst_cr.get("real_net_margin", 0) < 0:
        findings.append(
            f"La ruta {worst_cr['carrier']} en {worst_cr['region']} registra "
            f"{worst_cr['late_rate_pct']}% de entregas tardías y {worst_cr['return_rate_pct']}% de devoluciones "
            f"(margen {worst_cr['real_margin_pct']}%), frente a {worst_cr['benchmark_carrier']} como alternativa."
        )
    findings.append(
        f"Erosión total entre margen aparente y neto real: ${gap:,.0f} "
        f"(${kpis.get('shipping_subsidy_usd', 0):,.0f} en subsidio de fletes y "
        f"${kpis.get('return_direct_cost_usd', 0):,.0f} en devoluciones). "
        f"Calidad de datos: {quality.get('quarantined_count', 0)} anomalías aisladas en S3 Quarantine."
    )

    action_plan: list[str] = []
    if worst_cr and worst_cr.get("carrier") != worst_cr.get("benchmark_carrier") and worst_cr.get("real_net_margin", 0) < 0:
        action_plan.append(
            f"1. Migrar envíos de {worst_cr['region']} desde {worst_cr['carrier']} hacia "
            f"{worst_cr['benchmark_carrier']} para cortar retrasos y devoluciones."
        )
    action_plan.append(
        "2. Fijar umbral mínimo de $55 USD para envío gratis y eliminar subsidios en órdenes de ticket bajo."
    )
    defect_skus = [s for s in skus if s.get("root_cause") == "PRODUCT_DEFECT"]
    if defect_skus:
        names = ", ".join(s["sku_id"] for s in defect_skus)
        action_plan.append(
            f"3. Auditar empaque y control de calidad de {names} antes de reactivar pauta comercial."
        )
    else:
        action_plan.append(
            "3. Mantener monitoreo semanal en Step Functions para detectar desvíos de transportadoras."
        )

    inaction_risk = (
        f"No ejecutar estas correcciones deja escapar hasta ${recoverable:,.0f}/mes en margen "
        f"recuperable inmediato (${recoverable * 12:,.0f} anualizados)."
        if recoverable > 0
        else "Sin fugas críticas activas; mantener control automático de calidad y fletes."
    )

    return {
        "verdict": verdict,
        "findings": findings,
        "action_plan": action_plan,
        "inaction_risk": inaction_risk,
    }


def _try_bedrock(meta: dict[str, Any], detail: dict[str, Any]) -> tuple[dict[str, Any] | None, str]:
    if is_local_mode() or os.environ.get("ENABLE_BEDROCK", "1") != "1":
        return None, "deterministic_fallback"

    import boto3
    from botocore.config import Config

    kpis = meta.get("kpis", {})
    quality = meta.get("quality_summary", {})
    top_skus = [
        {
            "sku_id": s["sku_id"],
            "product_name": s["product_name"],
            "gross_revenue": s["gross_revenue"],
            "apparent_gross_margin": s["apparent_gross_margin"],
            "real_net_margin": s["real_net_margin"],
            "root_cause": s["root_cause_label"],
            "dominant_carrier_region": s["dominant_carrier_region"],
        }
        for s in detail.get("skus", [])[:5]
    ]
    top_routes = [
        {
            "carrier": m["carrier"],
            "region": m["region"],
            "real_net_margin": m["real_net_margin"],
            "late_rate_pct": m["late_rate_pct"],
            "return_rate_pct": m["return_rate_pct"],
            "benchmark_carrier": m["benchmark_carrier"],
        }
        for m in detail.get("carrier_region_matrix", [])[:4]
    ]

    verified_facts = {
        "kpis": kpis,
        "quality_summary": quality,
        "top_skus": top_skus,
        "worst_routes": top_routes,
    }

    prompt = (
        "Eres el CFO analítico de Lucra. Redacta un memo ejecutivo breve en español basado "
        "EXCLUSIVAMENTE en las cifras verificadas del JSON adjunto. NO inventes ni modifiques números. "
        "Responde SOLO con JSON válido con estas claves exactas: "
        '{"verdict": string (max 220 chars), "findings": [3 strings concisos], '
        '"action_plan": [3 strings numerados], "inaction_risk": string (max 180 chars)}.\n\n'
        f"DATOS VERIFICADOS:\n{json.dumps(verified_facts, ensure_ascii=False)}"
    )

    region = os.environ.get("AWS_REGION", "us-east-1")
    client = boto3.client(
        "bedrock-runtime",
        region_name=region,
        config=Config(connect_timeout=4, read_timeout=12, retries={"max_attempts": 1}),
    )

    candidate_models = [
        os.environ.get("BEDROCK_MODEL_ID", "us.amazon.nova-micro-v1:0"),
        "amazon.nova-micro-v1:0",
    ]
    for model_id in candidate_models:
        try:
            resp = client.converse(
                modelId=model_id,
                messages=[{"role": "user", "content": [{"text": prompt}]}],
                inferenceConfig={"maxTokens": 550, "temperature": 0.1, "topP": 0.9},
            )
            text = resp["output"]["message"]["content"][0]["text"].strip()
            if text.startswith("```"):
                lines = [ln for ln in text.splitlines() if not ln.strip().startswith("```")]
                text = "\n".join(lines).strip()
            parsed = json.loads(text)
            if (
                isinstance(parsed, dict)
                and isinstance(parsed.get("verdict"), str)
                and isinstance(parsed.get("findings"), list)
                and isinstance(parsed.get("action_plan"), list)
                and isinstance(parsed.get("inaction_risk"), str)
            ):
                return parsed, f"bedrock:{model_id}"
        except Exception:
            continue

    return None, "deterministic_fallback"


def generate_executive_brief(meta: dict[str, Any], detail: dict[str, Any]) -> tuple[dict[str, Any], str]:
    """Genera memo ejecutivo intentando Bedrock primero y cayendo a fallback determinístico."""
    brief, source = _try_bedrock(meta, detail)
    if brief is not None:
        return brief, source
    return _build_deterministic_brief(meta, detail), "deterministic_fallback"
