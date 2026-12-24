import { useMemo, useRef, useState } from 'react'
import { bounds, pointInPolygon } from '../lib/geometry.js'
import { ZONE_COLORS, roomLabels, zoneOf } from '../lib/layoutDisplay.js'
import { doorShapes, furnitureShapes, furnitureTitle, windowShapes } from '../lib/planGeometry.js'
import { fmtNumber, sqmToSqft } from '../lib/units.js'
import { Button } from './ui.jsx'
import { fitView, useViewport } from './useViewport.js'
import WallHandles from './WallHandles.jsx'

const CLICK_PX = 4
const ring = (pts) => pts.map((p) => `${p.x},${-p.y}`).join(' ')
const closedPath = (pts) => `M${pts.map((p) => `${p.x} ${-p.y}`).join('L')}Z`

const LAYERS = [
  ['rooms', 'Rooms'],
  ['furniture', 'Furniture'],
  ['dimensions', 'Dimensions'],
  ['doors', 'Doors'],
  ['windows', 'Windows'],
  ['site', 'Site & setback'],
]

/** `edit` is set while the plan is being edited: { selected, locked, busy, onSelect(id), onMoveWall(wall, distance) }. */
export default function LayoutViewer({ result, candidate, units = 'sqft', svgRef: externalRef, edit = null }) {
  const plot = result.plot.boundary
  const footprint = candidate.footprint?.boundary
  const { svgRef: ownRef, view, setView, zoom, panByPixels, worldPerPixel, toWorld } = useViewport(footprint ?? plot)
  const panRef = useRef(null)
  const [layers, setLayers] = useState({ rooms: true, furniture: true, dimensions: true, doors: true, windows: true, site: true })
  const [hover, setHover] = useState(null)
  const px = worldPerPixel()

  const labels = useMemo(() => roomLabels(candidate.rooms), [candidate.rooms])
  const roomById = useMemo(() => Object.fromEntries(candidate.rooms.map((r) => [r.id, r])), [candidate.rooms])
  const wallById = useMemo(() => Object.fromEntries(candidate.walls.map((w) => [w.id, w])), [candidate.walls])
  // Walls drawn to scale with their openings cut out; plain lines if the engine sent none.
  const outlines = candidate.wall_outlines?.length > 0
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
          panRef.current = { x: e.clientX, y: e.clientY, startX: e.clientX, startY: e.clientY }
          e.currentTarget.setPointerCapture?.(e.pointerId)
        }}
        onPointerMove={(e) => {
          if (!panRef.current) return
          panByPixels(e.clientX - panRef.current.x, e.clientY - panRef.current.y)
          panRef.current = { ...panRef.current, x: e.clientX, y: e.clientY }
        }}
        onPointerUp={(e) => {
          const pan = panRef.current
          panRef.current = null
          if (!edit || !pan || Math.hypot(e.clientX - pan.startX, e.clientY - pan.startY) > CLICK_PX) return
          const at = toWorld(e.clientX, e.clientY)
          const room = at && candidate.rooms.find((r) => pointInPolygon(at, r.polygon))
          if (room) edit.onSelect(room.id)
        }}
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
            {candidate.rooms.map((r) => (
              <polygon
                key={r.id} points={ring(r.polygon)} fill={ZONE_COLORS[zoneOf(r)]} fillOpacity={hover === r.id ? 0.5 : 0.28} stroke="none"
                onPointerEnter={() => setHover(r.id)} onPointerLeave={() => setHover(null)}
              >
                <title>{`${labels[r.id]} · ${area(r.area_sqm)}`}</title>
              </polygon>
            ))}
          </g>
        )}

        {layers.furniture && (
          <g fill="none" stroke="#94a3b8" strokeWidth={Math.max(0.015, px * 0.8)} strokeLinejoin="round">
            {candidate.furniture?.map((f) => (
              <g key={f.id} data-furniture={f.type}>
                <title>{furnitureTitle(f)}</title>
                {furnitureShapes(f).map((s, i) => <Shape key={i} shape={s} />)}
              </g>
            ))}
          </g>
        )}

        {edit && (
          <g data-export-hide className="no-print" pointerEvents="none">
            {candidate.rooms.filter((r) => edit.selected.includes(r.id)).map((r) => (
              <polygon key={r.id} points={ring(r.polygon)} fill="#a78bfa" fillOpacity="0.25" stroke="#c4b5fd" strokeWidth={px * 3} />
            ))}
          </g>
        )}

        {layers.rooms && (
          <g pointerEvents="none" stroke="#0e121b" strokeOpacity="0.75" paintOrder="stroke" strokeLinejoin="round">
            {candidate.rooms.map((r) => {
              const b = bounds(r.polygon)
              const c = r.centroid ?? { x: (b.minX + b.maxX) / 2, y: (b.minY + b.maxY) / 2 }
              const fs = Math.min(0.55, Math.max(0.22, Math.min(b.width, b.height) / 7))
              const locked = edit?.locked.includes(r.id)
              const fits = (text, size) => text.length * size * 0.56 <= b.width - 0.2
              const areaText = area(r.area_sqm)
              const dimText = ` · ${fmtNumber(b.width, 1)}×${fmtNumber(b.height, 1)} m`
              const showDims = layers.dimensions && b.width > 0 && fits(areaText + dimText, fs * 0.82)
              const areaSize = fits(areaText + (showDims ? dimText : ''), fs * 0.82) ? fs * 0.82 : fs * 0.82 * Math.max(0.5, (b.width - 0.2) / ((areaText.length) * fs * 0.82 * 0.56))
              const nameSize = fits(labels[r.id], fs) ? fs : fs * Math.max(0.5, (b.width - 0.2) / (labels[r.id].length * fs * 0.56))
              return (
                <g key={r.id} strokeWidth={fs * 0.28}>
                  <text x={c.x} y={-c.y - fs * 0.2} fontSize={nameSize} fontWeight="600" textAnchor="middle" fill="#f1f5f9">
                    {labels[r.id]}
                  </text>
                  <text x={c.x} y={-c.y + fs * 1.0} fontSize={areaSize} textAnchor="middle" fill="#cbd5e1">
                    {areaText}
                    {showDims ? dimText : ''}
                  </text>
                  {locked && <text data-export-hide className="no-print" x={c.x} y={-c.y - fs * 1.3} fontSize={fs} textAnchor="middle">🔒</text>}
                </g>
              )
            })}
          </g>
        )}

        <g>
          {outlines ? candidate.wall_outlines.map((w, i) => (
            <path key={i} data-wall={w.type} fillRule="evenodd" d={[w.boundary, ...w.holes].map(closedPath).join('')} fill={w.type === 'exterior' ? '#f1f5f9' : '#94a3b8'} />
          )) : candidate.walls.map((w) => (
            <line
              key={w.id}
              x1={w.start.x} y1={-w.start.y} x2={w.end.x} y2={-w.end.y}
              stroke={w.type === 'exterior' ? '#f1f5f9' : '#94a3b8'}
              strokeWidth={Math.max(w.thickness ?? 0.15, px * 1.5)}
              strokeLinecap="square"
            />
          ))}
        </g>

        {layers.doors && candidate.doors.map((d) => (
          <Opening key={d.id} item={d} wall={wallById[d.wall_id]} cut={!outlines} px={px} colour="#fbbf24" shapes={doorShapes(d, wallById[d.wall_id], roomById)} />
        ))}
        {layers.windows && candidate.windows.map((w) => (
          <Opening key={w.id} item={w} wall={wallById[w.wall_id]} cut={!outlines} px={px} colour="#38bdf8" shapes={windowShapes(w, wallById[w.wall_id])} />
        ))}

        {candidate.entrances.map((e) => (
          <g key={e.id}>
            <circle cx={e.position.x} cy={-e.position.y} r={Math.max(0.35, px * 7)} fill="#10b981" stroke="#d1fae5" strokeWidth={px * 1.5} />
            <text x={e.position.x} y={-e.position.y - 0.6} fontSize={0.42} textAnchor="middle" fontWeight="700" fill="#6ee7b7">ENTRANCE</text>
          </g>
        ))}

        {candidate.parking.map((p) => (
          <polygon key={p.id} points={ring(p.polygon)} fill="none" stroke="#94a3b8" strokeWidth={px * 1.5} strokeDasharray={`${px * 5} ${px * 3}`} />
        ))}

        {edit && (
          <WallHandles
            key={candidate.id} walls={candidate.movable_walls ?? []} labels={labels} disabled={!!edit.busy}
            toWorld={toWorld} px={px} onMove={edit.onMoveWall}
          />
        )}
      </svg>

      <Legend />
    </div>
  )
}

