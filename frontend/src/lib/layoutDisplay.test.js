import { describe, expect, it } from 'vitest'
import { addedSpacesNote, adjacencyChecks, hasSpareLand, layoutKind, leftOutWarnings, roomLabels, vastuChecks, withRoomNames, zoneOf } from './layoutDisplay.js'

const item = (pair, kind, satisfied, fraction = satisfied ? 1 : 0) => ({ pair, kind, satisfied, fraction, weight: 1 })

describe('adjacencyChecks', () => {
  it('words required, preferred and avoid rules in plain language', () => {
    const out = adjacencyChecks([
      item(['kitchen', 'dining'], 'required', true),
      item(['kitchen', 'toilet'], 'avoid', true),
      item(['toilet', 'corridor'], 'preferred', true),
    ])
    expect(out.map((c) => c.text)).toEqual([
      'Kitchen next to dining',
      'Kitchen kept away from toilet / bath',
      'Toilet / bath next to passage',
    ])
  })

  it('lists rules that are not met first, essential ones before the rest', () => {
    const out = adjacencyChecks([
      item(['living', 'corridor'], 'preferred', true),
      item(['kitchen', 'bedroom'], 'avoid', false),
      item(['kitchen', 'dining'], 'required', false),
      item(['living', 'dining'], 'required', true),
    ])
    expect(out.map((c) => [c.kind, c.ok])).toEqual([
      ['required', false],
      ['avoid', false],
      ['required', true],
      ['preferred', true],
    ])
  })

  it('marks a partly met rule', () => {
    const [c] = adjacencyChecks([item(['bedroom', 'toilet'], 'required', false, 0.5)])
    expect(c.ok).toBe(false)
    expect(c.partial).toBe(true)
  })

  it('ignores malformed input', () => {
    expect(adjacencyChecks(undefined)).toEqual([])
    expect(adjacencyChecks([null, { pair: ['a'] }, { pair: ['a', 'b'], kind: 'weird' }])).toEqual([])
  })
})

describe('leftOutWarnings / hasSpareLand', () => {
  const parking = { code: 'OPTIONAL_ROOM_OMITTED', details: { room_id: 'parking_0' } }
  const plan = (open, land, warnings = []) => ({ measurements: { open_land_area_sqm: open, site_buildable_area_sqm: land }, validation: { warnings } })

  it('reports rooms this option does without, once', () => {
    const stair = { code: 'STAIRCASE_OMITTED' }
    const c = plan(0, 100, [parking, stair, { code: 'SOMETHING_ELSE' }])
    expect(leftOutWarnings(c, [])).toEqual([parking, stair])
    expect(leftOutWarnings(c, [stair])).toEqual([parking])
    expect(leftOutWarnings({}, undefined)).toEqual([])
  })

  it('offers more rooms only when much land is left and nothing was left out', () => {
    expect(hasSpareLand(plan(60, 200))).toBe(true)
    expect(hasSpareLand(plan(30, 200))).toBe(false)
    expect(hasSpareLand(plan(12, 40))).toBe(false)
    expect(hasSpareLand(plan(60, 200, [parking]))).toBe(false)
    expect(hasSpareLand({})).toBe(false)
  })
})

describe('layoutKind / addedSpacesNote', () => {
  it('says whether the house follows the plot', () => {
    expect(layoutKind({ strategy: 'plot_bsp', variation: 'fill_rows_hub_mirror' })).toBe('Follows your plot’s shape · kitchen and dining side by side with the living room · mirrored')
    expect(layoutKind({ strategy: 'architect', variation: 'cols' })).toBe('Rectangular house · living on one side, bedrooms on the other')
    expect(layoutKind({ strategy: 'plot_bsp' })).toBe('Follows your plot’s shape')
    expect(layoutKind({ strategy: 'plot_bsp', variation: 'fill_spine_hub_mirror_alt2' })).toBe('Follows your plot’s shape · bedrooms on both sides of a hall · mirrored · rooms rearranged')
    expect(layoutKind({ strategy: 'plot_bsp', variation: 'fill_something_new' })).toBe('Follows your plot’s shape')
    expect(layoutKind({ strategy: 'plot_bsp', variation: 'free_rows_3' })).toBe('Follows your plot’s shape · living in front, bedrooms behind')
    expect(layoutKind({ strategy: 'plot_bsp', variation: 'free_spine_12_mirror_alt2' })).toBe('Follows your plot’s shape · bedrooms on both sides of a hall · mirrored · rooms rearranged')
  })

  it('names the side spaces the engine added', () => {
    const rooms = [{ id: 'a', type: 'store' }, { id: 'b', type: 'store' }, { id: 'c', type: 'verandah' }, { id: 'd', type: 'living' }]
    const note = addedSpacesNote({ rooms, added_rooms: ['a', 'b', 'c'] })
    expect(note).toMatch(/store.* ×2/)
    expect(note).toMatch(/verandah|sit-out/)
    expect(note).not.toMatch(/living/)
    expect(addedSpacesNote({ rooms })).toBe('')
  })
})

describe('zoneOf', () => {
  it('keeps the zone of a room, but shows passages and stairs as circulation', () => {
    expect(zoneOf({ type: 'study', zone: 'public' })).toBe('public')
    expect(zoneOf({ type: 'kitchen' })).toBe('service')
    expect(zoneOf({ type: 'corridor', zone: 'public' })).toBe('circulation')
    expect(zoneOf({ type: 'staircase', zone: 'public' })).toBe('circulation')
  })
})

describe('roomLabels', () => {
  it('numbers rooms the same whatever order the plan lists them in', () => {
    const rooms = ['bedroom_1', 'bedroom_0', 'bedroom_10', 'bedroom_2'].map((id) => ({ id, type: 'bedroom' }))
    const labels = roomLabels(rooms)
    expect(labels).toEqual({ bedroom_0: 'Bedroom 1', bedroom_1: 'Bedroom 2', bedroom_2: 'Bedroom 3', bedroom_10: 'Bedroom 4' })
    expect(roomLabels([...rooms].reverse())).toEqual(labels)
  })
})

describe('vastuChecks / withRoomNames', () => {
  it('lists what could be better first, in plain words', () => {
    const out = vastuChecks({
      rules: [
        { room_id: 'kitchen_0', type: 'kitchen', zone: 'SE', rating: 'ideal', ideal: ['SE', 'NW'], weight: 3 },
        { room_id: 'ENT001', type: 'entrance', zone: 'SW', rating: 'avoid', ideal: ['N', 'E'], weight: 2 },
        { room_id: 'x', type: 'store', zone: 'C', rating: 'nonsense' },
      ],
    }, { kitchen_0: 'Kitchen' })
    expect(out.map((c) => [c.name, c.zone, c.better])).toEqual([['Entrance', 'south-west', 'north or east'], ['Kitchen', 'south-east', '']])
    expect(vastuChecks(null, {})).toEqual([])
  })

  it('replaces room ids by labels and leaves other words alone', () => {
    const labels = { bedroom_0: 'Bedroom 1', passage_spine: 'Passage' }
    expect(withRoomNames("'bedroom_0' and passage_spine overlap in to_string", labels)).toBe('Bedroom 1 and Passage overlap in to_string')
    expect(withRoomNames(undefined, labels)).toBe('')
  })
})
