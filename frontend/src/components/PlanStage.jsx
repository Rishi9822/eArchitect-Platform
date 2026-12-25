// Where a plan is shown: the 3D model, or the drawing. The drawing is always
// there, out of sight while 3D is up, so that exports and printing keep working.
import { Component, lazy, Suspense, useEffect, useRef, useState } from 'react'
import { deviceQuality, prefersReducedMotion } from '../lib/scene/quality.js'
import LayoutViewer from './LayoutViewer.jsx'
import { loadScene } from './scene/loadScene.js'
import { Alert, Button, Spinner } from './ui.jsx'

const Scene3D = lazy(loadScene)
const PlanAssembly2D = lazy(() => import('./scene/PlanAssembly2D.jsx'))

/** Which options of which result have been assembled already: once is enough. */
const assembled = new WeakMap()

class SceneBoundary extends Component {
  state = { failed: false }

  static getDerivedStateFromError() {
    return { failed: true }
  }

  componentDidCatch(error) {
    console.error('3D view failed', error)
    this.props.onError()
  }

  render() {
    return this.state.failed ? null : this.props.children
  }
}

const VIEWS = [['3d', '3D model'], ['2d', '2D plan']]

/**
 * @param fresh true when `result` has just been generated, so it is assembled on screen
 * @param edit  set while the plan is edited, which happens on the drawing
 */
export default function PlanStage({ result, candidate, units, svgRef, edit = null, fresh = false }) {
  const [failed, setFailed] = useState(false)
  const can3d = !failed && deviceQuality().tier !== 'none'
  const reducedMotion = prefersReducedMotion()
  const [, setAssembledCount] = useState(0)
  const [replaying, setReplaying] = useState(false)
  const [view, setView] = useState(fresh && can3d && !edit ? '3d' : '2d')
  const [fromPlan, setFromPlan] = useState(false)
  const sceneRef = useRef(null)
  const stageRef = useRef(null)
  const scrolled = useRef(null)

  // A newly generated result is shown in 3D; editing needs the drawing.
  const [before, setBefore] = useState({ result, editing: !!edit })
  if (before.result !== result || before.editing !== !!edit) {
    setBefore({ result, editing: !!edit })
    if (before.result !== result && fresh && can3d) {
      setView('3d')
      setFromPlan(false)
    }
    if (!before.editing && edit) setView('2d')
  }

  const unseen = !assembled.get(result)?.has(candidate.id)
  const original = result.candidates.includes(candidate) // an edited plan appears as it is
  const play = fresh && original && unseen && !reducedMotion && !edit
  const show3d = view === '3d' && can3d
  const show2dAssembly = !can3d && !reducedMotion && !edit && (play || replaying)

  const done = () => {
    assembled.set(result, (assembled.get(result) ?? new Set()).add(candidate.id))
    setReplaying(false)
    setAssembledCount((n) => n + 1)
  }

  useEffect(() => {
    if (!play || scrolled.current === result) return
    scrolled.current = result
    stageRef.current?.scrollIntoView?.({ behavior: 'smooth', block: 'nearest' })
  }, [play, result])

  const choose = async (next) => {
    if (next === view) return
    if (next === '2d') await sceneRef.current?.toPlan()
    else setFromPlan(true)
    setView(next)
  }

  return (
    <div ref={stageRef} className="relative space-y-2">
      {can3d ? (
        <div className="no-print inline-flex rounded-lg border border-ash-300 p-0.5 text-sm" role="group" aria-label="View">
          {VIEWS.map(([key, name]) => (
            <button
              key={key}
              type="button"
              aria-pressed={view === key}
              onClick={() => choose(key)}
              className={`cursor-pointer rounded-md px-3 py-1 font-medium focus-visible:outline-2 focus-visible:outline-clay-500 ${view === key ? 'bg-plum-700 text-white' : 'text-ash-700 hover:bg-ash-100'}`}
            >
              {name}
            </button>
          ))}
        </div>
      ) : (
        <div className="no-print flex flex-wrap items-center gap-2">
          {failed && <Alert tone="info">The 3D view could not be drawn here, so the plan is shown as a drawing.</Alert>}
          {!reducedMotion && !edit && !show2dAssembly && (
            <Button size="sm" variant="ghost" onClick={() => setReplaying(true)}>Replay assembly</Button>
          )}
        </div>
      )}

      {show3d && (
        <div className="no-print">
          <SceneBoundary onError={() => setFailed(true)}>
            <Suspense fallback={<div className="flex h-[24rem] items-center justify-center gap-2 rounded-xl border border-ash-200 bg-ash-50 text-sm text-ash-600 sm:h-[34rem]" role="status"><Spinner /> Preparing the 3D view…</div>}>
              <Scene3D
                ref={sceneRef} result={result} candidate={candidate} units={units}
                play={play} enterFromPlan={fromPlan} onPlayed={done} onUnavailable={() => setFailed(true)}
              />
            </Suspense>
          </SceneBoundary>
        </div>
      )}
      {show2dAssembly && (
        <div className="no-print">
          {/* If the animation cannot be fetched, the drawing is simply shown. */}
          <SceneBoundary onError={done}>
            <Suspense fallback={<div className="h-[24rem] rounded-xl border border-ash-200 bg-white sm:h-[34rem]" />}>
              <PlanAssembly2D result={result} candidate={candidate} onDone={done} />
            </Suspense>
          </SceneBoundary>
        </div>
      )}

      <div className={show3d || show2dAssembly ? 'plan-covered' : undefined}>
        <LayoutViewer result={result} candidate={candidate} units={units} svgRef={svgRef} edit={edit} />
      </div>
    </div>
  )
}
