// What the 3D model and the assembly animation are made of, worked out from a
// finished plan. Plain data in plan metres (x east, y north; heights upwards):
// nothing here draws or animates, and nothing is invented that the engine did
// not send, apart from heights, which a floor plan does not have.

import { bounds, centroid, clearSpan, edgeOutwardNormal, roadEdgeIndices } from '../geometry.js'
import { roomLabels, zoneOf } from '../layoutDisplay.js'
import { doorShapes } from '../planGeometry.js'
import { siteShapes } from '../site.js'
import { furnitureParts } from './furniture.js'

export const HEIGHTS = Object.freeze({ floor: 0.06, cut: 1.4, full: 3, door: 2.1 })
export const SLAB_M = 0.15
/** How high a first floor stands. */
export const STOREY_M = HEIGHTS.full + SLAB_M

const DEFAULT_THICKNESS = 0.15
const LEAF_M = 0.05

// Where the camera stands to look at the house from the road: an angle measured
// from the south, turning towards the east.
const ROAD_AZIMUTH = { south: 0, east: Math.PI / 2, north: Math.PI, west: -Math.PI / 2 }
export const roadAzimuth = (facing) => ROAD_AZIMUTH[facing] ?? 0

const FINISH = {
  living: 'wood', dining: 'wood', bedroom: 'wood', master_bedroom: 'wood', study: 'wood',
  kitchen: 'tile', toilet: 'tile', bathroom: 'tile', utility: 'tile',
  foyer: 'stone', verandah: 'stone', pooja: 'stone',
  parking: 'paver',
}

/** The four corners of a box lying at `angle` (radians, counter-clockwise from east). */
export function boxCorners({ x, y, length, width, angle }) {
  const c = Math.cos(angle)
  const s = Math.sin(angle)
  return [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([i, j]) => ({
    x: x + (c * i * length) / 2 - (s * j * width) / 2,
    y: y + (s * i * length) / 2 + (c * j * width) / 2,
  }))
}

function direction(wall) {
  const dx = wall.end.x - wall.start.x
  const dy = wall.end.y - wall.start.y
  const length = Math.hypot(dx, dy)
  return length > 0.01 ? { x: dx / length, y: dy / length, length, angle: Math.atan2(dy, dx) } : null
}

/** Doors, windows and the front door: everything that leaves a gap in a wall. */
const openingsOf = (candidate) => [...candidate.doors, ...candidate.windows, ...candidate.entrances]

/**
 * The walls as straight pieces that can be moved one by one, with the doors and
 * windows left out. The finished model draws the engine's mitred outlines instead.
 */
export function wallPanels(walls, openings) {
  return walls.flatMap((wall) => {
    const u = direction(wall)
    if (!u) return []
    const thickness = wall.thickness ?? DEFAULT_THICKNESS
    // Half a thickness past both ends, so that pieces meeting at a corner close it.
    let solid = [[-thickness / 2, u.length + thickness / 2]]
    for (const o of openings) {
      if (o.wall_id !== wall.id || !o.position) continue
      const at = (o.position.x - wall.start.x) * u.x + (o.position.y - wall.start.y) * u.y
      const half = (o.width ?? 0.9) / 2
      solid = solid.flatMap(([a, b]) => [[a, Math.min(b, at - half)], [Math.max(a, at + half), b]]).filter(([a, b]) => b - a > 1e-3)
    }
    return solid
      .filter(([a, b]) => b - a > thickness / 2 + 0.02) // not the stub left behind an opening at a corner
      .map(([a, b], i) => ({
        id: `${wall.id}:${i}`,
        x: wall.start.x + u.x * ((a + b) / 2),
        y: wall.start.y + u.y * ((a + b) / 2),
        length: b - a,
        width: thickness,
        angle: u.angle,
        base: 0,
        top: HEIGHTS.full,
      }))
  })
}

