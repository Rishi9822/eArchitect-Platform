"""
Regional construction material rates.

These are initial estimation rates and should be treated as
configurable pricing data rather than fixed market prices.
"""

MATERIAL_RATES = {
    "Nagpur": {
        "cement": {
            "standard": 420.0,
            "premium": 450.0,
            "luxury": 480.0,
            "unit": "bag",
        },
        "bricks": {
            "standard": 9.0,
            "premium": 11.0,
            "luxury": 14.0,
            "unit": "piece",
        },
        "sand": {
            "standard": 1800.0,
            "premium": 2100.0,
            "luxury": 2400.0,
            "unit": "m3",
        },
        "aggregate": {
            "standard": 1600.0,
            "premium": 1850.0,
            "luxury": 2100.0,
            "unit": "m3",
        },
        "reinforcement_steel": {
            "standard": 65.0,
            "premium": 70.0,
            "luxury": 75.0,
            "unit": "kg",
        },
        "flooring": {
            "standard": 80.0,
            "premium": 140.0,
            "luxury": 250.0,
            "unit": "sqft",
        },
        "masonry": {
            "standard": 1800.0,
            "premium": 2100.0,
            "luxury": 2400.0,
            "unit": "m3",
        },
       "plaster": {
           "standard": 2200.0,
           "premium": 2600.0,
           "luxury": 3000.0,
           "unit": "m3",
        },  
    }
}

# Work that is priced per item or per area, supplied and fitted (labour included).
# Planning defaults only: they are not quotations and the user can change every one.
ALLOWANCE_RATES = {
    "Nagpur": {
        "door_main": {"standard": 18000.0, "premium": 28000.0, "luxury": 50000.0},
        "door_internal": {"standard": 8000.0, "premium": 12000.0, "luxury": 20000.0},
        "door_toilet": {"standard": 5000.0, "premium": 7500.0, "luxury": 12000.0},
        "window": {"standard": 450.0, "premium": 600.0, "luxury": 900.0},
        "painting": {"standard": 22.0, "premium": 30.0, "luxury": 45.0},
        "electrical": {"standard": 130.0, "premium": 180.0, "luxury": 270.0},
        "plumbing_bathroom": {"standard": 55000.0, "premium": 85000.0, "luxury": 150000.0},
        "plumbing_kitchen": {"standard": 20000.0, "premium": 35000.0, "luxury": 60000.0},
        "groundwork": {"standard": 120.0, "premium": 140.0, "luxury": 170.0},
    }
}

# Every rate a user may change: key -> (group, label, unit).
MATERIAL_KEYS = {
    "cement": ("materials", "Cement", "bag"),
    "bricks": ("materials", "Bricks", "piece"),
    "sand": ("materials", "Sand", "m3"),
    "aggregate": ("materials", "Aggregate", "m3"),
    "reinforcement_steel": ("materials", "Reinforcement steel", "kg"),
    "flooring": ("materials", "Flooring", "sqft"),
}
LABOUR_KEY = "labour_percent"
ALLOWANCE_KEYS = {
    "door_main": ("fittings", "Main door, fitted", "door"),
    "door_internal": ("fittings", "Room door, fitted", "door"),
    "door_toilet": ("fittings", "Toilet door, fitted", "door"),
    "window": ("fittings", "Windows with frame, glass and grille", "sqft"),
    "painting": ("fittings", "Putty, primer and paint", "sqft"),
    "electrical": ("fittings", "Electrical wiring and points", "sqft built-up"),
    "plumbing_bathroom": ("fittings", "Plumbing and sanitary ware per bathroom", "bathroom"),
    "plumbing_kitchen": ("fittings", "Kitchen plumbing and sink", "kitchen"),
    "groundwork": ("fittings", "Excavation, filling and plinth", "sqft ground floor"),
}
RATE_KEYS = frozenset({*MATERIAL_KEYS, LABOUR_KEY, *ALLOWANCE_KEYS})

MAX_RATE = 10_000_000.0
MAX_LABOUR_PERCENT = 200.0

# What the total does not contain.  Shown beside every total.
EXCLUSIONS = (
    "Land and registration",
    "Government approvals and fees",
    "Architect, structural engineer and soil test fees",
    "Compound wall, gate and outdoor paving",
    "Water tank, septic tank, borewell and service connections",
    "Waterproofing and anti-termite treatment",
    "Kitchen cabinets, wardrobes, furniture and appliances",
    "Air conditioning, solar panels and lifts",
    "GST and the contractor's profit",
)
