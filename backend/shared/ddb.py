"""Utilidades de serialización compatible con DynamoDB (Decimal <-> float/int)."""

from __future__ import annotations

from decimal import Decimal
from typing import Any


def to_ddb(value: Any) -> Any:
    """Convierte recursivamente float a Decimal para almacenamiento en DynamoDB."""
    if isinstance(value, bool):
        return value
    if isinstance(value, float):
        return Decimal(str(round(value, 6)))
    if isinstance(value, Decimal):
        return value
    if isinstance(value, list):
        return [to_ddb(item) for item in value]
    if isinstance(value, tuple):
        return [to_ddb(item) for item in value]
    if isinstance(value, dict):
        return {str(k): to_ddb(v) for k, v in value.items() if v is not None}
    return value


def from_ddb(value: Any) -> Any:
    """Convierte recursivamente Decimal de DynamoDB a int o float para JSON."""
    if isinstance(value, Decimal):
        if value == value.to_integral_value():
            return int(value)
        return float(value)
    if isinstance(value, list):
        return [from_ddb(item) for item in value]
    if isinstance(value, dict):
        return {k: from_ddb(v) for k, v in value.items()}
    return value
