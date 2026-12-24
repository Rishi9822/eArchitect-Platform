// Short plain-language descriptions of a project, shown while the user works on it.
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
  const rest = rooms.filter((r) => !BEDROOMS.has(r.type)).map((r) => {
    const label = (ROOM_LABELS[r.type] ?? r.type).toLowerCase()
    return r.count > 1 ? `${r.count} × ${label}` : label
  })
  return [beds ? `${beds} bedroom${beds > 1 ? 's' : ''}` : null, ...rest].filter(Boolean).join(', ')
}

/**
 * Rough check whether the rooms will fit, before the engine is asked. The setback
 * takes a strip along the whole boundary; walls and passage need about a quarter
 * on top of the rooms, a car bay 16.5 m² and a staircase 11 m².
 * Only a hint: the engine decides.
 */
export function estimateFit(project) {
  const { plot, rooms, preferences } = project
  const area = polygonArea(plot.points)
  const setback = Number.isFinite(plot.setback) ? Math.max(0, plot.setback) : 0
  const buildable = Math.max(0, area - polygonPerimeter(plot.points) * setback + 4 * setback * setback)
  const asked = rooms.reduce((sum, r) => {
    const each = r.type === 'parking' ? 0 : sqftToSqm(r.min_area)
    return sum + (Number.isFinite(each) && Number.isFinite(r.count) ? each * r.count : 0)
  }, 0)
  const parking = preferences.parking || rooms.some((r) => r.type === 'parking')
  const needed = asked * 1.25 + (parking ? 16.5 : 0) + (preferences.staircase !== false ? 11 : 0)
  const share = buildable > 0 ? needed / buildable : Infinity
  return { buildable, needed, share, level: share <= 0.75 ? 'roomy' : share <= 1 ? 'tight' : 'over' }
}
