import { useCallback, useEffect, useRef, useState } from 'react'
import { isAbort } from '../api/client.js'
import { layoutEstimate, projectInputFromCandidate, quickEstimate } from '../api/estimator.js'
import { CITIES, FINISH_TIERS } from '../lib/limits.js'
import { describeError } from '../lib/messages.js'
import { fmtCurrency, fmtNumber } from '../lib/units.js'
import { rateStore, usableRate } from '../state/rateStore.js'
import { Alert, Button, Card, Field, NumberInput, Spinner, Stat } from './ui.jsx'

const DEFAULTS = { city: CITIES[0], finishTier: 'standard', flooring: 'standard', ceilingHeightFt: 10, wallThicknessIn: 9 }

function Table({ head, children }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-left text-sm text-ash-700">
        <thead className="text-xs text-ash-600">
          <tr>
            {head.map(([name, right], i) => (
              <th key={name} className={`py-1 font-medium ${i < head.length - 1 ? 'pr-3' : ''} ${right ? 'text-right' : ''}`}>{name}</th>
            ))}
          </tr>
        </thead>
        <tbody>{children}</tbody>
      </table>
    </div>
  )
}

const BILL_HEAD = [['Material'], ['Quantity', true], ['Unit'], ['Rate', true], ['Cost', true]]

function BillRow({ name, quantity, unit, rate, cost, note }) {
  return (
    <tr className="border-t border-ash-100">
      <td className="py-1.5 pr-3 text-ash-900">
        {name}
        {note && <span className="block text-xs text-ash-600">{note}</span>}
      </td>
      <td className="pr-3 text-right tabular-nums">{fmtNumber(quantity, 1)}</td>
      <td className="pr-3">{unit}</td>
      <td className="pr-3 text-right tabular-nums">{fmtCurrency(rate)}</td>
      <td className="text-right tabular-nums">{fmtCurrency(cost)}</td>
    </tr>
  )
}

/** Every rate behind the total, each open to change. */
function Rates({ rows, busy, onApply, onReset }) {
  const [drafts, setDrafts] = useState({})
  const changed = Object.keys(drafts).length > 0
  const invalid = Object.entries(drafts).some(([key, value]) => !Number.isNaN(value) && !usableRate(key, value))
  const own = rows.filter((row) => row.overridden).length

  return (
    <Card
      title="Rates used"
      hint="Planning defaults for Nagpur. Change any of them to match your area, then recalculate. They are kept in this browser."
    >
      <Table head={[['Item'], ['Per'], ['Rate (₹ or %)', true]]}>
        {rows.map((row) => {
          const value = row.key in drafts ? drafts[row.key] : row.rate
          return (
            <tr key={row.key} className="border-t border-ash-100">
              <td className="py-1.5 pr-3 text-ash-900">
                {row.label}
                {row.overridden && <span className="block text-xs text-ash-600">Your rate. Default: {fmtNumber(row.default_rate, 2)}</span>}
              </td>
              <td className="pr-3">{row.unit}</td>
              <td className="w-32 py-1">
                <NumberInput
                  aria-label={`Rate: ${row.label}`}
                  className="w-full rounded-md border border-ash-300 bg-white px-2 py-1 text-right text-sm tabular-nums focus-visible:outline-2 focus-visible:outline-clay-300"
                  min={0}
                  value={value}
                  onChange={(v) => setDrafts((d) => ({ ...d, [row.key]: v }))}
                />
              </td>
            </tr>
          )
        })}
      </Table>
      {invalid && <p role="alert" className="mt-2 text-xs text-red-700">A rate cannot be negative or that large.</p>}
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <Button
          variant="primary"
          size="sm"
          disabled={busy || !changed || invalid}
          onClick={() => {
            const byKey = Object.fromEntries(rows.map((row) => [row.key, row.default_rate]))
            // an emptied field, or the default typed in again, is no rate of the user's own
            onApply(Object.fromEntries(Object.entries(drafts).map(([key, v]) => [key, Number.isNaN(v) || v === byKey[key] ? null : v])))
          }}
        >
          Recalculate with these rates
        </Button>
        {own > 0 && <Button size="sm" disabled={busy} onClick={onReset}>Use default rates</Button>}
        {changed && !invalid && <span className="text-xs text-ash-600">The total above does not include your changes yet.</span>}
      </div>
    </Card>
  )
}