function Shape({ shape }) {
  if (shape.center && shape.from === undefined) return <circle cx={shape.center.x} cy={-shape.center.y} r={shape.radius} />
  if (shape.center) {
    const at = (angle) => {
      const a = (angle * Math.PI) / 180
      return `${shape.center.x + shape.radius * Math.cos(a)},${-(shape.center.y + shape.radius * Math.sin(a))}`
    }
    return <path d={`M${at(shape.from)} A${shape.radius},${shape.radius} 0 0 0 ${at(shape.to)}`} />
  }
  if (shape.closed) return <polygon points={ring(shape.points)} />
  return <polyline points={ring(shape.points)} strokeDasharray={shape.dashed ? '0.25 0.15' : undefined} />
}

/** A door or window. `cut` clears the wall behind it when walls are drawn as plain lines. */
function Opening({ item, wall, cut, px, colour, shapes }) {
  if (!wall) return null
  const length = Math.hypot(wall.end.x - wall.start.x, wall.end.y - wall.start.y) || 1
  const half = (item.width ?? 0.9) / 2
  const dx = ((wall.end.x - wall.start.x) / length) * half
  const dy = ((wall.end.y - wall.start.y) / length) * half
  const c = item.position
  return (
    <g fill="none" stroke={colour} strokeWidth={px * 1.5}>
      {cut && <line x1={c.x - dx} y1={-(c.y - dy)} x2={c.x + dx} y2={-(c.y + dy)} stroke="#0e121b" strokeWidth={(wall.thickness ?? 0.15) + px * 2} />}
      {shapes.map((s, i) => <Shape key={i} shape={s} />)}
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
