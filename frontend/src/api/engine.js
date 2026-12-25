import { ApiError, request } from './client.js'

export const ENGINE_URL = import.meta.env.VITE_ENGINE_URL ?? '/engine'
// The engine stops after 60 s; leave headroom so its own 504 is what we see.
export const GENERATE_TIMEOUT_MS = 105_000
export const EDIT_TIMEOUT_MS = 105_000

const isPoint = (p) => p && Number.isFinite(p.x) && Number.isFinite(p.y)
const isRing = (r) => Array.isArray(r) && r.length >= 3 && r.every(isPoint)

const list = (v, ok) => (Array.isArray(v) ? v.filter(ok) : [])
const isOutline = (o) => isRing(o?.boundary) && Array.isArray(o.holes) && o.holes.every(isRing)
const isFurniture = (f) => isRing(f?.polygon) && f.polygon.length === 4 && f.width_m > 0 && f.depth_m > 0 && typeof f.type === 'string'
const isMovable = (w) => isPoint(w?.start) && isPoint(w.end) && isPoint(w.normal) && Number.isFinite(w.min) && Number.isFinite(w.max)

/** Reject malformed responses early so the viewer never crashes on bad data. */
export function parseLayoutResponse(data) {
  const bad = (why) => new ApiError({ code: 'BAD_RESPONSE', message: `Unexpected engine response: ${why}` })
  if (!data || typeof data !== 'object' || !Array.isArray(data.candidates)) throw bad('no candidates')
  if (!isRing(data.plot?.boundary)) throw bad('no plot boundary')
  const floor = (c, what) => {
    if (!c || !Array.isArray(c.rooms) || !c.rooms.every((r) => isRing(r.polygon))) {
      throw bad(`${what} has invalid rooms`)
    }
    return {
      ...c,
      walls: Array.isArray(c.walls) ? c.walls : [],
      doors: Array.isArray(c.doors) ? c.doors : [],
      windows: Array.isArray(c.windows) ? c.windows : [],
      entrances: Array.isArray(c.entrances) ? c.entrances : [],
      parking: Array.isArray(c.parking) ? c.parking : [],
      furniture: list(c.furniture, isFurniture),
      wall_outlines: list(c.wall_outlines, isOutline),
      movable_walls: list(c.movable_walls, isMovable),
      measurements: c.measurements ?? {},
      score: c.score ?? {},
      validation: c.validation ?? { valid: false, warnings: [], errors: [] },
    }
  }
  const candidates = data.candidates.map((c, i) => {
    const ground = floor(c, `candidate ${i + 1}`)
    if (!Array.isArray(c.upper_floors) || !c.upper_floors.length) return ground
    return {
      ...ground,
      upper_floors: c.upper_floors.slice(0, 1).map((f) => ({
        ...floor(f, `the first floor of candidate ${i + 1}`),
        terraces: list(f?.terraces, (t) => isRing(t?.polygon)),
      })),
    }
  })
  return { ...data, candidates, warnings: Array.isArray(data.warnings) ? data.warnings : [] }
}

export async function generateLayout(body, { signal } = {}) {
  const data = await request(ENGINE_URL, '/api/v1/layouts/generate', {
    method: 'POST',
    body,
    signal,
    timeoutMs: GENERATE_TIMEOUT_MS,
  })
  return parseLayoutResponse(data)
}

const compactRooms = (floor) => floor.rooms.map((r) => ({
  id: r.id, type: r.type, polygon: r.polygon.map(({ x, y }) => ({ x, y })), ...(r.variant ? { variant: r.variant } : {}),
}))

/**
 * The rooms of a plan, all the engine needs to change or reopen it. Takes a
 * candidate of the engine or a saved plan (which holds its first floor as `upper`).
 */
export const compactPlan = (candidate) => {
  const above = candidate.upper_floors?.[0] ?? candidate.upper
  return {
    rooms: compactRooms(candidate),
    spaciousness: candidate.spaciousness ?? 'standard',
    added_rooms: candidate.added_rooms ?? [],
    ...(above ? { upper: { rooms: compactRooms(above), added_rooms: above.added_rooms ?? [] } } : {}),
  }
}

/**
 * Change a plan: move a wall, swap rooms, plan the unlocked rooms again, or only
 * check it. `request` is the generate request the plan came from.
 */
export async function editLayout(source, candidate, operation, { signal } = {}) {
  const { plot, rooms, upper_rooms, entrance, preferences } = source
  const data = await request(ENGINE_URL, '/api/v1/layouts/edit', {
    method: 'POST',
    body: { plot, rooms, ...(upper_rooms ? { upper_rooms } : {}), entrance, preferences, plan: compactPlan(candidate), operation },
    signal,
    timeoutMs: EDIT_TIMEOUT_MS,
  })
  const result = parseLayoutResponse(data)
  if (!result.candidates.length) throw new ApiError({ code: 'BAD_RESPONSE', message: 'Unexpected engine response: no plan' })
  return result
}

export const engineHealth = (signal) => request(ENGINE_URL, '/api/v1/health', { signal, timeoutMs: 5000 })
