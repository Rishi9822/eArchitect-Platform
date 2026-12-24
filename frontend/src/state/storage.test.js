import { describe, expect, it } from 'vitest'
import { defaultProject } from '../lib/presets.js'
import { MAX_IMPORT_BYTES, projectStore, sanitizeProject } from './storage.js'
import { projectReducer } from './projectReducer.js'

describe('sanitizeProject', () => {
  it('keeps a valid project and gives rooms fresh keys', () => {
    const p = defaultProject('A')
    const clean = sanitizeProject(p)
    expect(clean.name).toBe('A')
    expect(clean.plot.points).toEqual(p.plot.points)
    expect(clean.rooms).toHaveLength(p.rooms.length)
  })
  it('keeps known room-size choices and drops others', () => {
    const p = defaultProject()
    for (const size of ['auto', 'standard', 'generous']) {
      p.preferences.spaciousness = size
      expect(sanitizeProject(p).preferences.spaciousness).toBe(size)
    }
    p.preferences.spaciousness = 'enormous'
    expect(sanitizeProject(p).preferences.spaciousness).toBeUndefined()
  })
  it('rejects garbage and projects with < 3 usable points', () => {
    expect(sanitizeProject(null)).toBeNull()
    expect(sanitizeProject('x')).toBeNull()
    expect(sanitizeProject({ plot: { points: [{ x: 1, y: 1 }] } })).toBeNull()
    expect(sanitizeProject({ plot: { points: [{ x: NaN, y: 1 }, { x: 1, y: 1 }, { x: 2, y: 2 }] } })).toBeNull()
  })
  it('clamps hostile values and drops unknown fields/room types', () => {
    const raw = defaultProject()
    raw.id = '../../etc/passwd'
    raw.name = 'x'.repeat(500)
    raw.plot.setback = 1e9
    raw.plot.points = Array.from({ length: 500 }, (_, i) => ({ x: i * 1e9, y: -1e9 }))
    raw.rooms = [{ type: 'bedroom', count: 9999, min_area: -5, evil: '<script>' }, { type: '__proto__', count: 1, min_area: 1 }]
    raw.candidateCount = 99
    const clean = sanitizeProject(raw)
    expect(clean.id).toMatch(/^p_/)
    expect(clean.name).toHaveLength(80)
    expect(clean.plot.setback).toBe(100)
    expect(clean.plot.points).toHaveLength(200)
    expect(Math.max(...clean.plot.points.map((p) => Math.abs(p.x)))).toBeLessThanOrEqual(10000)
    expect(clean.rooms).toHaveLength(1)
    expect(clean.rooms[0]).not.toHaveProperty('evil')
    expect(clean.rooms[0].count).toBe(20)
    expect(clean.rooms[0].min_area).toBe(1)
    expect(clean.candidateCount).toBe(3)
  })
})

describe('sanitizeProject: staircase, Vastu and the saved plan', () => {
  const plan = () => {
    const { plot, rooms, entrance, preferences, candidateCount } = defaultProject()
    const ring = [{ x: 0, y: 0 }, { x: 4, y: 0 }, { x: 4, y: 3 }]
    return {
      rooms: [{ id: 'living_0', type: 'living', polygon: ring }, { id: 'staircase_0', type: 'staircase', polygon: ring }],
      spaciousness: 'fill', added_rooms: ['living_0', 'ghost'], inputs: { plot, rooms, entrance, preferences, candidateCount },
    }
  }
  const saved = (change) => {
    const savedPlan = plan()
    change?.(savedPlan)
    return sanitizeProject({ ...defaultProject(), savedPlan }).savedPlan
  }

  it('plans a staircase unless switched off, and Vastu only when switched on', () => {
    const p = defaultProject()
    expect(sanitizeProject({ ...p, preferences: {} }).preferences).toMatchObject({ staircase: true, vastu: false })
    expect(sanitizeProject({ ...p, preferences: { staircase: false, vastu: true } }).preferences).toMatchObject({ staircase: false, vastu: true })
    expect(sanitizeProject({ ...p, preferences: { vastu: 'yes' } }).preferences.vastu).toBe(false)
  })
  it('keeps a sound plan and drops what does not belong to it', () => {
    const out = saved((p) => { p.evil = 1; p.rooms[0].polygon[0].z = 5 })
    expect(out.rooms).toHaveLength(2)
    expect(out.added_rooms).toEqual(['living_0'])
    expect(out).not.toHaveProperty('evil')
    expect(out.rooms[0].polygon[0]).toEqual({ x: 0, y: 0 })
    expect(out.inputs.plot.points).toEqual(plan().inputs.plot.points)
  })
  it.each([
    ['markup in an id', (p) => { p.rooms[0].id = '<img onerror=1>' }],
    ['an id twice', (p) => { p.rooms[1].id = 'living_0' }],
    ['an unknown type', (p) => { p.rooms[0].type = 'constructor' }],
    ['a corner that is no number', (p) => { p.rooms[0].polygon[1].x = '4' }],
    ['a far-away corner', (p) => { p.rooms[0].polygon[1].x = 1e9 }],
    ['too many rooms', (p) => { p.rooms = Array.from({ length: 61 }, (_, i) => ({ ...p.rooms[0], id: `r${i}` })) }],
    ['no inputs', (p) => { delete p.inputs }],
  ])('drops a plan with %s but keeps the project', (_, change) => {
    expect(saved(change)).toBeNull()
  })
})

