import { bounds } from '../lib/geometry.js'
import { zoneOf } from '../lib/layoutDisplay.js'
import { DRAWING, ZONE_COLORS } from '../lib/theme.js'

const ring = (points) => points.map((p) => `${p.x},${-p.y}`).join(' ')

/** Small picture of a plot, with the rooms of a plan on it if there are any. Decorative: the text next to it says the same. */
export default function PlanThumb({ plot, rooms = [], className = 'h-24 w-full' }) {
  if (!plot || plot.length < 3) return <div className={className} aria-hidden="true" />
  const b = bounds(plot)
  const span = Math.max(b.width, b.height, 1)
  const pad = span * 0.05
  return (
    <svg
      aria-hidden="true"
      className={className}
      viewBox={`${b.minX - pad} ${-b.maxY - pad} ${b.width + pad * 2} ${b.height + pad * 2}`}
      preserveAspectRatio="xMidYMid meet"
    >
      <polygon points={ring(plot)} fill={rooms.length ? DRAWING.garden : '#eedfdd'} stroke={rooms.length ? DRAWING.setback : DRAWING.accent} strokeWidth={span * 0.012} strokeLinejoin="round" />
      {rooms.map((r) => (
        <polygon key={r.id} points={ring(r.polygon)} fill={ZONE_COLORS[zoneOf(r)] ?? ZONE_COLORS.service} stroke={DRAWING.wallOuter} strokeWidth={span * 0.01} strokeLinejoin="round" />
      ))}
    </svg>
  )
}
