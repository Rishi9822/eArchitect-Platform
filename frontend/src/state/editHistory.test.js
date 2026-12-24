import { describe, expect, it } from 'vitest'
import { MAX_STEPS, currentStep, emptyHistory, historyReducer } from './editHistory.js'

const step = (id, options = null) => ({ candidate: { id }, options })
const run = (...actions) => actions.reduce(historyReducer, emptyHistory)
const push = (id) => ({ type: 'push', step: step(id) })
const shown = (h) => currentStep(h)?.candidate.id ?? null

describe('historyReducer', () => {
  it('undoes back to the generated plan and redoes', () => {
    let h = run(push('a'), push('b'), { type: 'undo' })
    expect(shown(h)).toBe('a')
    h = historyReducer(historyReducer(h, { type: 'undo' }), { type: 'undo' })
    expect(shown(h)).toBeNull()
    expect(shown([{ type: 'redo' }, { type: 'redo' }, { type: 'redo' }].reduce(historyReducer, h))).toBe('b')
  })
  it('a new change after undo drops the undone one', () => {
    const h = run(push('a'), push('b'), { type: 'undo' }, push('c'), { type: 'redo' })
    expect(h.steps.map((s) => s.candidate.id)).toEqual(['a', 'c'])
  })
  it('chooses between arrangements without adding steps', () => {
    const options = [{ id: 'x' }, { id: 'y' }]
    const h = run({ type: 'push', step: step('x', options) }, { type: 'choose', option: 1 })
    expect(shown(h)).toBe('y')
    expect(h.steps).toHaveLength(1)
    expect(historyReducer(h, { type: 'choose', option: 7 })).toBe(h)
  })
  it('locks, unlocks and keeps locks through a reset', () => {
    const h = run({ type: 'lock', ids: ['a', 'b'], locked: true }, { type: 'lock', ids: ['b', 'c'], locked: true }, { type: 'lock', ids: ['a'], locked: false }, push('p'), { type: 'reset' })
    expect(h.locked).toEqual(['b', 'c'])
    expect(shown(h)).toBeNull()
  })
  it('keeps a limited number of steps', () => {
    const h = run(...Array.from({ length: MAX_STEPS + 5 }, (_, i) => push(i)))
    expect(h.steps).toHaveLength(MAX_STEPS)
    expect(shown(h)).toBe(MAX_STEPS + 4)
  })
})
