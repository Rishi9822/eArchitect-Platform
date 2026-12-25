// Floor plan -> DXF, so that an architect can go on working in AutoCAD.
//
// Written in the R12 ASCII dialect (AC1009): the simplest one, and every CAD
// program reads it. One drawing unit is a millimetre. Layer names follow the
// AIA/NCS convention.
import { bounds, distance, midpoint, signedArea } from './geometry.js'
import { roomLabels } from './layoutDisplay.js'
import { doorShapes, furnitureShapes, windowShapes } from './planGeometry.js'
import { siteShapes } from './site.js'

const MM = 1000
const TEXT_MM = 180

const LAYERS = [
  // name, AutoCAD colour number (negative: the layer is there but switched off), line type
  ['A-WALL-EXTR', 7, 'CONTINUOUS'],
  ['A-WALL-INTR', 8, 'CONTINUOUS'],
  ['A-DOOR', 2, 'CONTINUOUS'],
  ['A-GLAZ', 4, 'CONTINUOUS'],
  ['A-FURN', 9, 'CONTINUOUS'],
  ['A-FLOR-STRS', 6, 'CONTINUOUS'],
  ['A-FLOR-TERR', 40, 'CONTINUOUS'], // open roof of the floor below
  ['A-AREA', -253, 'CONTINUOUS'], // room outlines on the wall axes, for area calculations
  ['A-AREA-IDEN', 3, 'CONTINUOUS'],
  ['A-ANNO-DIMS', 1, 'CONTINUOUS'],
  ['A-ANNO-TEXT', 7, 'CONTINUOUS'],
  ['C-PROP', 5, 'CONTINUOUS'],
  ['C-PROP-STBK', 30, 'DASHED'],
  ['L-SITE', 94, 'CONTINUOUS'], // driveway, path to the entrance, garden
]

/**
 * Text for a DXF string. Project names are free text, so line breaks (which would
 * start a new group code) and AutoCAD's %% and ^ control sequences are taken out,
 * and everything outside ASCII is written as \U+XXXX.
 */
export function dxfText(value, max = 200) {
  const clean = Array.from(String(value ?? ''), (ch) => (ch < ' ' || ch === '\u007f' ? ' ' : ch)).join('')
    .replace(/%{2,}/g, '%').replace(/\^/g, ' ').replace(/\\/g, '/').trim()
  return Array.from(clean).slice(0, max).join('')
    .replace(/[^ -~]/g, (ch) => `\\U+${ch.charCodeAt(0).toString(16).toUpperCase().padStart(4, '0')}`)
}

const number = (v) => {
  if (!Number.isFinite(v)) throw new Error('The plan contains an invalid number.')
  const text = v.toFixed(3).replace(/\.?0+$/, '')
  return text === '-0' || text === '' ? '0' : text
}

const FLOOR_TITLES = ['GROUND FLOOR PLAN', 'FIRST FLOOR PLAN']
const FLOOR_GAP_M = 4           // between the drawings of two floors

class Writer {
  constructor() {
    this.offset = 0             // metres to the east: the next floor is drawn beside the last
    this.lines = []
    this.min = { x: Infinity, y: Infinity }
    this.max = { x: -Infinity, y: -Infinity }
  }

  put(...pairs) {
    for (let i = 0; i < pairs.length; i += 2) this.lines.push(String(pairs[i]), String(pairs[i + 1]))
    return this
  }

  /** Group codes 10/20 (11/21 ...) of a point given in metres. */
  point(p, code = 10) {
    const x = (p.x + this.offset) * MM
    const y = p.y * MM
    this.min = { x: Math.min(this.min.x, x), y: Math.min(this.min.y, y) }
    this.max = { x: Math.max(this.max.x, x), y: Math.max(this.max.y, y) }
    return this.put(code, number(x), code + 10, number(y), code + 20, '0')
  }

  shape(layer, s) {
    if (s.center && s.from !== undefined) {
      this.put(0, 'ARC', 8, layer).point(s.center).put(40, number(s.radius * MM), 50, number(s.from), 51, number(s.to))
    } else if (s.center) {
      this.put(0, 'CIRCLE', 8, layer).point(s.center).put(40, number(s.radius * MM))
    } else if (s.points.length === 2) {
      this.put(0, 'LINE', 8, layer)
      if (s.dashed) this.put(6, 'DASHED')
      this.point(s.points[0]).point(s.points[1], 11)
    } else {
      this.put(0, 'POLYLINE', 8, layer, 66, 1, 10, 0, 20, 0, 30, 0, 70, s.closed ? 1 : 0)
      for (const p of s.points) this.put(0, 'VERTEX', 8, layer).point(p)
      this.put(0, 'SEQEND', 8, layer)
    }
  }

  ring(layer, points) {
    this.shape(layer, { points, closed: true })
  }

