"""
Work beyond the civil materials: doors, windows, paint, electrical, plumbing and
groundwork.  Each is a quantity times a supplied-and-fitted rate.
"""
from typing import Any, Dict, List

from app.calculators.openings import Openings
from app.core.constants import SQM_TO_SQFT
from app.core.rates import ALLOWANCE_KEYS


class FittingsCalculator:

    def calculate(
        self,
        openings: Openings,
        rates: Dict[str, float],
        *,
        built_up_area_sqft: float,
        ground_floor_area_sqft: float,
        paint_area_sqm: float,
        bathrooms: int,
        kitchens: int,
    ) -> Dict[str, Any]:
        quantities = {
            "door_main": (openings.main_doors, "count of entrance doors"),
            "door_internal": (openings.room_doors, "count of room doors"),
            "door_toilet": (openings.toilet_doors, "count of toilet doors"),
            "window": (openings.window_area_sqm * SQM_TO_SQFT, "window area"),
            "painting": (paint_area_sqm * SQM_TO_SQFT, "both faces of walls less openings, and ceilings"),
            "electrical": (built_up_area_sqft, "built-up area"),
            "plumbing_bathroom": (bathrooms, "count of bathrooms"),
            "plumbing_kitchen": (kitchens, "count of kitchens"),
            "groundwork": (ground_floor_area_sqft, "ground floor area; depends on the soil"),
        }
        items: List[Dict[str, Any]] = []
        for key, (_, label, unit) in ALLOWANCE_KEYS.items():
            quantity, basis = quantities[key]
            if quantity <= 0:
                continue
            quantity = round(quantity, 2)
            items.append({
                "key": key,
                "label": label,
                "quantity": quantity,
                "unit": unit,
                "rate": rates[key],
                "total_cost": round(quantity * rates[key], 2),
                "basis": basis,
            })
        return {"items": items, "total_cost": round(sum(i["total_cost"] for i in items), 2)}
