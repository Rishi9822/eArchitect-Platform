from typing import Literal

from pydantic import BaseModel, Field


class ProjectInput(BaseModel):
    """
    Common project information used by the estimator.
    """

    built_up_area_sqft: float = Field(
        gt=0,
        le=1_000_000,
        allow_inf_nan=False,
        description="Built-up area in square feet, all floors together.",
    )

    wall_length_ft: float = Field(
        gt=0,
        le=1_000_000,
        allow_inf_nan=False,
        description="Total wall length in feet.",
    )

    ceiling_height_ft: float = Field(
        gt=0,
        le=30,
        allow_inf_nan=False,
        description="Ceiling height in feet.",
    )

    rooms: int = Field(
        ge=1,
        le=500,
        description="Total number of rooms.",
    )

    bathrooms: int = Field(
        ge=0,
        le=100,
        description="Total number of bathrooms.",
    )

    kitchens: int = Field(
        default=1,
        ge=0,
        le=20,
        description="Total number of kitchens.",
    )

    floors: int = Field(
        default=1,
        ge=1,
        le=4,
        description="Number of floors (quick estimate).",
    )

    wall_thickness_in: float = Field(
        gt=0,
        le=36,
        allow_inf_nan=False,
        description="Wall thickness in inches.",
    )

    flooring: Literal[
        "standard",
        "premium",
        "luxury",
    ] = Field(
        default="standard",
        description="Flooring finish level.",
    )

    city: str = Field(
        min_length=1,
        max_length=60,
        description="Project city used for regional pricing.",
    )

    finish_tier: Literal[
        "standard",
        "premium",
        "luxury",
    ] = Field(
        default="standard",
        description="Overall construction finish tier.",
    )