import { useEffect } from 'react'
import { withRoomNames } from '../lib/layoutDisplay.js'
import { describeError } from '../lib/messages.js'
import { fmtNumber } from '../lib/units.js'
import { Alert, Button, Spinner } from './ui.jsx'

const BUSY = {
  move_wall: 'Moving the wall and checking the plan…',
  swap_rooms: 'Swapping the rooms and checking the plan…',
  replan: 'Looking for other arrangements…',
}
const FIXED = new Set(['passage', 'corridor'])

/** Tools for changing the selected plan. The drawing itself carries the wall handles. */
export default function EditPanel({ editing, candidate, labels, selected, onSelect, onDone }) {
  const { locked, options, busy } = editing
  const rooms = candidate.rooms
    .filter((r) => !FIXED.has(r.type))
    .sort((a, b) => labels[a.id].localeCompare(labels[b.id], 'en', { numeric: true }))
  const chosen = rooms.filter((r) => selected.includes(r.id)).map((r) => r.id)
  const allLocked = chosen.length > 0 && chosen.every((id) => locked.includes(id))
  const error = editing.error ? describeError(editing.error) : null

  const { undo, redo, canUndo, canRedo } = editing
  useEffect(() => {
    const onKey = (e) => {
      if (!(e.ctrlKey || e.metaKey) || e.altKey || e.target.closest?.('input, textarea, select')) return
      const key = e.key.toLowerCase()
      const back = key === 'z' && !e.shiftKey
      const forward = key === 'y' || (key === 'z' && e.shiftKey)
      if ((back && canUndo) || (forward && canRedo)) {
        e.preventDefault()
        if (back) undo()
        else redo()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [undo, redo, canUndo, canRedo])

  return (
    <div className="no-print mb-3 space-y-3 rounded-xl border border-clay-200 bg-clay-50 p-3 sm:p-4" role="region" aria-label="Edit plan">
      <ul className="list-disc space-y-0.5 pl-4 text-sm text-ash-800">
        <li><strong>Move a wall:</strong> drag its round handle in the drawing.</li>
        <li><strong>Swap two rooms:</strong> click both of them, then “Swap two rooms”.</li>
        <li><strong>Keep what you like:</strong> click those rooms, press “Lock”, then have the rest arranged again.</li>
      </ul>
      <p className="text-xs text-ash-600">The passage and the car bay stay where they are.</p>

      <div className="flex flex-wrap gap-1.5" role="group" aria-label="Rooms">
        {rooms.map((r) => {
          const on = selected.includes(r.id)
          const isLocked = locked.includes(r.id)
          return (
            <button
              key={r.id}
              type="button"
              aria-pressed={on}
              onClick={() => onSelect(r.id)}
              className={`cursor-pointer rounded-full border px-2.5 py-1 text-xs ${on ? 'border-clay-600 bg-clay-600 text-white' : 'border-ash-300 bg-white text-ash-800 hover:bg-ash-100'}`}
            >
              {labels[r.id]}{isLocked && <span aria-label="locked"> 🔒</span>}
            </button>
          )
        })}
      </div>

      <div className="flex flex-wrap items-center gap-1.5">
        <Button size="sm" disabled={!chosen.length || !!busy} onClick={() => editing.setLocked(chosen, !allLocked)}>
          {allLocked ? 'Unlock' : 'Lock'}
        </Button>
        <Button size="sm" disabled={chosen.length !== 2 || !!busy} title={chosen.length === 2 ? undefined : 'Choose exactly two rooms'} onClick={() => editing.swap(chosen[0], chosen[1])}>
          Swap two rooms
        </Button>
        <Button size="sm" variant="primary" disabled={!!busy} onClick={editing.replan}>
          {locked.length ? 'Regenerate the rest' : 'Rearrange all rooms'}
        </Button>
        <span className="mx-1 h-5 w-px bg-ash-300" aria-hidden="true" />
        <Button size="sm" variant="ghost" disabled={!canUndo} onClick={undo}>Undo</Button>
        <Button size="sm" variant="ghost" disabled={!canRedo} onClick={redo}>Redo</Button>
        <Button size="sm" variant="ghost" disabled={!editing.edited} onClick={editing.reset}>Back to original</Button>
        <Button size="sm" className="ml-auto" onClick={onDone}>Done</Button>
      </div>

      <div role="status" className="text-sm text-clay-700 empty:hidden">
        {busy ? <span className="inline-flex items-center gap-2"><Spinner />{BUSY[busy]}</span> : null}
      </div>
      {error && <Alert tone="warn" title={error.title}>{withRoomNames(error.body, labels)}</Alert>}

      {options && (
        <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Arrangements">
          {options.map((o, i) => (
            <Button key={o.id} size="sm" aria-pressed={o.id === candidate.id} variant={o.id === candidate.id ? 'primary' : 'secondary'} onClick={() => editing.choose(i)}>
              Arrangement {i + 1} · {fmtNumber((o.score.overall ?? 0) * 100, 0)} / 100
            </Button>
          ))}
          <Button size="sm" variant="ghost" disabled={!!busy} onClick={editing.moreOptions}>Show others</Button>
        </div>
      )}
    </div>
  )
}
