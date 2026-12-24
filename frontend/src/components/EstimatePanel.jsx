import { useCallback, useEffect, useRef, useState } from 'react'
import { isAbort } from '../api/client.js'
import { layoutEstimate, projectInputFromCandidate, quickEstimate } from '../api/estimator.js'
import { CITIES, FINISH_TIERS } from '../lib/limits.js'
import { describeError } from '../lib/messages.js'
import { fmtCurrency, fmtNumber } from '../lib/units.js'
import { Alert, Button, Card, Field, NumberInput, Spinner, Stat } from './ui.jsx'

const DEFAULTS = { city: CITIES[0], finishTier: 'standard', flooring: 'standard', ceilingHeightFt: 10, wallThicknessIn: 9 }

export default function EstimatePanel({ candidate, quick = null }) {
  const [opts, setOpts] = useState(DEFAULTS)
  const [quickForm, setQuickForm] = useState(
    quick ?? { built_up_area_sqft: 1200, wall_length_ft: 300, rooms: 5, bathrooms: 2 },
  )
  const [state, setState] = useState({ status: 'idle', data: null, error: null })
  const abortRef = useRef(null)

  useEffect(() => () => abortRef.current?.abort(), [])

  const run = useCallback(async () => {
    abortRef.current?.abort()
    const controller = new AbortController()
    abortRef.current = controller
    setState({ status: 'loading', data: null, error: null })
    try {
      let data
      if (candidate) {
        const project = projectInputFromCandidate(candidate, opts)
        data = await layoutEstimate(project, candidate, { signal: controller.signal })
      } else {
        data = await quickEstimate(
          {
            ...quickForm,
            ceiling_height_ft: opts.ceilingHeightFt,
            wall_thickness_in: opts.wallThicknessIn,
            flooring: opts.flooring,
            city: opts.city,
            finish_tier: opts.finishTier,
          },
          { signal: controller.signal },
        )
      }
      setState({ status: 'success', data, error: null })
    } catch (error) {
      if (!isAbort(error)) setState({ status: 'error', data: null, error })
    }
  }, [candidate, opts, quickForm])

  const set = (patch) => setOpts((o) => ({ ...o, ...patch }))
  const select = (id, cls, value, onChange, options) => (
    <select id={id} className={cls} value={value} onChange={(e) => onChange(e.target.value)}>
      {options.map((o) => (
        <option key={o} value={o}>{o[0].toUpperCase() + o.slice(1)}</option>
      ))}
    </select>
  )

  const { data } = state
  const summary = data?.cost_summary
  const err = state.error ? describeError(state.error) : null

  return (
    <div className="grid gap-4 lg:grid-cols-[20rem_minmax(0,1fr)]">
      <Card title={candidate ? 'Estimate for the selected layout' : 'Quick estimate'}>
        <div className="space-y-3">
          {!candidate && (
            <>
              {[
                ['built_up_area_sqft', 'Built-up area (sq ft)', 1],
                ['wall_length_ft', 'Total wall length (ft)', 1],
                ['rooms', 'Rooms', 1],
                ['bathrooms', 'Bathrooms', 0],
              ].map(([key, label, min]) => (
                <Field key={key} label={label}>
                  {(id, cls) => (
                    <NumberInput id={id} className={cls} min={min} value={quickForm[key]} onChange={(v) => setQuickForm((f) => ({ ...f, [key]: v }))} />
                  )}
                </Field>
              ))}
            </>
          )}
          <Field label="City" hint="Rates are currently available for these cities only.">
            {(id, cls) => select(id, cls, opts.city, (v) => set({ city: v }), CITIES)}
          </Field>
          <Field label="Finish tier">{(id, cls) => select(id, cls, opts.finishTier, (v) => set({ finishTier: v }), FINISH_TIERS)}</Field>
          <Field label="Flooring">{(id, cls) => select(id, cls, opts.flooring, (v) => set({ flooring: v }), FINISH_TIERS)}</Field>
          <Field label="Ceiling height (ft)">
            {(id, cls) => <NumberInput id={id} className={cls} min={7} max={20} step={0.5} value={opts.ceilingHeightFt} onChange={(v) => set({ ceilingHeightFt: v })} />}
          </Field>
          <Field label="Wall thickness (in)">
            {(id, cls) => <NumberInput id={id} className={cls} min={4} max={18} step={1} value={opts.wallThicknessIn} onChange={(v) => set({ wallThicknessIn: v })} />}
          </Field>
          <Button variant="primary" className="w-full" disabled={state.status === 'loading'} onClick={run}>
            {state.status === 'loading' ? <><Spinner /> Estimating…</> : 'Calculate cost'}
          </Button>
        </div>
      </Card>

      <div className="space-y-4">
        {err && <Alert tone="bad" title={err.code === 'NETWORK' ? 'Cannot reach the estimator' : 'Estimate failed'}>{err.code === 'NETWORK' ? 'Check that the estimator service is running (port 8002).' : state.error.message}</Alert>}
        {!data && !err && state.status !== 'loading' && (
          <Alert tone="info" title="Indicative figures only">
            Costs use regional material rates plus labour and wastage allowances. They are planning estimates, not quotations.
          </Alert>
        )}
        {summary && (
          <>
            <Card title="Cost summary">
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                <Stat label="Materials" value={fmtCurrency(summary.material_cost)} />
                <Stat label="Labour" value={fmtCurrency(summary.labor_cost)} />
                <Stat label="Wastage" value={fmtCurrency(summary.waste_cost)} />
                <Stat label="Subtotal" value={fmtCurrency(summary.subtotal)} />
                <Stat label="Total" value={fmtCurrency(summary.total_cost)} sub={`per sq ft: ${fmtCurrency(summary.total_cost / Math.max(1, data.project?.built_up_area_sqft ?? 1))}`} />
              </div>
            </Card>
            <Card title="Bill of quantities">
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm text-ash-700">
                  <thead className="text-xs text-ash-600">
                    <tr>
                      <th className="py-1 pr-3 font-medium">Material</th>
                      <th className="pr-3 text-right font-medium">Quantity</th>
                      <th className="pr-3 font-medium">Unit</th>
                      <th className="pr-3 text-right font-medium">Rate</th>
                      <th className="text-right font-medium">Cost</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(data.boq?.materials ?? []).map((row) => (
                      <tr key={row.material} className="border-t border-ash-100">
                        <td className="py-1.5 pr-3 capitalize text-ash-900">{row.material.replace(/_/g, ' ')}</td>
                        <td className="pr-3 text-right tabular-nums">{fmtNumber(row.quantity, 1)}</td>
                        <td className="pr-3">{row.unit}</td>
                        <td className="pr-3 text-right tabular-nums">{fmtCurrency(row.rate)}</td>
                        <td className="text-right tabular-nums">{fmtCurrency(row.total_cost)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Card>
          </>
        )}
      </div>
    </div>
  )
}
