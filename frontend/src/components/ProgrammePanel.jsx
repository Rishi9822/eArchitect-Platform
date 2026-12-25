import { FLOOR_NAMES, floorCount, floorOf } from '../lib/floors.js'
import { LIMITS, ROOM_LABELS, ROOM_TYPES, ZONES, ENTRANCE_SIDES, entranceSideLabel } from '../lib/limits.js'
import { PROGRAMME_PRESETS } from '../lib/presets.js'
import { describeRooms, estimateFit, matchingPreset } from '../lib/summary.js'
import { fmtNumber, sqftToSqm, sqmToSqft } from '../lib/units.js'
import { Button, Card, Choice, Field, INPUT, NumberInput, Switch } from './ui.jsx'

const PRESET_NOTES = {
  '1bhk': '1 bedroom, living, kitchen, toilet',
  '2bhk': '2 bedrooms, living, dining, kitchen, 2 toilets',
  '3bhk': 'Master + 2 bedrooms, living, dining, kitchen, 3 toilets',
}
const EXTRAS = ['study', 'pooja', 'store', 'utility', 'foyer', 'verandah']
const FIT = {
  roomy: { bar: 'bg-ash-500', text: 'Fits comfortably. Rooms can grow to use the space.' },
  tight: { bar: 'bg-sand-500', text: 'A tight fit. Rooms will be close to their minimum size.' },
  over: { bar: 'bg-red-600', text: 'Probably too much for this plot. Expect a smaller house, or remove a room.' },
}

