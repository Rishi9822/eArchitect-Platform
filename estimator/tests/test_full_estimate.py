"""Fittings, openings, own rates, several floors and refused requests."""
import copy

import pytest
from fastapi.testclient import TestClient

from app.core.rates import ALLOWANCE_KEYS, EXCLUSIONS
from app.main import app

client = TestClient(app)

PROJECT = {
    "built_up_area_sqft": 1000,
    "wall_length_ft": 300,
    "ceiling_height_ft": 10,
    "rooms": 4,
    "bathrooms": 1,
    "wall_thickness_in": 9,
    "flooring": "standard",
    "city": "Nagpur",
    "finish_tier": "standard",
}


def floor(area_sqft=1000.0, wall_length_m=90.0):
    return {
        "rooms": [
            {"id": "living_0", "type": "living"},
            {"id": "bedroom_0", "type": "bedroom"},
            {"id": "toilet_0", "type": "toilet"},
            {"id": "kitchen_0", "type": "kitchen"},
            {"id": "passage", "type": "passage"},
        ],
        "doors": [
            {"type": "internal", "width": 0.9, "from_room": "passage", "to_room": "bedroom_0"},
            {"type": "internal", "width": 0.75, "from_room": "passage", "to_room": "toilet_0"},
            {"type": "opening", "width": 1.0, "from_room": "passage", "to_room": "living_0"},
        ],
        "windows": [
            {"width": 1.5, "height_m": 1.2, "area_sqm": 1.8},
            {"width": 1.0, "height_m": 1.2},
        ],
        "entrances": [{"width": 1.2}],
        "measurements": {
            "floor_area_sqft": area_sqft,
            "built_up_area_sqft": area_sqft,
            "total_wall_length_m": wall_length_m,
        },
    }


def layout(**extra):
    return {"id": "L1", "strategy": "plot_bsp", "variation": "free_rows_1", **floor(), **extra}


def estimate(layout_data=None, project=PROJECT, **body):
    if layout_data is None:
        response = client.post("/api/v1/estimates/quick", json={"project": project, **body})
    else:
        response = client.post(
            "/api/v1/estimates/layout", json={"project": project, "layout": layout_data, **body}
        )
    assert response.status_code == 200, response.text
    return response.json()


def fittings(data):
    return {item["key"]: item for item in data["fittings"]["items"]}


def material(data, name):
    return next(m for m in data["quantities"]["materials"] if m["material"] == name)


def test_layout_estimate_counts_doors_windows_and_services():
    items = fittings(estimate(layout()))

    assert set(items) == set(ALLOWANCE_KEYS)
    assert items["door_main"]["quantity"] == 1
    assert items["door_internal"]["quantity"] == 1          # the open way is not a door
    assert items["door_toilet"]["quantity"] == 1
    assert items["window"]["quantity"] == pytest.approx((1.8 + 1.2) * 10.7639, abs=0.01)
    assert items["plumbing_bathroom"]["quantity"] == 1
    assert items["plumbing_kitchen"]["quantity"] == 1
    assert items["electrical"]["quantity"] == 1000
    assert items["groundwork"]["quantity"] == 1000


def test_total_is_materials_labour_and_fittings():
    data = estimate(layout())
    summary = data["cost_summary"]

    assert summary["fittings_cost"] == pytest.approx(
        sum(item["total_cost"] for item in data["fittings"]["items"])
    )
    assert summary["total_cost"] == pytest.approx(
        summary["material_cost"] + summary["labor_cost"]
        + summary["waste_cost"] + summary["fittings_cost"]
    )
    assert data["exclusions"] == list(EXCLUSIONS)


def test_openings_are_taken_out_of_the_walls():
    with_openings = estimate(layout())
    solid = estimate(layout(doors=[], windows=[], entrances=[]))

    for name in ("masonry", "plaster"):
        assert material(with_openings, name)["base_quantity"] < material(solid, name)["base_quantity"]

    # 90 m x 3.048 m x 0.2286 m, less (1.2 + 0.9 + 0.75 + 1.0) m x 2.1 m and 3 m2 of glass
    openings = (1.2 + 0.9 + 0.75 + 1.0) * 2.1 + 3.0
    expected = (90 * 3.048 - openings) * 0.2286
    assert material(with_openings, "masonry")["base_quantity"] == pytest.approx(expected, abs=0.01)


def test_openings_never_remove_more_than_half_of_the_walls():
    many = layout(windows=[{"width": 50, "height_m": 3, "area_sqm": 1000}] * 20)

    walls = material(estimate(many), "masonry")["base_quantity"]

    assert walls == pytest.approx(90 * 3.048 * 0.5 * 0.2286, abs=0.01)


