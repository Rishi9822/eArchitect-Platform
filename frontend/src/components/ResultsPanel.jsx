import { useRef, useState } from 'react'
import { exportJson, exportPng, exportSvg } from '../lib/export.js'
import { adjacencyChecks, roomLabels, zoneOf } from '../lib/layoutDisplay.js'
import { fmtNumber, fmtPercent, sqmToSqft } from '../lib/units.js'
import LayoutViewer from './LayoutViewer.jsx'
import WarningsList from './WarningsList.jsx'
import { Alert, Badge, Button, Card, Stat } from './ui.jsx'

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

const prettyVariation = (v) =>
  (v ?? '').replace(/_mirror$/, ' (mirrored)').replace(/_/g, ' ').replace(/^./, (c) => c.toUpperCase())

export default function ResultsPanel({ result, selectedId, onSelect, projectName, onEstimate }) {
  const [units, setUnits] = useState('sqft')
  const [exporting, setExporting] = useState(null)
  const [exportError, setExportError] = useState(null)
  const svgRef = useRef(null)

  const candidates = result.candidates
  const candidate = candidates.find((c) => c.id === selectedId) ?? candidates[0]
  const m = candidate.measurements
  const labels = roomLabels(candidate.rooms)
  const area = (sqm) => (units === 'sqft' ? `${fmtNumber(sqmToSqft(sqm), 0)} sq ft` : `${fmtNumber(sqm, 1)} m²`)

  const runExport = async (kind) => {
    setExportError(null)
    setExporting(kind)
    try {
      if (kind === 'png') await exportPng(svgRef.current, projectName)
      if (kind === 'svg') exportSvg(svgRef.current, projectName)
      if (kind === 'json') exportJson({ layout: result.layout, plot: result.plot, candidate }, projectName)
      if (kind === 'pdf') window.print()
    } catch (err) {
      setExportError(err?.message ?? 'Export failed.')
    } finally {
      setExporting(null)
    }
  }

  const scoreEntries = Object.entries(candidate.score)
    .filter(([k, v]) => k in SCORE_LABELS && typeof v === 'number')
    .sort((a, b) => a[1] - b[1])

  const adjacency = adjacencyChecks(candidate.score.adjacency_breakdown)

  return (
    <div className="space-y-4">
      <WarningsList warnings={result.warnings} />

      <div className="no-print grid gap-3 sm:grid-cols-3">
        {candidates.map((c, i) => {
          const active = c.id === candidate.id
          return (
            <button
              key={c.id}
              type="button"
              onClick={() => onSelect(c.id)}
              aria-pressed={active}
              className={`rounded-xl border p-3 text-left transition-colors ${
                active ? 'border-indigo-400/70 bg-indigo-500/10' : 'border-white/10 bg-white/[0.03] hover:bg-white/[0.06]'
              }`}
            >
              <div className="flex items-center justify-between">
                <span className="text-sm font-semibold text-gray-100">Option {i + 1}</span>
                <Badge tone={c.validation.valid ? 'good' : 'bad'}>{c.validation.valid ? 'Valid' : 'Issues'}</Badge>
              </div>
              <p className="mt-1 text-xs text-gray-400">{prettyVariation(c.variation)}</p>
              <p className="mt-2 text-xs text-gray-300">
                Score {fmtNumber((c.score.overall ?? 0) * 100, 0)} / 100 · {fmtNumber(c.measurements.built_up_area_sqft, 0)} sq ft built
              </p>
            </button>
          )
        })}
      </div>

      <Card
        title={`Floor plan · Option ${candidates.indexOf(candidate) + 1}`}
        actions={
          <div className="no-print flex flex-wrap items-center gap-1.5">
            <div className="mr-2 inline-flex rounded-lg bg-white/5 p-0.5 text-xs" role="group" aria-label="Units">
              {['sqft', 'sqm'].map((u) => (
                <button
                  key={u}
                  type="button"
                  aria-pressed={units === u}
                  onClick={() => setUnits(u)}
                  className={`rounded-md px-2 py-1 ${units === u ? 'bg-indigo-500 text-white' : 'text-gray-300'}`}
                >
                  {u === 'sqft' ? 'sq ft' : 'm²'}
                </button>
              ))}
            </div>
            {['png', 'svg', 'pdf', 'json'].map((k) => (
              <Button key={k} size="sm" disabled={exporting !== null} onClick={() => runExport(k)}>
                {k.toUpperCase()}
              </Button>
            ))}
            {onEstimate && (
              <Button size="sm" variant="primary" onClick={onEstimate}>Estimate cost →</Button>
            )}
          </div>
        }
      >
        {exportError && <Alert tone="bad" title="Export failed">{exportError}</Alert>}
        <LayoutViewer result={result} candidate={candidate} units={units} svgRef={svgRef} />
      </Card>

      {!candidate.validation.valid && (
        <Alert tone="bad" title="This option has validation issues">
          <ul className="list-disc pl-4">
            {(candidate.validation.errors ?? []).slice(0, 6).map((e, i) => (
              <li key={i}>{e.message ?? e.code ?? String(e)}</li>
            ))}
          </ul>
        </Alert>
      )}

      <div className="no-print grid gap-4 lg:grid-cols-2">
        <Card title="Measurements">
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
            <Stat label="Plot area" value={area(m.plot_area_sqm)} />
            <Stat label="After setback" value={area(m.site_buildable_area_sqm ?? m.buildable_area_sqm)} />
            <Stat label="Built-up" value={area(m.built_up_area_sqm)} />
            <Stat label="Carpet" value={area(m.carpet_area_sqm)} />
            <Stat label="Open land" value={area(m.open_land_area_sqm ?? 0)} sub="yard / garden" />
            <Stat label="Coverage" value={fmtPercent(m.building_coverage)} sub={m.coverage_ok === false ? 'above limit' : 'within limit'} />
            <Stat label="Wall length" value={`${fmtNumber(m.total_wall_length_m, 0)} m`} />
            <Stat label="Doors / windows" value={`${m.total_door_count ?? 0} / ${m.total_window_count ?? 0}`} />
            <Stat label="Layout score" value={`${fmtNumber((candidate.score.overall ?? 0) * 100, 0)} / 100`} />
          </div>
        </Card>

        <Card title="What could be better">
          {scoreEntries.length === 0 ? (
            <p className="text-sm text-gray-400">No score details.</p>
          ) : (
            <ul className="space-y-1.5">
              {scoreEntries.map(([k, v]) => (
                <li key={k} className="grid grid-cols-[8.5rem_1fr_2.5rem] items-center gap-2 text-xs text-gray-300">
                  <span>{SCORE_LABELS[k]}</span>
                  <span className="h-1.5 overflow-hidden rounded-full bg-white/10" role="img" aria-label={`${SCORE_LABELS[k]} ${fmtPercent(v)}`}>
                    <span className={`block h-full ${v >= 0.85 ? 'bg-emerald-400' : v >= 0.6 ? 'bg-amber-400' : 'bg-red-400'}`} style={{ width: `${Math.max(2, v * 100)}%` }} />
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
          <ul className="grid gap-x-6 gap-y-1 text-xs sm:grid-cols-2">
            {adjacency.map((c) => (
              <li key={c.key} className="flex items-start gap-2 text-gray-300">
                <span
                  aria-label={c.ok ? 'met' : c.partial ? 'partly met' : 'not met'}
                  className={c.ok ? 'text-emerald-400' : c.partial ? 'text-amber-400' : 'text-red-400'}
                >
                  {c.ok ? '✓' : c.partial ? '◐' : '✗'}
                </span>
                <span>
                  {c.text}
                  {c.kind === 'required' && <span className="ml-1.5 text-[10px] uppercase tracking-wide text-gray-500">essential</span>}
                </span>
              </li>
            ))}
          </ul>
        </Card>
      )}

      <Card title="Room schedule" className="no-print">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs text-gray-300">
            <thead className="text-gray-500">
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
                <tr key={r.id} className="border-t border-white/5">
                  <td className="py-1 pr-3 text-gray-100">{labels[r.id]}</td>
                  <td className="pr-3">{zoneOf(r)}</td>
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
