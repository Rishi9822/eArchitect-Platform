// A piece of furniture as a few boxes. Plan coordinates in metres, heights upwards.
// As on the drawing, the first two corners of `item.polygon` are the back of the
// piece (or the foot of a stair), and the piece stays inside that rectangle;
// only the chairs of a dining table stand outside it.

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v))

/** Returns [{ x, y, length, width, angle, base, top, material }]. */
export function furnitureParts(item) {
  const [p0, p1, , p3] = item.polygon
  const W = item.width_m
  const D = item.depth_m
  const angle = Math.atan2(p1.y - p0.y, p1.x - p0.x)
  const at = (x, y) => ({
    x: p0.x + ((p1.x - p0.x) * x) / W + ((p3.x - p0.x) * y) / D,
    y: p0.y + ((p1.y - p0.y) * x) / W + ((p3.y - p0.y) * y) / D,
  })
  const box = (x0, y0, x1, y1, base, top, material) => (
    { ...at((x0 + x1) / 2, (y0 + y1) / 2), length: x1 - x0, width: y1 - y0, angle, base, top, material }
  )
  const all = (base, top, material) => box(0, 0, W, D, base, top, material)

  switch (item.type) {
    case 'bed': {
      const m = 0.08
      const pillows = W >= 1.3
        ? [box(m, 0.12, W / 2 - m / 2, 0.45, 0.5, 0.62, 'white'), box(W / 2 + m / 2, 0.12, W - m, 0.45, 0.5, 0.62, 'white')]
        : [box(m, 0.12, W - m, 0.45, 0.5, 0.62, 'white')]
      return [
        all(0.05, 0.3, 'timber'),
        box(0.04, 0.04, W - 0.04, D - 0.04, 0.3, 0.5, 'linen'),
        box(0.02, D * 0.42, W - 0.02, D - 0.02, 0.5, 0.54, 'fabric'),
        box(0, 0, W, 0.08, 0, 0.95, 'timber'),
        ...pillows,
      ]
    }
    case 'wardrobe':
      return [all(0, 2.1, 'timber'), box(W / 2 - 0.01, D - 0.01, W / 2 + 0.01, D, 0.1, 2, 'dark')]
    case 'storage_rack':
      return [all(0, 1.8, 'metal')]
    case 'bookshelf':
      return [all(0, 1.8, 'timber')]
    case 'sofa': {
      const arm = Math.min(0.16, W / 6)
      return [
        box(0, 0, W, D, 0.05, 0.42, 'fabric'),
        box(0, 0, W, 0.2, 0.42, 0.85, 'fabric'),
        box(0, 0.2, arm, D, 0.42, 0.62, 'fabric'),
        box(W - arm, 0.2, W, D, 0.42, 0.62, 'fabric'),
      ]
    }
    case 'tv_unit':
      return [all(0, 0.45, 'timber'), box(W * 0.15, D * 0.4, W * 0.85, D * 0.55, 0.55, 1.25, 'dark')]
    case 'desk':
      return [
        all(0.72, 0.76, 'timber'),
        box(0, 0, 0.05, D, 0, 0.72, 'timber'),
        box(W - 0.05, 0, W, D, 0, 0.72, 'timber'),
        box(W * 0.3, D * 0.55, W * 0.7, D * 0.95, 0.4, 0.46, 'fabric'),
      ]
    case 'kitchen_counter': {
      const sink = Math.min(0.5, W * 0.3)
      return [
        all(0, 0.84, 'linen'),
        all(0.84, 0.9, 'dark'),
        box(W * 0.22 - sink / 2, D * 0.22, W * 0.22 + sink / 2, D * 0.78, 0.9, 0.915, 'metal'),
        box(W * 0.62, D * 0.2, W * 0.88, D * 0.8, 0.9, 0.915, 'metal'),
      ]
    }
    case 'fridge':
      return [all(0, 1.7, 'metal'), box(W * 0.1, D - 0.02, W * 0.16, D, 0.5, 1.45, 'dark')]
    case 'wc':
      return [box(0, 0, W, 0.18, 0, 0.85, 'white'), box(W * 0.08, 0.18, W * 0.92, D, 0, 0.42, 'white')]
    case 'basin':
      return [box(W * 0.3, 0, W * 0.7, D * 0.5, 0, 0.75, 'white'), all(0.75, 0.86, 'white')]
    case 'washing_machine':
      return [all(0, 0.85, 'white'), box(W * 0.2, D - 0.02, W * 0.8, D, 0.2, 0.65, 'dark')]
    case 'shower':
      return [all(0, 0.05, 'white'), box(W * 0.45, 0, W * 0.55, 0.08, 0, 2, 'metal')]
    case 'altar':
      return [all(0, 0.8, 'timber'), box(W * 0.2, 0, W * 0.8, D * 0.5, 0.8, 1.3, 'timber')]
    case 'dining_table':
      return diningTable(item, { box, W, D })
    case 'car':
      return [
        box(0, 0, W, D, 0.28, 0.82, 'car'),
        box(W * 0.1, D * 0.28, W * 0.9, D * 0.72, 0.82, 1.3, 'windscreen'),
        box(W * 0.12, D * 0.34, W * 0.88, D * 0.66, 1.3, 1.36, 'car'),
        ...[[0, 0.1], [0.88, 0.1], [0, 0.72], [0.88, 0.72]].map(([x, y]) => box(W * x, D * y, W * (x + 0.12), D * (y + 0.18), 0, 0.55, 'dark')),
      ]
    case 'bike':
      return [
        box(W * 0.4, D * 0.03, W * 0.6, D * 0.28, 0, 0.55, 'dark'),
        box(W * 0.4, D * 0.72, W * 0.6, D * 0.97, 0, 0.55, 'dark'),
        box(W * 0.28, D * 0.28, W * 0.72, D * 0.72, 0.35, 0.75, 'car'),
        box(W * 0.08, D * 0.28, W * 0.92, D * 0.33, 0.95, 1, 'dark'),
      ]
    case 'stairs':
      return stairs(item, { box, W, D })
    default:
      return [all(0, 0.8, 'timber')]
  }
}