export default function ProgrammePanel({ project, dispatch, validation, plotAreaSqm }) {
  const { rooms, entrance, preferences, candidateCount } = project
  const { errors, warnings, totalRooms } = validation
  const requested = rooms.reduce((s, r) => s + (Number.isFinite(r.min_area) && Number.isFinite(r.count) ? r.min_area * r.count : 0), 0)
  const plotSqft = sqmToSqft(plotAreaSqm || 0)
  const preset = matchingPreset(rooms)
  const floors = floorCount(preferences)
  const setPreference = (patch) => dispatch({ type: 'preferences/set', patch })

  const addExtra = (type) => {
    const row = rooms.find((r) => r.type === type)
    if (row) dispatch({ type: 'rooms/update', key: row.key, patch: { count: Math.min(LIMITS.MAX_ROOM_COUNT, (row.count || 0) + 1) } })
    else dispatch({ type: 'rooms/add', roomType: type })
  }

  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_21rem]">
      <div className="space-y-4">
        <Card title="How big is your house?" hint="Start from a typical house. You can change every room below.">
          <div className="grid gap-2 sm:grid-cols-3" role="group" aria-label="House size">
            {PROGRAMME_PRESETS.map((p) => (
              <Choice key={p.id} active={preset === p.id} aria-label={p.label} aria-describedby={`preset-${p.id}`} onClick={() => dispatch({ type: 'rooms/preset', id: p.id })}>
                <span className="block text-lg font-semibold text-plum-800">{p.label}</span>
                <span id={`preset-${p.id}`} className="mt-0.5 block text-xs text-ash-600">{PRESET_NOTES[p.id]}</span>
              </Choice>
            ))}
          </div>
          <div className="mt-4 flex flex-wrap items-center gap-x-3 gap-y-2">
            <span className="text-sm font-medium text-ash-800" id="floors-label">Floors</span>
            <div className="inline-flex rounded-lg border border-ash-300 p-0.5 text-sm" role="group" aria-labelledby="floors-label">
              {[[1, 'Ground floor only'], [2, 'Two floors']].map(([n, name]) => (
                <button
                  key={n}
                  type="button"
                  aria-pressed={floors === n}
                  onClick={() => dispatch({ type: 'floors/set', value: n })}
                  className={`cursor-pointer rounded-md px-3 py-1 font-medium focus-visible:outline-2 focus-visible:outline-clay-500 ${floors === n ? 'bg-plum-700 text-white' : 'text-ash-700 hover:bg-ash-100'}`}
                >
                  {name}
                </button>
              ))}
            </div>
            {floors === 2 && <span className="text-xs text-ash-600">Check the floor of each room below. The staircase is added for you.</span>}
          </div>
        </Card>

        <Card title={`Rooms (${totalRooms} total)`} hint={describeRooms(rooms) || undefined}>
          <div className="space-y-2">
            {rooms.map((r, i) => (
              <RoomRow key={r.key} index={i} room={r} floors={floors} dispatch={dispatch} />
            ))}
          </div>
          <div className="mt-4 flex flex-wrap items-center gap-1.5" role="group" aria-label="Add a room">
            <Button size="sm" disabled={rooms.length >= LIMITS.MAX_ROOM_ENTRIES} onClick={() => dispatch({ type: 'rooms/add' })}>
              + Add room
            </Button>
            {EXTRAS.map((type) => (
              <Button
                key={type}
                size="sm"
                variant="ghost"
                aria-label={`Add ${ROOM_LABELS[type].toLowerCase()}`}
                disabled={rooms.length >= LIMITS.MAX_ROOM_ENTRIES && !rooms.some((r) => r.type === type)}
                onClick={() => addExtra(type)}
              >
                + {ROOM_LABELS[type]}
              </Button>
            ))}
          </div>
          <div className="mt-3 space-y-1">
            {errors.map((e, i) => (
              <p key={`${e.code}${i}`} role="alert" className="text-sm text-red-700">• {e.message}</p>
            ))}
            {warnings.map((w) => (
              <p key={w.code} className="text-sm text-sand-700">⚠ {w.message}</p>
            ))}
          </div>
        </Card>
      </div>

      <div className="space-y-4">
        <FitMeter project={project} requested={requested} plotSqft={plotSqft} />

        <Card title="What would you like?">
          <div className="space-y-4">
            <Switch label="Include parking" hint="At the road, with the front door opening from it into the living room. On a tight plot: a space for two-wheelers." checked={preferences.parking} onChange={(v) => setPreference({ parking: v })} />
            <Field label="Living and dining" hint="“Automatic” makes them one room only when something you asked for would not fit otherwise.">
              {(id, cls) => (
                <select id={id} className={cls} value={preferences.living_dining ?? 'auto'} onChange={(e) => setPreference({ living_dining: e.target.value })}>
                  <option value="auto">Automatic</option>
                  <option value="combined">One combined room</option>
                  <option value="separate">Two separate rooms</option>
                </select>
              )}
            </Field>
            {floors === 2 ? (
              <Switch label="Staircase" hint="It joins the two floors." checked disabled onChange={() => {}} />
            ) : (
              <Switch label="Staircase to the roof" hint="Also for a ground-floor-only house, so the roof can be reached." checked={preferences.staircase !== false} onChange={(v) => setPreference({ staircase: v })} />
            )}
            <Switch label="Prefer Vastu directions" hint="Chooses between sound plans; it never breaks a planning rule." checked={preferences.vastu} onChange={(v) => setPreference({ vastu: v })} />
          </div>
        </Card>

        <Card title="Entrance">
          <Field label="Entrance side" hint="Left and right are as seen from inside the house, looking at the road.">
            {(id, cls) => (
              <select id={id} className={cls} value={entrance.side} onChange={(e) => dispatch({ type: 'entrance/set', patch: { side: e.target.value } })}>
                {ENTRANCE_SIDES.map((s) => (
                  <option key={s} value={s}>{entranceSideLabel(s, project.plot.roadSide)}</option>
                ))}
              </select>
            )}
          </Field>
        </Card>

        <Card>
          <details>
            <summary className="cursor-pointer select-none text-base font-semibold text-plum-800">More preferences</summary>
            <p className="mt-1 text-xs text-ash-600">The usual choices are already set.</p>
            <div className="mt-4 space-y-4">
              <Field label="Room sizes" hint="“Automatic” makes rooms bigger when the plot has space to spare.">
                {(id, cls) => (
                  <select id={id} className={cls} value={preferences.spaciousness ?? 'auto'} onChange={(e) => setPreference({ spaciousness: e.target.value })}>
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
              <Field label="Entrance width (m)" hint="Up to 2.4 m is planned.">
                {(id, cls) => (
                  <NumberInput id={id} className={cls} value={entrance.width} min={0.5} max={LIMITS.MAX_ENTRANCE_WIDTH_M} step={0.1} onChange={(v) => dispatch({ type: 'entrance/set', patch: { width: v } })} />
                )}
              </Field>
              <Switch label="Prioritise ventilation" checked={preferences.ventilation_priority} onChange={(v) => setPreference({ ventilation_priority: v })} />
              <Switch label="Prioritise natural light" checked={preferences.natural_light_priority} onChange={(v) => setPreference({ natural_light_priority: v })} />
            </div>
          </details>
        </Card>
      </div>
    </div>
  )
}

function FitMeter({ project, requested, plotSqft }) {
  const { buildable, share, level } = estimateFit(project)
  const { bar, text } = FIT[level]
  return (
    <Card title="Will it fit?">
      <div className="h-2.5 overflow-hidden rounded-full bg-ash-100" aria-hidden="true">
        <div className={`h-full rounded-full transition-[width] ${bar}`} style={{ width: `${Math.min(100, Math.max(4, share * 100))}%` }} />
      </div>
      <p className="mt-2 text-sm font-medium text-ash-800" role="status">{text}</p>
      <p className="mt-1 text-xs text-ash-600">
        Requested ≈ {fmtNumber(requested, 0)} sq ft ({fmtNumber(sqftToSqm(requested), 0)} m²) on a {fmtNumber(plotSqft, 0)} sq ft plot,
        about {fmtNumber(sqmToSqft(buildable), 0)} sq ft of it buildable.
      </p>
    </Card>
  )
}

