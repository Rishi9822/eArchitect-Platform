import { useId } from 'react'
import { LIMITS, ROOM_TYPES, ZONES, ENTRANCE_SIDES, entranceSideLabel } from '../lib/limits.js'
import { PROGRAMME_PRESETS } from '../lib/presets.js'
import { fmtNumber, sqftToSqm, sqmToSqft } from '../lib/units.js'
import { Button, Card, Field, NumberInput, Alert } from './ui.jsx'

export default function ProgrammePanel({ project, dispatch, validation, plotAreaSqm }) {
  const { rooms, entrance, preferences, candidateCount } = project
  const { errors, warnings, totalRooms } = validation
  const requested = rooms.reduce((s, r) => s + (Number.isFinite(r.min_area) && Number.isFinite(r.count) ? r.min_area * r.count : 0), 0)
  const plotSqft = sqmToSqft(plotAreaSqm || 0)

  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_20rem]">
      <Card
        title={`Rooms (${totalRooms} total)`}
        actions={
          <div className="flex gap-1.5">
            {PROGRAMME_PRESETS.map((p) => (
              <Button key={p.id} size="sm" onClick={() => dispatch({ type: 'rooms/preset', id: p.id })}>
                {p.label}
              </Button>
            ))}
          </div>
        }
      >
        <div className="space-y-2">
          <div className="hidden grid-cols-[minmax(0,1.6fr)_4.5rem_6rem_auto] gap-2 px-1 text-xs text-gray-500 sm:grid">
            <span>Type</span><span>Count</span><span>Min area (sq ft)</span><span />
          </div>
          {rooms.map((r, i) => (
            <RoomRow key={r.key} index={i} room={r} dispatch={dispatch} />
          ))}
        </div>
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <Button variant="primary" size="sm" disabled={rooms.length >= LIMITS.MAX_ROOM_ENTRIES} onClick={() => dispatch({ type: 'rooms/add' })}>
            + Add room
          </Button>
          <span className="text-xs text-gray-500">
            Requested ≈ {fmtNumber(requested, 0)} sq ft ({fmtNumber(sqftToSqm(requested), 0)} m²) on a {fmtNumber(plotSqft, 0)} sq ft plot
          </span>
        </div>
        <div className="mt-3 space-y-1">
          {errors.map((e, i) => (
            <p key={`${e.code}${i}`} role="alert" className="text-xs text-red-300">• {e.message}</p>
          ))}
          {warnings.map((w) => (
            <p key={w.code} className="text-xs text-amber-300">⚠ {w.message}</p>
          ))}
        </div>
      </Card>

      <div className="space-y-4">
        <Card title="Entrance">
          <div className="space-y-3">
            <Field label="Entrance side" hint="Left and right are as seen from inside the house, looking at the road. The car bay is placed beside the entrance.">
              {(id, cls) => (
                <select id={id} className={cls} value={entrance.side} onChange={(e) => dispatch({ type: 'entrance/set', patch: { side: e.target.value } })}>
                  {ENTRANCE_SIDES.map((s) => (
                    <option key={s} value={s}>{entranceSideLabel(s, project.plot.roadSide)}</option>
                  ))}
                </select>
              )}
            </Field>
            <Field label="Entrance width (m)" hint="Up to 2.4 m is planned.">
              {(id, cls) => (
                <NumberInput id={id} className={cls} value={entrance.width} min={0.5} max={LIMITS.MAX_ENTRANCE_WIDTH_M} step={0.1} onChange={(v) => dispatch({ type: 'entrance/set', patch: { width: v } })} />
              )}
            </Field>
          </div>
        </Card>

        <Card title="Preferences">
          <div className="space-y-2 text-sm text-gray-300">
            <Check label="Include car parking" checked={preferences.parking} onChange={(v) => dispatch({ type: 'preferences/set', patch: { parking: v } })} />
            <Check label="Staircase to the roof" hint="Also for a ground-floor-only house, so the roof can be reached." checked={preferences.staircase !== false} onChange={(v) => dispatch({ type: 'preferences/set', patch: { staircase: v } })} />
            <Check label="Prefer Vastu directions" hint="Chooses between sound plans; it never breaks a planning rule." checked={preferences.vastu} onChange={(v) => dispatch({ type: 'preferences/set', patch: { vastu: v } })} />
            <Check label="Prioritise ventilation" checked={preferences.ventilation_priority} onChange={(v) => dispatch({ type: 'preferences/set', patch: { ventilation_priority: v } })} />
            <Check label="Prioritise natural light" checked={preferences.natural_light_priority} onChange={(v) => dispatch({ type: 'preferences/set', patch: { natural_light_priority: v } })} />
            <Field label="Room sizes" hint="“Automatic” makes rooms bigger when the plot has space to spare.">
              {(id, cls) => (
                <select id={id} className={cls} value={preferences.spaciousness ?? 'auto'} onChange={(e) => dispatch({ type: 'preferences/set', patch: { spaciousness: e.target.value } })}>
                  <option value="auto">Automatic (fit the plot)</option>
                  <option value="standard">Standard</option>
                  <option value="generous">Generous (use more of the plot)</option>
                </select>
              )}
            </Field>
            <Field label="Layout options">
              {(id, cls) => (
                <select id={id} className={cls} value={candidateCount} onChange={(e) => dispatch({ type: 'candidateCount', value: Number(e.target.value) })}>
                  {[1, 2, 3].map((n) => (
                    <option key={n} value={n}>{n}</option>
                  ))}
                </select>
              )}
            </Field>
          </div>
        </Card>
        {errors.length === 0 && <Alert tone="good">Programme is valid.</Alert>}
      </div>
    </div>
  )
}

