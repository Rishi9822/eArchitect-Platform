"""The rates of one estimate: the city's defaults with the user's own on top."""
from typing import Any, Dict, List, Mapping, Optional

from app.calculators.labor_calculator import LaborCalculator
from app.core.errors import EstimateError
from app.core.rates import (
    ALLOWANCE_KEYS,
    ALLOWANCE_RATES,
    LABOUR_KEY,
    MATERIAL_KEYS,
    MATERIAL_RATES,
)


def rate_book(
    city: str,
    finish_tier: str,
    flooring_tier: str,
    overrides: Optional[Mapping[str, float]] = None,
) -> List[Dict[str, Any]]:
    """Every rate of the estimate with its default, in display order."""
    materials = MATERIAL_RATES.get(city)
    allowances = ALLOWANCE_RATES.get(city)
    if materials is None or allowances is None:
        raise EstimateError("Default rates are not available for this city.")
    overrides = overrides or {}

    def row(key: str, group: str, label: str, unit: str, default: float) -> Dict[str, Any]:
        return {
            "key": key,
            "group": group,
            "label": label,
            "unit": unit,
            "default_rate": default,
            "rate": float(overrides.get(key, default)),
            "overridden": key in overrides and float(overrides[key]) != default,
        }

    rows = [
        row(key, group, label, unit, materials[key][flooring_tier if key == "flooring" else finish_tier])
        for key, (group, label, unit) in MATERIAL_KEYS.items()
    ]
    rows.append(row(LABOUR_KEY, "labour", "Labour on civil materials", "%", LaborCalculator.DEFAULT_LABOR_PERCENT))
    rows += [
        row(key, group, label, unit, allowances[key][finish_tier])
        for key, (group, label, unit) in ALLOWANCE_KEYS.items()
    ]
    return rows
