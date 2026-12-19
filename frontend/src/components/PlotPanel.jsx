import { PLOT_PRESETS } from '../lib/presets.js'
import { LIMITS, SIDES } from '../lib/limits.js'
import { Button, Card, Field, NumberInput, Alert } from './ui.jsx'
import PlotEditor from './PlotEditor.jsx'

const ROAD_LABELS = { north: 'North ↑', east: 'East →', south: 'South ↓', west: 'West ←' }

export default function PlotPanel({ plot, dispatch, validation }) {
  const { errors, warnings } = validation
  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_20rem]">
      <Card title="Plot outline">
        <PlotEditor plot={plot} dispatch={dispatch} issues={errors} />
        {warnings.map((w) => (
          <p key={w.code} className="mt-2 text-xs text-amber-300">⚠ {w.message}</p>
        ))}
      </Card>

      <div className="space-y-4">
        <Card title="Plot settings">
          <div className="space-y-3">
            <Field label="Start from a shape">
              {(id, cls) => (
                <select
                  id={id}
                  className={cls}
                  value=""
                  onChange={(e) => e.target.value && dispatch({ type: 'plot/preset', id: e.target.value })}
                >
                  <option value="">Choose a preset…</option>
                  {PLOT_PRESETS.map((p) => (
                    <option key={p.id} value={p.id}>{p.label}</option>
                  ))}
                </select>
              )}
            </Field>

            <fieldset>
              <legend className="mb-1 text-xs font-medium text-gray-400">Road is on the</legend>
              <div className="grid grid-cols-2 gap-1.5">
                {SIDES.map((s) => (
                  <label
                    key={s}
                    className={`cursor-pointer rounded-lg border px-2 py-1.5 text-center text-xs ${
                      plot.roadSide === s ? 'border-emerald-400/60 bg-emerald-500/15 text-emerald-200' : 'border-white/10 text-gray-300 hover:bg-white/5'
                    }`}
                  >
                    <input
                      type="radio"
                      name="road-side"
                      className="sr-only"
                      checked={plot.roadSide === s}
                      onChange={() => dispatch({ type: 'plot/set', patch: { roadSide: s } })}
                    />
                    {ROAD_LABELS[s]}
                  </label>
                ))}
              </div>
            </fieldset>

            <Field label="Setback (m)" hint="Gap kept free inside every boundary." error={Number.isFinite(plot.setback) && plot.setback >= 0 && plot.setback <= LIMITS.MAX_SETBACK_M ? null : 'Between 0 and 100 m.'}>
              {(id, cls) => (
                <NumberInput id={id} className={cls} value={plot.setback} min={0} max={LIMITS.MAX_SETBACK_M} step={0.1} onChange={(v) => dispatch({ type: 'plot/set', patch: { setback: v } })} />
              )}
            </Field>
          </div>
        </Card>

        <Card title={`Corners (${plot.points.length})`}>
          <div className="max-h-64 space-y-1.5 overflow-y-auto pr-1">
            {plot.points.map((p, i) => (
              <div key={i} className="grid grid-cols-[1.5rem_1fr_1fr_auto] items-center gap-1.5">
                <span className="text-xs text-gray-500">{i + 1}</span>
                <NumberInput
                  aria-label={`Corner ${i + 1} X`}
                  className="w-full rounded-md border border-white/10 bg-[#11151f] px-2 py-1 text-xs"
                  value={p.x}
                  step={0.1}
                  onChange={(v) => Number.isFinite(v) && dispatch({ type: 'plot/movePoint', index: i, x: v, y: p.y })}
                />
                <NumberInput
                  aria-label={`Corner ${i + 1} Y`}
                  className="w-full rounded-md border border-white/10 bg-[#11151f] px-2 py-1 text-xs"
                  value={p.y}
                  step={0.1}
                  onChange={(v) => Number.isFinite(v) && dispatch({ type: 'plot/movePoint', index: i, x: p.x, y: v })}
                />
                <Button
                  size="sm"
                  variant="ghost"
                  aria-label={`Remove corner ${i + 1}`}
                  disabled={plot.points.length <= LIMITS.MIN_PLOT_VERTICES}
                  onClick={() => dispatch({ type: 'plot/removePoint', index: i })}
                >
                  ✕
                </Button>
              </div>
            ))}
          </div>
          <p className="mt-2 text-xs text-gray-500">Metres, with north pointing up.</p>
        </Card>
        {errors.length === 0 && <Alert tone="good">Plot outline is valid.</Alert>}
      </div>
    </div>
  )
}
