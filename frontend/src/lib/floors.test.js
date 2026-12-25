import { describe, expect, it } from 'vitest'
import { compactPlan, parseLayoutResponse } from '../api/engine.js'
import { projectReducer } from '../state/projectReducer.js'
import { sanitizeProject } from '../state/storage.js'
import twoFloorResponse from '../test/fixtures/two_floor_response.json'
import { layoutResponse } from '../test/helpers.jsx'
import { planToDxf } from './dxf.js'
import { floorCount, floorView, houseTotals, joinFloors, roomsOnFloor, splitFloors } from './floors.js'
import { defaultProject, PROGRAMME_PRESETS } from './presets.js'
import { describeRooms, estimateFit } from './summary.js'
import { buildGenerateRequest, validateProject } from './validation.js'

const preset = (id) => PROGRAMME_PRESETS.find((p) => p.id === id).build()
const tally = (rooms) => Object.fromEntries(rooms.map((r) => [r.type, r.count]))
const twoFloors = (id = '3bhk') => projectReducer({ ...defaultProject(), rooms: preset(id) }, { type: 'floors/set', value: 2 })
const house = () => parseLayoutResponse(structuredClone(twoFloorResponse))

describe('the rooms of two floors', () => {
  it('keeps living, kitchen, one bedroom and one toilet downstairs', () => {
    const rooms = splitFloors(preset('3bhk'))
    expect(tally(roomsOnFloor(rooms, 0))).toEqual({ living: 1, dining: 1, kitchen: 1, bedroom: 1, toilet: 1 })
    expect(tally(roomsOnFloor(rooms, 1))).toEqual({ master_bedroom: 1, bedroom: 1, toilet: 2 })
    expect(new Set(rooms.map((r) => r.key)).size).toBe(rooms.length)
  })

  it('adds a toilet upstairs when the only one stays below', () => {
    const rooms = splitFloors(preset('1bhk'))
    expect(tally(roomsOnFloor(rooms, 1))).toEqual({ bedroom: 1, toilet: 1 })
  })

  it('never sends a car upstairs', () => {
    const rooms = [...preset('2bhk'), { key: 'p', type: 'parking', count: 1, min_area: 180, floor: 1 }]
    expect(roomsOnFloor(rooms, 0).some((r) => r.type === 'parking')).toBe(true)
  })

  it('joins rows that were only split apart', () => {
    const joined = joinFloors(splitFloors(preset('2bhk')))
    expect(tally(joined)).toEqual(tally(preset('2bhk')))
    expect(joined.every((r) => !('floor' in r))).toBe(true)
  })

  it('splits again after a new house size is chosen', () => {
    const project = projectReducer(twoFloors(), { type: 'rooms/preset', id: '2bhk' })
    expect(floorCount(project.preferences)).toBe(2)
    expect(roomsOnFloor(project.rooms, 1).length).toBeGreaterThan(0)
  })

  it('puts an added bedroom upstairs and an added kitchen downstairs', () => {
    let project = twoFloors()
    project = projectReducer(project, { type: 'rooms/add', roomType: 'bedroom' })
    project = projectReducer(project, { type: 'rooms/add', roomType: 'kitchen' })
    const [bedroom, kitchen] = project.rooms.slice(-2)
    expect(bedroom.floor).toBe(1)
    expect(kitchen.floor).toBeUndefined()
  })

  it('counts the same kind of room on two floors together in words', () => {
    expect(describeRooms(splitFloors(preset('2bhk')))).toBe('2 bedrooms, living room, dining, kitchen, 2 × toilet / bath')
  })
})

