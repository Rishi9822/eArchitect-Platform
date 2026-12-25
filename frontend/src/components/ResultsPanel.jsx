import { useMemo, useRef, useState } from 'react'
import { exportDxf, exportJson, exportPng, exportSvg } from '../lib/export.js'
import { FLOOR_NAMES, floorView, houseTotals } from '../lib/floors.js'
import { addedSpacesNote, adjacencyChecks, hasSpareLand, layoutKind, leftOutWarnings, roomLabels, withRoomNames, zoneOf } from '../lib/layoutDisplay.js'
import { fmtNumber, fmtPercent, sqmToSqft } from '../lib/units.js'
import EditPanel from './EditPanel.jsx'
import PlanStage from './PlanStage.jsx'
import PlanThumb from './PlanThumb.jsx'
import VastuCard from './VastuCard.jsx'
import WarningsList from './WarningsList.jsx'
import { Alert, Badge, Button, Card, Choice, Stat } from './ui.jsx'

const SCORE_LABELS = {
  buildable_utilization: 'Plot use',
  program_fit: 'Programme fit',
  building_coverage: 'Coverage',
  aspect_quality: 'Room proportions',
  orthogonality: 'Square corners',
  area_efficiency: 'Area efficiency',
  privacy_depth: 'Privacy',
  toilet_access: 'Toilet access',
  adjacency: 'Adjacencies',
  circulation: 'Circulation',
  natural_light: 'Natural light',
  window_quality: 'Windows',
  ventilation: 'Ventilation',
  parking_accessibility: 'Parking access',
  dead_space_efficiency: 'No wasted space',
  constraint_compliance: 'Rule compliance',
}

const ABOUT_THE_LAND = ['buildable_utilization', 'building_coverage', 'parking_accessibility']
const MIN_TERRACE_NOTE_SQM = 4

const EXPORTS = [
  ['png', 'Picture, for sharing'],
  ['pdf', 'Opens the print window, where you can save a PDF'],
  ['dxf', 'For AutoCAD and other CAD programs'],
  ['svg', 'Drawing that stays sharp at any size'],
  ['json', 'The plan as data'],
]

