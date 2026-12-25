from datetime import datetime, timezone
from typing import Any, Dict, Optional
from uuid import uuid4

from app.calculators.boq_calculator import BoQCalculator
from app.calculators.cost_calculator import CostCalculator
from app.calculators.fittings_calculator import FittingsCalculator
from app.calculators.labor_calculator import LaborCalculator
from app.calculators.openings import Openings
from app.calculators.quantity_calculator import QuantityCalculator
from app.calculators.rate_book import rate_book
from app.calculators.waste_calculator import WasteCalculator
from app.core.rates import EXCLUSIONS, LABOUR_KEY, MATERIAL_KEYS
from app.models.estimate import (
    LayoutEstimateRequest,
    QuickEstimateRequest,
)


class EstimationService:
    """
    Coordinates the complete estimation workflow.
    """

    def __init__(self):
        self.quantity_calculator = QuantityCalculator()
        self.labor_calculator = LaborCalculator()
        self.waste_calculator = WasteCalculator()
        self.boq_calculator = BoQCalculator()
        self.fittings_calculator = FittingsCalculator()

    def _create_metadata(self) -> dict:
        """
        Create metadata for a generated estimate.
        """

        return {
            "estimate_id": uuid4(),
            "created_at": datetime.now(timezone.utc),
            "currency": "INR",
        }

    def create_quick_estimate(
        self,
        request: QuickEstimateRequest,
    ) -> dict:
        """
        Create a complete quick construction estimate.
        """

        quantities = self.quantity_calculator.calculate_quick(
            request.project.model_dump()
        )

        return self._priced("quick", request, quantities)

    def create_layout_estimate(
        self,
        request: LayoutEstimateRequest,
    ) -> dict:
        quantities = self.quantity_calculator.calculate_layout(
            request.project.model_dump(),
            request.layout.model_dump(),
        )

        return self._priced("layout", request, quantities, request.layout.id)

    def _priced(
        self,
        mode: str,
        request: QuickEstimateRequest,
        quantities: Dict[str, Any],
        layout_id: Optional[str] = None,
    ) -> dict:
        """Turn quantities into money: materials, labour, then fittings."""
        project = request.project
        rates = rate_book(
            project.city,
            project.finish_tier,
            project.flooring,
            request.rate_overrides,
        )
        chosen = {row["key"]: row["rate"] for row in rates}

        costs = CostCalculator(
            overrides={key: chosen[key] for key in MATERIAL_KEYS},
            flooring_tier=project.flooring,
        )
        material_summary = costs.calculate_material_summary(
            materials=quantities["materials"],
            city=project.city,
            finish_tier=project.finish_tier,
        )

        labor = self.labor_calculator.calculate_labor_cost(
            material_cost=material_summary["total_material_cost"],
            labor_percent=chosen[LABOUR_KEY],
        )

        waste = self.waste_calculator.calculate_waste_cost(
            material_costs=material_summary["items"]
        )

        site = quantities["site"]
        fittings = self.fittings_calculator.calculate(
            Openings(
                site["main_doors"],
                site["room_doors"],
                site["toilet_doors"],
                site["window_area_sqm"],
            ),
            chosen,
            built_up_area_sqft=site["built_up_area_sqft"],
            ground_floor_area_sqft=site["ground_floor_area_sqft"],
            paint_area_sqm=site["paint_area_sqm"],
            bathrooms=site["bathrooms"],
            kitchens=site["kitchens"],
        )

        cost_summary = costs.calculate_cost_summary(
            material_cost=material_summary["total_material_cost"],
            labor_cost=labor["labor_cost"],
            waste_cost=waste["waste_cost"],
            fittings_cost=fittings["total_cost"],
        )

        # the estimate is for the areas it was made from, not the client's own figures
        described = project.model_dump()
        described["built_up_area_sqft"] = site["built_up_area_sqft"]

        response = {
            "mode": mode,
            "project": described,
            "quantities": quantities,
            "material_costs": material_summary,
            "labor": labor,
            "waste": waste,
            "fittings": fittings,
            "cost_summary": cost_summary,
            "boq": self.boq_calculator.build_boq(material_summary["items"]),
            "rates": rates,
            "exclusions": list(EXCLUSIONS),
            "metadata": self._create_metadata(),
        }
        if layout_id is not None:
            response["layout_id"] = layout_id
        return response
