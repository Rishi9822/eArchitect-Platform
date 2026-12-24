import { describeWarning } from '../lib/messages.js'
import { Alert } from './ui.jsx'

export default function WarningsList({ warnings = [] }) {
  if (!warnings.length) return null
  const seen = new Set()
  const items = warnings
    .map(describeWarning)
    .filter((w) => (seen.has(w.title) ? false : seen.add(w.title)))
  return (
    <div className="space-y-2">
      {items.map((w) => (
        <Alert key={w.title} tone="warn" title={w.title}>
          {w.body}
        </Alert>
      ))}
    </div>
  )
}