function Check({ label, hint, checked, onChange }) {
  const hintId = useId()
  return (
    <div>
      <label className="flex cursor-pointer items-center gap-2">
        <input type="checkbox" className="h-4 w-4 accent-indigo-500" checked={!!checked} aria-describedby={hint ? hintId : undefined} onChange={(e) => onChange(e.target.checked)} />
        {label}
      </label>
      {hint && <p id={hintId} className="ml-6 text-xs text-gray-500">{hint}</p>}
    </div>
  )
}

function RoomRow({ index, room, dispatch }) {
  const update = (patch) => dispatch({ type: 'rooms/update', key: room.key, patch })
  const base = 'w-full rounded-md border border-white/10 bg-[#11151f] px-2 py-1.5 text-sm text-gray-100'
  return (
    <div className="rounded-lg bg-white/[0.03] p-2">
      <div className="grid grid-cols-[minmax(0,1fr)_4.5rem_6rem_auto] items-center gap-2 max-sm:grid-cols-2">
        <select aria-label={`Row ${index + 1} room type`} className={base} value={room.type} onChange={(e) => update({ type: e.target.value })}>
          {ROOM_TYPES.map((t) => (
            <option key={t.value} value={t.value}>{t.label}</option>
          ))}
        </select>
        <NumberInput aria-label={`Row ${index + 1} count`} className={base} value={room.count} min={1} max={LIMITS.MAX_ROOM_COUNT} step={1} onChange={(v) => update({ count: v })} />
        <NumberInput aria-label={`Row ${index + 1} minimum area in square feet`} className={base} value={room.min_area} min={1} step={5} onChange={(v) => update({ min_area: v })} />
        <Button size="sm" variant="danger" aria-label={`Remove row ${index + 1}`} onClick={() => dispatch({ type: 'rooms/remove', key: room.key })}>
          Remove
        </Button>
      </div>
      <details className="mt-1.5 text-xs text-gray-400">
        <summary className="cursor-pointer select-none">More options</summary>
        <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-4">
          <label className="space-y-1">Min width (ft)
            <NumberInput className={base} value={room.min_width ?? Number.NaN} min={0.1} step={0.5} onChange={(v) => update({ min_width: Number.isFinite(v) ? v : undefined })} />
          </label>
          <label className="space-y-1">Min length (ft)
            <NumberInput className={base} value={room.min_length ?? Number.NaN} min={0.1} step={0.5} onChange={(v) => update({ min_length: Number.isFinite(v) ? v : undefined })} />
          </label>
          <label className="space-y-1">Zone
            <select className={base} value={room.zone ?? ''} onChange={(e) => update({ zone: e.target.value || undefined })}>
              <option value="">Automatic</option>
              {ZONES.map((z) => (
                <option key={z} value={z}>{z}</option>
              ))}
            </select>
          </label>
          <label className="flex items-end gap-2 pb-1.5">
            <input type="checkbox" className="h-4 w-4 accent-indigo-500" checked={!!room.exterior_wall_required} onChange={(e) => update({ exterior_wall_required: e.target.checked || undefined })} />
            Needs outside wall
          </label>
        </div>
      </details>
    </div>
  )
}
