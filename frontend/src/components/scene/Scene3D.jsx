import { useEffect, useImperativeHandle, useMemo, useRef, useState } from 'react'
import { roomLabels } from '../../lib/layoutDisplay.js'
import { buildSceneModel } from '../../lib/scene/model.js'
import { deviceQuality, prefersReducedMotion } from '../../lib/scene/quality.js'
import { fmtNumber, sqmToSqft } from '../../lib/units.js'
import { Button } from '../ui.jsx'
import { createViewer } from './createViewer.js'

/**
 * The interactive 3D view. `play` asks for the assembly animation when this plan is
 * first shown; `enterFromPlan` starts looking straight down, as the drawing does.
 * The parent may call `ref.current.toPlan()` before going back to the drawing.
 */
export default function Scene3D({ result, candidate, units, play, enterFromPlan, onPlayed, onUnavailable, ref }) {
  const hostRef = useRef(null)
  const viewerRef = useRef(null)
  const [phase, setPhase] = useState(null)
  // The room looked at, together with the plan it belongs to.
  const [picked, setPicked] = useState(null)
  const room = picked?.candidate === candidate ? picked.id : null
  const setRoom = (id) => setPicked({ candidate: latest.current.candidate, id })
  const [fullWalls, setFullWalls] = useState(false)
  const [names, setNames] = useState(true)
  const [reducedMotion] = useState(prefersReducedMotion)

  const formatArea = (sqm) => (units === 'sqft' ? `${fmtNumber(sqmToSqft(sqm), 0)} sq ft` : `${fmtNumber(sqm, 1)} m²`)
  const labels = useMemo(() => roomLabels(candidate.rooms), [candidate.rooms])

  // Read by the viewer and by effects that must not run again when only these change.
  const latest = useRef(null)
  useEffect(() => {
    latest.current = { candidate, play, enterFromPlan, onPlayed, onUnavailable, formatArea }
  })

  useEffect(() => {
    let viewer = null
    try {
      viewer = createViewer(hostRef.current, {
        quality: deviceQuality(),
        reducedMotion,
        formatArea: (sqm) => latest.current.formatArea(sqm),
        onPhase: setPhase,
        onDone: () => latest.current.onPlayed?.(),
        onSelect: (id) => {
          setRoom(id)
          if (id) viewer.focusRoom(id)
          else viewer.overview()
        },
        onContextLost: () => latest.current.onUnavailable?.(),
      })
    } catch (error) {
      console.error('3D view unavailable', error)
      latest.current.onUnavailable?.()
      return undefined
    }
    viewerRef.current = viewer
    return () => {
      viewerRef.current = null
      viewer.dispose()
    }
  }, [reducedMotion])

  useEffect(() => {
    const viewer = viewerRef.current
    if (!viewer) return
    viewer.show(buildSceneModel(result, candidate), { animate: latest.current.play, fromPlan: latest.current.enterFromPlan })
  }, [result, candidate, reducedMotion])

  useEffect(() => { viewerRef.current?.setAreaFormat((sqm) => latest.current.formatArea(sqm)) }, [units])

  useImperativeHandle(ref, () => ({ toPlan: () => viewerRef.current?.toPlan() ?? Promise.resolve() }), [])

  const busy = phase !== null
  const chosen = candidate.rooms.find((r) => r.id === room)

  const choose = (id) => {
    setRoom(id)
    if (id) viewerRef.current?.focusRoom(id)
    else viewerRef.current?.overview()
  }

  return (
    <div
      className="space-y-2"
      onKeyDown={(e) => {
        if (e.key === 'Escape') {
          if (busy) viewerRef.current?.skip()
          else choose(null)
        }
      }}
    >
      <div className="relative overflow-hidden rounded-xl border border-ash-200 bg-gradient-to-b from-ash-100 to-sand-50">
        <div
          ref={hostRef}
          role="img"
          aria-label={`3D model of the floor plan with ${candidate.rooms.length} rooms`}
          className="relative h-[24rem] w-full sm:h-[34rem]"
          data-scene="3d"
        />
        {busy && (
          <div className="absolute inset-x-3 top-3 flex items-start justify-between gap-2">
            <p role="status" className="rounded-lg border border-ash-200 bg-white/90 px-3 py-1.5 text-xs font-medium text-plum-800 shadow-sm">
              {phase}…
            </p>
            <Button size="sm" onClick={() => viewerRef.current?.skip()}>Skip</Button>
          </div>
        )}
        {chosen && !busy && (
          <div className="absolute left-3 top-3 max-w-[16rem] rounded-lg border border-ash-200 bg-white/95 px-3 py-2 text-sm shadow-sm" role="status">
            <p className="font-semibold text-plum-800">{labels[chosen.id]}</p>
            <p className="text-ash-700">
              {formatArea(chosen.area_sqm)}
              {chosen.min_width_m > 0 && ` · ${fmtNumber(chosen.min_width_m, 1)} × ${fmtNumber(chosen.min_length_m, 1)} m`}
            </p>
            <Button size="sm" variant="ghost" className="mt-1 !px-0" onClick={() => choose(null)}>Back to the whole house</Button>
          </div>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="3D view controls">
        <select
          aria-label="Show a room"
          className="rounded-lg border border-ash-300 bg-white px-2 py-1.5 text-xs text-ash-800 focus-visible:outline-2 focus-visible:outline-clay-500"
          value={room ?? ''}
          disabled={busy}
          onChange={(e) => choose(e.target.value || null)}
        >
          <option value="">Whole house</option>
          {candidate.rooms.map((r) => <option key={r.id} value={r.id}>{labels[r.id]}</option>)}
        </select>
        {!reducedMotion && <Button size="sm" variant="ghost" disabled={busy} onClick={() => { setRoom(null); viewerRef.current?.replay() }}>Replay assembly</Button>}
        <Button size="sm" variant="ghost" disabled={busy} onClick={() => { setRoom(null); viewerRef.current?.topView() }}>Top view</Button>
        <Button
          size="sm" variant="ghost" aria-pressed={fullWalls}
          onClick={() => { setFullWalls(!fullWalls); viewerRef.current?.setWalls(fullWalls ? 'cut' : 'full') }}
        >
          {fullWalls ? 'Lower the walls' : 'Full-height walls'}
        </Button>
        <Button size="sm" variant="ghost" aria-pressed={names} onClick={() => { setNames(!names); viewerRef.current?.setNames(!names) }}>
          {names ? 'Hide names' : 'Show names'}
        </Button>
        <div className="ml-auto flex gap-1">
          <Button size="sm" variant="ghost" aria-label="Turn left" disabled={busy} onClick={() => viewerRef.current?.rotate(-30)}>⟲</Button>
          <Button size="sm" variant="ghost" aria-label="Turn right" disabled={busy} onClick={() => viewerRef.current?.rotate(30)}>⟳</Button>
          <Button size="sm" variant="ghost" aria-label="Closer" disabled={busy} onClick={() => viewerRef.current?.zoom(1 / 1.25)}>＋</Button>
          <Button size="sm" variant="ghost" aria-label="Further" disabled={busy} onClick={() => viewerRef.current?.zoom(1.25)}>－</Button>
        </div>
      </div>
      <p className="text-xs text-ash-600">Drag to turn, right-drag or two fingers to move, scroll to zoom, click a room to look closer. Heights are for the picture only; the plan sets every length.</p>
    </div>
  )
}
