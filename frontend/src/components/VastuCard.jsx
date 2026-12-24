import { vastuChecks } from '../lib/layoutDisplay.js'
import { fmtNumber } from '../lib/units.js'
import { Card } from './ui.jsx'

const RATING = {
  ideal: ['✓', 'text-emerald-400', 'good place'],
  acceptable: ['◐', 'text-amber-400', 'acceptable'],
  avoid: ['✗', 'text-red-400', 'better elsewhere'],
}

export default function VastuCard({ vastu, labels }) {
  const checks = vastuChecks(vastu, labels)
  if (!checks.length) return null
  return (
    <Card title={`Vastu · ${fmtNumber((vastu.score ?? 0) * 100, 0)} / 100`} className="no-print">
      <ul className="grid gap-x-6 gap-y-1 text-xs sm:grid-cols-2">
        {checks.map((c) => {
          const [mark, colour, word] = RATING[c.rating]
          return (
            <li key={c.key} className="flex items-start gap-2 text-gray-300">
              <span aria-label={word} className={colour}>{mark}</span>
              <span>
                {c.name} in the {c.zone}
                {c.better && <span className="text-gray-500"> · best in the {c.better}</span>}
              </span>
            </li>
          )
        })}
      </ul>
      <p className="mt-2 text-xs text-gray-500">
        Schools of Vastu differ; this follows the placements most of them share. The road, the plot and sound planning come first.
      </p>
    </Card>
  )
}
