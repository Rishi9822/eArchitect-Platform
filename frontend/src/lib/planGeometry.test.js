import { describe, expect, it } from 'vitest'
import { parseLayoutResponse } from '../api/engine.js'
import { layoutResponse } from '../test/helpers.jsx'
import { doorShapes, furnitureShapes, furnitureTitle, windowShapes } from './planGeometry.js'

const wall = { start: { x: 0, y: 0 }, end: { x: 4, y: 0 }, thickness: 0.2 }
const door = { type: 'internal', width: 1, position: { x: 2, y: 0 }, from_room: 'a', to_room: 'b' }
const rooms = { a: { centroid: { x: 2, y: -3 } }, b: { centroid: { x: 2, y: 3 } } }
const endpoint = (arc, angle) => ({
  x: arc.center.x + arc.radius * Math.cos((angle * Math.PI) / 180),
  y: arc.center.y + arc.radius * Math.sin((angle * Math.PI) / 180),
})

describe('doorShapes', () => {
  it.each([['b', 1], ['a', -1]])('swings a quarter circle into the room it leads to (%s)', (to, side) => {
    const [leaf, arc] = doorShapes({ ...door, to_room: to }, wall, rooms)
    expect(leaf.points[1].y).toBeCloseTo(side)
    expect((arc.to - arc.from + 360) % 360).toBeCloseTo(90)
    // The arc joins the tip of the open leaf and the far jamb.
    const ends = [endpoint(arc, arc.from), endpoint(arc, arc.to)]
    for (const p of [leaf.points[1], { x: 2.5, y: 0 }]) {
      expect(Math.min(...ends.map((e) => Math.hypot(e.x - p.x, e.y - p.y)))).toBeLessThan(1e-9)
    }
  })
  it('draws no leaf for an open way or a shutter, and nothing without a wall', () => {
    expect(doorShapes({ ...door, type: 'opening' }, wall, rooms)).toEqual([])
    expect(doorShapes({ ...door, type: 'shutter' }, wall, rooms)).toEqual([expect.objectContaining({ dashed: true })])
    expect(doorShapes(door, undefined, rooms)).toEqual([])
  })
})

it('a window fills the thickness of its wall', () => {
  const [frame] = windowShapes({ position: { x: 2, y: 0 }, width: 1.5 }, wall)
  expect(frame.points.map((p) => p.y)).toEqual([-0.1, -0.1, 0.1, 0.1])
  expect(windowShapes({ position: { x: 2, y: 0 } }, null)).toEqual([])
})

describe('furnitureShapes', () => {
  const items = parseLayoutResponse(layoutResponse()).candidates.flatMap((c) => c.furniture)

  it('covers what the engine places', () => {
    const types = new Set(items.map((f) => f.type))
    for (const t of ['bed', 'car', 'stairs', 'sofa', 'wc', 'kitchen_counter', 'dining_table']) expect(types).toContain(t)
  })

  it('keeps every line within the piece (chairs may stand 0.4 m around a table)', () => {
    for (const f of items) {
      const [p0, p1, , p3] = f.polygon
      const reach = f.type === 'dining_table' ? 0.401 : 0.01
      const along = (p, q, size) => ((p.x - p0.x) * (q.x - p0.x) + (p.y - p0.y) * (q.y - p0.y)) / size
      for (const s of furnitureShapes(f)) {
        for (const p of s.points ?? [s.center]) {
          expect(Number.isFinite(p.x) && Number.isFinite(p.y)).toBe(true)
          for (const [q, size] of [[p1, f.width_m], [p3, f.depth_m]]) {
            const at = along(p, q, size)
            expect(at, f.id).toBeGreaterThan(-reach)
            expect(at, f.id).toBeLessThan(size + reach)
          }
        }
      }
    }
  })

  it('draws one line per step and names the size', () => {
    const stairs = items.find((f) => f.type === 'stairs')
    expect(furnitureShapes(stairs).length).toBeGreaterThan(stairs.details.risers / 2)
    expect(furnitureTitle(stairs)).toMatch(/Stairs to the roof · \d+ steps of 1\d\d mm/)
    expect(furnitureTitle(items.find((f) => f.type === 'bed'))).toMatch(/^Bed · \d\.\d\d × \d\.\d\d m$/)
  })

  it('draws the outline of a piece it does not know', () => {
    const piano = { type: 'grand_piano', width_m: 1, depth_m: 1, polygon: [{ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 1, y: 1 }, { x: 0, y: 1 }] }
    expect(furnitureShapes(piano)).toHaveLength(1)
    expect(furnitureTitle({ ...piano, details: {} })).toMatch(/^grand piano/)
  })
})
