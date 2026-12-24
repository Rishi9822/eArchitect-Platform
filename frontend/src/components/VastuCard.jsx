import { vastuChecks } from '../lib/layoutDisplay.js'
import { fmtNumber } from '../lib/units.js'
import { Card } from './ui.jsx'

const RATING = {
  ideal: ['✓', 'text-ash-600', 'good place'],
  acceptable: ['◐', 'text-sand-700', 'acceptable'],
  avoid: ['✗', 'text-red-700', 'better elsewhere'],
}

export default function VastuCard({ vastu, labels }) {
  const checks = vastuChecks(vastu, labels)
  if (!checks.length) return null
  return (
    <Card title={`Vastu · ${fmtNumber((vastu.score ?? 0) * 100, 0)} / 100`} className="no-print">
      <ul className="grid gap-x-6 gap-y-1.5 text-sm sm:grid-cols-2">
        {checks.map((c) => {
          const [mark, colour, word] = RATING[c.rating]
          return (
            <li key={c.key} className="flex items-start gap-2 text-ash-800">
              <span aria-label={word} className={colour}>{mark}</span>
              <span>
                {c.name} in the {c.zone}
                {c.better && <span className="text-ash-600"> · best in the {c.better}</span>}
              </span>
            </li>
          )
        })}
      </ul>
      <p className="mt-2 text-xs text-ash-600">
        Schools of Vastu differ; this follows the placements most of them share. The road, the plot and sound planning come first.
      </p>
    </Card>
  )
}
