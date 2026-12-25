import { floorCount, floorOf, roomsOnFloor } from './floors.js'
import { LIMITS, ROOM_TYPES, ZONES } from './limits.js'
import { polygonArea, selfIntersections, distance } from './geometry.js'

const isFiniteNumber = (v) => typeof v === 'number' && Number.isFinite(v)

/**
 * Validate a plot polygon. Returns { errors, warnings, area } where each issue
 * is { code, message }. Errors block generation; warnings do not.
 */
export function validatePlot(plot) {
  const errors = []
  const warnings = []
  const points = plot?.points ?? []

  if (points.length < LIMITS.MIN_PLOT_VERTICES) {
    errors.push({ code: 'TOO_FEW_POINTS', message: 'A plot needs at least 3 corners.' })
  }
  if (points.length > LIMITS.MAX_PLOT_VERTICES) {
    errors.push({
      code: 'TOO_MANY_POINTS',
      message: `A plot can have at most ${LIMITS.MAX_PLOT_VERTICES} corners.`,
    })
  }
  if (points.some((p) => !isFiniteNumber(p.x) || !isFiniteNumber(p.y))) {
    errors.push({ code: 'BAD_COORDINATE', message: 'Every corner needs numeric X and Y values.' })
    return { errors, warnings, area: 0 }
  }
  if (points.some((p) => Math.abs(p.x) > LIMITS.MAX_COORDINATE_M || Math.abs(p.y) > LIMITS.MAX_COORDINATE_M)) {
    errors.push({
      code: 'COORDINATE_RANGE',
      message: `Coordinates must be within ±${LIMITS.MAX_COORDINATE_M.toLocaleString()} m.`,
    })
  }
  if (errors.length) return { errors, warnings, area: 0 }

  let duplicate = false
  let tiny = false
  for (let i = 0; i < points.length; i += 1) {
    const d = distance(points[i], points[(i + 1) % points.length])
    if (d < 1e-6) duplicate = true
    else if (d < 0.3) tiny = true
  }
  if (duplicate) {
    errors.push({ code: 'DUPLICATE_POINT', message: 'Two neighbouring corners are at the same position.' })
  }
  if (tiny) {
    warnings.push({ code: 'TINY_EDGE', message: 'Some sides are shorter than 0.3 m; check the corners.' })
  }

  const area = polygonArea(points)
  if (selfIntersections(points).length > 0) {
    errors.push({
      code: 'SELF_INTERSECTION',
      message: 'The plot outline crosses itself. Drag the highlighted corners to untangle it.',
    })
  } else if (area < 1e-6) {
    errors.push({ code: 'ZERO_AREA', message: 'The plot has no area. Move the corners apart.' })
  }

  if (!errors.length && area < LIMITS.MIN_PLOT_AREA_SQM) {
    warnings.push({
      code: 'SMALL_PLOT',
      message: `Plots under ${LIMITS.MIN_PLOT_AREA_SQM} m² rarely fit a full programme.`,
    })
  }

  const setback = plot?.setback
  if (!isFiniteNumber(setback) || setback < 0 || setback > LIMITS.MAX_SETBACK_M) {
    errors.push({
      code: 'BAD_SETBACK',
      message: `Setback must be between 0 and ${LIMITS.MAX_SETBACK_M} m.`,
    })
  }
  return { errors, warnings, area }
}

export function validateProgramme(rooms, entrance, floors = 1) {
  const errors = []
  const warnings = []
  const known = new Set(ROOM_TYPES.map((t) => t.value))

  if (!rooms.length) errors.push({ code: 'NO_ROOMS', message: 'Add at least one room.' })
  if (rooms.length > LIMITS.MAX_ROOM_ENTRIES) {
    errors.push({
      code: 'TOO_MANY_ENTRIES',
      message: `At most ${LIMITS.MAX_ROOM_ENTRIES} room rows are allowed.`,
    })
  }

  let total = 0
  rooms.forEach((r, index) => {
    const label = `Row ${index + 1}`
    if (!known.has(r.type)) errors.push({ code: 'BAD_TYPE', message: `${label}: choose a room type.` })
    if (!Number.isInteger(r.count) || r.count < 1 || r.count > LIMITS.MAX_ROOM_COUNT) {
      errors.push({
        code: 'BAD_COUNT',
        message: `${label}: count must be a whole number from 1 to ${LIMITS.MAX_ROOM_COUNT}.`,
      })
    } else {
      total += r.count
    }
    if (!isFiniteNumber(r.min_area) || r.min_area <= 0 || r.min_area > LIMITS.MAX_ROOM_AREA_SQFT) {
      errors.push({ code: 'BAD_AREA', message: `${label}: enter an area in sq ft greater than 0.` })
    }
    for (const field of ['min_width', 'min_length']) {
      const v = r[field]
      if (v !== undefined && v !== null && v !== '') {
        if (!isFiniteNumber(v) || v <= 0 || v > LIMITS.MAX_ROOM_DIMENSION_FT) {
          errors.push({ code: 'BAD_DIMENSION', message: `${label}: ${field.replace('_', ' ')} must be in feet, above 0.` })
        }
      }
    }
    if (r.zone && !ZONES.includes(r.zone)) {
      errors.push({ code: 'BAD_ZONE', message: `${label}: unknown zone.` })
    }
  })

  if (total > LIMITS.MAX_ROOMS_TOTAL) {
    errors.push({
      code: 'TOO_MANY_ROOMS',
      message: `At most ${LIMITS.MAX_ROOMS_TOTAL} rooms in total (currently ${total}).`,
    })
  }

  const w = entrance?.width
  if (!isFiniteNumber(w) || w <= 0 || w > LIMITS.MAX_ENTRANCE_WIDTH_M) {
    errors.push({
      code: 'BAD_ENTRANCE',
      message: `Entrance width must be between 0 and ${LIMITS.MAX_ENTRANCE_WIDTH_M} m.`,
    })
  } else if (w > LIMITS.MAX_ENTRANCE_WIDTH_USEFUL_M) {
    warnings.push({
      code: 'WIDE_ENTRANCE',
      message: `Entrances wider than ${LIMITS.MAX_ENTRANCE_WIDTH_USEFUL_M} m are reduced to ${LIMITS.MAX_ENTRANCE_WIDTH_USEFUL_M} m.`,
    })
  }
  if (floors === 2 && rooms.length) {
    errors.push(...floorProblems(rooms))
    warnings.push(...floorNotes(rooms))
  }
  if (!rooms.some((r) => r.type === 'living' && (floors === 1 || floorOf(r) === 0))) {
    warnings.push({ code: 'NO_LIVING', message: 'There is no living room in the programme.' })
  }
  return { errors, warnings, totalRooms: total }
}

