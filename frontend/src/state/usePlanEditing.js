import { useCallback, useEffect, useRef, useState } from 'react'
import { isAbort } from '../api/client.js'
import { editLayout } from '../api/engine.js'
import { floorView } from '../lib/floors.js'
import { currentStep, emptyHistory, historyReducer } from './editHistory.js'

/**
 * Editing of the selected option. Every option keeps its own steps, so switching
 * between options loses nothing.
 *
 * @param request the request the options were generated from (not the current form,
 *                which may have changed since)
 * @param base    the selected option as generated
 */
export function usePlanEditing(request, base) {
  const [histories, setHistories] = useState({})
  const [status, setStatus] = useState({ busy: null, error: null })
  const controllerRef = useRef(null)
  const baseId = base?.id
  const history = histories[baseId] ?? emptyHistory
  const step = currentStep(history)
  const current = step?.candidate ?? base ?? null

  const update = useCallback((action) => {
    setHistories((all) => ({ ...all, [baseId]: historyReducer(all[baseId] ?? emptyHistory, action) }))
  }, [baseId])

  const stop = useCallback(() => {
    controllerRef.current?.abort()
    controllerRef.current = null
    setStatus({ busy: null, error: null })
  }, [])

  // An answer for another option, or after leaving the page, is of no use any more.
  useEffect(() => stop, [baseId, stop])

  const run = async (from, operation, { type = 'push', attempt = 0 } = {}) => {
    if (!request || !from) return false
    controllerRef.current?.abort()
    const controller = new AbortController()
    controllerRef.current = controller
    setStatus({ busy: operation.kind, error: null })
    try {
      const { candidates } = await editLayout(request, from, operation, { signal: controller.signal })
      if (controller.signal.aborted) return false
      const options = operation.kind === 'replan' ? candidates : null
      update({ type, step: { candidate: candidates[0], options, attempt, from, floor: operation.floor ?? 0 } })
      setStatus({ busy: null, error: null })
      return true
    } catch (error) {
      if (!isAbort(error) && !controller.signal.aborted) setStatus({ busy: null, error })
      return false
    }
  }

  const change = (action) => {
    stop()
    update(action)
  }

  // Which floor an operation is about; the engine needs to hear it only upstairs.
  const on = (floor) => (floor ? { floor } : {})
  // Locks are kept for the whole house; a floor is rearranged with its own.
  const lockedOn = (house, floor) => {
    const ids = new Set(floorView(house, floor)?.rooms.map((r) => r.id))
    return history.locked.filter((id) => ids.has(id))
  }

  return {
    current,
    edited: step !== null,
    /** The edited plan of any option, or null. */
    editedPlan: (id) => currentStep(histories[id] ?? emptyHistory)?.candidate ?? null,
    anyEdited: Object.values(histories).some((h) => currentStep(h) !== null),
    locked: history.locked,
    options: step?.options ?? null,
    canUndo: history.index >= 0,
    canRedo: history.index < history.steps.length - 1,
    busy: status.busy,
    error: status.error,
    optionsFloor: step?.floor ?? 0,
    moveWall: (wall, distance, floor = 0) => run(current, { kind: 'move_wall', ...on(floor), start: wall.start, end: wall.end, distance }),
    swap: (a, b, floor = 0) => run(current, { kind: 'swap_rooms', ...on(floor), room_a: a, room_b: b }),
    replan: (floor = 0) => run(current, { kind: 'replan', ...on(floor), locked: lockedOn(current, floor), attempt: 0 }),
    moreOptions: () => {
      const attempt = (step?.attempt ?? 0) + 1
      const floor = step?.floor ?? 0
      return run(step?.from, { kind: 'replan', ...on(floor), locked: lockedOn(step?.from, floor), attempt }, { type: 'replace', attempt })
    },
    choose: (option) => change({ type: 'choose', option }),
    undo: () => change({ type: 'undo' }),
    redo: () => change({ type: 'redo' }),
    reset: () => change({ type: 'reset' }),
    setLocked: (ids, locked) => update({ type: 'lock', ids, locked }),
    /** Forget everything: new options were generated. */
    clear: useCallback(() => { stop(); setHistories({}) }, [stop]),
  }
}
