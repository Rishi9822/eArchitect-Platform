// The assembly animation for devices without 3D: the same pieces on the same
// timeline, drawn flat and moved by CSS. The real drawing takes over when it ends.
import { useEffect, useMemo, useRef } from 'react'
import { bounds } from '../../lib/geometry.js'
import { zoneOf } from '../../lib/layoutDisplay.js'
import { doorShapes, furnitureShapes, windowShapes } from '../../lib/planGeometry.js'
import { boxCorners, buildSceneModel } from '../../lib/scene/model.js'
import { phaseEnd, PHASES, schedule, TOTAL_S } from '../../lib/scene/timeline.js'
import { DRAWING, ZONE_COLORS } from '../../lib/theme.js'
import { Shape } from '../LayoutViewer.jsx'
import { fitView } from '../useViewport.js'
import { Button } from '../ui.jsx'

const ring = (points) => points.map((p) => `${p.x},${-p.y}`).join(' ')
const path = (points) => `M${points.map((p) => `${p.x} ${-p.y}`).join('L')}Z`
const seconds = (s) => `${s.toFixed(3)}s`

export default function PlanAssembly2D({ result, candidate, onDone }) {
  const model = useMemo(() => buildSceneModel(result, candidate), [result, candidate])
  const view = useMemo(() => fitView(model.plot), [model])
  const done = useRef(onDone)
  useEffect(() => { done.current = onDone })
  useEffect(() => {
    const timer = setTimeout(() => done.current(), TOTAL_S * 1000)
    return () => clearTimeout(timer)
  }, [model])

  // The drawing has north up, so left and right are west and east.
  const flights = useMemo(() => {
    const reach = view.w / 2
    const options = { axis: { x: 1, y: 0 }, centre: model.centre, plot: model.plot, reach }
    const pieces = { floors: model.floors, walls: model.panels, fittings: model.fittings, furniture: model.furniture }
    return new Map(Object.entries(pieces).flatMap(([kind, list]) => [...schedule(list, kind, options)]))
  }, [model, view])

  const flying = (id) => {
    const flight = flights.get(id)
    return flight && {
      className: 'assemble-in',
      style: { '--from': `${flight.shift}px`, '--at': seconds(flight.start), '--for': seconds(flight.duration) },
    }
  }
  const appearing = (at) => ({ className: 'assemble-appear', style: { '--at': seconds(at) } })

  const walls = Object.fromEntries(candidate.walls.map((w) => [w.id, w]))
  const rooms = Object.fromEntries(candidate.rooms.map((r) => [r.id, r]))
  const exact = model.walls.length > 0
  const size = bounds(model.plot)
  const stroke = Math.max(size.width, size.height) / 500

  const openings = [
    ...candidate.windows.map((w) => ({ id: `window:${w.id}`, colour: DRAWING.window, shapes: windowShapes(w, walls[w.wall_id]) })),
    ...candidate.doors.map((d) => ({ id: `door:${d.id}`, colour: DRAWING.door, shapes: doorShapes(d, walls[d.wall_id], rooms) })),
    ...candidate.entrances.map((e) => ({
      id: `entrance:${e.id}`,
      colour: DRAWING.entrance,
      shapes: doorShapes({ ...e, type: 'internal', to_room: e.room_id }, walls[e.wall_id], rooms),
    })),
  ]

  return (
    <div className="relative">
      <svg
        role="img"
        aria-label={`Assembling the floor plan with ${candidate.rooms.length} rooms`}
        viewBox={`${view.x} ${view.y} ${view.w} ${view.h}`}
        className="h-[24rem] w-full rounded-xl border border-ash-200 bg-white sm:h-[34rem]"
      >
        <polygon points={ring(model.plot)} fill={DRAWING.garden} {...appearing(0)} />
        <polygon
          points={ring(model.plot)} fill="none" stroke={DRAWING.plotLine} strokeWidth={stroke * 2} pathLength="1"
          className="assemble-outline" style={{ '--for': seconds(PHASES[0].duration) }}
        />
        {model.buildable && (
          <polygon points={ring(model.buildable)} fill="none" stroke={DRAWING.setback} strokeWidth={stroke} strokeDasharray={`${stroke * 6} ${stroke * 4}`} {...appearing(0.4)} />
        )}
        <g fill={DRAWING.paving} stroke={DRAWING.pavingLine} strokeWidth={stroke} {...appearing(phaseEnd('fittings'))}>
          {[...model.driveways, ...model.paths].map((p, i) => <polygon key={i} points={ring(p)} />)}
        </g>

        {model.floors.map((f) => (
          <g key={f.id} {...flying(f.id)}>
            <polygon points={ring(f.ring)} fill={ZONE_COLORS[zoneOf(rooms[f.roomId])] ?? ZONE_COLORS.service} />
          </g>
        ))}

        <g className={exact ? 'assemble-leave' : undefined} style={{ '--at': seconds(phaseEnd('walls')) }} fill={DRAWING.wallOuter}>
          {model.panels.map((p) => (
            <g key={p.id} {...flying(p.id)}><polygon points={ring(boxCorners(p))} /></g>
          ))}
        </g>
        {exact && (
          <g {...appearing(phaseEnd('walls'))}>
            {model.walls.map((w, i) => (
              <path key={i} fillRule="evenodd" d={[w.boundary, ...w.holes].map(path).join('')} fill={w.type === 'exterior' ? DRAWING.wallOuter : DRAWING.wallInner} />
            ))}
          </g>
        )}

        {openings.map((o) => (
          <g key={o.id} fill="none" stroke={o.colour} strokeWidth={stroke * 1.5}>
            <g {...flying(o.id)}>{o.shapes.map((s, i) => <Shape key={i} shape={s} />)}</g>
          </g>
        ))}

        <g fill="none" stroke={DRAWING.furniture} strokeWidth={stroke}>
          {candidate.furniture.map((f) => (
            <g key={f.id} {...flying(`furniture:${f.id}`)}>{furnitureShapes(f).map((s, i) => <Shape key={i} shape={s} />)}</g>
          ))}
        </g>

        <g {...appearing(TOTAL_S - 0.4)} textAnchor="middle" fill={DRAWING.text} stroke={DRAWING.halo} strokeWidth={0.08} paintOrder="stroke" fontWeight="600">
          {model.labels.map((l) => <text key={l.roomId} x={l.at.x} y={-l.at.y} fontSize={Math.max(view.w, view.h) / 55}>{l.name}</text>)}
        </g>
      </svg>
      <Button size="sm" className="absolute right-3 top-3" onClick={() => onDone()}>Skip</Button>
    </div>
  )
}
