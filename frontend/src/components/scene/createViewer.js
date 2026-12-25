// The 3D view of one plan: camera, light, the assembly animation and picking.
// Everything that changes from frame to frame stays here, outside React.
// Frames are only drawn while something moves and the view can be seen.

import { DirectionalLight, HemisphereLight, PCFShadowMap, PerspectiveCamera, Raycaster, Scene, Vector2, Vector3, WebGLRenderer } from 'three'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import { CSS2DObject, CSS2DRenderer } from 'three/addons/renderers/CSS2DRenderer.js'
import { bounds } from '../../lib/geometry.js'
import { HEIGHTS } from '../../lib/scene/model.js'
import { assemblyAxis, ease, phaseAt, phaseEnd, PHASES, pose, schedule, SWING_S, TOTAL_S } from '../../lib/scene/timeline.js'
import { SCENE } from '../../lib/theme.js'
import { buildPlan, createMaterials } from './meshes.js'
import { createTextures } from './textures.js'

const RAD = Math.PI / 180
const FOV = 32
const ASSEMBLY_ELEVATION = 54 * RAD
const OVERVIEW_ELEVATION = 46 * RAD
const OVERVIEW_TURN = 26 * RAD
const TOP_ELEVATION = 89.4 * RAD // straight down has no "up"
const SAMPLES = 40
const SLOW_FRAME_S = 1 / 28
const CLICK_PX = 6

const clamp01 = (v) => Math.min(1, Math.max(0, v))

const LABEL = 'rounded-md border border-ash-200 bg-white/90 px-1.5 py-0.5 text-center text-[11px] leading-tight text-plum-900 shadow-sm'
const ROAD_LABEL = 'text-[11px] font-semibold uppercase tracking-[0.3em] text-white'

