import { describe, expect, it } from 'vitest'
import { parseLayoutResponse } from '../../api/engine.js'
import { layoutResponse } from '../../test/helpers.jsx'
import { bounds, pointInPolygon } from '../geometry.js'
import { doorShapes, furnitureName } from '../planGeometry.js'
import { furnitureParts } from './furniture.js'
import { boxCorners, buildSceneModel, HEIGHTS, roadAzimuth, wallPanels } from './model.js'
import { detectQuality, prefersReducedMotion } from './quality.js'
import { assemblyAxis, ease, phaseEnd, PHASES, pose, schedule, TOTAL_S } from './timeline.js'

const result = parseLayoutResponse(layoutResponse())
const model = (i = 0) => buildSceneModel(result, result.candidates[i])
const KINDS = { floors: 'floors', walls: 'panels', fittings: 'fittings', furniture: 'furniture' }

/** Position of a point along the wall it is measured on. */
const along = (p, wall) => {
  const length = Math.hypot(wall.end.x - wall.start.x, wall.end.y - wall.start.y)
  return ((p.x - wall.start.x) * (wall.end.x - wall.start.x) + (p.y - wall.start.y) * (wall.end.y - wall.start.y)) / length
}

describe('scene model', () => {
  it('takes rooms, walls and outlines from the plan unchanged', () => {
    result.candidates.forEach((c, i) => {
      const m = model(i)
      expect(m.plot).toBe(result.plot.boundary)
      expect(m.floors.map((f) => f.roomId)).toEqual(c.rooms.map((r) => r.id))
      m.floors.forEach((f, k) => expect(f.ring).toBe(c.rooms[k].polygon))
      expect(m.walls).toBe(c.wall_outlines)
      expect(m.labels).toHaveLength(c.rooms.length)
      expect(m.furniture).toHaveLength(c.furniture.length)
      expect(m.fittings).toHaveLength(c.windows.length + c.doors.length + c.entrances.length)
    })
  })

  it('leaves a gap in the moving walls wherever there is a door, a window or the front door', () => {
    const c = result.candidates[0]
    const openings = [...c.doors, ...c.windows, ...c.entrances]
    const panels = wallPanels(c.walls, openings)
    for (const o of openings) {
      const wall = c.walls.find((w) => w.id === o.wall_id)
      const at = along(o.position, wall)
      for (const p of panels.filter((x) => x.id.startsWith(`${wall.id}:`))) {
        const middle = along(p, wall)
        const overlap = Math.min(middle + p.length / 2, at + o.width / 2) - Math.max(middle - p.length / 2, at - o.width / 2)
        expect(overlap).toBeLessThan(1e-6)
      }
    }
  })

  it('covers a wall without openings from end to end', () => {
    const wall = { id: 'W', start: { x: 1, y: 1 }, end: { x: 5, y: 1 }, thickness: 0.2 }
    const [panel, ...rest] = wallPanels([wall], [])
    expect(rest).toEqual([])
    expect(panel).toMatchObject({ x: 3, y: 1, angle: 0, width: 0.2 })
    expect(panel.length).toBeCloseTo(4.2)
    expect(wallPanels([{ ...wall, end: { x: 1, y: 1 } }], [])).toEqual([])
  })

  it('hangs door leaves exactly as the drawing does', () => {
    const c = result.candidates[0]
    const door = c.doors.find((d) => d.type === 'internal')
    const rooms = Object.fromEntries(c.rooms.map((r) => [r.id, r]))
    const [hinge, tip] = doorShapes(door, c.walls.find((w) => w.id === door.wall_id), rooms)[0].points
    const { leaf } = model().fittings.find((f) => f.id === `door:${door.id}`)
    expect(leaf.hinge).toEqual(hinge)
    expect(hinge.x + Math.cos(leaf.open) * leaf.length).toBeCloseTo(tip.x)
    expect(hinge.y + Math.sin(leaf.open) * leaf.length).toBeCloseTo(tip.y)
    expect(model().fittings.find((f) => f.kind === 'entrance').leaf.material).toBe('frontDoor')
  })

  it('knows the road side', () => {
    const m = model()
    expect(m.azimuth).toBe(0)
    expect(m.road.length).toBeGreaterThan(0)
    m.road.forEach(({ normal }) => expect(normal.y).toBeLessThan(0))
    expect(roadAzimuth('north')).toBeCloseTo(Math.PI)
    expect(roadAzimuth(undefined)).toBe(0)
  })

  it('keeps every piece of furniture inside its footprint', () => {
    const polygon = [{ x: 1, y: 1 }, { x: 1, y: 3 }, { x: -1, y: 3 }, { x: -1, y: 1 }] // turned a quarter
    const types = ['bed', 'wardrobe', 'storage_rack', 'bookshelf', 'sofa', 'tv_unit', 'desk', 'kitchen_counter', 'fridge', 'wc', 'basin', 'washing_machine', 'shower', 'altar', 'car', 'bike', 'stairs', 'unknown_thing']
    for (const type of types) {
      expect(furnitureName(type)).toBeTruthy()
      const parts = furnitureParts({ type, polygon, width_m: 2, depth_m: 2, details: { risers: 18, riser_m: 0.17, tread_m: 0.25 } })
      expect(parts.length).toBeGreaterThan(0)
      for (const part of parts) {
        expect(part.top).toBeGreaterThan(part.base)
        expect(part.length).toBeGreaterThan(0)
        const b = bounds(boxCorners(part))
        expect(b.minX).toBeGreaterThanOrEqual(-1 - 1e-6)
        expect(b.maxX).toBeLessThanOrEqual(1 + 1e-6)
        expect(b.minY).toBeGreaterThanOrEqual(1 - 1e-6)
        expect(b.maxY).toBeLessThanOrEqual(3 + 1e-6)
      }
    }
    const stairTop = Math.max(...furnitureParts({ type: 'stairs', polygon, width_m: 2, depth_m: 2, details: { risers: 18, riser_m: 0.17 } }).map((p) => p.top))
    expect(stairTop).toBeCloseTo(17 * 0.17) // the last of the 18 risers lands on the roof itself
    expect(HEIGHTS.cut).toBeLessThan(HEIGHTS.full)
  })
})

