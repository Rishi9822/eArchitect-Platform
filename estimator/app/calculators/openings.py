"""
Doors and windows of a house: how many, and how much wall they take.

With a layout they are read from its geometry; without one they are assumed from
the number of rooms.
"""
from dataclasses import dataclass
from typing import Any, Dict, Iterable

from app.core.constants import (
    ASSUMED_DOOR_WIDTH_M,
    ASSUMED_WINDOW_SHARE_OF_FLOOR,
    DEFAULT_DOOR_HEIGHT_M,
    DEFAULT_WINDOW_HEIGHT_M,
    SQFT_TO_SQM,
)

BATHROOM_TYPES = frozenset({"toilet", "bathroom", "attached_toilet", "common_toilet"})


@dataclass(frozen=True)
class Openings:
    main_doors: int = 0
    room_doors: int = 0
    toilet_doors: int = 0
    window_area_sqm: float = 0.0
    wall_area_sqm: float = 0.0          # one face of the wall taken by doors, openings and windows

    def __add__(self, other: "Openings") -> "Openings":
        return Openings(
            self.main_doors + other.main_doors,
            self.room_doors + other.room_doors,
            self.toilet_doors + other.toilet_doors,
            self.window_area_sqm + other.window_area_sqm,
            self.wall_area_sqm + other.wall_area_sqm,
        )


def from_floor(floor: Dict[str, Any]) -> Openings:
    """The openings of one floor of a layout."""
    types = {room["id"]: room["type"].lower() for room in floor.get("rooms", [])}
    main = room = toilet = 0
    area = 0.0
    for entrance in floor.get("entrances", []):
        main += 1
        area += entrance["width"] * DEFAULT_DOOR_HEIGHT_M
    for door in floor.get("doors", []):
        area += door["width"] * DEFAULT_DOOR_HEIGHT_M
        if door.get("type") == "opening":                    # a way through without a door
            continue
        ends = {types.get(door.get("from_room")), types.get(door.get("to_room"))}
        if ends & BATHROOM_TYPES:
            toilet += 1
        else:
            room += 1
    windows = sum(_window_area(w) for w in floor.get("windows", []))
    return Openings(main, room, toilet, windows, area + windows)


def _window_area(window: Dict[str, Any]) -> float:
    if window.get("area_sqm") is not None:
        return window["area_sqm"]
    return window["width"] * (window.get("height_m") or DEFAULT_WINDOW_HEIGHT_M)


def assumed(rooms: int, bathrooms: int, built_up_area_sqft: float) -> Openings:
    """One main door, one door per room and bathroom, windows as a share of the floor."""
    windows = built_up_area_sqft * SQFT_TO_SQM * ASSUMED_WINDOW_SHARE_OF_FLOOR
    doors = (1 + rooms + bathrooms) * ASSUMED_DOOR_WIDTH_M * DEFAULT_DOOR_HEIGHT_M
    return Openings(1, rooms, bathrooms, windows, windows + doors)


def total(floors: Iterable[Openings]) -> Openings:
    result = Openings()
    for openings in floors:
        result += openings
    return result
