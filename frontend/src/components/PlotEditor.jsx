import { useMemo, useRef, useState } from 'react'
import {
  distance,
  midpoint,
  polygonArea,
  roadEdgeIndices,
  selfIntersections,
  snap,
} from '../lib/geometry.js'
import { LIMITS } from '../lib/limits.js'
import { DRAWING } from '../lib/theme.js'
import { fmtNumber, sqmToSqft } from '../lib/units.js'
import { Button } from './ui.jsx'
import { useViewport } from './useViewport.js'

const SNAP_OPTIONS = [
  { value: 0, label: 'Free' },
  { value: 0.1, label: '0.1 m' },
  { value: 0.5, label: '0.5 m' },
  { value: 1, label: '1 m' },
]

const clampCoord = (v) => Math.max(-LIMITS.MAX_COORDINATE_M, Math.min(LIMITS.MAX_COORDINATE_M, v))

/** Grid for the view and one view around it: the drawing is seldom as wide or as tall as the canvas. */
function gridLines(shown, step) {
  const view = { x: shown.x - shown.w, y: shown.y - shown.h, w: shown.w * 3, h: shown.h * 3 }
  const lines = []
  const x0 = Math.floor(view.x / step) * step
  const x1 = view.x + view.w
  const y0 = Math.floor(view.y / step) * step
  const y1 = view.y + view.h
  for (let x = x0; x <= x1; x += step) lines.push({ key: `v${x}`, x1: x, y1: view.y, x2: x, y2: y1, major: Math.round(x / step) % 5 === 0 })
  for (let y = y0; y <= y1; y += step) lines.push({ key: `h${y}`, x1: view.x, y1: y, x2: x1, y2: y, major: Math.round(y / step) % 5 === 0 })
  return lines
}

function niceGridStep(span) {
  const target = span / 30
  const pow = 10 ** Math.floor(Math.log10(target))
  for (const m of [1, 2, 5, 10]) if (m * pow >= target) return m * pow
  return 10 * pow
}