/** A door or window: what fills its gap above, below and in it. */
function fitting(item, kind, wall, roomById) {
  const u = wall && direction(wall)
  if (!u || !item.position) return null
  const width = item.width ?? 0.9
  const thickness = wall.thickness ?? DEFAULT_THICKNESS
  const gap = (base, top, material, across = thickness, along = width) => (
    { x: item.position.x, y: item.position.y, length: along, width: across, angle: u.angle, base, top, material }
  )
  const parts = []
  let leaf = null
  if (kind === 'window') {
    const sill = item.sill_height_m ?? 0.9
    const head = Math.min(HEIGHTS.full - 0.1, sill + (item.height_m ?? 1.2))
    parts.push(
      gap(0, sill, 'wall'),
      gap(sill, sill + 0.04, 'frame', thickness + 0.06),
      gap(sill + 0.04, head, 'glass', thickness * 0.25),
      gap(sill + 0.04, head, 'frame', thickness * 0.4, 0.05),
      gap(head, HEIGHTS.full, 'wall'),
    )
  } else {
    parts.push(gap(HEIGHTS.door, HEIGHTS.full, 'wall'))
    if (item.type === 'shutter') parts.push(gap(HEIGHTS.door, HEIGHTS.door + 0.25, 'metal', thickness + 0.08))
    if (item.type !== 'shutter' && item.type !== 'opening') {
      // Hung and swung exactly as on the drawing.
      const shapes = doorShapes(kind === 'entrance' ? { ...item, type: 'internal', to_room: item.room_id } : item, wall, roomById)
      const [hinge, tip] = shapes[0]?.points ?? []
      if (hinge && tip) {
        leaf = {
          hinge,
          length: width,
          width: LEAF_M,
          closed: Math.atan2(item.position.y - hinge.y, item.position.x - hinge.x),
          open: Math.atan2(tip.y - hinge.y, tip.x - hinge.x),
          base: 0,
          top: HEIGHTS.door,
          material: kind === 'entrance' ? 'frontDoor' : 'door',
        }
      }
    }
  }
  return { id: `${kind}:${item.id}`, kind, parts, leaf, points: boxCorners(gap(0, 1, 'wall')) }
}

const centreOfRoom = (room) => room.centroid ?? centroid(room.polygon)

/** Where the name of a room goes: its middle, moved inside if the room bends round it. */
function labelAt(room) {
  const c = centreOfRoom(room)
  const span = clearSpan(room.polygon, [c.y])
  return { x: span ? (span.min + span.max) / 2 : c.x, y: c.y }
}

/**
 * The model of the floor on the screen. A first floor (`candidate.below` is the
 * floor under it) stands on the ground floor, which is shown complete and still.
 */
export function buildSceneModel(result, candidate) {
  const model = floorModel(result, candidate)
  if (!candidate.below) return { ...model, lift: 0, below: null }
  const ground = floorModel(result, candidate.below)
  return {
    ...model,
    lift: STOREY_M,
    centre: ground.centre,
    driveways: ground.driveways,               // the land belongs to the floor on it
    paths: ground.paths,
    below: {
      walls: ground.walls,
      panels: ground.panels,
      fittings: ground.fittings,
      roof: candidate.below.footprint?.boundary ?? null,
    },
  }
}

function floorModel(result, candidate) {
  const plot = result.plot.boundary
  const rooms = candidate.rooms
  const walls = candidate.walls
  const wallById = Object.fromEntries(walls.map((w) => [w.id, w]))
  const roomById = Object.fromEntries(rooms.map((r) => [r.id, { ...r, centroid: centreOfRoom(r) }]))
  const names = roomLabels(rooms)
  const house = bounds(candidate.footprint?.boundary ?? rooms.flatMap((r) => r.polygon))
  const site = candidate.level === 1 ? { driveways: [], paths: [] } : siteShapes(plot, candidate)

  const fittings = [
    ...candidate.windows.map((w) => fitting(w, 'window', wallById[w.wall_id], roomById)),
    ...candidate.doors.map((d) => fitting(d, 'door', wallById[d.wall_id], roomById)),
    ...candidate.entrances.map((e) => fitting(e, 'entrance', wallById[e.wall_id], roomById)),
  ].filter(Boolean)

  return {
    plot,
    buildable: result.buildable_area?.boundary ?? null,
    centre: { x: (house.minX + house.maxX) / 2, y: (house.minY + house.maxY) / 2 },
    azimuth: roadAzimuth(result.plot.facing),
    road: roadEdgeIndices(plot, result.plot.facing ?? 'south').map((i) => ({
      a: plot[i], b: plot[(i + 1) % plot.length], normal: edgeOutwardNormal(plot, i),
    })),
    driveways: site.driveways,
    paths: site.paths,
    floors: rooms.map((r) => ({
      id: `floor:${r.id}`, roomId: r.id, ring: r.polygon, zone: zoneOf(r), finish: FINISH[r.type] ?? 'plain', points: r.polygon,
    })),
    panels: wallPanels(walls, openingsOf(candidate)).map((p) => ({ ...p, points: boxCorners(p) })),
    walls: candidate.wall_outlines ?? [],
    fittings,
    furniture: (candidate.furniture ?? []).map((f) => ({ id: `furniture:${f.id}`, type: f.type, parts: furnitureParts(f), points: f.polygon })),
    labels: rooms.map((r) => ({
      roomId: r.id, name: names[r.id], areaSqm: r.area_sqm, at: labelAt(r),
      width: r.min_width_m, length: r.min_length_m, points: r.polygon,
    })),
  }
}
