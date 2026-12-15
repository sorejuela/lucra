"""Generador de memo ejecutivo con Amazon Bedrock (Converse API) y fallback determinístico."""

from __future__ import annotations

import json
import os
import time
from typing import Any

from shared.analytics import simulate_recovery
from shared.storage import is_local_mode
from shared.verify import verify_text_numbers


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
            f"solo quedan ${real_net:,.0f} reales: {len(leaking)} SKUs pierden "
            f"${abs(sum(s['real_net_margin'] for s in leaking)):,.0f} netos al mes."
        )
    else:
        verdict = (
            f"La tienda auditada mantiene operación rentable: ${gross_rev:,.0f} en ventas generan "
            f"${real_net:,.0f} de margen neto real ({kpis.get('real_margin_pct', 0)}%)."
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
        f"Brecha entre margen aparente y neto real: ${gap:,.0f} "
        f"(${kpis.get('shipping_subsidy_usd', 0):,.0f} en subsidio de fletes y "
        f"${kpis.get('return_direct_cost_usd', 0):,.0f} en devoluciones), con "
        f"{quality.get('quarantined_count', 0)} anomalías aisladas en S3 Quarantine."
    )

    action_plan: list[str] = []
    if (
        worst_cr
        and worst_cr.get("carrier") != worst_cr.get("benchmark_carrier")
        and worst_cr.get("real_net_margin", 0) < 0
    ):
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
            "3. Mantener monitoreo periódico en Step Functions para detectar desvíos de transportadoras."
        )

    inaction_risk = (
        f"No ejecutar estas correcciones deja escapar ${recoverable:,.0f}/mes en margen "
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


def _build_verified_facts(
    meta: dict[str, Any],
    detail: dict[str, Any],
    sim_params: dict[str, Any] | None = None,
    sku_limit: int = 12,
) -> dict[str, Any]:
    kpis = meta.get("kpis", {})
    quality = meta.get("quality_summary", {})
    rec_sim = detail.get("recommended_simulation", {})
    carrier_switches = detail.get("levers", {}).get("carrier_switches", [])

    routes_included = [
        f"{sw['from_carrier']} -> {sw['to_carrier']} ({sw['region']})"
        for sw in carrier_switches
    ]

    top_skus = [
        {
            "sku_id": s["sku_id"],
            "product_name": s["product_name"],
            "orders": s["orders"],
            "gross_revenue": s["gross_revenue"],
            "apparent_gross_margin": s["apparent_gross_margin"],
            "real_net_margin": s["real_net_margin"],
            "real_margin_pct": s["real_margin_pct"],
            "shipping_subsidy": s["shipping_subsidy"],
            "return_cost": s["return_cost"],
            "late_rate_pct": s["late_rate_pct"],
            "return_rate_pct": s["return_rate_pct"],
            "root_cause": s["root_cause_label"],
            "dominant_carrier_region": s["dominant_carrier_region"],
            "recommended_action": s["recommended_action"],
        }
        for s in detail.get("skus", [])[:sku_limit]
    ]
    top_routes = [
        {
            "carrier": m["carrier"],
            "region": m["region"],
            "orders": m["orders"],
            "real_net_margin": m["real_net_margin"],
            "real_margin_pct": m["real_margin_pct"],
            "late_rate_pct": m["late_rate_pct"],
            "return_rate_pct": m["return_rate_pct"],
            "benchmark_carrier": m["benchmark_carrier"],
        }
        for m in detail.get("carrier_region_matrix", [])[:6]
    ]

    facts: dict[str, Any] = {
        "resumen_tienda": {
            "orders_count": kpis.get("orders_count"),
            "gross_revenue_usd": kpis.get("gross_revenue"),
            "apparent_gross_margin_usd": kpis.get("apparent_gross_margin"),
            "apparent_margin_pct": kpis.get("apparent_margin_pct"),
            "total_real_net_margin_usd": kpis.get("real_net_margin"),
            "real_margin_pct": kpis.get("real_margin_pct"),
            "erosion_apparent_vs_real_usd": kpis.get("margin_gap_usd"),
            "leaking_skus_count": kpis.get("leaking_skus_count"),
            "leaking_skus_combined_loss_usd": kpis.get("total_margin_leakage"),
            "shipping_subsidy_usd": kpis.get("shipping_subsidy_usd"),
            "return_direct_cost_usd": kpis.get("return_direct_cost_usd"),
            "late_delivery_rate_pct": kpis.get("late_delivery_rate_pct"),
            "return_rate_pct": kpis.get("return_rate_pct"),
        },
        "recommended_simulation": {
            "recoverable_monthly_usd": rec_sim.get("recovered_usd", 0),
            "projected_net_margin_usd": rec_sim.get("projected_net_margin", 0),
            "projected_margin_pct": rec_sim.get("projected_margin_pct", 0),
            "breakdown_by_lever": rec_sim.get("breakdown_by_lever", {}),
            "carrier_optimization_routes_included": routes_included,
        },
        "carrier_switches": carrier_switches,
        "quality_summary": quality,
        "top_skus": top_skus,
        "worst_routes": top_routes,
    }

    if sim_params is not None:
        active_sim = simulate_recovery(detail, sim_params)
        facts["active_simulation"] = {
            "params": sim_params,
            "baseline_net_margin_usd": active_sim.get("baseline_net_margin"),
            "projected_net_margin_usd": active_sim.get("projected_net_margin"),
            "recovered_usd": active_sim.get("recovered_usd"),
            "baseline_margin_pct": active_sim.get("baseline_margin_pct"),
            "projected_margin_pct": active_sim.get("projected_margin_pct"),
            "breakdown_by_lever": active_sim.get("breakdown_by_lever"),
        }

    return facts


def _invoke_bedrock_converse(
    prompt: str, max_tokens: int = 600, temperature: float = 0.1
) -> tuple[str | None, str, dict[str, int]]:
    empty_usage = {"inputTokens": 0, "outputTokens": 0}
    if is_local_mode() or os.environ.get("ENABLE_BEDROCK", "1") != "1":
        return None, "deterministic_fallback", empty_usage

    import boto3
    from botocore.config import Config

    region = os.environ.get("AWS_REGION", "us-east-1")
    client = boto3.client(
        "bedrock-runtime",
        region_name=region,
        config=Config(connect_timeout=4, read_timeout=15, retries={"max_attempts": 1}),
    )

    preferred = os.environ.get("BEDROCK_MODEL_ID", "us.amazon.nova-lite-v1:0")
    candidate_models = list(
        dict.fromkeys(
            [
                preferred,
                "us.amazon.nova-lite-v1:0",
                "us.amazon.nova-micro-v1:0",
                "amazon.nova-micro-v1:0",
            ]
        )
    )

    for model_id in candidate_models:
        try:
            resp = client.converse(
                modelId=model_id,
                messages=[{"role": "user", "content": [{"text": prompt}]}],
                inferenceConfig={"maxTokens": max_tokens, "temperature": temperature, "topP": 0.9},
            )
            usage_raw = resp.get("usage", {})
            usage = {
                "inputTokens": int(usage_raw.get("inputTokens", 0)),
                "outputTokens": int(usage_raw.get("outputTokens", 0)),
            }
            text = resp["output"]["message"]["content"][0]["text"].strip()
            if text:
                return text, f"bedrock:{model_id}", usage
        except Exception:
            continue

    return None, "deterministic_fallback", empty_usage


def _estimate_bedrock_call_cost_usd(
    model_source: str, input_tokens: int, output_tokens: int
) -> float:
    if not model_source.startswith("bedrock:"):
        return 0.0
    is_lite = "lite" in model_source
    in_rate = 0.00006 if is_lite else 0.000035
    out_rate = 0.00024 if is_lite else 0.00014
    cost = (input_tokens / 1000.0) * in_rate + (output_tokens / 1000.0) * out_rate
    return round(cost, 6)


def _try_bedrock(
    meta: dict[str, Any], detail: dict[str, Any]
) -> tuple[dict[str, Any] | None, str, dict[str, int]]:
    empty_usage = {"inputTokens": 0, "outputTokens": 0}
    if is_local_mode() or os.environ.get("ENABLE_BEDROCK", "1") != "1":
        return None, "deterministic_fallback", empty_usage

    verified_facts = _build_verified_facts(meta, detail, sku_limit=6)

    prompt = (
        "Eres el director financiero (CFO) que audita los datos de una tienda e-commerce usando "
        "la plataforma Lucra. IMPORTANTE: Lucra es la herramienta auditora, NO el nombre de la tienda; "
        "refiérete a 'la tienda auditada' o 'la operación', nunca digas que Lucra vende productos.\n"
        "Redacta un memo ejecutivo en español con ortografía impecable ('margen' NO lleva tilde, "
        "'márgenes' SÍ lleva tilde) basado EXCLUSIVAMENTE en las cifras exactas del JSON adjunto. "
        "Prohibido modificar, dividir o inventar números. No confundas 'erosion_apparent_vs_real_usd' "
        "con una pérdida neta: el margen neto real total de la tienda es 'total_real_net_margin_usd', "
        "y la pérdida de los SKUs en rojo es 'leaking_skus_combined_loss_usd'.\n"
        "IMPORTANTE: `breakdown_by_lever.carrier_optimization_usd` es el ahorro COMBINADO de migrar "
        "TODAS las rutas listadas en `carrier_optimization_routes_included` juntas (por ejemplo Caribe "
        "y Sur combinados); NUNCA atribuyas ese monto total a una sola región.\n"
        "Prohibido usar frases vacías como 'análisis exhaustivo' o 'revisión de estrategia'. "
        "Cita cifras exactas en USD (por ejemplo SKU-101, su pérdida real, la ruta exacta, el ahorro "
        "mensual de 'recoverable_monthly_usd' o el umbral de $55 USD).\n"
        "Responde SOLO con JSON válido con estas claves exactas:\n"
        '{"verdict": string (1 oración concreta con total_real_net_margin_usd y el hallazgo principal, máx 210 chars), '
        '"findings": [3 strings precisos con cifras reales], '
        '"action_plan": [3 acciones concretas numeradas con ruta/SKU/monto], '
        '"inaction_risk": string (si recoverable_monthly_usd > 0 cuantifica ese monto mensual, si es 0 indica monitoreo preventivo, máx 180 chars)}.\n\n'
        f"DATOS VERIFICADOS:\n{json.dumps(verified_facts, ensure_ascii=False)}"
    )

    text, source, usage = _invoke_bedrock_converse(prompt, max_tokens=600, temperature=0.1)
    if text is None:
        return None, "deterministic_fallback", empty_usage

    try:
        cleaned = text
        if cleaned.startswith("```"):
            lines = [ln for ln in cleaned.splitlines() if not ln.strip().startswith("```")]
            cleaned = "\n".join(lines).strip()
        parsed = json.loads(cleaned)
        if (
            isinstance(parsed, dict)
            and isinstance(parsed.get("verdict"), str)
            and isinstance(parsed.get("findings"), list)
            and isinstance(parsed.get("action_plan"), list)
            and isinstance(parsed.get("inaction_risk"), str)
        ):
            return parsed, source, usage
    except Exception:
        pass

    return None, "deterministic_fallback", empty_usage


def _build_deterministic_answer(
    meta: dict[str, Any],
    detail: dict[str, Any],
    question: str,
    sim_params: dict[str, Any] | None = None,
) -> str:
    q_lower = question.lower()
    kpis = meta.get("kpis", {})
    skus = detail.get("skus", [])
    matrix = detail.get("carrier_region_matrix", [])
    leaking = [s for s in skus if s["real_net_margin"] < 0]
    top_sku = leaking[0] if leaking else (skus[0] if skus else None)
    worst_route = matrix[0] if matrix else None

    if ("correo" in q_lower or "email" in q_lower or "renegoci" in q_lower) and worst_route:
        return (
            f"Asunto: Revisión de SLA y tarifas en ruta {worst_route['region']} ({worst_route['carrier']})\n\n"
            f"Hola equipo de {worst_route['carrier']},\n"
            f"En el último periodo registramos {worst_route['orders']} envíos en {worst_route['region']} con "
            f"{worst_route['late_rate_pct']}% de entregas tardías y {worst_route['return_rate_pct']}% de "
            f"devoluciones, dejando margen neto de ${worst_route['real_net_margin']:,.2f} USD "
            f"({worst_route['real_margin_pct']}%). Necesitamos bajar retrasos por debajo del 10% o "
            f"aplicar notas crédito por demora; de lo contrario migraremos la ruta hacia "
            f"{worst_route['benchmark_carrier']}."
        )

    if ("simul" in q_lower or "resum" in q_lower or "impacto" in q_lower) and sim_params is not None:
        sim = simulate_recovery(detail, sim_params)
        lev = sim["breakdown_by_lever"]
        return (
            f"Con tu simulación actual el margen neto mensual sube de "
            f"${sim['baseline_net_margin']:,.2f} ({sim['baseline_margin_pct']}%) a "
            f"${sim['projected_net_margin']:,.2f} ({sim['projected_margin_pct']}%), "
            f"recuperando +${sim['recovered_usd']:,.2f}/mes "
            f"(Rutas: +${lev['carrier_optimization_usd']:,.2f}, "
            f"Envío gratis: +${lev['free_shipping_threshold_usd']:,.2f}, "
            f"Calidad: +${lev['defect_remediation_usd']:,.2f}, "
            f"Precio/pausa: +${lev['price_and_pause_usd']:,.2f})."
        )

    if top_sku and ("sku" in q_lower or "pierde" in q_lower or "#1" in q_lower):
        return (
            f"{top_sku['product_name']} ({top_sku['sku_id']}) vende ${top_sku['gross_revenue']:,.2f} "
            f"con ${top_sku['apparent_gross_margin']:,.2f} de margen aparente, pero termina en "
            f"${top_sku['real_net_margin']:,.2f} netos porque acumula ${top_sku['shipping_subsidy']:,.2f} "
            f"en subsidio de flete y ${top_sku['return_cost']:,.2f} en devoluciones "
            f"({top_sku['late_rate_pct']}% entregas tardías en {top_sku['dominant_carrier_region']}). "
            f"Acción recomendada: {top_sku['recommended_action']}."
        )

    return (
        f"La operación auditada suma ${kpis.get('gross_revenue', 0):,.2f} en ventas brutas, "
        f"${kpis.get('apparent_gross_margin', 0):,.2f} de margen aparente y "
        f"${kpis.get('real_net_margin', 0):,.2f} de margen neto real ({kpis.get('real_margin_pct', 0)}%). "
        f"Se detectaron {kpis.get('leaking_skus_count', 0)} SKUs en pérdida y "
        f"+${kpis.get('recoverable_monthly_usd', 0):,.2f}/mes recuperables al aplicar las palancas."
    )


def answer_data_question(
    meta: dict[str, Any],
    detail: dict[str, Any],
    question: str,
    sim_params: dict[str, Any] | None = None,
) -> dict[str, Any]:
    """Responde preguntas libres ancladas exclusivamente a los datos auditados de Lucra."""
    t0 = time.perf_counter()
    clean_q = question.strip()[:400]
    verified_facts = _build_verified_facts(meta, detail, sim_params=sim_params, sku_limit=12)

    prompt = (
        "Eres el analista financiero y operativo de Lucra (IMPORTANTE: Lucra es la plataforma auditora, "
        "NO la tienda).\n"
        "Responde en español claro, directo y concreto a la pregunta del usuario basándote EXCLUSIVAMENTE "
        "en los DATOS VERIFICADOS del JSON adjunto. Prohibido inventar, modificar o extrapolar números.\n"
        "Reglas:\n"
        "- Si piden redactar un correo o mensaje de reclamo/renegociación, entrega un borrador listo para enviar "
        "con Asunto y cifras reales de la ruta/transportadora afectada.\n"
        "- Si preguntan por un SKU o por qué pierde dinero, explica la causa raíz y cita ventas, margen aparente, "
        "subsidio de flete, devoluciones y margen neto real.\n"
        "- Si preguntan por la simulación actual, usa `active_simulation` (o `recommended_simulation` si no viene).\n"
        "- Recuerda que `carrier_optimization_usd` corresponde a todas las rutas combinadas en "
        "`carrier_optimization_routes_included`.\n"
        "- Responde en texto plano (máx. 6 líneas o un correo breve), sin bloques Markdown ```.\n\n"
        f"PREGUNTA DEL USUARIO:\n{clean_q}\n\n"
        f"DATOS VERIFICADOS:\n{json.dumps(verified_facts, ensure_ascii=False)}"
    )

    text, source, usage = _invoke_bedrock_converse(prompt, max_tokens=450, temperature=0.15)
    elapsed_ms = max(1, int((time.perf_counter() - t0) * 1000))
    recoverable = float((meta.get("kpis") or {}).get("recoverable_monthly_usd", 0) or 0)
    extra_allowed = [55.0, recoverable * 12.0]

    if text is None:
        answer = _build_deterministic_answer(meta, detail, clean_q, sim_params=sim_params)
        verification = verify_text_numbers(answer, verified_facts, extra_allowed=extra_allowed)
        return {
            "answer": answer,
            "model_source": "deterministic_fallback",
            "input_tokens": 0,
            "output_tokens": 0,
            "estimated_cost_usd": 0.0,
            "latency_ms": elapsed_ms,
            "verification": verification,
        }

    in_tok = int(usage.get("inputTokens", 0))
    out_tok = int(usage.get("outputTokens", 0))
    verification = verify_text_numbers(text, verified_facts, extra_allowed=extra_allowed)
    return {
        "answer": text,
        "model_source": source,
        "input_tokens": in_tok,
        "output_tokens": out_tok,
        "estimated_cost_usd": _estimate_bedrock_call_cost_usd(source, in_tok, out_tok),
        "latency_ms": elapsed_ms,
        "verification": verification,
    }


def verify_executive_brief(
    brief: dict[str, Any], meta: dict[str, Any], detail: dict[str, Any]
) -> dict[str, Any]:
    """Verifica todas las cifras financieras y porcentajes del memo contra DynamoDB."""
    parts = [
        str(brief.get("verdict") or ""),
        *[str(x) for x in (brief.get("findings") or [])],
        *[str(x) for x in (brief.get("action_plan") or [])],
        str(brief.get("inaction_risk") or ""),
    ]
    joined = "\n".join(parts)
    facts = _build_verified_facts(meta, detail, sku_limit=12)
    recoverable = float((meta.get("kpis") or {}).get("recoverable_monthly_usd", 0) or 0)
    return verify_text_numbers(joined, facts, extra_allowed=[55.0, recoverable * 12.0])


def generate_executive_brief(
    meta: dict[str, Any], detail: dict[str, Any]
) -> tuple[dict[str, Any], str, dict[str, int]]:
    """Genera memo ejecutivo intentando Bedrock primero y cayendo a fallback determinístico."""
    brief, source, usage = _try_bedrock(meta, detail)
    if brief is not None:
        return brief, source, usage
    return (
        _build_deterministic_brief(meta, detail),
        "deterministic_fallback",
        {"inputTokens": 0, "outputTokens": 0},
    )