  /** Text centred on `p`. */
  text(layer, p, value, { height = TEXT_MM, angle = 0 } = {}) {
    const content = dxfText(value)
    if (!content) return
    this.put(0, 'TEXT', 8, layer).point(p).put(40, number(height), 1, content, 50, number(angle), 7, 'STANDARD', 72, 1)
    this.point(p, 11).put(73, 2)
  }
}

/** Length written along an edge, on its outer side, readable from below or from the right. */
function edgeLength(w, layer, points, i, gap) {
  const a = points[i]
  const b = points[(i + 1) % points.length]
  const length = distance(a, b)
  if (length < 0.5) return
  const turn = signedArea(points) >= 0 ? 1 : -1
  const out = { x: (turn * (b.y - a.y)) / length, y: (-turn * (b.x - a.x)) / length }
  const m = midpoint(a, b)
  let angle = (Math.atan2(b.y - a.y, b.x - a.x) * 180) / Math.PI
  if (angle > 90.01) angle -= 180
  if (angle <= -89.99) angle += 180
  w.text(layer, { x: m.x + out.x * gap, y: m.y + out.y * gap }, String(Math.round(length * MM)), { angle: (angle + 360) % 360 })
}

function drawPlan(w, result, candidate, name, level = 0) {
  const plot = result.plot.boundary
  w.ring('C-PROP', plot)
  plot.forEach((_, i) => edgeLength(w, 'A-ANNO-DIMS', plot, i, 0.45))
  if (result.buildable_area?.boundary?.length >= 3) w.ring('C-PROP-STBK', result.buildable_area.boundary)
  if (level === 0) {                                   // the ground is only there downstairs
    const site = siteShapes(plot, candidate)
    for (const way of [...site.driveways, ...site.paths]) w.ring('L-SITE', way)
    for (const g of site.gardens) w.text('L-SITE', g, 'GARDEN')
  }
  for (const t of candidate.terraces ?? []) {
    w.ring('A-FLOR-TERR', t.polygon)
    const b = bounds(t.polygon)
    if (Math.min(b.width, b.height) >= 1.4) w.text('A-FLOR-TERR', { x: (b.minX + b.maxX) / 2, y: (b.minY + b.maxY) / 2 }, 'TERRACE')
  }

  const labels = roomLabels(candidate.rooms)
  const rooms = Object.fromEntries(candidate.rooms.map((r) => [r.id, r]))
  const walls = Object.fromEntries(candidate.walls.map((x) => [x.id, x]))

  for (const r of candidate.rooms) {
    w.ring('A-AREA', r.polygon)
    if (!r.centroid) continue
    const size = r.min_length_m && r.min_width_m
      ? `${Math.round(r.min_length_m * MM)} x ${Math.round(r.min_width_m * MM)}  (${r.area_sqm.toFixed(1)} sq m)`
      : `${r.area_sqm.toFixed(1)} sq m`
    // Small enough to stay inside a narrow room (a letter is about 0.9 of its height wide).
    const room = Math.min(bounds(r.polygon).width, (r.min_width_m ?? Infinity) * 1.6) * MM * 0.9
    const name = labels[r.id].toUpperCase()
    const height = Math.max(60, Math.min(TEXT_MM, room / (0.9 * name.length)))
    const small = Math.max(50, Math.min(height * 0.7, room / (0.9 * size.length)))
    const line = (height * 1.5) / MM
    w.text('A-AREA-IDEN', { x: r.centroid.x, y: r.centroid.y + line / 2 }, name, { height })
    w.text('A-AREA-IDEN', { x: r.centroid.x, y: r.centroid.y - line / 2 }, size, { height: small })
  }

  if (candidate.wall_outlines.length) {
    for (const o of candidate.wall_outlines) {
      const layer = o.type === 'exterior' ? 'A-WALL-EXTR' : 'A-WALL-INTR'
      for (const ring of [o.boundary, ...o.holes]) w.ring(layer, ring)
    }
  } else {
    for (const x of candidate.walls) {
      w.shape(x.type === 'exterior' ? 'A-WALL-EXTR' : 'A-WALL-INTR', { points: [x.start, x.end], closed: false })
    }
  }
  for (const d of candidate.doors) for (const s of doorShapes(d, walls[d.wall_id], rooms)) w.shape('A-DOOR', s)
  for (const e of candidate.entrances) {
    const asDoor = { ...e, type: 'main', to_room: e.room_id }
    const shapes = doorShapes(asDoor, walls[e.wall_id], rooms)
    for (const s of shapes) w.shape('A-DOOR', s)
    // The name stands outside, on the side the leaf does not open to.
    const [hinge, tip] = shapes[0]?.points ?? [e.position, e.position]
    const width = distance(hinge, tip) || 1
    const outside = { x: e.position.x - ((tip.x - hinge.x) / width) * 0.5, y: e.position.y - ((tip.y - hinge.y) / width) * 0.5 }
    w.text('A-ANNO-TEXT', outside, 'ENTRANCE', { height: TEXT_MM * 0.8 })
  }
  for (const x of candidate.windows) for (const s of windowShapes(x, walls[x.wall_id])) w.shape('A-GLAZ', s)
  for (const f of candidate.furniture) {
    const layer = f.type === 'stairs' ? 'A-FLOR-STRS' : 'A-FURN'
    for (const s of furnitureShapes(f)) w.shape(layer, s)
  }

  // Title and north arrow below the plot (y is north in the plan).
  const xs = plot.map((p) => p.x)
  const left = Math.min(...xs)
  const bottom = Math.min(...plot.map((p) => p.y)) - 2
  const middle = (left + Math.max(...xs)) / 2
  w.text('A-ANNO-TEXT', { x: middle, y: bottom }, name || 'Floor plan', { height: TEXT_MM * 1.6 })
  w.text('A-ANNO-TEXT', { x: middle, y: bottom - 0.5 }, `${FLOOR_TITLES[level]} - ALL DIMENSIONS IN MILLIMETRES - CONCEPT DESIGN, VERIFY ON SITE`)
  const n = { x: left, y: bottom }
  w.shape('A-ANNO-TEXT', { points: [{ x: n.x, y: n.y - 0.8 }, { x: n.x, y: n.y + 0.6 }], closed: false })
  w.shape('A-ANNO-TEXT', { points: [{ x: n.x - 0.2, y: n.y + 0.2 }, { x: n.x, y: n.y + 0.6 }, { x: n.x + 0.2, y: n.y + 0.2 }], closed: true })
  w.text('A-ANNO-TEXT', { x: n.x, y: n.y + 0.85 }, 'N')
}

