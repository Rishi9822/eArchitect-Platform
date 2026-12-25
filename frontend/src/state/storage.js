// Local project store. Everything read back from localStorage (or an imported
// file) is untrusted, so it is re-validated and clamped by sanitizeProject().
import { ENGINE_ROOM_LABELS, LIMITS, ROOM_TYPES, SIDES, ENTRANCE_SIDES, ZONES } from '../lib/limits.js'
import { defaultProject, newKey } from '../lib/presets.js'

const KEY = 'earchitect.projects.v1'
export const MAX_IMPORT_BYTES = 1_000_000
export const MAX_PROJECTS = 100

const num = (v, fallback, min = -Infinity, max = Infinity) => {
  const n = typeof v === 'number' ? v : Number.NaN
  return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : fallback
}
const str = (v, fallback, max = 80) =>
  typeof v === 'string' && v.trim() ? v.trim().slice(0, max) : fallback

const ROOM_ID = /^[A-Za-z][A-Za-z0-9_ -]{0,79}$/
const PLAN_ROOM_TYPES = new Set([...ROOM_TYPES.map((t) => t.value), ...Object.keys(ENGINE_ROOM_LABELS)])
const inRange = (v) => Number.isFinite(v) && Math.abs(v) <= LIMITS.MAX_COORDINATE_M

// The engine's variants of a room type: a space for motorcycles, living and dining as one.
const PLAN_VARIANTS = { two_wheeler: 'parking', living_dining: 'living' }

/** The plan last worked on and the inputs it was made from; null unless all of it is sound. */
function sanitizePlan(raw) {
  const ground = sanitizeFloor(raw)
  if (!ground) return null
  let upper = null
  if (raw.upper) {
    upper = sanitizeFloor(raw.upper)
    if (!upper) return null          // half a house is no house
  }
  const inputs = sanitizeInputs(raw.inputs)
  if (!inputs || !inputs.rooms.length) return null
  return {
    ...ground,
    spaciousness: ['standard', 'generous', 'fill'].includes(raw.spaciousness) ? raw.spaciousness : 'standard',
    ...(upper ? { upper } : {}),
    inputs,
  }
}

/** The rooms of one floor, or null unless all of them are sound. */
function sanitizeFloor(raw) {
  if (!raw || typeof raw !== 'object' || !Array.isArray(raw.rooms)) return null
  if (raw.rooms.length < 2 || raw.rooms.length > LIMITS.MAX_PLAN_ROOMS) return null
  const rooms = []
  const ids = new Set()
  for (const r of raw.rooms) {
    if (!r || typeof r.id !== 'string' || !ROOM_ID.test(r.id) || ids.has(r.id) || !PLAN_ROOM_TYPES.has(r.type)) return null
    const ring = r.polygon
    if (!Array.isArray(ring) || ring.length < 3 || ring.length > LIMITS.MAX_PLAN_ROOM_VERTICES) return null
    if (!ring.every((p) => p && inRange(p.x) && inRange(p.y))) return null
    ids.add(r.id)
    const room = { id: r.id, type: r.type, polygon: ring.map(({ x, y }) => ({ x, y })) }
    if (PLAN_VARIANTS[r.variant] === r.type) room.variant = r.variant
    rooms.push(room)
  }
  return {
    rooms,
    added_rooms: Array.isArray(raw.added_rooms) ? raw.added_rooms.filter((id) => ids.has(id)).slice(0, LIMITS.MAX_PLAN_ROOMS) : [],
  }
}

export function sanitizeProject(raw) {
  const inputs = sanitizeInputs(raw)
  if (!inputs) return null
  const base = defaultProject()
  const idOk = typeof raw.id === 'string' && /^[A-Za-z0-9_-]{1,64}$/.test(raw.id)
  return {
    id: idOk ? raw.id : base.id,
    name: str(raw.name, 'Untitled project'),
    createdAt: str(raw.createdAt, base.createdAt, 40),
    updatedAt: str(raw.updatedAt, base.updatedAt, 40),
    ...inputs,
    savedPlan: sanitizePlan(raw.savedPlan),
  }
}

