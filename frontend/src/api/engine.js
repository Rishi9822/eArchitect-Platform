import { ApiError, request } from './client.js'

export const ENGINE_URL = import.meta.env.VITE_ENGINE_URL ?? '/engine'
// The engine stops after 60 s; leave headroom so its own 504 is what we see.
export const GENERATE_TIMEOUT_MS = 75_000

const isPoint = (p) => p && Number.isFinite(p.x) && Number.isFinite(p.y)
const isRing = (r) => Array.isArray(r) && r.length >= 3 && r.every(isPoint)

/** Reject malformed responses early so the viewer never crashes on bad data. */
export function parseLayoutResponse(data) {
  const bad = (why) => new ApiError({ code: 'BAD_RESPONSE', message: `Unexpected engine response: ${why}` })
  if (!data || typeof data !== 'object' || !Array.isArray(data.candidates)) throw bad('no candidates')
  if (!isRing(data.plot?.boundary)) throw bad('no plot boundary')
  const candidates = data.candidates.map((c, i) => {
    if (!c || !Array.isArray(c.rooms) || !c.rooms.every((r) => isRing(r.polygon))) {
      throw bad(`candidate ${i + 1} has invalid rooms`)
    }
    return {
      ...c,
      walls: Array.isArray(c.walls) ? c.walls : [],
      doors: Array.isArray(c.doors) ? c.doors : [],
      windows: Array.isArray(c.windows) ? c.windows : [],
      entrances: Array.isArray(c.entrances) ? c.entrances : [],
      parking: Array.isArray(c.parking) ? c.parking : [],
      measurements: c.measurements ?? {},
      score: c.score ?? {},
      validation: c.validation ?? { valid: false, warnings: [], errors: [] },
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

export const engineHealth = (signal) => request(ENGINE_URL, '/api/v1/health', { signal, timeoutMs: 5000 })
