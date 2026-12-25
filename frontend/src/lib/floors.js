// A house of one or two floors. Every room row says which floor it is on
// (`floor: 1` for the first floor); with one floor that says nothing.
import { LIMITS } from './limits.js'
import { newKey } from './presets.js'

export const FLOOR_NAMES = ['Ground floor', 'First floor']

const BEDROOMS = new Set(['bedroom', 'master_bedroom'])
const TOILETS = new Set(['toilet', 'bathroom'])
const UPSTAIRS = new Set(['master_bedroom', 'study'])
const OWN_FIELDS = new Set(['key', 'floor', 'count'])     // what may differ between rows of the same room

export const floorCount = (preferences) => (preferences?.floors === 2 ? 2 : 1)
export const floorOf = (room) => (room.floor === 1 && room.type !== 'parking' ? 1 : 0)
export const roomsOnFloor = (rooms, floor) => rooms.filter((r) => floorOf(r) === floor)
/** Where a room of this kind goes when it is added to a house of two floors. */
export const usualFloor = (type) => (BEDROOMS.has(type) || UPSTAIRS.has(type) ? 1 : 0)

const count = (rooms, kinds) => rooms.reduce((n, r) => n + (kinds.has(r.type) ? r.count || 0 : 0), 0)

/** `row` on the first floor, but `down` of its rooms left on the ground floor. */
function part(row, down) {
  const up = (row.count || 0) - down
  if (down <= 0) return [{ ...row, floor: 1 }]
  if (up <= 0) return [{ ...row, floor: 0 }]
  return [{ ...row, floor: 0, count: down }, { ...row, key: newKey(), floor: 1, count: up }]
}

/**
 * A first split of one floor's rooms over two: living, dining, kitchen and the
 * like stay downstairs with one bedroom and one toilet; the rest go up.
 */
export function splitFloors(rooms) {
  let bedroomDown = count(rooms, BEDROOMS) >= 2 ? 1 : 0
  let toiletDown = 1
  const out = rooms.flatMap((row) => {
    if (row.type === 'bedroom' && bedroomDown) {
      bedroomDown = 0
      return part(row, 1)
    }
    if (TOILETS.has(row.type) && toiletDown) {
      toiletDown = 0
      return part(row, 1)
    }
    if (UPSTAIRS.has(row.type) || row.type === 'bedroom' || TOILETS.has(row.type)) return part(row, 0)
    return [{ ...row, floor: 0 }]
  })
  const upstairs = roomsOnFloor(out, 1)
  if (count(upstairs, BEDROOMS) && !count(upstairs, TOILETS)) {
    out.push({ key: newKey(), type: 'toilet', count: 1, min_area: 40, floor: 1 })
  }
  return out.slice(0, LIMITS.MAX_ROOM_ENTRIES)
}

/** Back to one floor: rows that were only split apart become one again. */
export function joinFloors(rooms) {
  const out = []
  const seen = new Map()
  for (const row of rooms) {
    const same = JSON.stringify(
      Object.entries(row).filter(([k, v]) => !OWN_FIELDS.has(k) && v !== undefined).sort(([a], [b]) => a.localeCompare(b)),
    )
    const at = seen.get(same)
    if (at !== undefined && out[at].count + row.count <= LIMITS.MAX_ROOM_COUNT) {
      out[at] = { ...out[at], count: out[at].count + row.count }
    } else {
      seen.set(same, out.length)
      out.push(Object.fromEntries(Object.entries(row).filter(([k]) => k !== 'floor')))
    }
  }
  return out
}

/** The plan of one floor of a house; the first floor remembers the floor under it. */
export function floorView(candidate, floor) {
  const above = candidate?.upper_floors?.[0]
  if (floor !== 1 || !above) return candidate
  return { ...above, below: candidate }
}

/** Whole-house figures for one option: built-up area and rooms of all floors. */
export function houseTotals(candidate) {
  const floors = [candidate, ...(candidate.upper_floors ?? [])]
  return {
    floors: floors.length,
    rooms: floors.reduce((n, f) => n + f.rooms.length, 0),
    builtUpSqm: floors.reduce((s, f) => s + (f.measurements?.built_up_area_sqm ?? 0), 0),
    valid: floors.every((f) => f.validation.valid),
  }
}
