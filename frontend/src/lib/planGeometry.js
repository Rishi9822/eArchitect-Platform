// Doors, windows and furniture of a plan as plain shapes in world metres (y north).
// The screen drawing and the DXF export both draw these, so they always agree.
//
// A shape is one of
//   { points: [{x, y}, ...], closed: boolean, dashed?: boolean }
//   { center: {x, y}, radius: number }
//   { center, radius, from, to }     an arc, counter-clockwise, angles in degrees

const degrees = (dx, dy) => ((Math.atan2(dy, dx) * 180) / Math.PI + 360) % 360

function alongWall(wall) {
  const dx = wall.end.x - wall.start.x
  const dy = wall.end.y - wall.start.y
  const length = Math.hypot(dx, dy) || 1
  return { x: dx / length, y: dy / length }
}

/** Leaf and swing of a door. A shutter is a dashed line; an open way has neither. */
export function doorShapes(door, wall, roomById) {
  if (!wall || !door?.position || door.type === 'opening') return []
  const u = alongWall(wall)
  const width = door.width ?? 0.9
  const c = door.position
  const a = { x: c.x - (u.x * width) / 2, y: c.y - (u.y * width) / 2 }
  const b = { x: c.x + (u.x * width) / 2, y: c.y + (u.y * width) / 2 }
  if (door.type === 'shutter') return [{ points: [a, b], closed: false, dashed: true }]
  // The leaf swings towards the room the door leads into.
  const target = roomById[door.to_room] ?? roomById[door.from_room]
  let n = { x: -u.y, y: u.x }
  if (target?.centroid && (target.centroid.x - c.x) * n.x + (target.centroid.y - c.y) * n.y < 0) n = { x: -n.x, y: -n.y }
  const tip = { x: a.x + n.x * width, y: a.y + n.y * width }
  const closedAt = degrees(u.x, u.y)
  const openAt = degrees(n.x, n.y)
  const ccw = (openAt - closedAt + 360) % 360 < 180
  return [
    { points: [a, tip], closed: false },
    { center: a, radius: width, from: ccw ? closedAt : openAt, to: ccw ? openAt : closedAt },
  ]
}

/** Two panes and the jambs. */
export function windowShapes(win, wall) {
  if (!wall || !win?.position) return []
  const u = alongWall(wall)
  const half = (win.width ?? 1.2) / 2
  const t = (wall.thickness ?? 0.15) / 2
  const at = (along, across) => ({
    x: win.position.x + u.x * along - u.y * across,
    y: win.position.y + u.y * along + u.x * across,
  })
  return [
    { points: [at(-half, -t), at(half, -t), at(half, t), at(-half, t)], closed: true },
    { points: [at(-half, 0), at(half, 0)], closed: false },
  ]
}

const FURNITURE_NAMES = {
  bed: 'Bed', wardrobe: 'Wardrobe', desk: 'Desk', sofa: 'Sofa', tv_unit: 'TV unit', bookshelf: 'Bookshelf',
  kitchen_counter: 'Kitchen counter', fridge: 'Fridge', wc: 'WC', basin: 'Wash basin', shower: 'Shower',
  washing_machine: 'Washing machine', storage_rack: 'Storage rack', altar: 'Altar', dining_table: 'Dining table',
  car: 'Car', bike: 'Motorcycle', stairs: 'Stairs',
}

export const furnitureName = (type) => FURNITURE_NAMES[type] ?? String(type).replace(/_/g, ' ')

export function furnitureTitle(item) {
  const size = `${item.width_m.toFixed(2)} × ${item.depth_m.toFixed(2)} m`
  const { seats, risers, riser_m: riser } = item.details ?? {}
  if (seats) return `${furnitureName(item.type)} for ${seats} · ${size}`
  if (risers && riser) return `Stairs to the roof · ${risers} steps of ${Math.round(riser * 1000)} mm`
  return `${furnitureName(item.type)} · ${size}`
}

/**
 * Outline of a piece plus the few lines that make it recognisable. The first two
 * corners of `item.polygon` are its back (against the wall), or the foot of a stair.
 */