export default function PlotEditor({ plot, dispatch, issues = [] }) {
  const points = plot.points
  const { svgRef, view, fit, toWorld, zoom, panByPixels, worldPerPixel } = useViewport(points)
  const [snapStep, setSnapStep] = useState(0.5)
  const [mode, setMode] = useState('edit') // 'edit' | 'draw'
  const [selected, setSelected] = useState(null)
  const dragRef = useRef(null)
  const panRef = useRef(null)

  const px = worldPerPixel()
  const handleR = Math.max(px * 7, 0.05)
  const fontSize = Math.max(px * 11, 0.1)
  const gridStep = niceGridStep(view.w)

  const crossing = useMemo(() => {
    const set = new Set()
    for (const [i, j] of selfIntersections(points)) {
      set.add(i)
      set.add(j)
    }
    return set
  }, [points])
  const roadEdges = useMemo(() => new Set(roadEdgeIndices(points, plot.roadSide)), [points, plot.roadSide])
  const area = points.length >= 3 ? polygonArea(points) : 0

  const worldFromEvent = (e) => {
    const w = toWorld(e.clientX, e.clientY)
    if (!w) return null
    return { x: clampCoord(snap(w.x, snapStep)), y: clampCoord(snap(w.y, snapStep)) }
  }

  // ── pointer interaction ────────────────────────────────────────────────
  const startVertexDrag = (e, index) => {
    if (mode !== 'edit') return
    e.stopPropagation()
    e.currentTarget.setPointerCapture?.(e.pointerId)
    dragRef.current = { index }
    setSelected(index)
  }

  const startMidpointDrag = (e, edgeIndex) => {
    if (mode !== 'edit' || points.length >= LIMITS.MAX_PLOT_VERTICES) return
    e.stopPropagation()
    const a = points[edgeIndex]
    const b = points[(edgeIndex + 1) % points.length]
    const m = midpoint(a, b)
    const index = edgeIndex + 1
    dispatch({ type: 'plot/insertPoint', index, x: snap(m.x, snapStep), y: snap(m.y, snapStep) })
    e.currentTarget.setPointerCapture?.(e.pointerId)
    dragRef.current = { index }
    setSelected(index)
  }

  const onPointerMove = (e) => {
    if (dragRef.current) {
      const w = worldFromEvent(e)
      if (w) dispatch({ type: 'plot/movePoint', index: dragRef.current.index, ...w })
    } else if (panRef.current) {
      const dx = e.clientX - panRef.current.x
      const dy = e.clientY - panRef.current.y
      if (Math.abs(dx) + Math.abs(dy) > 3) panRef.current.moved = true
      panRef.current.x = e.clientX
      panRef.current.y = e.clientY
      panByPixels(dx, dy)
    }
  }

  const endPointer = () => {
    dragRef.current = null
    panRef.current = null
  }

  const onBackgroundDown = (e) => {
    if (e.button !== 0 && e.button !== 1) return
    panRef.current = { x: e.clientX, y: e.clientY, moved: false }
    e.currentTarget.setPointerCapture?.(e.pointerId)
  }

  const onBackgroundUp = (e) => {
    const wasPan = panRef.current
    panRef.current = null
    if (mode === 'draw' && wasPan && !wasPan.moved && e.button === 0) {
      const w = worldFromEvent(e)
      if (!w || points.length >= LIMITS.MAX_PLOT_VERTICES) return
      if (points.length >= 3 && distance(w, points[0]) <= handleR * 2.5) {
        setMode('edit')
        return
      }
      dispatch({ type: 'plot/setPoints', points: [...points, w] })
    } else {
      setSelected(null)
    }
  }

  const onVertexKey = (e, index) => {
    const step = (snapStep || 0.1) * (e.shiftKey ? 5 : 1)
    const moves = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, step], ArrowDown: [0, -step] }
    if (moves[e.key]) {
      e.preventDefault()
      const [dx, dy] = moves[e.key]
      dispatch({
        type: 'plot/movePoint',
        index,
        x: clampCoord(Math.round((points[index].x + dx) * 1000) / 1000),
        y: clampCoord(Math.round((points[index].y + dy) * 1000) / 1000),
      })
    } else if (e.key === 'Delete' || e.key === 'Backspace') {
      e.preventDefault()
      dispatch({ type: 'plot/removePoint', index })
      setSelected(null)
    }
  }

  const startDraw = () => {
    dispatch({ type: 'plot/setPoints', points: [] })
    setMode('draw')
    setSelected(null)
  }

  const refit = () => fit(points.length ? points : [{ x: 0, y: 0 }, { x: 30, y: 20 }])

  const path = points.map((p, i) => `${i === 0 ? 'M' : 'L'}${p.x},${-p.y}`).join(' ') + (points.length >= 3 ? ' Z' : '')

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-2">
        <Button size="sm" variant={mode === 'draw' ? 'primary' : 'secondary'} onClick={mode === 'draw' ? () => setMode('edit') : startDraw}>
          {mode === 'draw' ? 'Finish drawing' : 'Draw new outline'}
        </Button>
        <Button size="sm" variant="ghost" onClick={refit}>Fit</Button>
        <Button size="sm" variant="ghost" aria-label="Zoom in" onClick={() => zoom(1 / 1.3)}>＋</Button>
        <Button size="sm" variant="ghost" aria-label="Zoom out" onClick={() => zoom(1.3)}>－</Button>
        <label className="ml-auto flex items-center gap-2 text-xs text-ash-600">
          Snap
          <select
            className="rounded-lg border border-ash-500 bg-white px-2 py-1.5 text-xs text-ash-900"
            value={snapStep}
            onChange={(e) => setSnapStep(Number(e.target.value))}
          >
            {SNAP_OPTIONS.map((o) => (
              <option key={o.value} value={o.value}>{o.label}</option>
            ))}
          </select>
        </label>
      </div>

      <svg
        ref={svgRef}
        role="application"
        aria-label="Plot editor. Drag corners to reshape the plot. Use arrow keys on a focused corner to nudge it."
        viewBox={`${view.x} ${view.y} ${view.w} ${view.h}`}
        className="h-[26rem] w-full touch-none select-none rounded-xl border border-ash-200 bg-white"
        style={{ cursor: mode === 'draw' ? 'crosshair' : 'default' }}
        onPointerMove={onPointerMove}
        onPointerUp={endPointer}
        onPointerCancel={endPointer}
      >
        <rect x={view.x} y={view.y} width={view.w} height={view.h} fill="transparent" onPointerDown={onBackgroundDown} onPointerUp={onBackgroundUp} />

        <g pointerEvents="none">
          {gridLines(view, gridStep).map((l) => (
            <line key={l.key} x1={l.x1} y1={l.y1} x2={l.x2} y2={l.y2} stroke={l.major ? DRAWING.gridMajor : DRAWING.grid} strokeWidth={px} />
          ))}
        </g>

        {points.length >= 2 && (
          <path d={path} fill={points.length >= 3 ? 'rgba(171,96,84,0.12)' : 'none'} stroke={DRAWING.accent} strokeWidth={px * 2} strokeLinejoin="round" pointerEvents="none" />
        )}

        {points.map((a, i) => {
          if (points.length < 2 || (i === points.length - 1 && points.length < 3)) return null
          const b = points[(i + 1) % points.length]
          const bad = crossing.has(i)
          const road = roadEdges.has(i)
          const m = midpoint(a, b)
          const len = distance(a, b)
          return (
            <g key={`edge${i}`}>
              {(bad || road) && (
                <line x1={a.x} y1={-a.y} x2={b.x} y2={-b.y} stroke={bad ? DRAWING.problem : DRAWING.road} strokeWidth={px * (bad ? 3 : 6)} pointerEvents="none" />
              )}
              <text x={m.x} y={-m.y - fontSize * 0.5} fontSize={fontSize} textAnchor="middle" fill={DRAWING.textMuted} stroke={DRAWING.halo} strokeWidth={px * 4} paintOrder="stroke" pointerEvents="none">
                {fmtNumber(len, 2)} m
              </text>
              {mode === 'edit' && points.length < LIMITS.MAX_PLOT_VERTICES && (
                <circle
                  cx={m.x}
                  cy={-m.y}
                  r={handleR * 0.6}
                  fill={DRAWING.paper}
                  stroke={DRAWING.accent}
                  strokeWidth={px}
                  opacity="0.8"
                  onPointerDown={(e) => startMidpointDrag(e, i)}
                  style={{ cursor: 'copy' }}
                >
                  <title>Drag to add a corner</title>
                </circle>
              )}
            </g>
          )
        })}

        {points.map((p, i) => (
          <g key={`v${i}`}>
            {selected === i && (
              <circle cx={p.x} cy={-p.y} r={handleR * 1.8} fill="none" stroke={DRAWING.accent} strokeWidth={px * 1.5} opacity="0.7" pointerEvents="none" />
            )}
            <circle
              cx={p.x}
              cy={-p.y}
              r={handleR}
              tabIndex={0}
              role="button"
              aria-label={`Corner ${i + 1} at ${fmtNumber(p.x, 2)}, ${fmtNumber(p.y, 2)} metres`}
              fill={selected === i ? DRAWING.accentStrong : DRAWING.accent}
              stroke={DRAWING.paper}
              strokeWidth={px * 1.5}
              style={{ cursor: mode === 'edit' ? 'grab' : 'crosshair', outline: 'none' }}
              onPointerDown={(e) => startVertexDrag(e, i)}
              onFocus={() => setSelected(i)}
              onKeyDown={(e) => onVertexKey(e, i)}
            />
            <text x={p.x + handleR * 1.4} y={-p.y - handleR * 1.4} fontSize={fontSize} fill={DRAWING.text} fontWeight="600" pointerEvents="none">
              {i + 1}
            </text>
          </g>
        ))}

        {points.length >= 3 && (
          <text x={view.x + px * 10} y={view.y + view.h - px * 10} fontSize={fontSize * 1.2} fontWeight="600" fill={DRAWING.textMuted} pointerEvents="none">
            {fmtNumber(sqmToSqft(area), 0)} sq ft ({fmtNumber(area, 1)} m²)
          </text>
        )}
        {mode === 'draw' && (
          <text x={view.x + px * 10} y={view.y + fontSize * 2} fontSize={fontSize * 1.1} fill={DRAWING.accentStrong} fontWeight="600" pointerEvents="none">
            Click to place corners. Click the first corner (or “Finish drawing”) to close.
          </text>
        )}
      </svg>

      {issues.length > 0 && (
        <ul className="space-y-1 text-sm">
          {issues.map((i) => (
            <li key={i.code} className="text-red-700">• {i.message}</li>
          ))}
        </ul>
      )}
      <ul className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-ash-600">
        <li><span className="mr-1 inline-block h-2.5 w-2.5 rounded-full bg-clay-500 align-middle" aria-hidden="true" />Drag a corner to move it</li>
        <li><span className="mr-1 inline-block h-2.5 w-2.5 rounded-full border border-clay-500 bg-white align-middle" aria-hidden="true" />Drag a small dot to add a corner</li>
        <li><kbd className="rounded border border-ash-300 bg-ash-50 px-1">Delete</kbd> removes the selected corner</li>
        <li><span className="mr-1 inline-block h-1 w-5 rounded bg-sand-600 align-middle" aria-hidden="true" />Road side</li>
      </ul>
      <p className="sr-only" aria-live="polite">{`${points.length} corners, ${fmtNumber(area, 1)} square metres`}</p>
    </div>
  )
}
