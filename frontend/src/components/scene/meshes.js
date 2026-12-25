// Turns a scene model into three.js objects. Needs no graphics card, so tests can
// measure the result. Plan (x, y) with height z is world (x, z, -y).

import {
  BoxGeometry, BufferAttribute, BufferGeometry, EdgesGeometry, ExtrudeGeometry, Float32BufferAttribute, Group,
  InstancedMesh, Line, LineBasicMaterial, LineDashedMaterial, LineSegments, Matrix4, Mesh, MeshBasicMaterial,
  MeshLambertMaterial, Path, PlaneGeometry, ShadowMaterial, Shape, Vector2,
} from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { SCENE, ZONE_COLORS } from '../../lib/theme.js'
import { bounds } from '../../lib/geometry.js'
import { HEIGHTS } from '../../lib/scene/model.js'

const PLAIN = ['frame', 'door', 'frontDoor', 'timber', 'fabric', 'linen', 'white', 'metal', 'dark', 'car', 'windscreen', 'stone', 'kerb', 'road', 'paving', 'terrace']
const FLOOR_PLAIN = { wood: 'wood', tile: 'tile', paver: 'paver', stone: 'stone', plain: 'plain' }
const ZONE_TINT = 0.45
// Boxes are kept one by one, to be placed and measured, but drawn in batches.
const UNDRAWN_LAYER = 1
const NOTHING = new Matrix4().makeScale(0, 0, 0)

const shown = (object) => {
  for (let at = object; at; at = at.parent) if (!at.visible) return false
  return true
}

/** The faces of one material of an extruded shape, as a geometry of their own. */
function facesOf(geometry, materialIndex) {
  const ranges = geometry.groups.filter((g) => g.materialIndex === materialIndex)
  const part = new BufferGeometry()
  for (const [name, attribute] of Object.entries(geometry.attributes)) {
    const size = attribute.itemSize
    const values = ranges.flatMap((r) => Array.from(attribute.array.subarray(r.start * size, (r.start + r.count) * size)))
    part.setAttribute(name, new BufferAttribute(new Float32Array(values), size))
  }
  return part
}

/** One set of materials for as long as the viewer lives. `textures` may be empty. */
export function createMaterials(textures = {}) {
  const made = new Map()
  const keep = (key, make) => {
    if (!made.has(key)) made.set(key, make())
    return made.get(key)
  }
  const lambert = (colour, extra) => new MeshLambertMaterial({ color: colour, ...extra })
  const side = () => keep('wallSide', () => lambert(SCENE.wallSide))
  const cap = () => keep('wallTop', () => lambert(SCENE.wallTop))

  return {
    /** Walls get dark tops, as a cut wall has on a drawing. Order as BoxGeometry's faces. */
    wallBox: () => keep('wallBox', () => [side(), side(), cap(), side(), side(), side()]),
    /** Order as ExtrudeGeometry's groups: ends, then sides. */
    wallPrism: () => keep('wallPrism', () => [cap(), side()]),
    get(name) {
      if (name === 'glass') return keep(name, () => lambert(SCENE.glass, { transparent: true, opacity: 0.45, depthWrite: false }))
      if (name === 'lawn') return keep(name, () => lambert(textures.lawn ? '#ffffff' : SCENE.lawn, { map: textures.lawn ?? null }))
      if (!PLAIN.includes(name)) throw new Error(`Unknown material: ${name}`)
      return keep(name, () => lambert(SCENE[name]))
    },
    floor(finish, zone) {
      return keep(`floor:${finish}:${zone}`, () => {
        const map = textures[finish] ?? null
        const material = lambert(map ? '#ffffff' : SCENE[FLOOR_PLAIN[finish] ?? 'plain'], { map })
        const tint = lambert(ZONE_COLORS[zone] ?? ZONE_COLORS.service)
        material.color.lerp(tint.color, ZONE_TINT)
        tint.dispose()
        return material
      })
    },
    edge: () => keep('edge', () => new LineBasicMaterial({ color: SCENE.edge, transparent: true, opacity: 0.35 })),
    setback: () => keep('setback', () => new LineDashedMaterial({ color: SCENE.setback, dashSize: 0.35, gapSize: 0.25 })),
    shadow: () => keep('shadow', () => new ShadowMaterial({ opacity: 0.14 })),
    overlay: (strength) => keep(`overlay:${strength}`, () => new MeshBasicMaterial({ color: SCENE.highlight, transparent: true, opacity: strength, depthWrite: false })),
    dispose() {
      for (const m of made.values()) if (!Array.isArray(m)) m.dispose()
      made.clear()
    },
  }
}