export default function ResultsPanel({ result, selectedId, onSelect, projectName, onEstimate, editing = null, fresh = false, askedFloors = 1 }) {
  const [units, setUnits] = useState('sqft')
  const [exporting, setExporting] = useState(null)
  const [exportError, setExportError] = useState(null)
  const [editMode, setEditMode] = useState(false)
  const [picked, setPicked] = useState([])
  const [chosenFloor, setChosenFloor] = useState(0)
  const svgRef = useRef(null)

  const candidates = result.candidates
  const base = candidates.find((c) => c.id === selectedId) ?? candidates[0]
  const house = editing?.current ?? base
  const twoFloors = !!house.upper_floors?.length
  const floor = twoFloors ? chosenFloor : 0
  // Everything below the option cards is about the floor on the screen.
  const candidate = useMemo(() => floorView(house, floor), [house, floor])
  const totals = houseTotals(house)
  const m = candidate.measurements
  const labels = roomLabels(candidate.rooms)
  const area = (sqm) => (units === 'sqft' ? `${fmtNumber(sqmToSqft(sqm), 0)} sq ft` : `${fmtNumber(sqm, 1)} m²`)

  const runExport = async (kind) => {
    setExportError(null)
    setExporting(kind)
    try {
      const drawing = twoFloors ? `${projectName} ${FLOOR_NAMES[floor]}` : projectName
      if (kind === 'png') await exportPng(svgRef.current, drawing)
      if (kind === 'svg') exportSvg(svgRef.current, drawing)
      if (kind === 'dxf') exportDxf(result, house, projectName)          // every floor
      if (kind === 'json') exportJson({ layout: result.layout, plot: result.plot, candidate: house }, projectName)
      if (kind === 'pdf') window.print()
    } catch (err) {
      setExportError(err?.message ?? 'Export failed.')
    } finally {
      setExporting(null)
    }
  }

  // Upstairs there is no land to speak of: what the floor leaves free is terrace, and there is no parking.
  const upstairs = candidate.level === 1
  const terraceSqm = upstairs ? (candidate.terraces ?? []).reduce((sum, t) => sum + (Number(t.area_sqm) || 0), 0) : 0
  const scoreEntries = Object.entries(candidate.score)
    .filter(([k, v]) => k in SCORE_LABELS && typeof v === 'number' && !(upstairs && ABOUT_THE_LAND.includes(k)))
    .sort((a, b) => a[1] - b[1])

  const togglePick = (id) => setPicked((p) => (p.includes(id) ? p.filter((x) => x !== id) : [...p, id]))
  const edit = editMode && editing
    ? {
      selected: picked, locked: editing.locked, busy: editing.busy, onSelect: togglePick,
      onMoveWall: (wall, distance) => editing.moveWall(wall, distance, floor),
    }
    : null
  const showFloor = (n) => { setPicked([]); setChosenFloor(n) }
  // the errors of every floor, so that nothing wrong upstairs goes unseen from below
  const floors = twoFloors ? [house, house.upper_floors[0]] : [house]
  const errors = floors.flatMap((f, i) => (
    f.validation.valid ? [] : (f.validation.errors ?? []).map((e) => ({
      floor: i, text: withRoomNames(e.message ?? e.code ?? String(e), roomLabels(f.rooms)),
    }))
  ))
  const unfurnished = (candidate.validation.warnings ?? []).filter((w) => w?.code === 'FURNITURE_DOES_NOT_FIT')
  const addedNote = addedSpacesNote(candidate)
  const leftOut = leftOutWarnings(candidate, result.warnings)
  const adjacency = adjacencyChecks(candidate.score.adjacency_breakdown)

  return (
    <div className="space-y-4">
      <WarningsList warnings={result.warnings} />
      {askedFloors === 2 && !twoFloors && (
        <Alert tone="warn" title="Only a ground floor was planned">
          The planning engine that answered does not know about first floors yet. Rebuild it with the latest code and generate again.
        </Alert>
      )}

      <div className="no-print grid gap-3 sm:grid-cols-2 lg:grid-cols-3" role="group" aria-label="Layout options">
        {candidates.map((original, i) => {
          const changed = editing?.editedPlan(original.id) ?? null
          const c = changed ?? original
          const whole = houseTotals(c)
          const active = original.id === base.id
          return (
            <Choice key={original.id} active={active} className="!p-4" onClick={() => { setPicked([]); onSelect(original.id) }}>
              <PlanThumb plot={result.plot.boundary} rooms={c.rooms} className="mb-3 h-40 w-full" />
              <span className="flex flex-wrap items-center gap-1.5">
                <span className="mr-auto text-base font-semibold text-plum-800">Option {i + 1}</span>
                {changed && <Badge tone="info">edited</Badge>}
                {!whole.valid && <Badge tone="bad">Has issues</Badge>}
                {candidates.length > 1 && original.id === result.best_candidate_id && <Badge tone="accent">Best match</Badge>}
              </span>
              <span className="mt-1 block text-sm text-ash-700">{layoutKind(c)}</span>
              <span className="mt-2 block text-sm text-ash-700">
                {whole.floors > 1 && `${whole.floors} floors · `}
                {whole.rooms} spaces · {area(whole.builtUpSqm)} built · score {fmtNumber((c.score.overall ?? 0) * 100, 0)} / 100
              </span>
            </Choice>
          )
        })}
      </div>

      <Card
        title={`${twoFloors ? FLOOR_NAMES[floor] : 'Floor'} plan · Option ${candidates.indexOf(base) + 1}${editing?.edited ? ' (edited)' : ''}`}
        actions={
          <div className="no-print flex flex-wrap items-center gap-2">
            <div className="inline-flex rounded-lg border border-ash-300 p-0.5 text-xs" role="group" aria-label="Units">
              {['sqft', 'sqm'].map((u) => (
                <button
                  key={u}
                  type="button"
                  aria-pressed={units === u}
                  onClick={() => setUnits(u)}
                  className={`cursor-pointer rounded-md px-2 py-1 focus-visible:outline-2 focus-visible:outline-clay-500 ${units === u ? 'bg-plum-700 text-white' : 'text-ash-700 hover:bg-ash-100'}`}
                >
                  {u === 'sqft' ? 'sq ft' : 'm²'}
                </button>
              ))}
            </div>
            {editing && !editMode && <Button size="sm" onClick={() => setEditMode(true)}>Edit plan</Button>}
            {onEstimate && <Button size="sm" onClick={onEstimate}>Estimate cost →</Button>}
          </div>
        }
      >
        {leftOut.length > 0 && <div className="mb-3"><WarningsList warnings={leftOut} /></div>}
        {exportError && <Alert tone="bad" title="Export failed">{exportError}</Alert>}
        {twoFloors && (
          <div className="no-print mb-3 inline-flex rounded-lg border border-ash-300 p-0.5 text-sm" role="group" aria-label="Floor">
            {FLOOR_NAMES.map((name, i) => (
              <button
                key={name}
                type="button"
                aria-pressed={floor === i}
                onClick={() => showFloor(i)}
                className={`cursor-pointer rounded-md px-3 py-1 font-medium focus-visible:outline-2 focus-visible:outline-clay-500 ${floor === i ? 'bg-plum-700 text-white' : 'text-ash-700 hover:bg-ash-100'}`}
              >
                {name}
              </button>
            ))}
          </div>
        )}
        {edit && (
          <EditPanel
            key={floor} editing={editing} candidate={candidate} house={house} floor={floor} labels={labels} selected={picked}
            onSelect={togglePick} onDone={() => { setEditMode(false); setPicked([]) }}
          />
        )}
        <PlanStage result={result} candidate={candidate} units={units} svgRef={svgRef} edit={edit} fresh={fresh} />
        <div className="no-print mt-4 flex flex-wrap items-center gap-1.5 border-t border-ash-100 pt-3" role="group" aria-label="Download this plan">
          <span className="mr-1 text-sm font-medium text-ash-800" aria-hidden="true">Download</span>
          {EXPORTS.map(([k, title]) => (
            <Button key={k} size="sm" title={title} disabled={exporting !== null} onClick={() => runExport(k)}>
              {k.toUpperCase()}
            </Button>
          ))}
        </div>
        {addedNote && <p className="mt-3 text-sm text-ash-600">{addedNote}</p>}
        {terraceSqm >= MIN_TERRACE_NOTE_SQM && (
          <p className="mt-3 text-sm text-ash-600">
            {area(terraceSqm)} over the ground floor stays open as a terrace. To build on more of it, add a room upstairs.
          </p>
        )}
        {!upstairs && hasSpareLand(candidate) && (
          <p className="mt-3 text-sm text-ash-600">
            {area(m.open_land_area_sqm)} of the land you can build on stays open as garden, because every room has its full size.
            To build on more of it, add a room such as a study, a verandah or another bedroom.
          </p>
        )}
        {unfurnished.map((w, i) => (
          <p key={i} className="mt-1 text-sm text-sand-700">⚠ {withRoomNames(w.message, labels)}</p>
        ))}
      </Card>

      {!totals.valid && (
        <Alert tone="bad" title="This option has validation issues">
          <ul className="list-disc pl-4">
            {errors.slice(0, 6).map((e, i) => (
              <li key={i}>{twoFloors && `${FLOOR_NAMES[e.floor]}: `}{e.text}</li>
            ))}
          </ul>
        </Alert>
      )}

      <div className="no-print grid gap-4 lg:grid-cols-2">
        <Card title={twoFloors ? `Measurements · ${FLOOR_NAMES[floor].toLowerCase()}` : 'Measurements'}>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
            {!upstairs && <Stat label="Plot area" value={area(m.plot_area_sqm)} />}
            {!upstairs && <Stat label="After setback" value={area(m.site_buildable_area_sqm ?? m.buildable_area_sqm)} />}
            <Stat label="Built-up" value={area(m.built_up_area_sqm)} sub={twoFloors ? `${area(totals.builtUpSqm)} on both floors` : undefined} />
            <Stat label="Carpet" value={area(m.carpet_area_sqm)} />
            {upstairs && <Stat label="Terrace" value={area(terraceSqm)} sub="open to the sky" />}
            {!upstairs && <Stat label="Open land" value={area(m.open_land_area_sqm ?? 0)} sub="yard / garden" />}
            {!upstairs && <Stat label="Coverage" value={fmtPercent(m.building_coverage)} sub={m.coverage_ok === false ? 'above limit' : 'within limit'} />}
            <Stat label="Wall length" value={`${fmtNumber(m.total_wall_length_m, 0)} m`} />
            <Stat label="Doors / windows" value={`${m.total_door_count ?? 0} / ${m.total_window_count ?? 0}`} />
            <Stat label="Layout score" value={`${fmtNumber((candidate.score.overall ?? 0) * 100, 0)} / 100`} />
          </div>
        </Card>

        <Card title="What could be better">
          {scoreEntries.length === 0 ? (
            <p className="text-sm text-ash-600">No score details.</p>
          ) : (
            <ul className="space-y-1.5">
              {scoreEntries.map(([k, v]) => (
                <li key={k} className="grid grid-cols-[9rem_1fr_3rem] items-center gap-2 text-sm text-ash-800">
                  <span>{SCORE_LABELS[k]}</span>
                  <span className="h-1.5 overflow-hidden rounded-full bg-ash-100" role="img" aria-label={`${SCORE_LABELS[k]} ${fmtPercent(v)}`}>
                    <span className={`block h-full ${v >= 0.85 ? 'bg-ash-500' : v >= 0.6 ? 'bg-sand-500' : 'bg-red-600'}`} style={{ width: `${Math.max(2, v * 100)}%` }} />
                  </span>
                  <span className="text-right tabular-nums">{fmtPercent(v)}</span>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>

      {adjacency.length > 0 && (
        <Card title="Room adjacency" className="no-print">
          <ul className="grid gap-x-6 gap-y-1.5 text-sm sm:grid-cols-2">
            {adjacency.map((c) => (
              <li key={c.key} className="flex items-start gap-2 text-ash-800">
                <span
                  aria-label={c.ok ? 'met' : c.partial ? 'partly met' : 'not met'}
                  className={c.ok ? 'text-ash-600' : c.partial ? 'text-sand-700' : 'text-red-700'}
                >
                  {c.ok ? '✓' : c.partial ? '◐' : '✗'}
                </span>
                <span>
                  {c.text}
                  {c.kind === 'required' && <span className="ml-1.5 text-[10px] uppercase tracking-wide text-ash-600">essential</span>}
                </span>
              </li>
            ))}
          </ul>
        </Card>
      )}

      <VastuCard vastu={candidate.vastu} labels={labels} />

      <Card title="Room schedule" className="no-print">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm text-ash-700">
            <thead className="text-xs text-ash-600">
              <tr>
                <th className="py-1 pr-3 font-medium">Room</th>
                <th className="pr-3 font-medium">Zone</th>
                <th className="pr-3 text-right font-medium">Area</th>
                <th className="pr-3 text-right font-medium">Size (m)</th>
                <th className="pr-3 font-medium">Window</th>
              </tr>
            </thead>
            <tbody>
              {candidate.rooms.map((r) => (
                <tr key={r.id} className="border-t border-ash-100">
                  <td className="py-1.5 pr-3 text-ash-900">{labels[r.id]}</td>
                  <td className="pr-3 capitalize">{zoneOf(r)}</td>
                  <td className="pr-3 text-right tabular-nums">{area(r.area_sqm)}</td>
                  <td className="pr-3 text-right tabular-nums">
                    {fmtNumber(r.min_length_m ?? 0, 1)} × {fmtNumber(r.min_width_m ?? 0, 1)}
                  </td>
                  <td className="pr-3">{r.has_window ? 'Yes' : '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  )
}