export function createViewer(host, { quality, reducedMotion, formatArea, onPhase, onDone, onSelect, onContextLost }) {
  const canvas = document.createElement('canvas')
  canvas.className = 'block h-full w-full touch-none'
  // Throws where no context can be made; the caller then shows the drawing.
  const renderer = new WebGLRenderer({ canvas, antialias: quality.antialias, alpha: true, powerPreference: 'high-performance' })
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, quality.pixelRatio))
  renderer.shadowMap.enabled = quality.shadows
  renderer.shadowMap.type = PCFShadowMap
  renderer.shadowMap.autoUpdate = false // only when something has moved
  host.appendChild(canvas)

  const labelRenderer = new CSS2DRenderer()
  labelRenderer.domElement.className = 'pointer-events-none absolute left-0 top-0'
  labelRenderer.domElement.setAttribute('aria-hidden', 'true') // the drawing and the room list say the same
  host.appendChild(labelRenderer.domElement)

  const scene = new Scene()
  scene.add(new HemisphereLight(SCENE.sky, SCENE.bounce, 2.1))
  const sun = new DirectionalLight(SCENE.sun, 1.5)
  sun.castShadow = quality.shadows
  if (quality.shadows) sun.shadow.mapSize.set(quality.shadowSize, quality.shadowSize)
  sun.shadow.bias = -0.0004
  sun.shadow.normalBias = 0.03
  scene.add(sun, sun.target)

  const camera = new PerspectiveCamera(FOV, 1, 0.5, 2000)
  const controls = new OrbitControls(camera, canvas)
  controls.enableDamping = !reducedMotion
  controls.dampingFactor = 0.09
  controls.maxPolarAngle = 82 * RAD
  controls.screenSpacePanning = false
  controls.zoomToCursor = true

  const textures = createTextures()
  const materials = createMaterials(textures)
  const raycaster = new Raycaster()

  let model = null
  let plan = null
  let flights = new Map()
  let axis = { x: 1, y: 0 }
  let labels = []
  let roadLabel = null
  let hovered = null
  let time = TOTAL_S
  let playing = false
  let announced = null
  let tween = null
  let height = HEIGHTS.cut
  let heightTween = null
  let showNames = true
  let selected = null
  let samples = []
  let shadowsStale = true
  let frameId = 0
  let last = null
  let seen = 1 // share of the view that is on the screen
  let size = { width: 0, height: 0 } // kept, so that no frame has to ask the page
  let disposed = false

  // ---- camera ---------------------------------------------------------------
  const probe = new PerspectiveCamera(FOV, 1, 0.5, 4000)
  const corner = new Vector3()
  /**
   * Where to look and how far to stand so that `ring`, on the ground and at wall
   * height, sits in the middle of the view and fills `share` of it.
   */
  function frameRing(azimuth, elevation, ring = model.plot, share = 0.9) {
    const b = bounds(ring)
    const lift = model.lift ?? 0 // a first floor stands higher
    const target = new Vector3((b.minX + b.maxX) / 2, 0.4 + lift / 2, -(b.minY + b.maxY) / 2)
    let distance = Math.max(8, Math.hypot(b.width, b.height) * 2)
    const slope = Math.tan((FOV * RAD) / 2)
    probe.aspect = camera.aspect
    probe.updateProjectionMatrix()
    for (let pass = 0; pass < 6; pass += 1) {
      place(probe, azimuth, elevation, distance, target)
      const min = { x: Infinity, y: Infinity }
      const max = { x: -Infinity, y: -Infinity }
      for (const p of ring) {
        for (const up of [0, lift + HEIGHTS.cut]) {
          corner.set(p.x, up, -p.y).project(probe)
          min.x = Math.min(min.x, corner.x)
          min.y = Math.min(min.y, corner.y)
          max.x = Math.max(max.x, corner.x)
          max.y = Math.max(max.y, corner.y)
        }
      }
      // Slide over the ground: right and left as on the screen, away and near for up and down.
      const right = ((min.x + max.x) / 2) * distance * slope * probe.aspect
      const away = (((min.y + max.y) / 2) * distance * slope) / Math.sin(elevation)
      target.x += Math.cos(azimuth) * right - Math.sin(azimuth) * away
      target.z += -Math.sin(azimuth) * right - Math.cos(azimuth) * away
      distance *= Math.max(max.x - min.x, max.y - min.y) / 2 / share
    }
    return { azimuth, elevation, distance, target }
  }
  function place(eye, azimuth, elevation, distance, target) {
    const flat = Math.cos(elevation) * distance
    eye.position.set(target.x + flat * Math.sin(azimuth), target.y + Math.sin(elevation) * distance, target.z + flat * Math.cos(azimuth))
    eye.lookAt(target)
    eye.updateMatrixWorld()
  }
  // A little further off while pieces arrive, so that they are seen coming.
  const assemblyView = () => frameRing(model.azimuth, ASSEMBLY_ELEVATION, model.plot, 0.74)
  const overviewView = () => frameRing(model.azimuth + OVERVIEW_TURN, OVERVIEW_ELEVATION)
  const planView = () => frameRing(0, TOP_ELEVATION, model.plot, 0.86)

  const setCamera = ({ azimuth, elevation, distance, target }) => {
    controls.target.copy(target)
    place(camera, azimuth, elevation, distance, target)
  }
  const currentView = () => {
    const offset = camera.position.clone().sub(controls.target)
    const distance = offset.length() || 1
    return { azimuth: Math.atan2(offset.x, offset.z), elevation: Math.asin(offset.y / distance), distance, target: controls.target.clone() }
  }

  const endTween = () => {
    const done = tween?.resolve
    tween = null
    done?.()
  }
  function tweenTo(to, seconds) {
    endTween()
    if (reducedMotion || !(seconds > 0) || !visible()) {
      setCamera(to)
      controls.enabled = !playing
      invalidate()
      return Promise.resolve()
    }
    return new Promise((resolve) => {
      tween = { from: currentView(), to, time: 0, seconds, resolve }
      controls.enabled = false
      invalidate()
    })
  }
  const stepTween = (dt) => {
    tween.time += dt
    const q = ease(clamp01(tween.time / tween.seconds))
    const { from, to } = tween
    const turn = Math.atan2(Math.sin(to.azimuth - from.azimuth), Math.cos(to.azimuth - from.azimuth))
    const mix = (a, b) => a + (b - a) * q
    setCamera({
      azimuth: from.azimuth + turn * q,
      elevation: mix(from.elevation, to.elevation),
      distance: mix(from.distance, to.distance),
      target: from.target.clone().lerp(to.target, q),
    })
    if (tween.time >= tween.seconds) {
      endTween()
      controls.enabled = !playing
    }
  }

  // ---- the plan ---------------------------------------------------------------
  const setNamesVisible = () => labels.forEach((l) => { l.object.visible = showNames && !playing })

  /** Names that would cover one another are left out: the chosen and the pointed-at room first, then the largest. */
  function declutter() {
    const { width, height: tall } = size
    const rank = ({ data }) => (data.roomId === selected ? 2 : data.roomId === hovered ? 1 : 0)
    const taken = []
    for (const l of [...labels].sort((a, b) => rank(b) - rank(a) || b.data.areaSqm - a.data.areaSqm)) {
      if (!l.object.visible) continue
      // A name is measured once: asking the page on every frame would make it lay itself out again.
      if (!l.box && l.element.offsetWidth) l.box = { w: l.element.offsetWidth, h: l.element.offsetHeight }
      corner.copy(l.object.position).project(camera)
      const at = { x: ((corner.x + 1) / 2) * width, y: ((1 - corner.y) / 2) * tall, w: 0, h: 0, ...l.box }
      const covered = taken.some((t) => Math.abs(t.x - at.x) < (t.w + at.w) / 2 && Math.abs(t.y - at.y) < (t.h + at.h) / 2)
      l.element.style.visibility = covered ? 'hidden' : ''
      if (!covered) taken.push(at)
    }
  }

  /** Put everything where the timeline has it at `t`. */
  function apply(t) {
    for (const { id, object } of plan.pieces) {
      const flight = flights.get(id)
      const at = pose(flight, t)
      object.visible = at.visible
      object.position.set(axis.x * at.shift, at.lift, -axis.y * at.shift)
    }
    const exact = plan.hasExactWalls && t >= phaseEnd('walls')
    plan.exactWalls.visible = exact
    if (exact) plan.panels.forEach((object) => { object.visible = false })
    for (const leaf of plan.leaves) {
      const flight = flights.get(leaf.id)
      const q = ease(clamp01((t - flight.start - flight.duration) / SWING_S))
      leaf.pivot.rotation.y = leaf.closed + (leaf.open - leaf.closed) * q
    }
    // The plot is set out edge by edge.
    let drawn = ease(clamp01(t / PHASES[0].duration)) * plan.kerbs.reduce((sum, k) => sum + k.length, 0)
    for (const { mesh, length } of plan.kerbs) {
      const part = Math.min(length, Math.max(0, drawn))
      mesh.visible = part > 1e-3
      mesh.scale.x = Math.max(1e-4, part)
      drawn -= length
    }
    plan.roads.forEach((road) => { road.visible = t >= 0.3 })
    if (roadLabel) roadLabel.visible = t >= 0.3
    plan.paving.visible = t >= phaseEnd('fittings')
    shadowsStale = true
  }

  function announce(label) {
    if (label === announced) return
    announced = label
    onPhase?.(label)
  }

  function finish(seconds) {
    playing = false
    time = TOTAL_S
    apply(time)
    setNamesVisible()
    announce(null)
    host.dataset.state = 'ready'
    onDone?.()
    tweenTo(overviewView(), seconds)
  }

  function start() {
    samples = []
    time = 0
    playing = true
    controls.enabled = false
    host.dataset.state = 'assembling'
    apply(0)
    setNamesVisible()
    announce(PHASES[0].label)
    invalidate()
  }

  function clear() {
    for (const { object } of labels) scene.remove(object)
    labels = []
    if (roadLabel) scene.remove(roadLabel)
    roadLabel = null
    hovered = null
    if (!plan) return
    scene.remove(plan.root)
    plan.dispose()
    plan = null
  }

  function show(next, { animate = false, fromPlan = false } = {}) {
    // The camera stays where it is for another option on the same plot, unless it was close up on a room.
    const samePlot = model !== null && selected === null && !playing && JSON.stringify(model.plot) === JSON.stringify(next.plot)
    const keepCamera = samePlot && model.lift === next.lift
    // Another floor of the house stands higher or lower: seen from the same side, but framed again.
    const turned = samePlot && !keepCamera ? currentView() : null
    endTween()
    clear()
    playing = false
    selected = null
    announce(null)
    model = next
    plan = buildPlan(model, materials)
    scene.add(plan.root)
    plan.setHeight(height)

    axis = assemblyAxis(model.azimuth)
    // Half the width the screen shows at the plot, and a little more: pieces start out of sight.
    const reach = Math.tan((FOV * RAD) / 2) * camera.aspect * assemblyView().distance * 1.15
    const options = { axis, centre: model.centre, plot: model.plot, reach }
    flights = new Map(['floors', 'walls', 'fittings', 'furniture']
      .flatMap((kind) => [...schedule(plan.pieces.filter((p) => p.kind === kind), kind, options)]))

    labels = model.labels.map((l) => {
      const element = document.createElement('div')
      element.className = LABEL
      const object = new CSS2DObject(element)
      object.position.set(l.at.x, (model.lift ?? 0) + 0.3, -l.at.y)
      scene.add(object)
      return { object, element, data: l }
    })
    writeLabels()

    const street = [...model.road].sort((p, q) => Math.hypot(q.b.x - q.a.x, q.b.y - q.a.y) - Math.hypot(p.b.x - p.a.x, p.b.y - p.a.y))[0]
    if (street) {
      const element = document.createElement('div')
      element.className = ROAD_LABEL
      element.textContent = 'Road'
      roadLabel = new CSS2DObject(element)
      const { a, b, normal } = street
      roadLabel.position.set((a.x + b.x) / 2 + normal.x * 1.8, 0, -((a.y + b.y) / 2 + normal.y * 1.8))
      scene.add(roadLabel)
    }

    const b = bounds(model.plot)
    const radius = Math.hypot(b.width, b.height) / 2 + 2
    const target = new Vector3((b.minX + b.maxX) / 2, 0, -(b.minY + b.maxY) / 2)
    sun.target.position.copy(target)
    sun.position.set(target.x - radius * 0.7, radius * 1.6, target.z + radius * 0.9)
    Object.assign(sun.shadow.camera, { left: -radius, right: radius, top: radius, bottom: -radius, near: 0.5, far: radius * 4 })
    sun.shadow.camera.updateProjectionMatrix()
    controls.minDistance = 4
    controls.maxDistance = overviewView().distance * 2.5

    if (animate && !reducedMotion) {
      setCamera(assemblyView())
      start()
      return
    }
    time = TOTAL_S
    apply(time)
    setNamesVisible()
    host.dataset.state = 'ready'
    controls.enabled = true
    if (fromPlan) {
      setCamera(planView())
      tweenTo(overviewView(), 1.1)
    } else if (!keepCamera) {
      setCamera(turned ? frameRing(turned.azimuth, turned.elevation) : overviewView())
    }
    invalidate()
  }

  function writeLabels() {
    for (const label of labels) {
      const { element, data } = label
      label.box = null
      const name = document.createElement('span')
      name.className = 'block font-semibold'
      name.textContent = data.name
      const size = document.createElement('span')
      size.className = 'block text-ash-700'
      size.textContent = formatArea(data.areaSqm)
      element.replaceChildren(name, size)
    }
  }

  /** Which room is singled out, on the model and on its name. */
  function single(roomId) {
    selected = roomId
    plan?.hover(null)
    plan?.select(roomId)
    for (const l of labels) {
      const chosen = l.data.roomId === roomId
      l.element.classList.toggle('ring-2', chosen)
      l.element.classList.toggle('ring-clay-500', chosen)
    }
    invalidate()
  }

  // ---- frames -------------------------------------------------------------------
  const visible = () => !document.hidden && (playing ? seen >= 0.25 : seen > 0)

  function invalidate() {
    if (!frameId && !disposed && plan && visible()) frameId = requestAnimationFrame(frame)
  }

  /** A device that cannot keep up gives up shadows and sharpness, once. */
  function measure(dt) {
    if (samples === null || dt <= 0) return
    samples.push(dt)
    if (samples.length < SAMPLES) return
    const median = [...samples].sort((a, b) => a - b)[SAMPLES >> 1]
    samples = null
    if (median <= SLOW_FRAME_S) return
    renderer.setPixelRatio(1)
    renderer.shadowMap.enabled = false
    sun.castShadow = false
    scene.traverse((o) => [o.material].flat().forEach((m) => { if (m) m.needsUpdate = true }))
    resize()
  }

  function frame(now) {
    frameId = 0
    if (disposed || !plan) return
    const dt = last === null ? 0 : Math.min(0.1, (now - last) / 1000)
    last = now
    let damping = false
    if (playing) {
      time += dt
      measure(dt)
      if (time >= TOTAL_S) finish(1.4)
      else {
        apply(time)
        announce(phaseAt(time).label)
      }
    }
    if (tween) stepTween(dt)
    else if (controls.enabled) damping = controls.update()
    if (heightTween) {
      heightTween.time += dt
      const q = ease(clamp01(heightTween.time / 0.5))
      height = heightTween.from + (heightTween.to - heightTween.from) * q
      if (q >= 1) heightTween = null
      plan.setHeight(height)
      shadowsStale = true
    }
    if (shadowsStale) {
      plan.sync() // something in the house moved
      if (renderer.shadowMap.enabled) renderer.shadowMap.needsUpdate = true
      shadowsStale = false
    }
    renderer.render(scene, camera)
    labelRenderer.render(scene, camera)
    declutter()
    if (playing || tween || heightTween || damping) invalidate()
    else last = null
  }

  function resize() {
    const width = host.clientWidth
    const tall = host.clientHeight
    if (!width || !tall) return
    size = { width, height: tall }
    renderer.setSize(width, tall, false)
    labelRenderer.setSize(width, tall)
    camera.aspect = width / tall
    camera.updateProjectionMatrix()
    invalidate()
  }

  // ---- pointer ---------------------------------------------------------------------
  function roomAt(event) {
    if (!plan || playing) return null
    const rect = canvas.getBoundingClientRect()
    const point = new Vector2(((event.clientX - rect.left) / rect.width) * 2 - 1, -((event.clientY - rect.top) / rect.height) * 2 + 1)
    raycaster.setFromCamera(point, camera)
    return raycaster.intersectObjects(plan.floors, false)[0]?.object.userData.roomId ?? null
  }
  let down = null
  const onPointerDown = (e) => { down = { x: e.clientX, y: e.clientY } }
  const onPointerUp = (e) => {
    if (down && Math.hypot(e.clientX - down.x, e.clientY - down.y) <= CLICK_PX) {
      // A click beside the house only matters when a room is singled out: it must not undo the user's own view.
      const room = roomAt(e)
      if (room || selected) onSelect?.(room)
    }
    down = null
  }
  const onPointerMove = (e) => {
    if (!plan || e.pointerType !== 'mouse' || e.buttons) return
    const room = roomAt(e)
    if (room === hovered) return
    canvas.style.cursor = room ? 'pointer' : 'grab'
    hovered = room
    plan.hover(room === selected ? null : room)
    invalidate()
  }
  const onPointerLeave = () => {
    hovered = null
    plan?.hover(null)
    invalidate()
  }
  const onLost = (e) => {
    e.preventDefault()
    onContextLost?.()
  }
  canvas.addEventListener('pointerdown', onPointerDown)
  canvas.addEventListener('pointerup', onPointerUp)
  canvas.addEventListener('pointermove', onPointerMove)
  canvas.addEventListener('pointerleave', onPointerLeave)
  canvas.addEventListener('webglcontextlost', onLost)
  controls.addEventListener('change', invalidate)

  const resizes = typeof ResizeObserver === 'function' ? new ResizeObserver(resize) : null
  resizes?.observe(host)
  const sights = typeof IntersectionObserver === 'function'
    ? new IntersectionObserver(([entry]) => {
      seen = entry.isIntersecting ? Math.max(entry.intersectionRatio, 0.01) : 0
      last = null
      invalidate()
    }, { threshold: [0, 0.25, 0.5] })
    : null
  sights?.observe(host)
  const onHidden = () => {
    last = null
    invalidate()
  }
  document.addEventListener('visibilitychange', onHidden)
  resize()

  return {
    show,
    replay() {
      if (!model || reducedMotion) return
      single(null)
      start()
      tweenTo(assemblyView(), 0.5)
    },
    skip() {
      if (playing) finish(0.6)
    },
    focusRoom(roomId) {
      if (!plan || playing) return
      single(roomId)
      const room = model.labels.find((l) => l.roomId === roomId)
      if (!room) return
      const close = frameRing(currentView().azimuth, 58 * RAD, room.points, 0.62)
      tweenTo({ ...close, distance: Math.max(8, close.distance) }, 0.9)
    },
    overview() {
      if (!plan || playing) return
      single(null)
      tweenTo(overviewView(), 0.9)
    },
    topView() {
      if (!plan || playing) return
      single(null)
      tweenTo(frameRing(model.azimuth, TOP_ELEVATION, model.plot, 0.86), 0.9)
    },
    /** Turn to look straight down, north up, as the drawing does. */
    toPlan() {
      if (!plan) return Promise.resolve()
      if (playing) finish(0)
      return tweenTo(planView(), 0.7)
    },
    rotate(degrees) {
      if (!plan || playing) return
      const now = currentView()
      tweenTo({ ...now, azimuth: now.azimuth + degrees * RAD }, 0.35)
    },
    zoom(factor) {
      if (!plan || playing) return
      const now = currentView()
      tweenTo({ ...now, distance: Math.min(controls.maxDistance, Math.max(controls.minDistance, now.distance * factor)) }, 0.3)
    },
    setWalls(mode) {
      const to = mode === 'full' ? HEIGHTS.full : HEIGHTS.cut
      if (reducedMotion) {
        height = to
        plan?.setHeight(height)
        shadowsStale = true
      } else heightTween = { from: height, to, time: 0 }
      invalidate()
    },
    setNames(on) {
      showNames = on
      setNamesVisible()
      invalidate()
    },
    setAreaFormat(format) {
      formatArea = format
      writeLabels()
      invalidate()
    },
    dispose() {
      if (disposed) return
      disposed = true
      cancelAnimationFrame(frameId)
      endTween()
      resizes?.disconnect()
      sights?.disconnect()
      document.removeEventListener('visibilitychange', onHidden)
      canvas.removeEventListener('pointerdown', onPointerDown)
      canvas.removeEventListener('pointerup', onPointerUp)
      canvas.removeEventListener('pointermove', onPointerMove)
      canvas.removeEventListener('pointerleave', onPointerLeave)
      canvas.removeEventListener('webglcontextlost', onLost)
      controls.removeEventListener('change', invalidate)
      controls.dispose()
      clear()
      materials.dispose()
      Object.values(textures).forEach((t) => t?.dispose())
      sun.shadow.map?.dispose()
      renderer.dispose()
      renderer.forceContextLoss()
      canvas.remove()
      labelRenderer.domElement.remove()
    },
  }
}
