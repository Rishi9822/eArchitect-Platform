// Short plain-language descriptions of a project, shown while the user works on it.
import { floorCount, floorOf } from './floors.js'
import { polygonArea, polygonPerimeter } from './geometry.js'
import { ROOM_LABELS } from './limits.js'
import { PROGRAMME_PRESETS } from './presets.js'
import { sqftToSqm } from './units.js'

const BEDROOMS = new Set(['bedroom', 'master_bedroom'])

const signature = (rooms) => {
  const counts = {}
  for (const r of rooms) counts[r.type] = (counts[r.type] ?? 0) + (Number.isFinite(r.count) ? r.count : 0)
  return JSON.stringify(Object.entries(counts).sort(([a], [b]) => a.localeCompare(b)))
}

const PRESET_BY_ROOMS = new Map(PROGRAMME_PRESETS.map((p) => [signature(p.build()), p.id]))

/** Id of the house size the room list stands for, or null when it was changed. */
export const matchingPreset = (rooms) => PRESET_BY_ROOMS.get(signature(rooms)) ?? null

/** "2 bedrooms, 2 toilets, living room, ..." */
export function describeRooms(rooms) {
  const beds = rooms.filter((r) => BEDROOMS.has(r.type)).reduce((n, r) => n + (r.count || 0), 0)
  const others = new Map()       // the same kind may stand in two rows, one per floor
  for (const r of rooms) if (!BEDROOMS.has(r.type)) others.set(r.type, (others.get(r.type) ?? 0) + (r.count || 0))
  const rest = [...others].map(([type, n]) => {
    const label = (ROOM_LABELS[type] ?? type).toLowerCase()
    return n > 1 ? `${n} × ${label}` : label
  })
  return [beds ? `${beds} bedroom${beds > 1 ? 's' : ''}` : null, ...rest].filter(Boolean).join(', ')
}

/**
 * Rough check whether the rooms will fit, before the engine is asked. The setback
 * takes a strip along the whole boundary; walls and passage need about a quarter
 * on top of the rooms, a car bay 16.5 m² and a staircase 11 m². With two floors
 * the larger of the two decides, since the first floor stands on the ground floor.
 * Only a hint: the engine decides.
 */
export function estimateFit(project) {
  const { plot, rooms, preferences } = project
  const area = polygonArea(plot.points)
  const setback = Number.isFinite(plot.setback) ? Math.max(0, plot.setback) : 0
  const buildable = Math.max(0, area - polygonPerimeter(plot.points) * setback + 4 * setback * setback)
  const two = floorCount(preferences) === 2
  const asked = (floor) => rooms.reduce((sum, r) => {
    if (two && floorOf(r) !== floor) return sum
    const each = r.type === 'parking' ? 0 : sqftToSqm(r.min_area)
    return sum + (Number.isFinite(each) && Number.isFinite(r.count) ? each * r.count : 0)
  }, 0)
  const parking = preferences.parking || rooms.some((r) => r.type === 'parking')
  const stair = two || preferences.staircase !== false ? 11 : 0
  const ground = asked(0) * 1.25 + (parking ? 16.5 : 0) + stair
  const needed = two ? Math.max(ground, asked(1) * 1.25 + stair) : ground
  const share = buildable > 0 ? needed / buildable : Infinity
  return { buildable, needed, share, level: share <= 0.75 ? 'roomy' : share <= 1 ? 'tight' : 'over' }
}
