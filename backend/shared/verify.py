"""Verificador determinístico de cifras citadas por Amazon Bedrock contra DynamoDB."""

from __future__ import annotations

import re
from typing import Any

# Montos en USD: -$4,587.41, +$24,701, $55 USD, 4,587.41 USD
_USD_DOLLAR_RE = re.compile(r"(?<![A-Za-z0-9_])([+-]?)\$(\d{1,3}(?:,\d{3})+|\d+)(?:\.(\d+))?")
_USD_SUFFIX_RE = re.compile(r"(?<![A-Za-z0-9_$\-])([+-]?)(\d{1,3}(?:,\d{3})+|\d+)(?:\.(\d+))?\s*USD\b", re.IGNORECASE)
# Porcentajes: -9.7%, +16.6%, 61.5%, 32%
_PCT_RE = re.compile(r"(?<![A-Za-z0-9_])([+-]?)(\d+(?:\.\d+)?)\s*%")


def _collect_numeric_facts(obj: Any, out: set[float]) -> None:
    if isinstance(obj, bool) or obj is None:
        return
    if isinstance(obj, (int, float)):
        val = float(obj)
        out.add(val)
        out.add(abs(val))
        return
    if isinstance(obj, dict):
        for v in obj.values():
            _collect_numeric_facts(v, out)
    elif isinstance(obj, (list, tuple)):
        for item in obj:
            _collect_numeric_facts(item, out)


def _matches_any(value: float, decimals: int, candidates: set[float], is_pct: bool) -> bool:
    abs_val = abs(value)
    if decimals == 0:
        tol = 1.0 if not is_pct else 0.55
    elif decimals == 1:
        tol = 0.11
    else:
        tol = 0.02

    for cand in candidates:
        if abs(abs_val - abs(cand)) <= tol:
            return True
        if round(abs(cand), decimals) == round(abs_val, decimals):
            return True
    return False


def verify_text_numbers(
    text: str,
    verified_facts: dict[str, Any],
    extra_allowed: list[float] | None = None,
) -> dict[str, Any]:
    """Extrae cifras financieras/porcentuales de un texto y las cruza con los datos auditados."""
    candidates: set[float] = set()
    _collect_numeric_facts(verified_facts, candidates)
    for extra in extra_allowed or []:
        if isinstance(extra, (int, float)) and not isinstance(extra, bool):
            candidates.add(float(extra))
            candidates.add(abs(float(extra)))

    claims: list[tuple[int, str, float, int, bool]] = []
    seen_spans: list[tuple[int, int]] = []

    def _overlaps(start: int, end: int) -> bool:
        return any(not (end <= s or start >= e) for s, e in seen_spans)

    for m in _USD_DOLLAR_RE.finditer(text or ""):
        start, end = m.span()
        if _overlaps(start, end):
            continue
        seen_spans.append((start, end))
        sign = -1.0 if m.group(1) == "-" else 1.0
        int_part = m.group(2).replace(",", "")
        dec_part = m.group(3) or ""
        num_str = f"{int_part}.{dec_part}" if dec_part else int_part
        claims.append((start, m.group(0).strip(), sign * float(num_str), len(dec_part), False))

    for m in _USD_SUFFIX_RE.finditer(text or ""):
        start, end = m.span()
        if _overlaps(start, end):
            continue
        seen_spans.append((start, end))
        sign = -1.0 if m.group(1) == "-" else 1.0
        int_part = m.group(2).replace(",", "")
        dec_part = m.group(3) or ""
        num_str = f"{int_part}.{dec_part}" if dec_part else int_part
        claims.append((start, m.group(0).strip(), sign * float(num_str), len(dec_part), False))

    for m in _PCT_RE.finditer(text or ""):
        start, end = m.span()
        if _overlaps(start, end):
            continue
        seen_spans.append((start, end))
        sign = -1.0 if m.group(1) == "-" else 1.0
        raw_num = m.group(2)
        dec_len = len(raw_num.split(".")[1]) if "." in raw_num else 0
        claims.append((start, m.group(0).strip(), sign * float(raw_num), dec_len, True))

    claims.sort(key=lambda c: c[0])

    verified_count = 0
    unverified: list[str] = []
    for _, raw_label, val, decimals, is_pct in claims:
        if _matches_any(val, decimals, candidates, is_pct):
            verified_count += 1
        elif raw_label not in unverified:
            unverified.append(raw_label)

    return {
        "verified": verified_count,
        "total": len(claims),
        "unverified": unverified,
    }
