import { PLOT_PRESETS } from '../lib/presets.js'
import { LIMITS, SIDES } from '../lib/limits.js'
import { Button, Card, Choice, Field, INPUT, NumberInput } from './ui.jsx'
import PlanThumb from './PlanThumb.jsx'
import PlotEditor from './PlotEditor.jsx'

const ROAD_LABELS = { north: 'North ↑', east: 'East →', south: 'South ↓', west: 'West ←' }
// Where each side sits on the little compass.
const ROAD_CELLS = { north: 'col-start-2 row-start-1', west: 'col-start-1 row-start-2', east: 'col-start-3 row-start-2', south: 'col-start-2 row-start-3' }

const samePoints = (a, b) => a.length === b.length && a.every((p, i) => p.x === b[i].x && p.y === b[i].y)

export default function PlotPanel({ plot, dispatch, validation }) {
  const { errors, warnings } = validation
  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_21rem]">
      <Card title="Your plot" hint="Pick the shape closest to yours, then drag the corners to match its real sides.">
        <div className="mb-4 grid grid-cols-4 gap-2 sm:grid-cols-8" role="group" aria-label="Plot shapes">
          {PLOT_PRESETS.map((p) => (
            <Choice
              key={p.id}
              className="!p-1.5 text-center"
              active={samePoints(plot.points, p.points)}
              onClick={() => dispatch({ type: 'plot/preset', id: p.id })}
            >
              <PlanThumb plot={p.points} className="mx-auto h-10 w-full" />
              <span className="mt-1 block text-[0.7rem] leading-tight text-ash-700">{p.label}</span>
            </Choice>
          ))}
        </div>
        <PlotEditor plot={plot} dispatch={dispatch} issues={errors} />
        {warnings.map((w) => (
          <p key={w.code} className="mt-2 text-sm text-sand-700">⚠ {w.message}</p>
        ))}
      </Card>

      <div className="space-y-4">
        <Card title="Where is the road?" hint="The entrance and the car bay face it.">
          <fieldset>
            <legend className="sr-only">Road is on the</legend>
            <div className="mx-auto grid max-w-64 grid-cols-3 grid-rows-3 items-center gap-1.5">
              <div className="col-start-2 row-start-2 flex h-14 items-center justify-center rounded-lg bg-ash-100 text-xs text-ash-600" aria-hidden="true">Plot</div>
              {SIDES.map((s) => (
                <label
                  key={s}
                  className={`${ROAD_CELLS[s]} cursor-pointer rounded-lg border px-2 py-2.5 text-center text-sm transition-colors has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-clay-500 ${
                    plot.roadSide === s ? 'border-sand-600 bg-sand-100 font-semibold text-sand-800' : 'border-ash-300 text-ash-700 hover:bg-ash-50'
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
        </Card>

        <Card title="Open space around the house">
          <Field label="Setback (m)" hint="Free strip inside every boundary. Your local building rules set the minimum; 1.5 m is common." error={Number.isFinite(plot.setback) && plot.setback >= 0 && plot.setback <= LIMITS.MAX_SETBACK_M ? null : 'Between 0 and 100 m.'}>
            {(id, cls) => (
              <NumberInput id={id} className={cls} value={plot.setback} min={0} max={LIMITS.MAX_SETBACK_M} step={0.1} onChange={(v) => dispatch({ type: 'plot/set', patch: { setback: v } })} />
            )}
          </Field>
        </Card>

        <Card>
          <details>
            <summary className="cursor-pointer select-none text-base font-semibold text-plum-800">
              Exact corner positions ({plot.points.length})
            </summary>
            <p className="mt-1 text-xs text-ash-600">In metres, with north pointing up. Useful if you have a survey drawing.</p>
            <div className="mt-3 grid grid-cols-[1.5rem_1fr_1fr_auto] gap-1.5 text-xs text-ash-600" aria-hidden="true">
              <span /><span>X (east)</span><span>Y (north)</span>
            </div>
            <div className="mt-1 max-h-64 space-y-1.5 overflow-y-auto p-0.5">
              {plot.points.map((p, i) => (
                <div key={i} className="grid grid-cols-[1.5rem_1fr_1fr_auto] items-center gap-1.5">
                  <span className="text-xs text-ash-600">{i + 1}</span>
                  <NumberInput
                    aria-label={`Corner ${i + 1} X`}
                    className={`${INPUT} !px-2 !py-1`}
                    value={p.x}
                    step={0.1}
                    onChange={(v) => Number.isFinite(v) && dispatch({ type: 'plot/movePoint', index: i, x: v, y: p.y })}
                  />
                  <NumberInput
                    aria-label={`Corner ${i + 1} Y`}
                    className={`${INPUT} !px-2 !py-1`}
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
          </details>
        </Card>
      </div>
    </div>
  )
}
