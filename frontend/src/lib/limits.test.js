import { describe, expect, it } from 'vitest'
import { ENTRANCE_SIDES, entranceSideCompass, entranceSideLabel } from './limits.js'

describe('entranceSideCompass', () => {
  it('front is the road side', () => {
    for (const road of ['north', 'east', 'south', 'west']) {
      expect(entranceSideCompass('front', road)).toBe(road)
    }
  })

  it('left/right are seen from inside the house looking at the road', () => {
    // road in the south: standing inside looking south, right is west and left is east
    expect(entranceSideCompass('right', 'south')).toBe('west')
    expect(entranceSideCompass('left', 'south')).toBe('east')
    expect(entranceSideCompass('back', 'south')).toBe('north')
    // road in the north: right is east
    expect(entranceSideCompass('right', 'north')).toBe('east')
    expect(entranceSideCompass('left', 'west')).toBe('south')
  })

  it('returns null for unknown input', () => {
    expect(entranceSideCompass('front', 'up')).toBeNull()
    expect(entranceSideCompass('top', 'north')).toBeNull()
  })
})

describe('entranceSideLabel', () => {
  it('names every side with its compass direction', () => {
    expect(ENTRANCE_SIDES.map((s) => entranceSideLabel(s, 'south'))).toEqual([
      'Front (road side) - south side',
      'Left - east side',
      'Right - west side',
      'Back - north side',
    ])
  })
})