export default function EstimatePanel({ candidate, quick = null }) {
  const [opts, setOpts] = useState(DEFAULTS)
  const [quickForm, setQuickForm] = useState(
    { built_up_area_sqft: 1200, wall_length_ft: 300, rooms: 5, bathrooms: 2, floors: 1, ...quick },
  )
  const [state, setState] = useState({ status: 'idle', data: null, error: null, tiers: null, run: 0 })
  const abortRef = useRef(null)

  useEffect(() => () => abortRef.current?.abort(), [])

  const run = useCallback(async (options) => {
    abortRef.current?.abort()
    const controller = new AbortController()
    abortRef.current = controller
    const tiers = { finishTier: options.finishTier, flooring: options.flooring }
    const overrides = rateStore.overrides(tiers)
    setState((s) => ({ ...s, status: 'loading', error: null }))
    try {
      let data
      if (candidate) {
        const project = projectInputFromCandidate(candidate, options)
        data = await layoutEstimate(project, candidate, { signal: controller.signal, overrides })
      } else {
        data = await quickEstimate(
          {
            ...quickForm,
            ceiling_height_ft: options.ceilingHeightFt,
            wall_thickness_in: options.wallThicknessIn,
            flooring: options.flooring,
            city: options.city,
            finish_tier: options.finishTier,
          },
          { signal: controller.signal, overrides },
        )
      }
      setState((s) => ({ status: 'success', data, error: null, tiers, run: s.run + 1 }))
    } catch (error) {
      if (!isAbort(error)) setState((s) => ({ status: 'error', data: null, error, tiers: null, run: s.run }))
    }
  }, [candidate, quickForm])

  const set = (patch) => setOpts((o) => ({ ...o, ...patch }))
  const select = (id, cls, value, onChange, options) => (
    <select id={id} className={cls} value={value} onChange={(e) => onChange(e.target.value)}>
      {options.map((o) => (
        <option key={o} value={o}>{o[0].toUpperCase() + o.slice(1)}</option>
      ))}
    </select>
  )

  const { data, tiers } = state
  const summary = data?.cost_summary
  const err = state.error ? describeError(state.error) : null
  const busy = state.status === 'loading'
  // the same choices the shown result was made with, so that changed rates belong to it
  const again = () => run({ ...opts, ...tiers })

  return (
    <div className="grid gap-4 lg:grid-cols-[20rem_minmax(0,1fr)]">
      <Card title={candidate ? 'Estimate for the selected layout' : 'Quick estimate'} className="self-start">
        <div className="space-y-3">
          {!candidate && (
            <>
              {[
                ['built_up_area_sqft', 'Built-up area (sq ft)', 1],
                ['wall_length_ft', 'Total wall length (ft)', 1],
                ['rooms', 'Rooms', 1],
                ['bathrooms', 'Bathrooms', 0],
                ['floors', 'Floors', 1],
              ].map(([key, label, min]) => (
                <Field key={key} label={label}>
                  {(id, cls) => (
                    <NumberInput id={id} className={cls} min={min} value={quickForm[key]} onChange={(v) => setQuickForm((f) => ({ ...f, [key]: v }))} />
                  )}
                </Field>
              ))}
            </>
          )}
          <Field label="City" hint="Default rates are for Nagpur. You can change them after calculating.">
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
          <Button variant="primary" className="w-full" disabled={busy} onClick={() => run(opts)}>
            {busy ? <><Spinner /> Estimating…</> : 'Calculate cost'}
          </Button>
        </div>
      </Card>

      <div className="space-y-4">
        {err && <Alert tone="bad" title={err.code === 'NETWORK' ? 'Cannot reach the estimator' : 'Estimate failed'}>{err.code === 'NETWORK' ? 'Check that the estimator service is running (port 8002).' : state.error.message}</Alert>}
        {!data && !err && !busy && (
          <Alert tone="info" title="Indicative figures only">
            Costs use planning rates for materials, labour and fittings. They are not quotations, and the result lists what the total does not include.
          </Alert>
        )}
        {summary && (
          <>
            <Card title="Cost summary" hint="An indicative planning figure, not a quotation.">
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                <Stat label="Materials" value={fmtCurrency(summary.material_cost)} />
                <Stat label="Labour" value={fmtCurrency(summary.labor_cost)} />
                {summary.fittings_cost !== undefined && <Stat label="Fittings and services" value={fmtCurrency(summary.fittings_cost)} />}
                <Stat label="Total" value={fmtCurrency(summary.total_cost)} sub={`per sq ft: ${fmtCurrency(summary.total_cost / Math.max(1, data.project?.built_up_area_sqft ?? 1))}`} />
              </div>
              <p className="mt-2 text-xs text-ash-600">Wastage is included in the quantities.</p>
            </Card>

            {data.exclusions?.length ? (
              <Alert tone="warn" title="Not included in this total">
                <ul className="list-disc pl-4">
                  {data.exclusions.map((item) => <li key={item}>{item}</li>)}
                </ul>
              </Alert>
            ) : (
              <Alert tone="warn" title="This total leaves a lot out">
                The estimator service is older than the app: doors, windows, paint, plumbing, electrical work and groundwork are not counted. Restart or rebuild it to include them.
              </Alert>
            )}

            <Card title="Bill of quantities">
              <Table head={BILL_HEAD}>
                {(data.boq?.materials ?? []).map((row) => (
                  <BillRow
                    key={row.material}
                    name={<span className="capitalize">{row.material.replace(/_/g, ' ')}</span>}
                    quantity={row.quantity} unit={row.unit} rate={row.rate} cost={row.total_cost}
                  />
                ))}
              </Table>
            </Card>

            {data.fittings?.items?.length > 0 && (
              <Card title="Fittings, services and groundwork" hint="Supplied and fitted: these rates include their labour.">
                <Table head={[['Item'], ...BILL_HEAD.slice(1)]}>
                  {data.fittings.items.map((item) => (
                    <BillRow
                      key={item.key} name={item.label} note={item.basis}
                      quantity={item.quantity} unit={item.unit} rate={item.rate} cost={item.total_cost}
                    />
                  ))}
                </Table>
              </Card>
            )}

            {data.rates?.length > 0 && (
              <Rates
                key={state.run}
                rows={data.rates}
                busy={busy}
                onApply={(changes) => { rateStore.save(changes, tiers); again() }}
                onReset={() => { rateStore.reset(tiers); again() }}
              />
            )}
          </>
        )}
      </div>
    </div>
  )
}
