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
