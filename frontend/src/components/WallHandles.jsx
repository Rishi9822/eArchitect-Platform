import { useState } from 'react'
import { midpoint } from '../lib/geometry.js'
import { DRAWING } from '../lib/theme.js'

const STEP_M = 0.05
const BIG_STEP_M = 0.25

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v))
const toStep = (v) => Math.round(v / STEP_M) * STEP_M
const shifted = (p, wall, d) => ({ x: p.x + wall.normal.x * d, y: p.y + wall.normal.y * d })
const label = (d) => `${d > 0 ? '+' : d < 0 ? '−' : ''}${Math.abs(d).toFixed(2)} m`

/**
 * Handles on the walls that can be moved. Drag one, or focus it and use the arrow
 * keys followed by Enter; Escape puts the wall back.
 */
export default function WallHandles({ walls, labels, disabled, toWorld, px, onMove }) {
  const [drag, setDrag] = useState(null) // { index, distance, from: world point | null }

  const commit = (wall) => {
    const distance = drag ? toStep(drag.distance) : 0
    setDrag(null)
    if (Math.abs(distance) >= STEP_M / 2) onMove(wall, clamp(Number(distance.toFixed(2)), wall.min, wall.max))
  }

  const onKeyDown = (e, wall, index) => {
    if (disabled) return
    const sign = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1 }[e.key]
    if (sign) {
      e.preventDefault()
      const now = drag?.index === index ? drag.distance : 0
      setDrag({ index, from: null, distance: clamp(now + sign * (e.shiftKey ? BIG_STEP_M : STEP_M), wall.min, wall.max) })
    } else if (e.key === 'Enter') {
      e.preventDefault()
      commit(wall)
    } else if (e.key === 'Escape') {
      setDrag(null)
    }
  }

  return (
    <g data-export-hide className="no-print">
      {walls.map((wall, index) => {
        const active = drag?.index === index
        const d = active ? drag.distance : 0
        const a = shifted(wall.start, wall, d)
        const b = shifted(wall.end, wall, d)
        const m = midpoint(a, b)
        const names = (wall.rooms ?? []).map((id) => labels[id] ?? id).join(' and ')
        return (
          <g
            key={`${wall.start.x},${wall.start.y},${wall.end.x},${wall.end.y}`}
            role="slider"
            tabIndex={disabled ? -1 : 0}
            aria-label={`Move the wall of ${names}`}
            aria-disabled={disabled || undefined}
            aria-valuemin={wall.min}
            aria-valuemax={wall.max}
            aria-valuenow={Number(d.toFixed(2))}
            aria-valuetext={label(toStep(d))}
            className="group outline-none"
            opacity={disabled ? 0.35 : 1}
            style={{ cursor: disabled ? 'progress' : Math.abs(wall.normal.x) > Math.abs(wall.normal.y) ? 'ew-resize' : 'ns-resize' }}
            onKeyDown={(e) => onKeyDown(e, wall, index)}
            onBlur={() => { if (active && !drag.from) setDrag(null) }}
            onPointerDown={(e) => {
              if (disabled || e.button > 0) return
              e.stopPropagation()
              const from = toWorld(e.clientX, e.clientY)
              if (!from) return
              e.currentTarget.setPointerCapture?.(e.pointerId)
              setDrag({ index, from, distance: 0 })
            }}
            onPointerMove={(e) => {
              if (!active || !drag.from) return
              const p = toWorld(e.clientX, e.clientY)
              if (!p) return
              const along = (p.x - drag.from.x) * wall.normal.x + (p.y - drag.from.y) * wall.normal.y
              setDrag({ ...drag, distance: clamp(along, wall.min, wall.max) })
            }}
            onPointerUp={(e) => {
              if (!active || !drag.from) return
              e.stopPropagation()
              commit(wall)
            }}
            onPointerCancel={() => setDrag(null)}
          >
            <line x1={a.x} y1={-a.y} x2={b.x} y2={-b.y} stroke="transparent" strokeWidth={px * 14} />
            <line
              x1={a.x} y1={-a.y} x2={b.x} y2={-b.y}
              stroke={active ? DRAWING.accentStrong : DRAWING.accent} strokeWidth={px * (active ? 4 : 2)} strokeDasharray={active ? undefined : `${px * 6} ${px * 4}`}
              className="group-focus-visible:stroke-clay-800"
            />
            <circle cx={m.x} cy={-m.y} r={px * 6} fill={active ? DRAWING.accentStrong : DRAWING.accent} stroke={DRAWING.paper} strokeWidth={px * 1.5} className="group-focus-visible:fill-clay-800" />
            {active && (
              <text x={m.x} y={-m.y - px * 12} fontSize={px * 14} fontWeight="700" textAnchor="middle" fill={DRAWING.accentStrong} stroke={DRAWING.paper} strokeWidth={px * 4} paintOrder="stroke">
                {label(toStep(d))}
              </text>
            )}
          </g>
        )
      })}
    </g>
  )
}