/** The complete DXF file as text. */
export function planToDxf(result, candidate, name = '') {
  const body = new Writer()
  drawPlan(body, result, candidate, name)
  const above = candidate.upper_floors?.[0]
  if (above) {
    const plot = bounds(result.plot.boundary)
    body.offset = plot.width + FLOOR_GAP_M
    drawPlan(body, result, above, name, 1)
  }
  const { min, max } = body
  const w = new Writer()

  w.put(0, 'SECTION', 2, 'HEADER', 9, '$ACADVER', 1, 'AC1009')
  w.put(9, '$EXTMIN', 10, number(min.x), 20, number(min.y), 30, 0)
  w.put(9, '$EXTMAX', 10, number(max.x), 20, number(max.y), 30, 0)
  w.put(9, '$LTSCALE', 40, 1, 9, '$LUNITS', 70, 2, 9, '$LUPREC', 70, 0, 0, 'ENDSEC')

  w.put(0, 'SECTION', 2, 'TABLES')
  // The view that opens: the whole drawing.
  const height = Math.max(max.y - min.y, (max.x - min.x) / 1.6) * 1.1
  w.put(0, 'TABLE', 2, 'VPORT', 70, 1, 0, 'VPORT', 2, '*ACTIVE', 70, 0, 10, 0, 20, 0, 11, 1, 21, 1)
  w.put(12, number((min.x + max.x) / 2), 22, number((min.y + max.y) / 2), 13, 0, 23, 0, 14, 100, 24, 100, 15, 1000, 25, 1000)
  w.put(16, 0, 26, 0, 36, 1, 17, 0, 27, 0, 37, 0, 40, number(height), 41, 1.6, 42, 50, 43, 0, 44, 0, 50, 0, 51, 0)
  w.put(71, 0, 72, 100, 73, 1, 74, 1, 75, 0, 76, 0, 77, 0, 78, 0, 0, 'ENDTAB')
  w.put(0, 'TABLE', 2, 'LTYPE', 70, 2)
  w.put(0, 'LTYPE', 2, 'CONTINUOUS', 70, 0, 3, 'Solid line', 72, 65, 73, 0, 40, 0)
  w.put(0, 'LTYPE', 2, 'DASHED', 70, 0, 3, '__ __ __', 72, 65, 73, 2, 40, 450, 49, 300, 49, -150, 0, 'ENDTAB')
  w.put(0, 'TABLE', 2, 'LAYER', 70, LAYERS.length + 1)
  w.put(0, 'LAYER', 2, '0', 70, 0, 62, 7, 6, 'CONTINUOUS')
  for (const [layer, colour, line] of LAYERS) w.put(0, 'LAYER', 2, layer, 70, 0, 62, colour, 6, line)
  w.put(0, 'ENDTAB', 0, 'TABLE', 2, 'STYLE', 70, 1)
  w.put(0, 'STYLE', 2, 'STANDARD', 70, 0, 40, 0, 41, 1, 50, 0, 71, 0, 42, TEXT_MM, 3, 'txt', 4, '')
  w.put(0, 'ENDTAB', 0, 'ENDSEC')

  w.put(0, 'SECTION', 2, 'BLOCKS', 0, 'ENDSEC', 0, 'SECTION', 2, 'ENTITIES')
  return `${[...w.lines, ...body.lines, '0', 'ENDSEC', '0', 'EOF'].join('\r\n')}\r\n`
}
