import { useMemo, useRef, useState } from 'react'
import { bounds } from '../lib/geometry.js'
import { ZONE_COLORS, roomLabels, zoneOf } from '../lib/layoutDisplay.js'
import { fmtNumber, sqmToSqft } from '../lib/units.js'
import { Button } from './ui.jsx'
import { fitView, useViewport } from './useViewport.js'

const ring = (pts) => pts.map((p) => `${p.x},${-p.y}`).join(' ')

const LAYERS = [
  ['rooms', 'Rooms'],
  ['dimensions', 'Dimensions'],
  ['doors', 'Doors'],
  ['windows', 'Windows'],
  ['site', 'Site & setback'],
]

export default function LayoutViewer({ result, candidate, units = 'sqft', svgRef: externalRef }) {
  const plot = result.plot.boundary
  const footprint = candidate.footprint?.boundary
  const { svgRef: ownRef, view, setView, zoom, panByPixels, worldPerPixel } = useViewport(footprint ?? plot)
  const panRef = useRef(null)
  const [layers, setLayers] = useState({ rooms: true, dimensions: true, doors: true, windows: true, site: true })
  const [hover, setHover] = useState(null)
  const px = worldPerPixel()

  const labels = useMemo(() => roomLabels(candidate.rooms), [candidate.rooms])
  const roomById = useMemo(() => Object.fromEntries(candidate.rooms.map((r) => [r.id, r])), [candidate.rooms])
  const wallById = useMemo(() => Object.fromEntries(candidate.walls.map((w) => [w.id, w])), [candidate.walls])
  const buildable = result.buildable_area?.boundary

  const setRef = (node) => {
    ownRef.current = node
    if (externalRef) externalRef.current = node
  }

  const toggle = (key) => setLayers((l) => ({ ...l, [key]: !l[key] }))
  const area = (sqm) => (units === 'sqft' ? `${fmtNumber(sqmToSqft(sqm), 0)} sq ft` : `${fmtNumber(sqm, 1)} m²`)

  return (
    <div className="space-y-2">
      <div className="no-print flex flex-wrap items-center gap-2">
        {LAYERS.map(([key, label]) => (
          <label key={key} className="flex cursor-pointer items-center gap-1.5 rounded-md bg-white/5 px-2 py-1 text-xs text-gray-300">
            <input type="checkbox" className="accent-indigo-500" checked={layers[key]} onChange={() => toggle(key)} />
            {label}
          </label>
        ))}
        <div className="ml-auto flex gap-1">
          <Button size="sm" variant="ghost" onClick={() => setView(fitView(footprint ?? plot, 0.25))}>Fit house</Button>
          <Button size="sm" variant="ghost" onClick={() => setView(fitView(plot))}>Fit plot</Button>
          <Button size="sm" variant="ghost" aria-label="Zoom in" onClick={() => zoom(1 / 1.3)}>＋</Button>
          <Button size="sm" variant="ghost" aria-label="Zoom out" onClick={() => zoom(1.3)}>－</Button>
        </div>
      </div>

      <svg
        ref={setRef}
        role="img"
        aria-label={`Floor plan with ${candidate.rooms.length} rooms`}
        viewBox={`${view.x} ${view.y} ${view.w} ${view.h}`}
        className="print-area h-[34rem] w-full touch-none select-none rounded-xl border border-white/10 bg-[#0e121b]"
        fontFamily="Inter, system-ui, sans-serif"
        onPointerDown={(e) => {
          panRef.current = { x: e.clientX, y: e.clientY }
          e.currentTarget.setPointerCapture?.(e.pointerId)
        }}
        onPointerMove={(e) => {
          if (!panRef.current) return
          panByPixels(e.clientX - panRef.current.x, e.clientY - panRef.current.y)
          panRef.current = { x: e.clientX, y: e.clientY }
        }}
        onPointerUp={() => { panRef.current = null }}
        onPointerCancel={() => { panRef.current = null }}
        style={{ cursor: 'grab' }}
      >
        {layers.site && (
          <g>
            <polygon points={ring(plot)} fill="#131a2a" stroke="#64748b" strokeWidth={px * 1.5} />
            {buildable && (
              <polygon points={ring(buildable)} fill="none" stroke="#475569" strokeWidth={px * 1.2} strokeDasharray={`${px * 6} ${px * 4}`} />
            )}
          </g>
        )}
        {footprint && layers.site && (
          <polygon points={ring(footprint)} fill="none" stroke="#e5e7eb" strokeWidth={px} opacity="0.4" />
        )}

        {layers.rooms && (
          <g>
            {candidate.rooms.map((r) => {
              const b = bounds(r.polygon)
              const c = r.centroid ?? { x: (b.minX + b.maxX) / 2, y: (b.minY + b.maxY) / 2 }
              const fs = Math.min(0.55, Math.max(0.22, Math.min(b.width, b.height) / 7))
              const active = hover === r.id
              const fits = (text, size) => text.length * size * 0.56 <= b.width - 0.2
              const areaText = area(r.area_sqm)
              const dimText = ` · ${fmtNumber(b.width, 1)}×${fmtNumber(b.height, 1)} m`
              const showDims = layers.dimensions && b.width > 0 && fits(areaText + dimText, fs * 0.82)
              const areaSize = fits(areaText + (showDims ? dimText : ''), fs * 0.82) ? fs * 0.82 : fs * 0.82 * Math.max(0.5, (b.width - 0.2) / ((areaText.length) * fs * 0.82 * 0.56))
              const nameSize = fits(labels[r.id], fs) ? fs : fs * Math.max(0.5, (b.width - 0.2) / (labels[r.id].length * fs * 0.56))
              return (
                <g key={r.id} onPointerEnter={() => setHover(r.id)} onPointerLeave={() => setHover(null)}>
                  <polygon points={ring(r.polygon)} fill={ZONE_COLORS[zoneOf(r)]} fillOpacity={active ? 0.5 : 0.28} stroke="none">
                    <title>{`${labels[r.id]} · ${area(r.area_sqm)}`}</title>
                  </polygon>
                  <text x={c.x} y={-c.y - fs * 0.2} fontSize={nameSize} fontWeight="600" textAnchor="middle" fill="#f1f5f9" pointerEvents="none">
                    {labels[r.id]}
                  </text>
                  <text x={c.x} y={-c.y + fs * 1.0} fontSize={areaSize} textAnchor="middle" fill="#cbd5e1" pointerEvents="none">
                    {areaText}
                    {showDims ? dimText : ''}
                  </text>
                </g>
              )
            })}
          </g>
        )}

        <g>
          {candidate.walls.map((w) => (
            <line
              key={w.id}
              x1={w.start.x} y1={-w.start.y} x2={w.end.x} y2={-w.end.y}
              stroke={w.type === 'exterior' ? '#f1f5f9' : '#94a3b8'}
              strokeWidth={Math.max(w.thickness ?? 0.15, px * 1.5)}
              strokeLinecap="square"
            />
          ))}
        </g>

        {layers.doors && candidate.doors.map((d) => <Door key={d.id} door={d} wall={wallById[d.wall_id]} roomById={roomById} px={px} />)}
        {layers.windows && candidate.windows.map((w) => <WindowMark key={w.id} win={w} wall={wallById[w.wall_id]} px={px} />)}

        {candidate.entrances.map((e) => (
          <g key={e.id}>
            <circle cx={e.position.x} cy={-e.position.y} r={Math.max(0.35, px * 7)} fill="#10b981" stroke="#d1fae5" strokeWidth={px * 1.5} />
            <text x={e.position.x} y={-e.position.y - 0.6} fontSize={0.42} textAnchor="middle" fontWeight="700" fill="#6ee7b7">ENTRANCE</text>
          </g>
        ))}

        {candidate.parking.map((p) => (
          <polygon key={p.id} points={ring(p.polygon)} fill="none" stroke="#94a3b8" strokeWidth={px * 1.5} strokeDasharray={`${px * 5} ${px * 3}`} />
        ))}
      </svg>

      <Legend />
    </div>
  )
}

