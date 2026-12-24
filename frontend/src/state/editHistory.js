// The steps of editing one plan, as a plain reducer (undo, redo, alternatives).
export const MAX_STEPS = 50

export const emptyHistory = Object.freeze({ steps: Object.freeze([]), index: -1, locked: Object.freeze([]) })

/** The edited plan, or null while the generated one is still unchanged. */
export const currentStep = (h) => h.steps[h.index] ?? null

export function historyReducer(h, action) {
  switch (action.type) {
    case 'push': {
      // A new change after "undo" drops the undone ones.
      const steps = [...h.steps.slice(0, h.index + 1), action.step].slice(-MAX_STEPS)
      return { ...h, steps, index: steps.length - 1 }
    }
    case 'replace':
      if (h.index < 0) return h
      return { ...h, steps: [...h.steps.slice(0, h.index), action.step], index: h.index }
    case 'choose': {
      const step = currentStep(h)
      const candidate = step?.options?.[action.option]
      if (!candidate) return h
      return { ...h, steps: h.steps.map((s, i) => (i === h.index ? { ...s, candidate } : s)) }
    }
    case 'undo':
      return h.index >= 0 ? { ...h, index: h.index - 1 } : h
    case 'redo':
      return h.index < h.steps.length - 1 ? { ...h, index: h.index + 1 } : h
    case 'reset':
      return { ...h, steps: [], index: -1 }
    case 'lock': {
      const rest = h.locked.filter((id) => !action.ids.includes(id))
      return { ...h, locked: action.locked ? [...rest, ...action.ids] : rest }
    }
    default:
      return h
  }
}
