import { describe, expect, it } from 'vitest'
import { bounds, centroid, clearSpan, closestOnSegment, pointInPolygon, polygonArea, roadEdgeIndices, segmentsIntersect, selfIntersections, signedArea, snap } from './geometry.js'

const square = [{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 10, y: 10 }, { x: 0, y: 10 }]
const L = [{ x: 0, y: 0 }, { x: 22, y: 0 }, { x: 22, y: 10 }, { x: 12, y: 10 }, { x: 12, y: 18 }, { x: 0, y: 18 }]

describe('geometry', () => {
  it('computes area for either winding', () => {
    expect(polygonArea(square)).toBe(100)
    expect(polygonArea([...square].reverse())).toBe(100)
    expect(signedArea(square)).toBeGreaterThan(0)
    expect(polygonArea(L)).toBe(316)
  })

  it('finds bounds and centroid', () => {
    expect(bounds(L)).toMatchObject({ minX: 0, maxX: 22, minY: 0, maxY: 18, width: 22, height: 18 })
    expect(centroid(square)).toEqual({ x: 5, y: 5 })
  })

  it('snaps to a grid and ignores a zero step', () => {
    expect(snap(1.26, 0.5)).toBe(1.5)
    expect(snap(1.26, 0)).toBe(1.26)
  })

  it('detects crossing and touching segments', () => {
    expect(segmentsIntersect({ x: 0, y: 0 }, { x: 4, y: 4 }, { x: 0, y: 4 }, { x: 4, y: 0 })).toBe(true)
    expect(segmentsIntersect({ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 0, y: 1 }, { x: 1, y: 1 })).toBe(false)
    expect(segmentsIntersect({ x: 0, y: 0 }, { x: 2, y: 0 }, { x: 2, y: 0 }, { x: 2, y: 2 })).toBe(true)
  })

  it('reports no self-intersections for simple polygons', () => {
    expect(selfIntersections(square)).toEqual([])
    expect(selfIntersections(L)).toEqual([])
  })

  it('reports self-intersections for a bow-tie', () => {
    const bow = [{ x: 0, y: 0 }, { x: 10, y: 10 }, { x: 10, y: 0 }, { x: 0, y: 10 }]
    expect(selfIntersections(bow).length).toBeGreaterThan(0)
  })

  it('tests point containment', () => {
    expect(pointInPolygon({ x: 5, y: 5 }, square)).toBe(true)
    expect(pointInPolygon({ x: 15, y: 5 }, square)).toBe(false)
    expect(pointInPolygon({ x: 15, y: 15 }, L)).toBe(false)
  })

  it('projects a point on a segment', () => {
    const r = closestOnSegment({ x: 5, y: 3 }, { x: 0, y: 0 }, { x: 10, y: 0 })
    expect(r.point).toEqual({ x: 5, y: 0 })
    expect(r.distance).toBe(3)
  })

  it('identifies the road-facing edges like the engine', () => {
    // south road on the L-shape → the 22 m bottom edge (index 0)
    expect(roadEdgeIndices(L, 'south')).toEqual([0])
    // north road → the 12 m top edge (4) and the stepped inner edge (2) both face north
    expect(roadEdgeIndices(L, 'north')).toEqual([2, 4])
    expect(roadEdgeIndices(L, 'west')).toEqual([5])
    // works for clockwise input too
    expect(roadEdgeIndices([...L].reverse(), 'south').length).toBe(1)
  })
})

describe('clearSpan', () => {
  const l = [[0, 0], [8, 0], [8, 2], [3, 2], [3, 6], [0, 6]].map(([x, y]) => ({ x, y }))

  it('is the full width of a rectangle', () => {
    const r = [[1, 0], [5, 0], [5, 3], [1, 3]].map(([x, y]) => ({ x, y }))
    expect(clearSpan(r, [1, 2])).toEqual({ min: 1, max: 5 })
  })

  it('stays clear of the corner that sticks into an L-shaped room', () => {
    expect(clearSpan(l, [1])).toEqual({ min: 0, max: 8 })
    expect(clearSpan(l, [1, 3])).toEqual({ min: 0, max: 3 })
  })

  it('has no answer outside the polygon', () => {
    expect(clearSpan(l, [9])).toBeNull()
    expect(clearSpan(l, [])).toBeNull()
  })
})