def test_upper_floor_is_added_but_groundwork_is_not_repeated():
    one = estimate(layout())
    two = estimate(layout(upper_floors=[floor(area_sqft=800.0, wall_length_m=70.0)]))

    assert two["project"]["built_up_area_sqft"] == 1800
    assert fittings(two)["electrical"]["quantity"] == 1800
    assert fittings(two)["groundwork"]["quantity"] == 1000
    assert fittings(two)["plumbing_bathroom"]["quantity"] == 2
    assert fittings(two)["door_main"]["quantity"] == 2       # each floor in the list has one
    assert material(two, "reinforcement_steel")["base_quantity"] == 1800 * 4.0
    assert two["cost_summary"]["total_cost"] > one["cost_summary"]["total_cost"]


def test_quick_estimate_splits_groundwork_over_the_floors():
    two = estimate(project={**PROJECT, "floors": 2})

    assert fittings(two)["groundwork"]["quantity"] == 500
    assert fittings(two)["electrical"]["quantity"] == 1000
    assert fittings(two)["door_internal"]["quantity"] == 4
    assert fittings(two)["door_toilet"]["quantity"] == 1


def test_own_rates_replace_the_defaults():
    base = estimate(layout())
    own = estimate(layout(), rate_overrides={"cement": 500, "door_main": 40000, "labour_percent": 40})

    rates = {row["key"]: row for row in own["rates"]}
    assert rates["cement"]["rate"] == 500 and rates["cement"]["default_rate"] == 420
    assert rates["cement"]["overridden"] and not rates["sand"]["overridden"]
    assert fittings(own)["door_main"]["total_cost"] == 40000
    assert own["labor"]["labor_percent"] == 40
    cement = next(m for m in own["boq"]["materials"] if m["material"] == "cement")
    assert cement["rate"] == 500
    assert own["cost_summary"]["total_cost"] > base["cost_summary"]["total_cost"]


def test_a_rate_of_zero_takes_the_item_out_of_the_total():
    free = estimate(layout(), rate_overrides={"groundwork": 0})

    assert fittings(free)["groundwork"]["total_cost"] == 0


def test_flooring_finish_sets_the_flooring_rate():
    data = estimate(layout(), project={**PROJECT, "flooring": "luxury"})

    flooring = next(m for m in data["boq"]["materials"] if m["material"] == "flooring")
    cement = next(m for m in data["boq"]["materials"] if m["material"] == "cement")
    assert flooring["rate"] == 250
    assert cement["rate"] == 420


@pytest.mark.parametrize("tier, low, high", [("standard", 1200, 2600), ("luxury", 1900, 4500)])
def test_cost_per_square_foot_is_in_a_believable_range(tier, low, high):
    data = estimate(layout(), project={**PROJECT, "finish_tier": tier, "flooring": tier})

    per_sqft = data["cost_summary"]["total_cost"] / data["project"]["built_up_area_sqft"]

    assert low < per_sqft < high


@pytest.mark.parametrize("overrides", [{"gold": 1}, {"cement": -1}, {"labour_percent": 500}, {"cement": 1e12}])
def test_unusable_rates_are_refused(overrides):
    response = client.post(
        "/api/v1/estimates/quick", json={"project": PROJECT, "rate_overrides": overrides}
    )

    assert response.status_code == 422


@pytest.mark.parametrize("number", ["NaN", "Infinity"])
def test_numbers_that_are_not_finite_are_refused(number):
    for body in (
        '{"project": %s, "rate_overrides": {"cement": %s}}',
        '{"project": %s, "rate_overrides": {}, "x": %s}',
    ):
        project = (
            '{"built_up_area_sqft": %s, "wall_length_ft": 300, "ceiling_height_ft": 10, "rooms": 4,'
            ' "bathrooms": 1, "wall_thickness_in": 9, "city": "Nagpur"}'
        ) % (number if '"x"' in body else "1000")
        response = client.post(
            "/api/v1/estimates/quick",
            content=body % (project, number),
            headers={"Content-Type": "application/json"},
        )
        assert response.status_code == 422, response.text


def test_refusals_do_not_repeat_what_was_sent():
    unknown = client.post(
        "/api/v1/estimates/quick", json={"project": {**PROJECT, "city": "Secretville"}}
    )
    invalid = client.post(
        "/api/v1/estimates/quick", json={"project": {**PROJECT, "rooms": "secret-value"}}
    )

    assert unknown.status_code == 422 and invalid.status_code == 422
    assert "Secretville" not in unknown.text
    assert "secret-value" not in invalid.text


@pytest.mark.parametrize(
    "change",
    [
        lambda data: data["doors"][0].update(width="wide"),
        lambda data: data["doors"][0].update(width=-1),
        lambda data: data["windows"][0].update(area_sqm=-5),
        lambda data: data["measurements"].update(total_wall_length_m="long"),
        lambda data: data["measurements"].pop("total_wall_length_m"),
        lambda data: data["rooms"][0].pop("type"),
    ],
)
def test_a_damaged_layout_is_refused(change):
    damaged = copy.deepcopy(layout())
    change(damaged)

    response = client.post("/api/v1/estimates/layout", json={"project": PROJECT, "layout": damaged})

    assert response.status_code == 422, response.text
