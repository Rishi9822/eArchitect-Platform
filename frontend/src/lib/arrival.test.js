// Arriving through the parking, motorcycle parking and the combined living room.
import { describe, expect, it } from 'vitest'
import { compactPlan } from '../api/engine.js'
import { defaultProject } from './presets.js'
import { sanitizeProject } from '../state/storage.js'
import { leftOutWarnings, roomLabels } from './layoutDisplay.js'
import { describeWarning } from './messages.js'
import { furnitureShapes, furnitureTitle } from './planGeometry.js'
import { siteShapes } from './site.js'
import { buildGenerateRequest } from './validation.js'

const rect = (x0, y0, x1, y1) => [{ x: x0, y: y0 }, { x: x1, y: y0 }, { x: x1, y: y1 }, { x: x0, y: y1 }]

describe('entering from the parking', () => {
  const plot = rect(0, 0, 20, 14)
  const candidate = {
    rooms: [
      { id: 'parking_0', type: 'parking', polygon: rect(2, 3, 5, 9) },
      { id: 'living_0', type: 'living', polygon: rect(5, 3, 11, 9) },
    ],
    walls: [
      { id: 'W1', start: { x: 2, y: 3 }, end: { x: 5, y: 3 } },
      { id: 'W2', start: { x: 5, y: 3 }, end: { x: 5, y: 9 } },
    ],
    doors: [{ id: 'D1', type: 'shutter', width: 2.4, position: { x: 3.5, y: 3 }, wall_id: 'W1', from_room: 'parking_0' }],
    entrances: [{ id: 'E1', width: 1.2, position: { x: 5, y: 4 }, wall_id: 'W2', room_id: 'living_0', from_room: 'parking_0' }],
  }

  it('draws the driveway as the only way in, not a second path across the parking', () => {
    const { driveways, paths } = siteShapes(plot, candidate)
    expect(driveways).toHaveLength(1)
    expect(paths).toEqual([])
  })
})

describe('variants of rooms', () => {
  const rooms = [
    { id: 'parking_0', type: 'parking', variant: 'two_wheeler', polygon: rect(0, 0, 2, 3) },
    { id: 'living_0', type: 'living', variant: 'living_dining', polygon: rect(2, 0, 8, 5) },
    { id: 'kitchen_0', type: 'kitchen', variant: null, polygon: rect(8, 0, 11, 3) },
  ]

  it('names them for what they are', () => {
    expect(roomLabels(rooms)).toEqual({ parking_0: 'Two-wheeler parking', living_0: 'Living + dining', kitchen_0: 'Kitchen' })
  })

  it('says why, for the option that has them', () => {
    const warnings = [{ code: 'TWO_WHEELER_PARKING' }, { code: 'LIVING_DINING_COMBINED' }]
    expect(leftOutWarnings({ validation: { warnings } })).toHaveLength(2)
    expect(describeWarning(warnings[0]).title).toBe('Parking for two-wheelers only')
    expect(describeWarning(warnings[1]).title).toBe('Living and dining are one room')
  })

  it('goes back to the engine with a plan, and survives saving it', () => {
    const sent = compactPlan({ rooms })
    expect(sent.rooms.map((r) => r.variant)).toEqual(['two_wheeler', 'living_dining', undefined])
    expect(sent.rooms[2]).not.toHaveProperty('variant')

    const { plot, rooms: asked, entrance, preferences, candidateCount } = defaultProject()
    const saved = (change) => sanitizeProject({
      ...defaultProject(),
      savedPlan: { ...sent, rooms: change(sent.rooms), inputs: { plot, rooms: asked, entrance, preferences, candidateCount } },
    }).savedPlan.rooms
    expect(saved((r) => r).map((x) => x.variant)).toEqual(['two_wheeler', 'living_dining', undefined])
    // a variant on the wrong kind of room, or an unknown one, is dropped
    const tampered = saved((r) => [{ ...r[0], variant: 'living_dining' }, { ...r[1], variant: '__proto__' }, r[2]])
    expect(tampered.map((x) => x.variant)).toEqual([undefined, undefined, undefined])
  })

  it('draws a motorcycle inside its outline', () => {
    const bike = { type: 'bike', polygon: rect(0, 0, 0.7, 1.9), width_m: 0.7, depth_m: 1.9 }
    const shapes = furnitureShapes(bike)
    expect(shapes.length).toBeGreaterThan(2)
    for (const p of shapes.flatMap((s) => s.points)) {
      expect(p.x).toBeGreaterThanOrEqual(0)
      expect(p.x).toBeLessThanOrEqual(0.7)
      expect(p.y).toBeGreaterThanOrEqual(0)
      expect(p.y).toBeLessThanOrEqual(1.9)
    }
    expect(furnitureTitle(bike)).toBe('Motorcycle · 0.70 × 1.90 m')
  })
})

describe('the living and dining choice', () => {
  it('is sent only when it was made, and kept only when it is one of the choices', () => {
    const project = defaultProject()
    expect(buildGenerateRequest(project).preferences).not.toHaveProperty('living_dining')
    project.preferences.living_dining = 'combined'
    expect(buildGenerateRequest(project).preferences.living_dining).toBe('combined')
    expect(sanitizeProject(project).preferences.living_dining).toBe('combined')
    project.preferences.living_dining = 'sideways'
    expect(sanitizeProject(project).preferences).not.toHaveProperty('living_dining')
  })
})
