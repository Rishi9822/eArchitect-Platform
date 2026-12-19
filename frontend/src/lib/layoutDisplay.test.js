import { describe, expect, it } from 'vitest'
import { adjacencyChecks } from './layoutDisplay.js'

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