describe('the request and its checks', () => {
  it('sends the first floor apart and always with its staircase', () => {
    const project = twoFloors()
    project.preferences.staircase = false
    const body = buildGenerateRequest(project)
    expect(body.upper_rooms.map((r) => r.type).sort()).toEqual(['bedroom', 'master_bedroom', 'toilet'])
    expect(body.rooms.every((r) => !('floor' in r) && !('key' in r))).toBe(true)
    expect(body.preferences.staircase).toBe(true)
    expect(body.preferences).not.toHaveProperty('floors')
  })

  it('sends a one-floor house as before', () => {
    expect(buildGenerateRequest(defaultProject())).not.toHaveProperty('upper_rooms')
  })

  it('asks for a toilet beside bedrooms upstairs, and for rooms on both floors', () => {
    const project = twoFloors('2bhk')
    const codes = (rooms) => validateProject({ ...project, rooms }).programme.errors.map((e) => e.code)
    expect(codes(project.rooms)).toEqual([])
    expect(codes(project.rooms.filter((r) => !(r.type === 'toilet' && r.floor === 1)))).toContain('UPPER_TOILET')
    expect(codes(project.rooms.filter((r) => r.floor !== 1))).toContain('NO_UPPER_ROOMS')
    expect(codes(project.rooms.filter((r) => r.floor === 1))).toContain('NO_GROUND_ROOMS')
  })

  it('says when a master bedroom upstairs cannot have its own toilet', () => {
    const project = twoFloors('3bhk')
    const notes = (rooms) => validateProject({ ...project, rooms }).programme.warnings.map((w) => w.code)
    expect(notes(project.rooms)).not.toContain('UPPER_NO_MASTER')          // two toilets upstairs
    const one = project.rooms.map((r) => (r.type === 'toilet' && r.floor === 1 ? { ...r, count: 1 } : r))
    expect(notes(one)).toContain('UPPER_NO_MASTER')
    const alone = one.filter((r) => r.type !== 'bedroom' || r.floor !== 1)  // the master only
    expect(notes(alone)).not.toContain('UPPER_NO_MASTER')
  })

  it('judges the fit by the fuller floor, not by both together', () => {
    const one = { ...defaultProject(), rooms: preset('3bhk') }
    expect(estimateFit(twoFloors()).needed).toBeLessThan(estimateFit(one).needed)
  })

  it('remembers the floors of a saved project', () => {
    const clean = sanitizeProject(twoFloors())
    expect(clean.preferences.floors).toBe(2)
    expect(roomsOnFloor(clean.rooms, 1).length).toBeGreaterThan(0)
  })
})

describe('a house of two floors from the engine', () => {
  it('is read with its first floor and terraces', () => {
    const [candidate] = house().candidates
    expect(candidate.upper_floors).toHaveLength(1)
    expect(candidate.upper_floors[0].terraces.length).toBeGreaterThan(0)
    expect(candidate.upper_floors[0].doors.map((d) => d.type)).toContain('terrace')
    expect(houseTotals(candidate)).toMatchObject({ floors: 2, valid: true })
    expect(floorView(candidate, 1)).toMatchObject({ level: 1, below: candidate })
    expect(floorView(candidate, 0)).toBe(candidate)
  })

  it('refuses a first floor it cannot draw', () => {
    const data = structuredClone(twoFloorResponse)
    data.candidates[0].upper_floors[0].rooms[0].polygon = [{ x: 0, y: 0 }]
    expect(() => parseLayoutResponse(data)).toThrow(/first floor/)
  })

  it('sends and saves both floors, and only floors it can trust', () => {
    const [candidate] = house().candidates
    const plan = compactPlan(candidate)
    expect(plan.upper.rooms).toHaveLength(candidate.upper_floors[0].rooms.length)
    expect(compactPlan(plan)).toEqual(plan)                       // a saved plan stays as it is
    const project = twoFloors()
    const saved = sanitizeProject({ ...project, savedPlan: { ...plan, inputs: project } })
    expect(saved.savedPlan.upper).toEqual(plan.upper)
    const broken = { ...plan, upper: { ...plan.upper, rooms: [{ id: '<x>', type: 'bedroom', polygon: [] }] }, inputs: project }
    expect(sanitizeProject({ ...project, savedPlan: broken }).savedPlan).toBeNull()
  })

  it('is exported to DXF with the two floors side by side', () => {
    const r = house()
    const both = planToDxf(r, r.candidates[0], 'Two')
    expect(both).toContain('GROUND FLOOR PLAN')
    expect(both).toContain('FIRST FLOOR PLAN')
    expect(both).toContain('TERRACE')
    const one = layoutResponse()
    expect(planToDxf(one, parseLayoutResponse(one).candidates[0], 'One')).not.toContain('FIRST FLOOR')
  })
})
