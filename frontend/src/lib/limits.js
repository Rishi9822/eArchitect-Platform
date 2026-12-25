// Mirrors the geometry engine's request limits (app/models/input_models.py).
// The engine is the source of truth; these only give instant feedback.
export const LIMITS = Object.freeze({
  MAX_PLOT_VERTICES: 200,
  MIN_PLOT_VERTICES: 3,
  MAX_COORDINATE_M: 10_000,
  MAX_SETBACK_M: 100,
  MAX_ROOM_ENTRIES: 30,
  MAX_ROOMS_TOTAL: 40,
  MAX_ROOM_COUNT: 20,
  MAX_ROOM_AREA_SQFT: 100_000,
  MAX_ROOM_DIMENSION_FT: 1_000,
  MAX_ENTRANCE_WIDTH_M: 10,
  MAX_ENTRANCE_WIDTH_USEFUL_M: 2.4,
  MIN_PLOT_AREA_SQM: 40,
  MAX_CANDIDATES: 3,
  MAX_PLAN_ROOMS: 60,
  MAX_PLAN_ROOM_VERTICES: 40,
})

export const ROOM_TYPES = Object.freeze([
  { value: 'living', label: 'Living room', defaultArea: 160, zone: 'public' },
  { value: 'dining', label: 'Dining', defaultArea: 100, zone: 'public' },
  { value: 'kitchen', label: 'Kitchen', defaultArea: 90, zone: 'service' },
  { value: 'master_bedroom', label: 'Master bedroom', defaultArea: 150, zone: 'private' },
  { value: 'bedroom', label: 'Bedroom', defaultArea: 120, zone: 'private' },
  { value: 'toilet', label: 'Toilet / bath', defaultArea: 40, zone: 'service' },
  { value: 'study', label: 'Study', defaultArea: 100, zone: 'private' },
  { value: 'pooja', label: 'Pooja room', defaultArea: 25, zone: 'private' },
  { value: 'utility', label: 'Utility', defaultArea: 40, zone: 'service' },
  { value: 'store', label: 'Store', defaultArea: 30, zone: 'service' },
  { value: 'foyer', label: 'Foyer', defaultArea: 40, zone: 'public' },
  { value: 'verandah', label: 'Verandah', defaultArea: 60, zone: 'public' },
  { value: 'parking', label: 'Parking', defaultArea: 180, zone: 'parking' },
])

// Spaces the engine adds itself; they cannot be picked in the room list.
export const ENGINE_ROOM_LABELS = Object.freeze({ staircase: 'Staircase', passage: 'Passage', corridor: 'Passage', bathroom: 'Bathroom' })

export const ROOM_LABELS = Object.freeze({
  ...Object.fromEntries(ROOM_TYPES.map((t) => [t.value, t.label])),
  ...ENGINE_ROOM_LABELS,
})

export const ZONES = ['public', 'private', 'service', 'parking']
export const SIDES = ['north', 'east', 'south', 'west']
export const ENTRANCE_SIDES = ['front', 'left', 'right', 'back']

// "Left"/"right" are measured standing inside the house looking at the road,
// so which compass side they mean depends on where the road is.
const COMPASS = ['north', 'east', 'south', 'west']
const SIDE_QUARTER_TURNS = { front: 0, right: 1, back: 2, left: 3 }

export function entranceSideCompass(side, roadSide) {
  const base = COMPASS.indexOf(roadSide)
  const turns = SIDE_QUARTER_TURNS[side]
  if (base < 0 || turns === undefined) return null
  return COMPASS[(base + turns) % 4]
}

export function entranceSideLabel(side, roadSide) {
  const compass = entranceSideCompass(side, roadSide)
  const name = side === 'front' ? 'Front (road side)' : side[0].toUpperCase() + side.slice(1)
  return compass ? `${name} - ${compass} side` : name
}
export const CITIES = ['Nagpur'] // the estimator currently only has rates for Nagpur
export const FINISH_TIERS = ['standard', 'premium', 'luxury']

// Mirrors the estimator's rate keys and limits (estimator/app/core/rates.py).
export const RATE_KEYS = Object.freeze([
  'cement', 'bricks', 'sand', 'aggregate', 'reinforcement_steel', 'flooring', 'labour_percent',
  'door_main', 'door_internal', 'door_toilet', 'window', 'painting', 'electrical',
  'plumbing_bathroom', 'plumbing_kitchen', 'groundwork',
])
export const MAX_RATE = 10_000_000
export const MAX_LABOUR_PERCENT = 200