function RoomRow({ index, room, floors, dispatch }) {
  const update = (patch) => dispatch({ type: 'rooms/update', key: room.key, patch })
  const name = `Row ${index + 1}`
  const small = `${INPUT} !px-2 !py-1.5`
  const count = Number.isFinite(room.count) ? room.count : 1
  return (
    <div className="rounded-xl border border-ash-200 bg-ash-50/60 p-2.5">
      <div
        className={`grid grid-cols-[8.5rem_minmax(0,1fr)] items-end gap-2 ${floors === 2 ? 'sm:grid-cols-[minmax(0,1fr)_7.5rem_8rem_8.5rem_auto]' : 'sm:grid-cols-[minmax(0,1fr)_8rem_8.5rem_auto]'}`}
      >
        <div className="space-y-1 max-sm:col-span-2">
          <span className="block text-xs text-ash-600" aria-hidden="true">Room</span>
          <select aria-label={`${name} room type`} className={small} value={room.type} onChange={(e) => update({ type: e.target.value })}>
            {ROOM_TYPES.map((t) => (
              <option key={t.value} value={t.value}>{t.label}</option>
            ))}
          </select>
        </div>
        {floors === 2 && (
          <div className="space-y-1 max-sm:col-span-2">
            <span className="block text-xs text-ash-600" aria-hidden="true">Floor</span>
            <select
              aria-label={`${name} floor`}
              className={small}
              value={floorOf(room)}
              disabled={room.type === 'parking'}
              onChange={(e) => update({ floor: Number(e.target.value) })}
            >
              {FLOOR_NAMES.map((label, i) => <option key={label} value={i}>{label}</option>)}
            </select>
          </div>
        )}
        <div className="space-y-1">
          <span className="block text-xs text-ash-600" aria-hidden="true">How many</span>
          <div className="flex items-center gap-1">
            <Button size="sm" aria-label={`${name} one fewer`} disabled={count <= 1} onClick={() => update({ count: count - 1 })}>−</Button>
            <NumberInput aria-label={`${name} count`} className={`${small} text-center [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none`} value={room.count} min={1} max={LIMITS.MAX_ROOM_COUNT} step={1} onChange={(v) => update({ count: v })} />
            <Button size="sm" aria-label={`${name} one more`} disabled={count >= LIMITS.MAX_ROOM_COUNT} onClick={() => update({ count: count + 1 })}>+</Button>
          </div>
        </div>
        <div className="space-y-1">
          <span className="block text-xs text-ash-600" aria-hidden="true">
            Min. sq ft each{Number.isFinite(room.min_area) ? ` (${fmtNumber(sqftToSqm(room.min_area), 0)} m²)` : ''}
          </span>
          <NumberInput aria-label={`${name} minimum area in square feet`} className={small} value={room.min_area} min={1} step={5} onChange={(v) => update({ min_area: v })} />
        </div>
        <Button size="sm" variant="danger" className="max-sm:col-span-2 max-sm:justify-self-end" aria-label={`Remove row ${index + 1}`} onClick={() => dispatch({ type: 'rooms/remove', key: room.key })}>
          Remove
        </Button>
      </div>
      <details className="mt-2 text-xs text-ash-700">
        <summary className="cursor-pointer select-none text-ash-600 hover:text-ash-800">More options</summary>
        <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-4">
          <label className="space-y-1">Min width (ft)
            <NumberInput className={small} value={room.min_width ?? Number.NaN} min={0.1} step={0.5} onChange={(v) => update({ min_width: Number.isFinite(v) ? v : undefined })} />
          </label>
          <label className="space-y-1">Min length (ft)
            <NumberInput className={small} value={room.min_length ?? Number.NaN} min={0.1} step={0.5} onChange={(v) => update({ min_length: Number.isFinite(v) ? v : undefined })} />
          </label>
          <label className="space-y-1">Zone
            <select className={small} value={room.zone ?? ''} onChange={(e) => update({ zone: e.target.value || undefined })}>
              <option value="">Automatic</option>
              {ZONES.map((z) => (
                <option key={z} value={z}>{z}</option>
              ))}
            </select>
          </label>
          <label className="flex items-end gap-2 pb-2">
            <input type="checkbox" className="h-4 w-4 accent-clay-600" checked={!!room.exterior_wall_required} onChange={(e) => update({ exterior_wall_required: e.target.checked || undefined })} />
            Needs outside wall
          </label>
        </div>
      </details>
    </div>
  )
}