export function buildPlan(model, materials) {
  const root = new Group()
  const owned = new Set() // geometries to release with this plan
  const own = (g) => {
    owned.add(g)
    return g
  }
  const unitBox = own(new BoxGeometry(1, 1, 1).translate(0, 0.5, 0))
  const unitStick = own(new BoxGeometry(1, 1, 1).translate(0.5, 0.5, 0)) // grows from one end
  const clamped = [] // { mesh, base, top }: what a cut view lowers
  const proxies = [] // boxes, drawn together by shape and material
  const batched = (mesh) => {
    mesh.layers.set(UNDRAWN_LAYER)
    proxies.push(mesh)
    return mesh
  }

  /** A shape of height 1 standing on the ground. */
  const extrude = (ring, holes = []) => {
    const points = (list) => list.map((p) => new Vector2(p.x, p.y))
    const shape = new Shape(points(ring))
    shape.holes = holes.map((hole) => new Path(points(hole)))
    return new ExtrudeGeometry(shape, { depth: 1, bevelEnabled: false }).rotateX(-Math.PI / 2)
  }
  const prism = (ring, base, top, material) => {
    const mesh = new Mesh(own(extrude(ring)), material)
    mesh.position.y = base
    mesh.scale.y = top - base
    return mesh
  }

  const shade = (mesh, cast = true, receive = true) => {
    mesh.castShadow = cast
    mesh.receiveShadow = receive
    return mesh
  }

  /** A box that stays whole whatever height the walls are cut at. */
  const fixedBox = (part) => {
    const material = part.material === 'wall' ? materials.wallBox() : materials.get(part.material)
    const mesh = new Mesh(unitBox, material)
    mesh.position.set(part.x, part.base, -part.y)
    mesh.rotation.y = part.angle
    mesh.scale.set(part.length, part.top - part.base, part.width)
    return batched(shade(mesh, part.material !== 'glass', part.material !== 'glass'))
  }
  const box = (part) => {
    const mesh = fixedBox(part)
    clamped.push({ mesh, base: part.base, top: part.top })
    return mesh
  }
  /** A door leaf, hung at its hinge and standing open. */
  const hungLeaf = (leaf) => {
    const pivot = new Group()
    pivot.position.set(leaf.hinge.x, 0, -leaf.hinge.y)
    pivot.rotation.y = leaf.open
    const mesh = new Mesh(unitStick, materials.get(leaf.material))
    mesh.position.y = leaf.base
    mesh.scale.set(leaf.length, leaf.top - leaf.base, leaf.width)
    pivot.add(batched(shade(mesh)))
    return { pivot, mesh }
  }
  /** Walls exactly as the engine drew them, full height. */
  const prismWalls = (outlines) => {
    const solids = outlines.map((outline) => extrude(outline.boundary, outline.holes))
    const edges = solids.map((solid) => new EdgesGeometry(solid, 30))
    const faces = [0, 1].map((index) => mergeGeometries(solids.map((solid) => facesOf(solid, index))))
    const walls = shade(new Mesh(own(mergeGeometries(faces, true)), materials.wallPrism()))
    walls.scale.y = HEIGHTS.full
    walls.add(new LineSegments(own(mergeGeometries(edges)), materials.edge()))
    for (const geometry of [...solids, ...edges, ...faces]) geometry.dispose()
    return walls
  }

  // ---- the land ---------------------------------------------------------
  root.add(shade(prism(model.plot, -0.08, -0.01, materials.get('lawn')), false))

  const size = bounds(model.plot)
  const catcher = new Mesh(own(new PlaneGeometry(size.width * 3, size.height * 3).rotateX(-Math.PI / 2)), materials.shadow())
  catcher.position.set((size.minX + size.maxX) / 2, -0.085, -(size.minY + size.maxY) / 2)
  root.add(shade(catcher, false))

  const kerbs = model.plot.map((a, i) => {
    const b = model.plot[(i + 1) % model.plot.length]
    const mesh = new Mesh(unitStick, materials.get('kerb'))
    mesh.position.set(a.x, -0.02, -a.y)
    mesh.rotation.y = Math.atan2(b.y - a.y, b.x - a.x)
    const length = Math.hypot(b.x - a.x, b.y - a.y)
    mesh.scale.set(length, 0.16, 0.12)
    root.add(batched(shade(mesh, false)))
    return { mesh, length }
  })

  if (model.buildable) {
    const loop = [...model.buildable, model.buildable[0]]
    const geometry = own(new BufferGeometry())
    geometry.setAttribute('position', new Float32BufferAttribute(loop.flatMap((p) => [p.x, 0, -p.y]), 3))
    const line = new Line(geometry, materials.setback())
    line.computeLineDistances()
    root.add(line)
  }

  const roads = model.road.map(({ a, b, normal }) => {
    const out = (p, d) => ({ x: p.x + normal.x * d, y: p.y + normal.y * d })
    const mesh = shade(prism([out(a, 0.3), out(b, 0.3), out(b, 3.3), out(a, 3.3)], -0.08, -0.03, materials.get('road')), false)
    root.add(mesh)
    return mesh
  })

  const paving = new Group()
  for (const ring of [...model.driveways, ...model.paths]) paving.add(shade(prism(ring, -0.01, 0.012, materials.get('paving')), false))
  root.add(paving)

  // ---- the floor underneath, when this is a first floor --------------------
  if (model.below) {
    const under = new Group()
    under.name = 'floor-below'
    if (model.below.walls.length > 0) under.add(prismWalls(model.below.walls))
    else for (const p of model.below.panels) under.add(fixedBox({ ...p, material: 'wall' }))
    for (const f of model.below.fittings) {
      for (const part of f.parts) under.add(fixedBox(part))
      if (f.leaf) under.add(hungLeaf(f.leaf).pivot)
    }
    // its roof: what no room of this floor stands on is the terrace
    if (model.below.roof) under.add(shade(prism(model.below.roof, HEIGHTS.full, model.lift, materials.get('terrace'))))
    root.add(under)
  }
  const house = new Group() // this floor
  house.position.y = model.lift ?? 0
  root.add(house)

  // ---- the house, as pieces that can be moved ----------------------------
  const pieces = []
  const piece = (kind, id, points, meshes) => {
    const object = new Group()
    object.name = id
    if (meshes.length) object.add(...meshes)
    house.add(object)
    pieces.push({ kind, id, points, object })
    return object
  }

  const floors = model.floors.map((f) => {
    const mesh = shade(prism(f.ring, 0, HEIGHTS.floor, materials.floor(f.finish, f.zone)), false)
    mesh.userData.roomId = f.roomId
    piece('floors', f.id, f.points, [mesh])
    return mesh
  })

  const panels = model.panels.map((p) => piece('walls', p.id, p.points, [box({ ...p, material: 'wall' })]))

  const leaves = []
  for (const f of model.fittings) {
    const object = piece('fittings', f.id, f.points, f.parts.map(box))
    if (!f.leaf) continue
    const { pivot, mesh } = hungLeaf(f.leaf)
    clamped.push({ mesh, base: f.leaf.base, top: f.leaf.top })
    object.add(pivot)
    const swing = Math.atan2(Math.sin(f.leaf.open - f.leaf.closed), Math.cos(f.leaf.open - f.leaf.closed))
    leaves.push({ id: f.id, pivot, open: f.leaf.open, closed: f.leaf.open - swing })
  }

  for (const f of model.furniture) piece('furniture', f.id, f.points, f.parts.map(box))

  // ---- the walls exactly as the engine drew them --------------------------
  const exactWalls = new Group()
  if (model.walls.length > 0) {
    const walls = prismWalls(model.walls)
    clamped.push({ mesh: walls, base: 0, top: HEIGHTS.full })
    exactWalls.add(walls)
  }
  house.add(exactWalls)

  // ---- the highlight of a room -------------------------------------------
  const overlays = [0.16, 0.34].map((strength) => {
    const mesh = new Mesh(own(new BufferGeometry()), materials.overlay(strength))
    mesh.visible = false
    root.add(mesh)
    return mesh
  })
  const mark = (overlay, roomId) => {
    const floor = floors.find((m) => m.userData.roomId === roomId)
    overlay.visible = !!floor
    if (!floor) return
    overlay.geometry = floor.geometry
    overlay.position.y = house.position.y + floor.position.y + 0.004
    overlay.scale.copy(floor.scale)
  }

  // ---- the boxes, one draw for all of a shape and material ----------------
  const batches = []
  for (const proxy of proxies) {
    let batch = batches.find((b) => b.geometry === proxy.geometry && b.material === proxy.material)
    if (!batch) {
      batch = { geometry: proxy.geometry, material: proxy.material, proxies: [] }
      batches.push(batch)
    }
    batch.proxies.push(proxy)
  }
  for (const batch of batches) {
    const [first] = batch.proxies
    const drawn = new InstancedMesh(batch.geometry, batch.material, batch.proxies.length)
    drawn.castShadow = first.castShadow
    drawn.receiveShadow = first.receiveShadow
    drawn.frustumCulled = false // its boxes move about
    batch.drawn = drawn
    root.add(drawn)
  }
  /** Give the batches the place of every box; call it after anything has moved. */
  const sync = () => {
    root.updateMatrixWorld(true)
    for (const { drawn, proxies: boxes } of batches) {
      boxes.forEach((proxy, i) => drawn.setMatrixAt(i, shown(proxy) ? proxy.matrixWorld : NOTHING))
      drawn.instanceMatrix.needsUpdate = true
    }
  }
  sync()

  return {
    root,
    pieces,
    batches,
    sync,
    panels,
    exactWalls,
    floors,
    leaves,
    kerbs,
    paving,
    roads,
    hover: (roomId) => mark(overlays[0], roomId),
    select: (roomId) => mark(overlays[1], roomId),
    /** Without outlines from the engine the moved pieces stay as the walls. */
    hasExactWalls: model.walls.length > 0,
    setHeight(height) {
      for (const { mesh, base, top } of clamped) {
        const low = Math.min(base, height)
        const high = Math.min(top, height)
        mesh.visible = high - low > 1e-3
        mesh.position.y = low
        mesh.scale.y = Math.max(1e-4, high - low)
      }
    },
    dispose() {
      for (const { drawn } of batches) drawn.dispose()
      for (const geometry of owned) geometry.dispose()
      owned.clear()
      root.clear()
    },
  }
}