describe('projectStore', () => {
  it('saves, lists, gets, duplicates and removes', () => {
    const p = defaultProject('One')
    expect(projectStore.save(p).ok).toBe(true)
    expect(projectStore.list().map((x) => x.name)).toEqual(['One'])
    expect(projectStore.get(p.id).name).toBe('One')
    const dup = projectStore.duplicate(p.id)
    expect(dup.ok).toBe(true)
    expect(dup.project.id).not.toBe(p.id)
    expect(dup.project.name).toBe('One (copy)')
    expect(projectStore.remove(p.id).ok).toBe(true)
    expect(projectStore.get(p.id)).toBeNull()
  })
  it('survives corrupted storage', () => {
    localStorage.setItem('earchitect.projects.v1', '{not json')
    expect(projectStore.list()).toEqual([])
    localStorage.setItem('earchitect.projects.v1', '{"a":1}')
    expect(projectStore.list()).toEqual([])
  })
  it('reports a full browser store instead of throwing', () => {
    const original = Storage.prototype.setItem
    Storage.prototype.setItem = () => {
      throw new DOMException('full', 'QuotaExceededError')
    }
    try {
      const res = projectStore.save(defaultProject())
      expect(res.ok).toBe(false)
      expect(res.error).toMatch(/full/)
    } finally {
      Storage.prototype.setItem = original
    }
  })
  it('round-trips export → import with a fresh id', () => {
    const p = defaultProject('Shared')
    const res = projectStore.importText(projectStore.exportText(p))
    expect(res.ok).toBe(true)
    expect(res.project.id).not.toBe(p.id)
    expect(res.project.name).toBe('Shared')
  })
  it('rejects bad import files', () => {
    expect(projectStore.importText('nope').ok).toBe(false)
    expect(projectStore.importText('{}').ok).toBe(false)
    expect(projectStore.importText('x'.repeat(MAX_IMPORT_BYTES + 1)).ok).toBe(false)
    expect(projectStore.importText(5).ok).toBe(false)
  })
})

describe('projectReducer', () => {
  const base = defaultProject()
  it('moves, inserts and removes corners within limits', () => {
    let s = projectReducer(base, { type: 'plot/movePoint', index: 0, x: 1, y: 2 })
    expect(s.plot.points[0]).toEqual({ x: 1, y: 2 })
    s = projectReducer(s, { type: 'plot/insertPoint', index: 1, x: 5, y: 5 })
    expect(s.plot.points).toHaveLength(base.plot.points.length + 1)
    s = projectReducer(s, { type: 'plot/removePoint', index: 1 })
    expect(s.plot.points).toHaveLength(base.plot.points.length)
    const tri = { ...base, plot: { ...base.plot, points: base.plot.points.slice(0, 3) } }
    expect(projectReducer(tri, { type: 'plot/removePoint', index: 0 })).toBe(tri)
  })
  it('caps insertion at the vertex limit', () => {
    const many = { ...base, plot: { ...base.plot, points: Array.from({ length: 200 }, (_, i) => ({ x: i, y: i })) } }
    expect(projectReducer(many, { type: 'plot/insertPoint', index: 1, x: 0, y: 0 })).toBe(many)
  })
  it('manages rooms and presets', () => {
    let s = projectReducer(base, { type: 'rooms/preset', id: '3bhk' })
    expect(s.rooms.length).toBeGreaterThan(base.rooms.length - 1)
    s = projectReducer(s, { type: 'rooms/add', roomType: 'study' })
    const added = s.rooms[s.rooms.length - 1]
    expect(added.type).toBe('study')
    s = projectReducer(s, { type: 'rooms/update', key: added.key, patch: { count: 2 } })
    expect(s.rooms.at(-1).count).toBe(2)
    s = projectReducer(s, { type: 'rooms/remove', key: added.key })
    expect(s.rooms.find((r) => r.key === added.key)).toBeUndefined()
  })
  it('ignores unknown actions', () => {
    expect(projectReducer(base, { type: 'nope' })).toBe(base)
  })
})