function floorProblems(rooms) {
  const upstairs = roomsOnFloor(rooms, 1)
  const has = (kinds) => upstairs.some((r) => kinds.includes(r.type))
  const out = []
  if (!upstairs.length) out.push({ code: 'NO_UPPER_ROOMS', message: 'Put at least one room on the first floor, or choose one floor.' })
  if (!roomsOnFloor(rooms, 0).length) out.push({ code: 'NO_GROUND_ROOMS', message: 'Put at least one room on the ground floor.' })
  if (has(['bedroom', 'master_bedroom']) && !has(['toilet', 'bathroom'])) {
    out.push({ code: 'UPPER_TOILET', message: 'The first floor has bedrooms: add a toilet up there too.' })
  }
  return out
}

/** What the engine will do differently upstairs than asked. */
function floorNotes(rooms) {
  const upstairs = roomsOnFloor(rooms, 1)
  const count = (kinds) => upstairs.reduce((sum, r) => sum + (kinds.includes(r.type) ? Number(r.count) || 0 : 0), 0)
  const toilets = count(['toilet', 'bathroom'])
  if (!count(['master_bedroom']) || toilets !== 1 || count(['bedroom', 'master_bedroom']) <= 1) return []
  return [{
    code: 'UPPER_NO_MASTER',
    message: 'The first floor has one toilet for several bedrooms, so the master bedroom is planned as an ordinary bedroom. Add a second toilet up there to give it its own.',
  }]
}

/** Build the request body for POST /api/v1/layouts/generate from a project. */
export function buildGenerateRequest(project) {
  const clean = (r) => {
    const out = {
      type: r.type,
      count: r.count,
      min_area: r.min_area,
    }
    for (const field of ['min_width', 'min_length']) {
      if (typeof r[field] === 'number' && r[field] > 0) out[field] = r[field]
    }
    if (r.zone) out.zone = r.zone
    if (typeof r.exterior_wall_required === 'boolean') out.exterior_wall_required = r.exterior_wall_required
    return out
  }
  const two = floorCount(project.preferences) === 2
  const ground = two ? roomsOnFloor(project.rooms, 0) : project.rooms
  return {
    plot: {
      points: project.plot.points.map((p) => ({
        x: Math.round(p.x * 1000) / 1000,
        y: Math.round(p.y * 1000) / 1000,
      })),
      facing: project.plot.roadSide,
      road_side: 'front',
      setback: project.plot.setback,
    },
    rooms: ground.map(clean),
    ...(two ? { upper_rooms: roomsOnFloor(project.rooms, 1).map(clean) } : {}),
    entrance: { side: project.entrance.side, width: project.entrance.width },
    preferences: {
      parking: project.rooms.some((r) => r.type === 'parking') || !!project.preferences.parking,
      ventilation_priority: !!project.preferences.ventilation_priority,
      natural_light_priority: !!project.preferences.natural_light_priority,
      staircase: two || project.preferences.staircase !== false,     // the way upstairs
      vastu: project.preferences.vastu === true,
      ...(project.preferences.spaciousness ? { spaciousness: project.preferences.spaciousness } : {}),
      ...(project.preferences.living_dining ? { living_dining: project.preferences.living_dining } : {}),
    },
    candidate_count: project.candidateCount,
  }
}

export function validateProject(project) {
  const plot = validatePlot(project.plot)
  const programme = validateProgramme(project.rooms, project.entrance, floorCount(project.preferences))
  return {
    plot,
    programme,
    ok: plot.errors.length === 0 && programme.errors.length === 0,
  }
}