function wallDirection(wall) {
  const dx = wall.end.x - wall.start.x
  const dy = wall.end.y - wall.start.y
  const len = Math.hypot(dx, dy) || 1
  return { ux: dx / len, uy: dy / len }
}

function Door({ door, wall, roomById, px }) {
  if (!wall) return null
  const { ux, uy } = wallDirection(wall)
  const half = (door.width ?? 0.9) / 2
  const c = door.position
  const a = { x: c.x - ux * half, y: c.y - uy * half }
  const b = { x: c.x + ux * half, y: c.y + uy * half }
  // Swing the leaf towards the room the door opens into (to_room, else from_room).
  const target = roomById[door.to_room] ?? roomById[door.from_room]
  let nx = -uy
  let ny = ux
  if (target?.centroid && (target.centroid.x - c.x) * nx + (target.centroid.y - c.y) * ny < 0) {
    nx = -nx
    ny = -ny
  }
  const w = door.width ?? 0.9
  const leafEnd = { x: a.x + nx * w, y: a.y + ny * w }
  return (
    <g>
      <line x1={a.x} y1={-a.y} x2={b.x} y2={-b.y} stroke="#0e121b" strokeWidth={(wall.thickness ?? 0.15) + px * 2} />
      <line x1={a.x} y1={-a.y} x2={leafEnd.x} y2={-leafEnd.y} stroke="#fbbf24" strokeWidth={px * 1.5} />
      <path
        d={`M${leafEnd.x},${-leafEnd.y} A${w},${w} 0 0 ${nx * uy - ny * ux > 0 ? 0 : 1} ${b.x},${-b.y}`}
        fill="none" stroke="#fbbf24" strokeWidth={px} opacity="0.7"
      />
    </g>
  )
}