describe('assembly timeline', () => {
  it('eases from 0 to 1 without going back', () => {
    const values = Array.from({ length: 101 }, (_, i) => ease(i / 100))
    expect(values[0]).toBe(0)
    expect(values[100]).toBe(1)
    values.slice(1).forEach((v, i) => expect(v).toBeGreaterThanOrEqual(values[i]))
  })

  const flights = (m, azimuth, reach = 20) => {
    const options = { axis: assemblyAxis(azimuth), centre: m.centre, plot: m.plot, reach }
    return Object.entries(KINDS).map(([kind, key]) => ({ kind, pieces: m[key], map: schedule(m[key], kind, options), ...options }))
  }

  it.each([0, Math.PI / 2, Math.PI, -Math.PI / 2])('brings every piece in from its own side, outside the plot (azimuth %f)', (azimuth) => {
    result.candidates.forEach((_, i) => {
      for (const { pieces, map, axis, centre, plot } of flights(model(i), azimuth)) {
        expect(map.size).toBe(pieces.length)
        const at = (p) => (p.x - centre.x) * axis.x + (p.y - centre.y) * axis.y
        const plotAt = plot.map(at)
        for (const piece of pieces) {
          const flight = map.get(piece.id)
          const points = piece.points.map(at)
          const middle = (Math.min(...points) + Math.max(...points)) / 2
          if (Math.abs(middle) >= 0.2) expect(flight.side).toBe(Math.sign(middle))
          if (flight.side < 0) expect(Math.max(...points) + flight.shift).toBeLessThan(Math.min(...plotAt, -20))
          else expect(Math.min(...points) + flight.shift).toBeGreaterThan(Math.max(...plotAt, 20))
        }
      }
    })
  })

  it('takes turns between the sides and lets the pieces nearest the middle go first', () => {
    const piece = (id, x) => ({ id, points: [{ x: x - 0.5, y: 0 }, { x: x + 0.5, y: 1 }] })
    const map = schedule([piece('far-left', -6), piece('near-left', -1), piece('near-right', 2), piece('far-right', 7)], 'floors', {
      axis: { x: 1, y: 0 }, centre: { x: 0, y: 0 }, plot: [{ x: -8, y: 0 }, { x: 8, y: 0 }, { x: 8, y: 5 }],
    })
    const order = [...map].sort((a, b) => a[1].start - b[1].start).map(([id]) => id)
    expect(order).toEqual(['near-left', 'near-right', 'far-left', 'far-right'])
    expect(new Set([...map.values()].map((f) => f.start)).size).toBe(4)
  })

  it('leaves every piece exactly where the plan has it, and only moves it sideways', () => {
    for (const { map } of flights(model(), 0)) {
      for (const flight of map.values()) {
        expect(flight.start + flight.duration).toBeLessThanOrEqual(TOTAL_S + 1e-9)
        expect(pose(flight, TOTAL_S)).toEqual({ visible: true, shift: 0, lift: 0 })
        expect(pose(flight, flight.start - 0.01).visible).toBe(false)
        let previous = Math.abs(flight.shift)
        for (let t = flight.start; t <= flight.start + flight.duration; t += flight.duration / 20) {
          const now = pose(flight, t)
          expect(Math.abs(now.shift)).toBeLessThanOrEqual(previous + 1e-9)
          expect(now.lift).toBeLessThanOrEqual(0.3)
          previous = Math.abs(now.shift)
        }
      }
    }
    expect(PHASES.map((p) => p.key)).toEqual(['plot', 'floors', 'walls', 'fittings', 'furniture'])
    expect(phaseEnd('floors')).toBeLessThan(phaseEnd('walls'))
    expect(TOTAL_S).toBeLessThan(7.5)
  })
})