function diningTable(item, { box, W, D }) {
  const perSide = clamp(Math.round((item.details?.seats ?? 4) / 2), 1, 8)
  const chair = Math.min(0.42, (W / perSide) * 0.75)
  const parts = [
    box(0, 0, W, D, 0.72, 0.77, 'timber'),
    ...[[0.05, 0.05], [W - 0.11, 0.05], [0.05, D - 0.11], [W - 0.11, D - 0.11]].map(([x, y]) => box(x, y, x + 0.06, y + 0.06, 0, 0.72, 'timber')),
  ]
  for (let i = 0; i < perSide; i += 1) {
    const x = (W * (i + 0.5)) / perSide
    parts.push(
      box(x - chair / 2, -0.4, x + chair / 2, -0.05, 0.4, 0.47, 'fabric'),
      box(x - chair / 2, -0.4, x + chair / 2, -0.34, 0.47, 0.9, 'fabric'),
      box(x - chair / 2, D + 0.05, x + chair / 2, D + 0.4, 0.4, 0.47, 'fabric'),
      box(x - chair / 2, D + 0.34, x + chair / 2, D + 0.4, 0.47, 0.9, 'fabric'),
    )
  }
  return parts
}

/** A dog-legged stair: up the left half, a landing at the far end, back up the right half. */
function stairs(item, { box, W, D }) {
  const risers = clamp(Math.round(item.details?.risers ?? 18), 4, 40)
  const riser = item.details?.riser_m ?? 0.17
  const treads = Math.max(1, Math.floor(risers / 2) - 1)
  const run = Math.min(D, treads * (item.details?.tread_m ?? 0.25))
  const step = run / treads
  const half = (treads + 1) * riser
  const parts = []
  for (let i = 0; i < treads; i += 1) {
    parts.push(box(0, step * i, W / 2 - 0.02, step * (i + 1), 0, riser * (i + 1), 'stone'))
  }
  if (D - run > 0.05) parts.push(box(0, run, W, D, 0, half, 'stone'))
  for (let i = 0; i < treads; i += 1) {
    const top = half + riser * (i + 1)
    parts.push(box(W / 2 + 0.02, run - step * (i + 1), W, run - step * i, top - 1.5 * riser, top, 'stone'))
  }
  return parts
}
