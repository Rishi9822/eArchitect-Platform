import { ROOM_LABELS } from './limits.js'

export const ZONE_COLORS = {
  public: '#fbbf24',
  private: '#818cf8',
  service: '#34d399',
  parking: '#94a3b8',
  circulation: '#cbd5e1',
}

const TYPE_ZONE = {
  living: 'public', dining: 'public', foyer: 'public', verandah: 'public',
  bedroom: 'private', master_bedroom: 'private', study: 'private', pooja: 'private',
  kitchen: 'service', toilet: 'service', bathroom: 'service', utility: 'service', store: 'service',
  parking: 'parking', passage: 'circulation', corridor: 'circulation', staircase: 'circulation',
}

export const zoneOf = (room) => room.zone ?? TYPE_ZONE[room.type] ?? 'service'

/**
 * Label per room id. Rooms of one kind are numbered by their id, not by their
 * position in the list, so a bedroom keeps its number when the plan is edited.
 */
export function roomLabels(rooms) {
  const counts = {}
  for (const r of rooms) counts[r.type] = (counts[r.type] ?? 0) + 1
  const seen = {}
  const out = {}
  const byId = [...rooms].sort((a, b) => a.id.localeCompare(b.id, 'en', { numeric: true }))
  for (const r of byId) {
    seen[r.type] = (seen[r.type] ?? 0) + 1
    const base = ROOM_LABELS[r.type] ?? r.type.replace(/_/g, ' ')
    out[r.id] = counts[r.type] > 1 ? `${base} ${seen[r.type]}` : base
  }
  return out
}

/** Engine messages name rooms by id ('bedroom_0'); people know them by their label. */
export function withRoomNames(message, labels) {
  return String(message ?? '').replace(/'?\b([A-Za-z][A-Za-z0-9]*(?:_[A-Za-z0-9]+)+)\b'?/g, (whole, id) => (
    Object.hasOwn(labels, id) ? labels[id] : whole
  ))
}

const EDITED = {
  check: 'Your saved plan', move_wall: 'Edited · wall moved', swap_rooms: 'Edited · rooms swapped', replan: 'Edited · rearranged',
}

/** Short description of an option: does the house follow the plot, and how are the rooms arranged? */
export function layoutKind(candidate) {
  if (candidate.strategy === 'edited') return EDITED[candidate.variation] ?? 'Edited plan'
  const name = String(candidate.variation ?? '').replace(/^fill_/, '')
  const arrangement = name.replace(/_mirror$/, ' (mirrored)').replace(/_/g, ' ')
  const shape = candidate.strategy === 'plot_bsp' ? 'Follows the plot shape' : 'Rectangular house'
  return arrangement ? `${shape} · ${arrangement}` : shape
}

/** Rooms nobody asked for: the engine makes them from corners that are too odd to live in. */
export function addedSpacesNote(candidate) {
  const ids = new Set(Array.isArray(candidate.added_rooms) ? candidate.added_rooms : [])
  const counts = {}
  for (const r of candidate.rooms) {
    if (ids.has(r.id)) counts[r.type] = (counts[r.type] ?? 0) + 1
  }
  const parts = Object.entries(counts).map(([type, n]) => {
    const label = (ROOM_LABELS[type] ?? type.replace(/_/g, ' ')).toLowerCase()
    return n > 1 ? `${label} ×${n}` : label
  })
  return parts.length ? `Added to use odd corners and leftover space: ${parts.join(', ')}.` : ''
}

const ZONE_NAMES = {
  N: 'north', NE: 'north-east', E: 'east', SE: 'south-east', S: 'south', SW: 'south-west', W: 'west', NW: 'north-west', C: 'centre',
}
const RATING_ORDER = { avoid: 0, acceptable: 1, ideal: 2 }

/** The Vastu report in plain language, what could be better first. */
export function vastuChecks(vastu, labels) {
  if (!Array.isArray(vastu?.rules)) return []
  return vastu.rules
    .filter((r) => r && RATING_ORDER[r.rating] !== undefined)
    .map((r) => ({
      key: r.room_id,
      rating: r.rating,
      weight: Number(r.weight) || 0,
      name: labels[r.room_id] ?? (r.type === 'entrance' ? 'Entrance' : typeName(r.type)),
      zone: ZONE_NAMES[r.zone] ?? r.zone,
      better: r.rating === 'ideal' ? '' : list(r.ideal).map((z) => ZONE_NAMES[z] ?? z).join(' or '),
    }))
    .sort((a, b) => RATING_ORDER[a.rating] - RATING_ORDER[b.rating] || b.weight - a.weight)
}

const list = (v) => (Array.isArray(v) ? v : [])

const typeName = (t) => (t === 'corridor' ? 'Passage' : ROOM_LABELS[t] ?? String(t).replace(/_/g, ' '))
const KIND_ORDER = { required: 0, avoid: 1, preferred: 2 }

/**
 * Turn the engine's adjacency breakdown into plain-language checks.
 * Rules that are not met come first, then the required ones.
 */
export function adjacencyChecks(breakdown) {
  if (!Array.isArray(breakdown)) return []
  return breakdown
    .filter((b) => Array.isArray(b?.pair) && b.pair.length === 2 && KIND_ORDER[b.kind] !== undefined)
    .map((b) => {
      const [a, c] = b.pair.map(typeName)
      const partial = !b.satisfied && b.kind !== 'avoid' && Number(b.fraction) > 0
      return {
        key: `${b.kind}:${b.pair.join('-')}`,
        kind: b.kind,
        ok: !!b.satisfied,
        partial,
        text: b.kind === 'avoid' ? `${a} kept away from ${c.toLowerCase()}` : `${a} next to ${c.toLowerCase()}`,
      }
    })
    .sort((x, y) => Number(x.ok) - Number(y.ok) || KIND_ORDER[x.kind] - KIND_ORDER[y.kind])
}
