// Pure 2-D geometry helpers (coordinates in metres, y pointing north).

export const EPS = 1e-9

/** Signed area (shoelace). Positive for counter-clockwise rings. */
export function signedArea(points) {
  let sum = 0
  for (let i = 0; i < points.length; i += 1) {
    const a = points[i]
    const b = points[(i + 1) % points.length]
    sum += a.x * b.y - b.x * a.y
  }
  return sum / 2
}

export const polygonArea = (points) => Math.abs(signedArea(points))

export function polygonPerimeter(points) {
  let total = 0
  for (let i = 0; i < points.length; i += 1) {
    total += distance(points[i], points[(i + 1) % points.length])
  }
  return total
}

export const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y)

export function bounds(points) {
  if (!points.length) return { minX: 0, minY: 0, maxX: 1, maxY: 1, width: 1, height: 1 }
  let minX = Infinity
  let minY = Infinity
  let maxX = -Infinity
  let maxY = -Infinity
  for (const p of points) {
    if (p.x < minX) minX = p.x
    if (p.y < minY) minY = p.y
    if (p.x > maxX) maxX = p.x
    if (p.y > maxY) maxY = p.y
  }
  return { minX, minY, maxX, maxY, width: maxX - minX, height: maxY - minY }
}

export function centroid(points) {
  const a = signedArea(points)
  if (Math.abs(a) < EPS) {
    const n = points.length || 1
    return {
      x: points.reduce((s, p) => s + p.x, 0) / n,
      y: points.reduce((s, p) => s + p.y, 0) / n,
    }
  }
  let cx = 0
  let cy = 0
  for (let i = 0; i < points.length; i += 1) {
    const p = points[i]
    const q = points[(i + 1) % points.length]
    const f = p.x * q.y - q.x * p.y
    cx += (p.x + q.x) * f
    cy += (p.y + q.y) * f
  }
  return { x: cx / (6 * a), y: cy / (6 * a) }
}

export function snap(value, step) {
  if (!step) return value
  return Math.round(value / step) * step
}

export const snapPoint = (p, step) => ({ x: snap(p.x, step), y: snap(p.y, step) })

function orient(a, b, c) {
  const v = (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x)
  if (Math.abs(v) < EPS) return 0
  return v > 0 ? 1 : -1
}

function onSegment(a, b, p) {
  return (
    Math.min(a.x, b.x) - EPS <= p.x &&
    p.x <= Math.max(a.x, b.x) + EPS &&
    Math.min(a.y, b.y) - EPS <= p.y &&
    p.y <= Math.max(a.y, b.y) + EPS
  )
}

/** True when closed segments ab and cd share at least one point. */
export function segmentsIntersect(a, b, c, d) {
  const o1 = orient(a, b, c)
  const o2 = orient(a, b, d)
  const o3 = orient(c, d, a)
  const o4 = orient(c, d, b)
  if (o1 !== o2 && o3 !== o4) return true
  if (o1 === 0 && onSegment(a, b, c)) return true
  if (o2 === 0 && onSegment(a, b, d)) return true
  if (o3 === 0 && onSegment(c, d, a)) return true
  if (o4 === 0 && onSegment(c, d, b)) return true
  return false
}

/**
 * Returns the index pairs of polygon edges that cross or touch although they
 * are not neighbours (a simple polygon has none).
 */
export function selfIntersections(points) {
  const n = points.length
  const found = []
  if (n < 4) return found
  for (let i = 0; i < n; i += 1) {
    for (let j = i + 1; j < n; j += 1) {
      const adjacent = j === i + 1 || (i === 0 && j === n - 1)
      if (adjacent) continue
      if (
        segmentsIntersect(points[i], points[(i + 1) % n], points[j], points[(j + 1) % n])
      ) {
        found.push([i, j])
      }
    }
  }
  return found
}

export function pointInPolygon(p, points) {
  let inside = false
  for (let i = 0, j = points.length - 1; i < points.length; j = i, i += 1) {
    const a = points[i]
    const b = points[j]
    if (a.y > p.y !== b.y > p.y && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x) {
      inside = !inside
    }
  }
  return inside
}

/** Distance from p to segment ab, plus the closest point and parameter t. */
export function closestOnSegment(p, a, b) {
  const dx = b.x - a.x
  const dy = b.y - a.y
  const len2 = dx * dx + dy * dy
  const t = len2 < EPS ? 0 : Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / len2))
  const q = { x: a.x + t * dx, y: a.y + t * dy }
  return { point: q, t, distance: distance(p, q) }
}

export const midpoint = (a, b) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 })

/** Outward normal angle (radians, y up) of edge i for a polygon of either winding. */
export function edgeOutwardNormal(points, i) {
  const a = points[i]
  const b = points[(i + 1) % points.length]
  const len = distance(a, b) || 1
  const tx = (b.x - a.x) / len
  const ty = (b.y - a.y) / len
  // For CCW polygons the outward normal is to the right of the edge direction.
  return signedArea(points) >= 0 ? { x: ty, y: -tx } : { x: -ty, y: tx }
}

const ROAD_BEARING = { north: 0, east: 90, south: 180, west: 270 }

/**
 * Indices of the plot edges that face the road. Mirrors the engine's rule: the
 * outward bearing (clockwise from north) must be within 60° of the road side.
 */
export function roadEdgeIndices(points, roadSide) {
  const target = ROAD_BEARING[roadSide] ?? 0
  const result = []
  for (let i = 0; i < points.length; i += 1) {
    const n = edgeOutwardNormal(points, i)
    const bearing = ((Math.atan2(n.x, n.y) * 180) / Math.PI + 360) % 360
    const diff = Math.abs(((bearing - target + 540) % 360) - 180)
    if (diff <= 60) result.push(i)
  }
  return result
}

/** Round to a fixed grid so floating-point noise never reaches the API. */
export const roundPoint = (p, digits = 3) => {
  const f = 10 ** digits
  return { x: Math.round(p.x * f) / f, y: Math.round(p.y * f) / f }
}

export function translate(points, dx, dy) {
  return points.map((p) => ({ x: p.x + dx, y: p.y + dy }))
}

/**
 * Widest stretch that stays inside the polygon at all the given heights, as { min, max }.
 * It tells where a label fits in a room that is not a rectangle; null if there is none.
 */
export function clearSpan(polygon, heights) {
  let spans = null
  for (const y of heights) {
    const xs = []
    polygon.forEach((a, i) => {
      const b = polygon[(i + 1) % polygon.length]
      if ((a.y > y) !== (b.y > y)) xs.push(a.x + ((y - a.y) / (b.y - a.y)) * (b.x - a.x))
    })
    xs.sort((m, n) => m - n)
    const here = []
    for (let i = 0; i + 1 < xs.length; i += 2) here.push({ min: xs[i], max: xs[i + 1] })
    spans = spans === null ? here : spans.flatMap((s) => here
      .map((h) => ({ min: Math.max(s.min, h.min), max: Math.min(s.max, h.max) }))
      .filter((c) => c.max > c.min))
  }
  return (spans ?? []).reduce((best, s) => (!best || s.max - s.min > best.max - best.min ? s : best), null)
}
