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
  parking: 'parking', passage: 'circulation', corridor: 'circulation',
}

export const zoneOf = (room) => room.zone ?? TYPE_ZONE[room.type] ?? 'service'

export function roomLabels(rooms) {
  const counts = {}
  for (const r of rooms) counts[r.type] = (counts[r.type] ?? 0) + 1
  const seen = {}
  const out = {}
  for (const r of rooms) {
    seen[r.type] = (seen[r.type] ?? 0) + 1
    const base = ROOM_LABELS[r.type] ?? r.type.replace(/_/g, ' ')
    out[r.id] = counts[r.type] > 1 ? `${base} ${seen[r.type]}` : base
  }
  return out
}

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
