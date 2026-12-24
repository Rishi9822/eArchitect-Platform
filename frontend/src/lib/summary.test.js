import { describe, expect, it } from 'vitest'
import { PROGRAMME_PRESETS, defaultProject, room } from './presets.js'
import { describeRooms, estimateFit, matchingPreset } from './summary.js'

describe('matchingPreset', () => {
  it('recognises every house size, whatever the order and the areas', () => {
    for (const p of PROGRAMME_PRESETS) expect(matchingPreset(p.build().reverse().map((r) => ({ ...r, min_area: 99 })))).toBe(p.id)
  })

  it('counts rooms of one kind together and notices a change', () => {
    const rooms = PROGRAMME_PRESETS[1].build()
    const split = rooms.flatMap((r) => (r.type === 'bedroom' ? [room('bedroom', 1, 120), room('bedroom', 1, 120)] : [r]))
    expect(matchingPreset(split)).toBe('2bhk')
    expect(matchingPreset([...rooms, room('study', 1, 80)])).toBeNull()
    expect(matchingPreset([])).toBeNull()
  })
})

describe('describeRooms', () => {
  it('names the rooms in plain words', () => {
    expect(describeRooms([room('living', 1, 1), room('master_bedroom', 1, 1), room('bedroom', 2, 1), room('toilet', 2, 1)]))
      .toMatch(/^3 bedrooms, living room, 2 × toilet/)
    expect(describeRooms([])).toBe('')
  })
})

describe('estimateFit', () => {
  const square = (side) => [{ x: 0, y: 0 }, { x: side, y: 0 }, { x: side, y: side }, { x: 0, y: side }]
  const on = (side, change = {}) => {
    const p = defaultProject()
    return estimateFit({ ...p, ...change, plot: { ...p.plot, points: square(side), setback: 1 } })
  }

  it('takes the setback off the plot', () => {
    expect(on(20).buildable).toBeCloseTo(18 * 18)
  })

  it('goes from roomy to over as the plot shrinks', () => {
    expect([on(20).level, on(6).level]).toEqual(['roomy', 'over'])
  })

  it('counts the car bay and the staircase', () => {
    const base = defaultProject().preferences
    const plain = on(20, { preferences: { ...base, staircase: false } }).needed
    expect(on(20, { preferences: { ...base, staircase: true, parking: true } }).needed).toBeCloseTo(plain + 27.5)
  })

  it('survives unfinished input', () => {
    const p = defaultProject()
    const fit = estimateFit({ ...p, plot: { ...p.plot, points: [], setback: Number.NaN }, rooms: [room('living', Number.NaN, Number.NaN)] })
    expect(fit.level).toBe('over')
    expect(fit.buildable).toBe(0)
  })
})
