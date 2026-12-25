import { useEffect } from 'react'
import { floorView } from '../lib/floors.js'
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

/**
 * Tools for changing the selected plan. The drawing itself carries the wall handles.
 * `candidate` is the floor on the screen; `house` the whole option it belongs to.
 */
export default function EditPanel({ editing, candidate, house = candidate, floor = 0, labels, selected, onSelect, onDone }) {
  const { locked, busy } = editing
  const twoFloors = !!house.upper_floors?.length
  const options = (editing.optionsFloor ?? 0) === floor ? editing.options : null
  const rooms = candidate.rooms
    // with two floors the stair joins them: it cannot be moved, swapped or locked
    .filter((r) => !FIXED.has(r.type) && !(twoFloors && r.type === 'staircase'))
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
      <p className="text-xs text-ash-600">
        {floor === 0 && 'The car bay stays where it is; '}{floor === 0 ? 'rearranging' : 'Rearranging'} may draw the passage anew.
        {twoFloors && ' The staircase joins the two floors, so it stays too.'}
      </p>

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
        <Button size="sm" disabled={chosen.length !== 2 || !!busy} title={chosen.length === 2 ? undefined : 'Choose exactly two rooms'} onClick={() => editing.swap(chosen[0], chosen[1], floor)}>
          Swap two rooms
        </Button>
        <Button size="sm" variant="primary" disabled={!!busy} onClick={() => editing.replan(floor)}>
          {candidate.rooms.some((r) => locked.includes(r.id) && !(twoFloors && r.type === 'staircase')) ? 'Regenerate the rest' : 'Rearrange all rooms'}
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
            <Button key={o.id} size="sm" aria-pressed={o.id === house.id} variant={o.id === house.id ? 'primary' : 'secondary'} onClick={() => editing.choose(i)}>
              Arrangement {i + 1} · {fmtNumber((floorView(o, floor).score.overall ?? 0) * 100, 0)} / 100
            </Button>
          ))}
          <Button size="sm" variant="ghost" disabled={!!busy} onClick={editing.moreOptions}>Show others</Button>
        </div>
      )}
    </div>
  )
}
