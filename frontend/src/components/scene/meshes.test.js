import { Box3, Matrix4 } from 'three'
import { describe, expect, it } from 'vitest'
import { parseLayoutResponse } from '../../api/engine.js'
import { floorView } from '../../lib/floors.js'
import { bounds } from '../../lib/geometry.js'
import { buildSceneModel, HEIGHTS, STOREY_M } from '../../lib/scene/model.js'
import twoFloorResponse from '../../test/fixtures/two_floor_response.json'
import { layoutResponse } from '../../test/helpers.jsx'
import { buildPlan, createMaterials } from './meshes.js'

const result = parseLayoutResponse(layoutResponse())

function build(i = 0) {
  const model = buildSceneModel(result, result.candidates[i])
  const materials = createMaterials()
  const plan = buildPlan(model, materials)
  plan.root.updateMatrixWorld(true)
  return { model, materials, plan }
}

/** The footprint of an object in plan coordinates. */
function onPlan(object) {
  const box = new Box3().setFromObject(object)
  return { minX: box.min.x, maxX: box.max.x, minY: -box.max.z, maxY: -box.min.z, top: box.max.y }
}

function sameFootprint(found, ring, digits = 4) {
  const want = bounds(ring)
  for (const side of ['minX', 'maxX', 'minY', 'maxY']) expect(found[side]).toBeCloseTo(want[side], digits)
}

describe('3D meshes', () => {
  it('lays every floor exactly on its room', () => {
    result.candidates.forEach((candidate, i) => {
      const { plan } = build(i)
      expect(plan.floors).toHaveLength(candidate.rooms.length)
      for (const floor of plan.floors) {
        sameFootprint(onPlan(floor), candidate.rooms.find((r) => r.id === floor.userData.roomId).polygon)
      }
    })
  })

  it('stands the final walls exactly on the outlines the engine drew', () => {
    result.candidates.forEach((_, i) => {
      const { plan, model } = build(i)
      const [walls] = plan.exactWalls.children
      const corners = model.walls.flatMap((w) => [w.boundary, ...w.holes].flat())
      const { position } = walls.geometry.attributes
      const found = Array.from({ length: position.count }, (_, k) => ({ x: position.getX(k), y: -position.getZ(k) }))
      const near = (a, b) => Math.abs(a.x - b.x) < 1e-4 && Math.abs(a.y - b.y) < 1e-4
      // Every point of the walls is a corner of an outline, and no corner is missing.
      expect(found.filter((p) => !corners.some((c) => near(p, c)))).toEqual([])
      expect(corners.filter((c) => !found.some((p) => near(p, c)))).toEqual([])
      expect(onPlan(walls).top).toBeCloseTo(HEIGHTS.full, 4)
      expect(walls.geometry.groups.map((g) => g.materialIndex)).toEqual([0, 1])
    })
  })

  it('draws the boxes in a few batches that show what the boxes show', () => {
    const { plan } = build()
    const boxes = plan.batches.reduce((sum, b) => sum + b.proxies.length, 0)
    expect(boxes).toBeGreaterThan(150)
    expect(plan.batches.length).toBeLessThan(25)
    const matrix = new Matrix4()
    const matches = () => plan.batches.every(({ drawn, proxies }) => proxies.every((proxy, i) => {
      drawn.getMatrixAt(i, matrix)
      const hidden = !proxy.visible || !proxy.parent.visible
      const want = hidden ? new Matrix4().makeScale(0, 0, 0) : proxy.matrixWorld
      return matrix.elements.every((v, k) => Math.abs(v - want.elements[k]) < 1e-4)
    }))
    expect(matches()).toBe(true)
    plan.pieces.at(-1).object.visible = false
    plan.pieces[plan.pieces.length - 2].object.position.set(3, 0, 0)
    plan.setHeight(HEIGHTS.cut)
    plan.sync()
    expect(matches()).toBe(true)
  })

  it('places furniture on its footprint', () => {
    const { plan, model } = build()
    for (const piece of plan.pieces.filter((p) => p.kind === 'furniture')) {
      const source = model.furniture.find((f) => f.id === piece.id)
      if (source.type === 'dining_table') continue // its chairs stand outside the table
      sameFootprint(onPlan(piece.object), source.points, 3) // the engine rounds a footprint to 0.1 mm
    }
  })

  it('cuts the walls down and raises them again', () => {
    const { plan } = build()
    const tallest = () => {
      plan.root.updateMatrixWorld(true)
      let top = 0
      plan.root.traverse((o) => { if (o.isMesh && !o.isInstancedMesh && o.visible && o.geometry?.type !== 'PlaneGeometry') top = Math.max(top, onPlan(o).top) })
      return top
    }
    plan.setHeight(HEIGHTS.cut)
    expect(tallest()).toBeCloseTo(HEIGHTS.cut, 4)
    plan.setHeight(HEIGHTS.full)
    expect(tallest()).toBeCloseTo(HEIGHTS.full, 4)
  })

  it('highlights a room with the shape of its floor', () => {
    const { plan } = build()
    const [floor] = plan.floors
    plan.select(floor.userData.roomId)
    const overlay = plan.root.children.filter((c) => c.isMesh && !c.isInstancedMesh).at(-1)
    expect(overlay.visible).toBe(true)
    expect(overlay.geometry).toBe(floor.geometry)
    plan.select(null)
    expect(overlay.visible).toBe(false)
  })

  it('releases all the geometry it made', () => {
    const { plan, materials } = build()
    const geometries = new Set()
    plan.root.traverse((o) => { if (o.geometry) geometries.add(o.geometry) })
    let released = 0
    geometries.forEach((g) => g.addEventListener('dispose', () => { released += 1 }))
    plan.dispose()
    materials.dispose()
    expect(released).toBe(geometries.size)
    expect(plan.root.children).toHaveLength(0)
  })
})