export function furnitureShapes(item) {
  const [p0, p1, , p3] = item.polygon
  const W = item.width_m
  const D = item.depth_m
  // (x, y) in metres from the back left corner -> world
  const at = (x, y) => ({
    x: p0.x + ((p1.x - p0.x) * x) / W + ((p3.x - p0.x) * y) / D,
    y: p0.y + ((p1.y - p0.y) * x) / W + ((p3.y - p0.y) * y) / D,
  })
  const rect = (x0, y0, x1, y1) => ({ points: [at(x0, y0), at(x1, y0), at(x1, y1), at(x0, y1)], closed: true })
  const line = (x0, y0, x1, y1) => ({ points: [at(x0, y0), at(x1, y1)], closed: false })
  const circle = (x, y, radius) => ({ center: at(x, y), radius })
  const outline = { points: item.polygon, closed: true }

  switch (item.type) {
    case 'bed': {
      const m = 0.08
      const pillows = W >= 1.3
        ? [rect(m, m, W / 2 - m / 2, 0.45), rect(W / 2 + m / 2, m, W - m, 0.45)]
        : [rect(m, m, W - m, 0.45)]
      return [outline, ...pillows, line(0, 0.6, W, 0.6)]
    }
    case 'wardrobe':
    case 'storage_rack':
      return [outline, line(0, 0, W, D), line(0, D, W, 0)]
    case 'bookshelf':
      return [outline, line(0, D / 2, W, D / 2)]
    case 'sofa': {
      const arm = Math.min(0.15, W / 6)
      return [outline, line(0, 0.2, W, 0.2), line(arm, 0.2, arm, D), line(W - arm, 0.2, W - arm, D)]
    }
    case 'tv_unit':
      return [outline, rect(W * 0.15, D * 0.4, W * 0.85, D * 0.6)]
    case 'desk':
      return [outline, circle(W / 2, D * 0.72, Math.min(W, D) * 0.18)]
    case 'kitchen_counter': {
      const sink = Math.min(0.5, W * 0.3)
      const hob = W * 0.75
      const r = Math.min(0.08, W * 0.06, D * 0.15)
      return [
        outline,
        rect(W * 0.22 - sink / 2, D * 0.22, W * 0.22 + sink / 2, D * 0.78),
        circle(hob - r * 1.6, D / 2, r), circle(hob + r * 1.6, D / 2, r),
      ]
    }
    case 'fridge':
      return [outline, line(0, D * 0.88, W, D * 0.88)]
    case 'wc': {
      const r = Math.min(W * 0.45, (D - 0.18) / 2)
      return [rect(0, 0, W, 0.18), circle(W / 2, 0.18 + r, r)]
    }
    case 'basin':
      return [outline, circle(W / 2, D / 2, Math.min(W, D) * 0.35)]
    case 'washing_machine':
      return [outline, circle(W / 2, D / 2, Math.min(W, D) * 0.36)]
    case 'shower':
      return [outline, line(0, 0, W, D), line(0, D, W, 0), circle(W / 2, D / 2, 0.05)]
    case 'dining_table':
      return diningTable(item, { rect, W, D })
    case 'car':
      return [
        outline,
        rect(W * 0.12, D * 0.3, W * 0.88, D * 0.72),
        line(W * 0.12, D * 0.3, W * 0.05, D * 0.22), line(W * 0.88, D * 0.3, W * 0.95, D * 0.22),
        line(W * 0.12, D * 0.72, W * 0.05, D * 0.8), line(W * 0.88, D * 0.72, W * 0.95, D * 0.8),
      ]
    case 'bike':
      return [
        rect(W * 0.4, D * 0.03, W * 0.6, D * 0.28),        // front and rear wheel
        rect(W * 0.4, D * 0.72, W * 0.6, D * 0.97),
        rect(W * 0.28, D * 0.28, W * 0.72, D * 0.72),      // body
        line(W * 0.08, D * 0.3, W * 0.92, D * 0.3),        // handlebar
      ]
    case 'stairs':
      return stairFlights(item, { line, at, W, D })
    default:
      return [outline]
  }
}

/** The polygon is the table; the chairs stand outside it along its two long sides. */
function diningTable(item, { rect, W, D }) {
  const perSide = Math.max(1, Math.min(8, Math.round((item.details?.seats ?? 4) / 2)))
  const chair = Math.min(0.42, (W / perSide) * 0.75)
  const shapes = [{ points: item.polygon, closed: true }]
  for (let i = 0; i < perSide; i += 1) {
    const x = (W * (i + 0.5)) / perSide
    shapes.push(rect(x - chair / 2, -0.4, x + chair / 2, -0.05), rect(x - chair / 2, D + 0.05, x + chair / 2, D + 0.4))
  }
  return shapes
}

/** Two flights side by side with a landing at the far end; the arrow points up. */
function stairFlights(item, { line, at, W, D }) {
  const risers = Math.max(4, Math.min(40, Math.round(item.details?.risers ?? 18)))
  const tread = item.details?.tread_m ?? 0.25
  const treads = risers / 2 - 1
  const run = Math.min(D, treads * tread)
  const shapes = [{ points: item.polygon, closed: true }, line(W / 2, 0, W / 2, run), line(0, run, W, run)]
  for (let i = 1; i < treads; i += 1) shapes.push(line(0, (run * i) / treads, W, (run * i) / treads))
  const turn = Math.min(D - 0.1, run + (D - run) / 2)
  shapes.push({ points: [at(W / 4, 0.1), at(W / 4, turn), at(W * 0.75, turn), at(W * 0.75, 0.15)], closed: false })
  shapes.push({ points: [at(W * 0.75 - 0.1, 0.35), at(W * 0.75, 0.15), at(W * 0.75 + 0.1, 0.35)], closed: false })
  return shapes
}