describe('device quality', () => {
  const device = ({ gpu = 'Some GPU', coarse = false, memory = 8, cores = 8, context = true } = {}) => ({
    WebGL2RenderingContext: function WebGL2() {},
    navigator: { deviceMemory: memory, hardwareConcurrency: cores },
    matchMedia: (query) => ({ matches: coarse && query.includes('coarse') }),
    document: {
      createElement: () => ({
        getContext: () => (context
          ? { getExtension: (name) => (name === 'WEBGL_debug_renderer_info' ? { UNMASKED_RENDERER_WEBGL: 1 } : null), getParameter: () => gpu }
          : null),
      }),
    },
  })

  it('matches the picture to the device', () => {
    expect(detectQuality(device()).tier).toBe('high')
    expect(detectQuality(device({ coarse: true })).tier).toBe('medium')
    expect(detectQuality(device({ memory: 4 })).tier).toBe('medium')
    expect(detectQuality(device({ memory: 2 }))).toMatchObject({ tier: 'low', shadows: false, pixelRatio: 1 })
    expect(detectQuality(device({ gpu: 'Google SwiftShader' })).tier).toBe('low')
  })

  it('falls back to the drawing without WebGL 2', () => {
    expect(detectQuality({}).tier).toBe('none')
    expect(detectQuality(device({ context: false })).tier).toBe('none')
  })

  it('keeps still when asked to, or when it cannot ask', () => {
    expect(prefersReducedMotion({})).toBe(true)
    expect(prefersReducedMotion({ matchMedia: () => ({ matches: false }) })).toBe(false)
    expect(prefersReducedMotion({ matchMedia: () => ({ matches: true }) })).toBe(true)
  })

  it('keeps the label of a bent room inside it', () => {
    for (const label of model().labels) expect(pointInPolygon(label.at, label.points)).toBe(true)
  })
})
