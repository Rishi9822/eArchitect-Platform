import { describe, expect, it } from 'vitest'
import { parseLayoutResponse } from '../api/engine.js'
import { layoutResponse } from '../test/helpers.jsx'
import { pointInPolygon } from './geometry.js'
import { siteShapes } from './site.js'

const rect = (x0, y0, x1, y1) => [{ x: x0, y: y0 }, { x: x1, y: y0 }, { x: x1, y: y1 }, { x: x0, y: y1 }]
const plot = [{ x: 0, y: 0 }, { x: 20, y: 0 }, { x: 20, y: 14 }, { x: 0, y: 18 }]
const candidate = () => ({
  rooms: [
    { id: 'parking_0', type: 'parking', polygon: rect(2, 3, 5, 9) },
    { id: 'living_0', type: 'living', polygon: rect(5, 3, 11, 9) },
  ],
  walls: [
    { id: 'W1', start: { x: 2, y: 3 }, end: { x: 5, y: 3 } },
    { id: 'W2', start: { x: 11, y: 3 }, end: { x: 5, y: 3 } },
  ],
  doors: [
    { id: 'D1', type: 'shutter', width: 2.4, position: { x: 3.5, y: 3 }, wall_id: 'W1', from_room: 'parking_0', to_room: null },
    { id: 'D2', type: 'service', width: 0.9, position: { x: 5, y: 6 }, wall_id: 'W9', from_room: 'parking_0', to_room: 'living_0' },
  ],
  entrances: [{ id: 'E1', width: 1.2, position: { x: 8, y: 3 }, wall_id: 'W2', room_id: 'living_0' }],
})

describe('siteShapes', () => {
  it('leads the driveway and the path straight to the plot line', () => {
    const { driveways, paths } = siteShapes(plot, candidate())
    expect(driveways).toHaveLength(1)
    expect(paths).toHaveLength(1)
    const ys = driveways[0].map((p) => p.y)
    expect([Math.min(...ys), Math.max(...ys)]).toEqual([0, 3])
    const xs = paths[0].map((p) => p.x)
    expect(Math.min(...xs)).toBeCloseTo(7.4)
    expect(Math.max(...xs)).toBeCloseTo(8.6)
  })

  it('names the garden where there is room, never inside a room', () => {
    const { gardens } = siteShapes(plot, candidate())
    expect(gardens.length).toBeGreaterThan(0)
    for (const g of gardens) {
      expect(pointInPolygon(g, plot)).toBe(true)
      expect(candidate().rooms.some((r) => pointInPolygon(g, r.polygon))).toBe(false)
    }
  })

  it('draws nothing for a house on the plot line or with incomplete data', () => {
    const c = candidate()
    c.rooms.forEach((r) => { r.polygon = r.polygon.map((p) => ({ x: p.x, y: p.y - 3 })) })
    c.walls.forEach((w) => { w.start.y -= 3; w.end.y -= 3 })
    c.doors.forEach((d) => { d.position.y -= 3 })
    c.entrances = [{ id: 'E1', width: 1.2, wall_id: 'missing', room_id: 'living_0' }]
    expect(siteShapes(plot, c)).toMatchObject({ driveways: [], paths: [] })
  })

  it('works on a real response', () => {
    const r = parseLayoutResponse(layoutResponse())
    expect(() => siteShapes(r.plot.boundary, r.candidates[0])).not.toThrow()
  })
})