function WindowMark({ win, wall, px }) {
  if (!wall) return null
  const { ux, uy } = wallDirection(wall)
  const half = (win.width ?? 1.2) / 2
  const c = win.position
  const t = (wall.thickness ?? 0.15) / 2
  const nx = -uy
  const ny = ux
  const pts = [
    [c.x - ux * half, c.y - uy * half],
    [c.x + ux * half, c.y + uy * half],
  ]
  return (
    <g>
      <line x1={pts[0][0]} y1={-pts[0][1]} x2={pts[1][0]} y2={-pts[1][1]} stroke="#0e121b" strokeWidth={(wall.thickness ?? 0.15) + px} />
      {[-1, 1].map((s) => (
        <line
          key={s}
          x1={pts[0][0] + nx * t * s * 0.5} y1={-(pts[0][1] + ny * t * s * 0.5)}
          x2={pts[1][0] + nx * t * s * 0.5} y2={-(pts[1][1] + ny * t * s * 0.5)}
          stroke="#38bdf8" strokeWidth={px * 1.5}
        />
      ))}
    </g>
  )
}

function Legend() {
  return (
    <ul className="no-print flex flex-wrap gap-3 text-xs text-gray-400" aria-label="Legend">
      {Object.entries(ZONE_COLORS).filter(([z]) => z !== 'circulation').map(([zone, color]) => (
        <li key={zone} className="flex items-center gap-1.5">
          <span className="inline-block h-3 w-3 rounded-sm" style={{ background: color, opacity: 0.6 }} />
          {zone[0].toUpperCase() + zone.slice(1)}
        </li>
      ))}
      <li className="flex items-center gap-1.5"><span className="inline-block h-0.5 w-4 bg-slate-100" />Outer wall</li>
      <li className="flex items-center gap-1.5"><span className="inline-block h-0.5 w-4 bg-slate-400" />Inner wall</li>
      <li className="flex items-center gap-1.5"><span className="inline-block h-0.5 w-4 bg-sky-400" />Window</li>
      <li className="flex items-center gap-1.5"><span className="inline-block h-0.5 w-4 bg-amber-400" />Door</li>
    </ul>
  )
}
