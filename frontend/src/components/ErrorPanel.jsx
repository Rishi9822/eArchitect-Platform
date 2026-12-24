import { describeError } from '../lib/messages.js'
import { Alert, Button } from './ui.jsx'

export default function ErrorPanel({ error, onRetry, onChangeInputs }) {
  if (!error) return null
  const info = describeError(error)
  return (
    <Alert
      tone="bad"
      title={info.title}
      actions={(onRetry || onChangeInputs) && (
        <>
          {onRetry && <Button size="sm" onClick={onRetry}>Try again</Button>}
          {onChangeInputs && error.code === 'LAYOUT_INFEASIBLE' && <Button size="sm" onClick={onChangeInputs}>Change the rooms</Button>}
        </>
      )}
    >
      <p>{info.body}</p>
      {Array.isArray(info.fieldErrors) && info.fieldErrors.length > 0 && (
        <ul className="mt-1 list-disc pl-4">
          {info.fieldErrors.slice(0, 6).map((e, i) => (
            <li key={i}>
              {Array.isArray(e.loc) ? e.loc.filter((p) => p !== 'body').join(' › ') : 'input'}: {e.msg ?? e.message}
            </li>
          ))}
        </ul>
      )}
      {info.errorId && <p className="mt-1 opacity-70">Reference: {info.errorId}</p>}
    </Alert>
  )
}
