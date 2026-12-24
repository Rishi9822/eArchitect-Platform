import { useCallback, useEffect, useRef, useState } from 'react'
import { editLayout, generateLayout } from '../api/engine.js'
import { isAbort } from '../api/client.js'
import { buildGenerateRequest } from '../lib/validation.js'

/**
 * Drives one layout generation at a time. Starting a new run cancels the
 * previous one; unmounting cancels any in-flight request.
 */
export function useGenerate() {
  const [state, setState] = useState({ status: 'idle', task: null, result: null, error: null, elapsedMs: 0 })
  const controllerRef = useRef(null)
  const timerRef = useRef(null)

  const stopTimer = () => {
    if (timerRef.current) clearInterval(timerRef.current)
    timerRef.current = null
  }

  const cancel = useCallback(() => {
    controllerRef.current?.abort()
    stopTimer()
    setState((s) => (s.status === 'loading' ? { ...s, status: 'idle', elapsedMs: 0 } : s))
  }, [])

  const start = useCallback(async (task, call) => {
    controllerRef.current?.abort()
    stopTimer()
    const controller = new AbortController()
    controllerRef.current = controller
    const started = Date.now()
    setState((s) => ({ status: 'loading', task, result: s.result, error: null, elapsedMs: 0 }))
    timerRef.current = setInterval(() => {
      setState((s) => (s.status === 'loading' ? { ...s, elapsedMs: Date.now() - started } : s))
    }, 250)
    try {
      const result = await call(controller.signal)
      if (controller.signal.aborted) return null
      stopTimer()
      setState({ status: 'success', task, result, error: null, elapsedMs: Date.now() - started })
      return result
    } catch (error) {
      stopTimer()
      if (isAbort(error)) return null
      setState((s) => ({ status: 'error', task, result: s.result, error, elapsedMs: Date.now() - started }))
      return null
    }
  }, [])

  const run = useCallback(
    (project) => start('generate', (signal) => generateLayout(buildGenerateRequest(project), { signal })),
    [start],
  )

  /** Reopen the plan saved with a project; the engine completes and checks it. */
  const restore = useCallback(
    (plan) => start('restore', (signal) => editLayout(buildGenerateRequest(plan.inputs), plan, { kind: 'check' }, { signal })),
    [start],
  )

  useEffect(
    () => () => {
      controllerRef.current?.abort()
      stopTimer()
    },
    [],
  )

  return { ...state, run, restore, cancel }
}