describe('3D meshes of a first floor', () => {
  const two = parseLayoutResponse(structuredClone(twoFloorResponse))
  const [candidate] = two.candidates
  const make = (floor) => {
    const model = buildSceneModel(two, floorView(candidate, floor))
    const materials = createMaterials()
    const plan = buildPlan(model, materials)
    plan.root.updateMatrixWorld(true)
    return { model, plan }
  }

  it('stands on the ground floor, which is shown complete and still', () => {
    const { model, plan } = make(1)
    expect(model.lift).toBe(STOREY_M)
    for (const floor of plan.floors) {
      sameFootprint(onPlan(floor), candidate.upper_floors[0].rooms.find((r) => r.id === floor.userData.roomId).polygon)
      expect(onPlan(floor).top).toBeCloseTo(STOREY_M + HEIGHTS.floor, 4)
    }
    const below = plan.root.getObjectByName('floor-below')
    expect(onPlan(below).top).toBeCloseTo(STOREY_M, 2)
    expect(plan.pieces.some((p) => below.getObjectById(p.object.id))).toBe(false)
  })

  it('cuts only the walls of the floor on the screen', () => {
    const { plan } = make(1)
    const below = plan.root.getObjectByName('floor-below')
    const before = onPlan(below).top
    plan.setHeight(HEIGHTS.cut)
    plan.root.updateMatrixWorld(true)
    expect(onPlan(plan.exactWalls).top).toBeCloseTo(STOREY_M + HEIGHTS.cut, 4)
    expect(onPlan(below).top).toBeCloseTo(before, 6)
  })

  it('highlights a room upstairs at the height of its floor', () => {
    const { plan } = make(1)
    const [floor] = plan.floors
    plan.select(floor.userData.roomId)
    const overlay = plan.root.children.filter((c) => c.isMesh && !c.isInstancedMesh).at(-1)
    overlay.updateMatrixWorld(true)
    expect(onPlan(overlay).top).toBeCloseTo(onPlan(floor).top + 0.004, 4)
  })

  it('leaves a ground floor as it always was', () => {
    const { model, plan } = make(0)
    expect(model.lift).toBe(0)
    expect(plan.root.getObjectByName('floor-below')).toBeUndefined()
  })
})
