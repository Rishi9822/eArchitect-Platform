import { describe, expect, it } from 'vitest'
import { PLOT_PRESETS, defaultProject, room } from './presets.js'
import { buildGenerateRequest, validatePlot, validateProgramme, validateProject } from './validation.js'

const goodPlot = { points: PLOT_PRESETS[0].points, roadSide: 'south', setback: 1.5 }
const codes = (r) => r.errors.map((e) => e.code)

describe('validatePlot', () => {
  it('accepts every preset', () => {
    for (const p of PLOT_PRESETS) {
      expect(validatePlot({ points: p.points, roadSide: 'south', setback: 1 }).errors, p.label).toEqual([])
    }
  })

  it('rejects too few / too many corners', () => {
    expect(codes(validatePlot({ ...goodPlot, points: goodPlot.points.slice(0, 2) }))).toContain('TOO_FEW_POINTS')
    const many = Array.from({ length: 201 }, (_, i) => ({ x: i, y: i % 2 }))
    expect(codes(validatePlot({ ...goodPlot, points: many }))).toContain('TOO_MANY_POINTS')
  })

  it('rejects non-finite and out-of-range coordinates', () => {
    expect(codes(validatePlot({ ...goodPlot, points: [{ x: NaN, y: 0 }, { x: 1, y: 0 }, { x: 1, y: 1 }] }))).toContain('BAD_COORDINATE')
    expect(codes(validatePlot({ ...goodPlot, points: [{ x: 0, y: 0 }, { x: 99999, y: 0 }, { x: 1, y: 1 }] }))).toContain('COORDINATE_RANGE')
  })

  it('rejects duplicate neighbours, zero area and self-crossing outlines', () => {
    expect(codes(validatePlot({ ...goodPlot, points: [{ x: 0, y: 0 }, { x: 0, y: 0 }, { x: 5, y: 5 }, { x: 0, y: 5 }] }))).toContain('DUPLICATE_POINT')
    expect(codes(validatePlot({ ...goodPlot, points: [{ x: 0, y: 0 }, { x: 5, y: 0 }, { x: 10, y: 0 }] }))).toContain('ZERO_AREA')
    const bow = [{ x: 0, y: 0 }, { x: 10, y: 10 }, { x: 10, y: 0 }, { x: 0, y: 10 }]
    expect(codes(validatePlot({ ...goodPlot, points: bow }))).toContain('SELF_INTERSECTION')
  })

  it('validates the setback range', () => {
    expect(codes(validatePlot({ ...goodPlot, setback: -1 }))).toContain('BAD_SETBACK')
    expect(codes(validatePlot({ ...goodPlot, setback: 101 }))).toContain('BAD_SETBACK')
    expect(codes(validatePlot({ ...goodPlot, setback: NaN }))).toContain('BAD_SETBACK')
  })

  it('warns about very small plots without blocking', () => {
    const tiny = { ...goodPlot, points: [{ x: 0, y: 0 }, { x: 5, y: 0 }, { x: 5, y: 5 }, { x: 0, y: 5 }] }
    const r = validatePlot(tiny)
    expect(r.errors).toEqual([])
    expect(r.warnings.map((w) => w.code)).toContain('SMALL_PLOT')
  })
})

describe('validateProgramme', () => {
  const ent = { side: 'front', width: 1.2 }
  it('accepts the default programme', () => {
    expect(validateProgramme(defaultProject().rooms, ent).errors).toEqual([])
  })
  it('requires rooms and enforces counts, areas and totals', () => {
    expect(codes(validateProgramme([], ent))).toContain('NO_ROOMS')
    expect(codes(validateProgramme([room('bedroom', 0, 100)], ent))).toContain('BAD_COUNT')
    expect(codes(validateProgramme([room('bedroom', 1.5, 100)], ent))).toContain('BAD_COUNT')
    expect(codes(validateProgramme([room('bedroom', 1, 0)], ent))).toContain('BAD_AREA')
    expect(codes(validateProgramme([room('bedroom', 1, NaN)], ent))).toContain('BAD_AREA')
    expect(codes(validateProgramme([room('mansion', 1, 100)], ent))).toContain('BAD_TYPE')
    const lots = [room('bedroom', 20, 100), room('toilet', 20, 40), room('store', 1, 30)]
    expect(codes(validateProgramme(lots, ent))).toContain('TOO_MANY_ROOMS')
  })
  it('validates the entrance and warns on wide ones', () => {
    expect(codes(validateProgramme([room('living', 1, 100)], { side: 'front', width: 0 }))).toContain('BAD_ENTRANCE')
    expect(validateProgramme([room('living', 1, 100)], { side: 'front', width: 3 }).warnings.map((w) => w.code)).toContain('WIDE_ENTRANCE')
  })
})

describe('buildGenerateRequest', () => {
  it('maps the project to the engine contract', () => {
    const p = defaultProject()
    const req = buildGenerateRequest(p)
    expect(req.plot.facing).toBe('south')
    expect(req.plot.road_side).toBe('front')
    expect(req.plot.points).toHaveLength(p.plot.points.length)
    expect(req.rooms[0]).toEqual({ type: 'living', count: 1, min_area: 160 })
    expect(req.rooms.every((r) => !('key' in r))).toBe(true)
    expect(req.entrance).toEqual({ side: 'front', width: 1.2 })
    expect(req.candidate_count).toBe(3)
  })
  it('turns parking on when a parking room is requested', () => {
    const p = defaultProject()
    p.rooms.push(room('parking', 1, 180))
    expect(buildGenerateRequest(p).preferences.parking).toBe(true)
  })
  it('rounds coordinates and drops empty optional fields', () => {
    const p = defaultProject()
    p.plot.points[0] = { x: 0.1 + 0.2, y: 1 / 3 }
    p.rooms[0].min_width = undefined
    const req = buildGenerateRequest(p)
    expect(req.plot.points[0]).toEqual({ x: 0.3, y: 0.333 })
    expect('min_width' in req.rooms[0]).toBe(false)
  })
  it('validateProject ties both checks together', () => {
    expect(validateProject(defaultProject()).ok).toBe(true)
    const p = defaultProject()
    p.rooms = []
    expect(validateProject(p).ok).toBe(false)
  })
})
