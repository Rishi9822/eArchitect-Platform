// When each piece of a plan sets off, from which side, and where it is at any
// moment. Pieces only travel along one axis (left and right on the screen) and
// end exactly where the plan has them.

export const EASE = Object.freeze([0.5, 0, 0.15, 1])
const GAP_M = 1.5
const CENTRE_M = 0.2

/** Seconds. `spread` is the time between the first and the last piece setting off. */
export const PHASES = Object.freeze([
  { key: 'plot', label: 'Setting out the plot', start: 0, spread: 0, duration: 0.9, lift: 0 },
  { key: 'floors', label: 'Laying the floors', start: 0.6, spread: 1.5, duration: 1.2, lift: 0.25 },
  { key: 'walls', label: 'Raising the walls', start: 2.3, spread: 1.3, duration: 1.1, lift: 0.3 },
  { key: 'fittings', label: 'Fitting doors and windows', start: 4, spread: 0.6, duration: 0.8, lift: 0.3 },
  { key: 'furniture', label: 'Furnishing', start: 4.6, spread: 0.6, duration: 0.8, lift: 0.3 },
])

/** Doors swing open this long, once they have arrived. */
export const SWING_S = 0.5

const phase = (key) => PHASES.find((p) => p.key === key)
export const phaseEnd = (key) => phase(key).start + phase(key).spread + phase(key).duration
export const TOTAL_S = Math.max(...PHASES.map((p) => phaseEnd(p.key)), phaseEnd('fittings') + SWING_S)

export const phaseAt = (t) => PHASES.reduce((found, p) => (t >= p.start ? p : found), PHASES[0])

/** The CSS `cubic-bezier` timing function, so that 2D and 3D move alike. */
export function bezier(x1, y1, x2, y2) {
  const curve = (a, b, t) => (((1 - 3 * b + 3 * a) * t + (3 * b - 6 * a)) * t + 3 * a) * t
  return (p) => {
    if (p <= 0) return 0
    if (p >= 1) return 1
    let lo = 0
    let hi = 1
    for (let i = 0; i < 30; i += 1) {
      const mid = (lo + hi) / 2
      if (curve(x1, x2, mid) < p) lo = mid
      else hi = mid
    }
    return curve(y1, y2, (lo + hi) / 2)
  }
}

export const ease = bezier(...EASE)

const smoothstep = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)))
  return t * t * (3 - 2 * t)
}

/** The screen's left-to-right direction, on the ground, for a camera at `azimuth`. */
export const assemblyAxis = (azimuth) => ({ x: Math.cos(azimuth), y: Math.sin(azimuth) })

/**
 * Plan the flight of every piece of one kind.
 *
 * Each side of the house is served from that side. The pieces that end nearest
 * the middle go first, so later ones never have to pass over them, and the two
 * sides take turns.
 *
 * @param pieces  [{ id, points }]
 * @param options { axis, centre, plot, reach } - `reach` is how far from the
 *                centre the screen shows; pieces start beyond it and beyond the plot.
 * @returns Map id -> { side: -1 | 1, shift, start, duration, lift }
 */
export function schedule(pieces, key, { axis, centre, plot, reach = 0 }) {
  const { start, spread, duration, lift } = phase(key)
  const along = (p) => (p.x - centre.x) * axis.x + (p.y - centre.y) * axis.y
  const plotAt = plot.map(along)
  const from = { [-1]: Math.min(...plotAt, -reach) - GAP_M, 1: Math.max(...plotAt, reach) + GAP_M }

  const sides = { [-1]: [], 1: [] }
  let undecided = -1
  for (const piece of pieces) {
    const at = piece.points.map(along)
    const min = Math.min(...at)
    const max = Math.max(...at)
    const middle = (min + max) / 2
    let side = middle < 0 ? -1 : 1
    if (Math.abs(middle) < CENTRE_M) {
      side = undecided
      undecided = -undecided
    }
    // Left pieces wait with their right end left of everything; right pieces the other way round.
    sides[side].push({ id: piece.id, side, distance: Math.abs(middle), shift: from[side] - (side < 0 ? max : min) })
  }

  const order = []
  const [left, right] = [sides[-1], sides[1]].map((list) => list.sort((a, b) => a.distance - b.distance || a.id.localeCompare(b.id)))
  for (let i = 0; i < Math.max(left.length, right.length); i += 1) {
    if (left[i]) order.push(left[i])
    if (right[i]) order.push(right[i])
  }

  return new Map(order.map((entry, i) => [entry.id, {
    side: entry.side,
    shift: entry.shift,
    start: start + (order.length > 1 ? (spread * i) / (order.length - 1) : 0),
    duration,
    lift,
  }]))
}

/** Where a piece is at `t`: `shift` along the axis and `lift` above its place. */
export function pose(entry, t) {
  if (t < entry.start) return { visible: false, shift: entry.shift, lift: entry.lift }
  const done = t >= entry.start + entry.duration
  if (done) return { visible: true, shift: 0, lift: 0 }
  const e = ease((t - entry.start) / entry.duration)
  return { visible: true, shift: entry.shift * (1 - e), lift: entry.lift * (1 - smoothstep(0.6, 1, e)) }
}