/** Everything a layout is generated from. */
function sanitizeInputs(raw) {
  if (!raw || typeof raw !== 'object') return null
  const rawPoints = Array.isArray(raw.plot?.points) ? raw.plot.points.slice(0, LIMITS.MAX_PLOT_VERTICES) : []
  const points = rawPoints
    .filter((p) => p && Number.isFinite(p.x) && Number.isFinite(p.y))
    .map((p) => ({
      x: num(p.x, 0, -LIMITS.MAX_COORDINATE_M, LIMITS.MAX_COORDINATE_M),
      y: num(p.y, 0, -LIMITS.MAX_COORDINATE_M, LIMITS.MAX_COORDINATE_M),
    }))
  if (points.length < 3) return null

  const known = new Set(ROOM_TYPES.map((t) => t.value))
  const rooms = (Array.isArray(raw.rooms) ? raw.rooms : [])
    .slice(0, LIMITS.MAX_ROOM_ENTRIES)
    .filter((r) => r && known.has(r.type))
    .map((r) => {
      const out = {
        key: newKey(),
        type: r.type,
        count: Math.round(num(r.count, 1, 1, LIMITS.MAX_ROOM_COUNT)),
        min_area: num(r.min_area, 100, 1, LIMITS.MAX_ROOM_AREA_SQFT),
      }
      for (const f of ['min_width', 'min_length']) {
        if (typeof r[f] === 'number' && r[f] > 0) out[f] = num(r[f], undefined, 0.1, LIMITS.MAX_ROOM_DIMENSION_FT)
      }
      if (ZONES.includes(r.zone)) out.zone = r.zone
      if (typeof r.exterior_wall_required === 'boolean') out.exterior_wall_required = r.exterior_wall_required
      if (r.floor === 1 && r.type !== 'parking') out.floor = 1
      return out
    })

  return {
    plot: {
      points,
      roadSide: SIDES.includes(raw.plot?.roadSide) ? raw.plot.roadSide : 'south',
      setback: num(raw.plot?.setback, 1.5, 0, LIMITS.MAX_SETBACK_M),
    },
    rooms,
    entrance: {
      side: ENTRANCE_SIDES.includes(raw.entrance?.side) ? raw.entrance.side : 'front',
      width: num(raw.entrance?.width, 1.2, 0.5, LIMITS.MAX_ENTRANCE_WIDTH_M),
    },
    preferences: {
      parking: raw.preferences?.parking === true,
      ventilation_priority: raw.preferences?.ventilation_priority !== false,
      natural_light_priority: raw.preferences?.natural_light_priority !== false,
      staircase: raw.preferences?.staircase !== false,
      vastu: raw.preferences?.vastu === true,
      ...(raw.preferences?.floors === 2 ? { floors: 2 } : {}),
      ...(['auto', 'standard', 'generous'].includes(raw.preferences?.spaciousness)
        ? { spaciousness: raw.preferences.spaciousness }
        : {}),
      ...(['auto', 'combined', 'separate'].includes(raw.preferences?.living_dining)
        ? { living_dining: raw.preferences.living_dining }
        : {}),
    },
    candidateCount: Math.round(num(raw.candidateCount, LIMITS.MAX_CANDIDATES, 1, LIMITS.MAX_CANDIDATES)),
  }
}

function readAll() {
  try {
    const parsed = JSON.parse(localStorage.getItem(KEY) ?? '[]')
    if (!Array.isArray(parsed)) return []
    return parsed.map(sanitizeProject).filter(Boolean).slice(0, MAX_PROJECTS)
  } catch {
    return []
  }
}

function writeAll(projects) {
  try {
    localStorage.setItem(KEY, JSON.stringify(projects))
    return { ok: true }
  } catch (err) {
    return { ok: false, error: err?.name === 'QuotaExceededError' ? 'Browser storage is full.' : 'Could not save.' }
  }
}

export const projectStore = {
  list() {
    return readAll().sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
  },
  get(id) {
    return readAll().find((p) => p.id === id) ?? null
  },
  save(project) {
    const all = readAll()
    const clean = sanitizeProject({ ...project, updatedAt: new Date().toISOString() })
    if (!clean) return { ok: false, error: 'The project is not valid.' }
    const i = all.findIndex((p) => p.id === clean.id)
    if (i >= 0) all[i] = clean
    else if (all.length >= MAX_PROJECTS) return { ok: false, error: `You can keep at most ${MAX_PROJECTS} projects.` }
    else all.push(clean)
    return { ...writeAll(all), project: clean }
  },
  remove(id) {
    return writeAll(readAll().filter((p) => p.id !== id))
  },
  duplicate(id) {
    const original = this.get(id)
    if (!original) return { ok: false, error: 'Project not found.' }
    const copy = {
      ...defaultProject(),
      ...original,
      id: defaultProject().id,
      name: `${original.name} (copy)`.slice(0, 80),
    }
    return this.save(copy)
  },
  /** Parse an exported project file. Returns { ok, project | error }. */
  importText(text) {
    if (typeof text !== 'string' || text.length > MAX_IMPORT_BYTES) {
      return { ok: false, error: 'The file is too large or empty.' }
    }
    let data
    try {
      data = JSON.parse(text)
    } catch {
      return { ok: false, error: 'The file is not valid JSON.' }
    }
    const clean = sanitizeProject(data?.project ?? data)
    if (!clean) return { ok: false, error: 'The file does not contain a valid project.' }
    // Never trust ids from a file: imported projects always get a fresh one.
    return this.save({ ...clean, id: defaultProject().id })
  },
  exportText(project) {
    return JSON.stringify({ format: 'earchitect-project', version: 1, project }, null, 2)
  },
}
