"""
The parts of a geometry-engine layout that the estimate reads.

Everything else a candidate carries is ignored.  What is read is typed and
bounded, so that a malformed layout is refused and never half-estimated.
"""
from typing import Annotated, Any, Dict, List, Optional

from pydantic import BaseModel, Field, TypeAdapter, field_validator

MAX_ROOMS = 200
MAX_OPENINGS = 500
MAX_PARTS = 5000
MAX_UPPER_FLOORS = 3

Metres = Annotated[float, Field(gt=0, le=100, allow_inf_nan=False)]
Name = Annotated[str, Field(max_length=80)]
Measure = Annotated[float, Field(ge=0, le=10_000_000, allow_inf_nan=False)]
Loose = Annotated[List[Dict[str, Any]], Field(max_length=MAX_PARTS)]
_MEASURE = TypeAdapter(Measure)


class LayoutRoom(BaseModel):
    id: Name
    type: Name


class Door(BaseModel):
    width: Metres
    type: Optional[Name] = None
    from_room: Optional[Name] = None
    to_room: Optional[Name] = None


class Window(BaseModel):
    area_sqm: Optional[Annotated[float, Field(ge=0, le=1000, allow_inf_nan=False)]] = None
    width: Metres
    height_m: Optional[Metres] = None


class Entrance(BaseModel):
    width: Metres


class Floor(BaseModel):
    rooms: List[LayoutRoom] = Field(default_factory=list, max_length=MAX_ROOMS)
    doors: List[Door] = Field(default_factory=list, max_length=MAX_OPENINGS)
    windows: List[Window] = Field(default_factory=list, max_length=MAX_OPENINGS)
    entrances: List[Entrance] = Field(default_factory=list, max_length=MAX_OPENINGS)
    measurements: Dict[Name, Any] = Field(default_factory=dict, max_length=100)

    @field_validator("measurements")
    @classmethod
    def read_values_are_numbers(cls, value: Dict[str, Any]) -> Dict[str, Any]:
        for key in ("floor_area_sqft", "built_up_area_sqft", "total_wall_length_m"):
            if value.get(key) is not None:
                value[key] = _MEASURE.validate_python(value[key])
        return value


class LayoutCandidate(Floor):
    id: str = Field(min_length=1, max_length=80)
    strategy: str = Field(min_length=1, max_length=80)
    variation: str = Field(min_length=1, max_length=80)

    upper_floors: List[Floor] = Field(default_factory=list, max_length=MAX_UPPER_FLOORS)

    corridors: Loose = Field(default_factory=list)
    walls: Loose = Field(default_factory=list)
    parking: Loose = Field(default_factory=list)
    dead_spaces: Loose = Field(default_factory=list)

    circulation: Dict[str, Any] = Field(default_factory=dict)
    metrics: Dict[str, Any] = Field(default_factory=dict)
    score: Dict[str, Any] = Field(default_factory=dict)
    validation: Dict[str, Any] = Field(default_factory=dict)
    timings: Dict[str, Any] = Field(default_factory=dict)

    rank: int | None = None
