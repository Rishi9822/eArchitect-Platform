// The land around the house, worked out from the finished plan: the driveway to the
// car bay, the path to the entrance, and where the name of the garden fits.
import { bounds, closestOnSegment, pointInPolygon } from './geometry.js'

const MIN_LENGTH_M = 0.15      // the house stands on the plot line: nothing to pave
const MAX_LENGTH_M = 25
const MIN_GARDEN_RADIUS_M = 1.3
const MAX_GARDENS = 3
const GRID = 28

/** Distance from `p` in direction `n` to the plot line. */
function toPlotLine(p, n, plot) {
  let best = Infinity
  plot.forEach((a, i) => {
    const b = plot[(i + 1) % plot.length]
    const ex = b.x - a.x
    const ey = b.y - a.y
    const cross = n.x * ey - n.y * ex
    if (Math.abs(cross) < 1e-9) return
    const t = ((a.x - p.x) * ey - (a.y - p.y) * ex) / cross
    const s = ((a.x - p.x) * n.y - (a.y - p.y) * n.x) / cross
    if (t > -0.05 && s >= -1e-6 && s <= 1 + 1e-6) best = Math.min(best, Math.max(0, t))
  })
  return best
}

/** The strip of land straight in front of an opening, up to the plot line. */
function wayTo(opening, wall, room, plot) {
  if (!opening?.position || !wall || !room) return null
  const length = Math.hypot(wall.end.x - wall.start.x, wall.end.y - wall.start.y)
  if (!(length > 0)) return null
  const u = { x: (wall.end.x - wall.start.x) / length, y: (wall.end.y - wall.start.y) / length }
  const c = opening.position
  const half = (opening.width ?? 1) / 2
  let n = { x: -u.y, y: u.x }
  if (pointInPolygon({ x: c.x + n.x * 0.3, y: c.y + n.y * 0.3 }, room.polygon)) n = { x: -n.x, y: -n.y }
  const a = { x: c.x - u.x * half, y: c.y - u.y * half }
  const b = { x: c.x + u.x * half, y: c.y + u.y * half }
  const da = toPlotLine(a, n, plot)
  const db = toPlotLine(b, n, plot)
  if (!(Math.max(da, db) <= MAX_LENGTH_M) || Math.max(da, db) < MIN_LENGTH_M) return null
  return [a, b, { x: b.x + n.x * db, y: b.y + n.y * db }, { x: a.x + n.x * da, y: a.y + n.y * da }]
}

/** The middle of the widest pieces of open land, widest first, as { x, y, radius }. */
function gardens(plot, obstacles) {
  const b = bounds(plot)
  const rings = [plot, ...obstacles]
  const spots = []
  for (let i = 1; i < GRID; i += 1) {
    for (let j = 1; j < GRID; j += 1) {
      const p = { x: b.minX + (b.width * i) / GRID, y: b.minY + (b.height * j) / GRID }
      if (!pointInPolygon(p, plot) || obstacles.some((o) => pointInPolygon(p, o))) continue
      let radius = Infinity
      for (const ring of rings) {
        ring.forEach((q, k) => { radius = Math.min(radius, closestOnSegment(p, q, ring[(k + 1) % ring.length]).distance) })
      }
      if (radius >= MIN_GARDEN_RADIUS_M) spots.push({ ...p, radius })
    }
  }
  spots.sort((p, q) => q.radius - p.radius)
  const out = []
  for (const s of spots) {
    if (out.length === MAX_GARDENS) break
    if (out.every((o) => Math.hypot(o.x - s.x, o.y - s.y) > 2 * (o.radius + s.radius))) out.push(s)
  }
  return out
}

/** { driveways, paths, gardens } of a plan. */
export function siteShapes(plot, candidate) {
  const rooms = Object.fromEntries(candidate.rooms.map((r) => [r.id, r]))
  const walls = Object.fromEntries(candidate.walls.map((w) => [w.id, w]))
  const driveways = candidate.doors
    .filter((d) => d.type === 'shutter')
    .map((d) => wayTo(d, walls[d.wall_id], rooms[d.from_room] ?? rooms[d.to_room], plot))
    .filter(Boolean)
  const paths = candidate.entrances
    .filter((e) => !e.from_room)       // entered from the parking: the driveway is the way in
    .map((e) => wayTo(e, walls[e.wall_id], rooms[e.room_id], plot))
    .filter(Boolean)
  return { driveways, paths, gardens: gardens(plot, [...candidate.rooms.map((r) => r.polygon), ...driveways, ...paths]) }
}
