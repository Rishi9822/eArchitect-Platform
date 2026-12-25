import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import { projectInputFromCandidate } from '../api/estimator.js'
import { rateStore } from '../state/rateStore.js'
import { jsonResponse, mockFetch } from '../test/helpers.jsx'
import EstimatePanel from './EstimatePanel.jsx'

const QUICK = 'POST /estimator/api/v1/estimates/quick'
const row = (key, label, rate, extra = {}) => ({ key, label, unit: 'bag', rate, default_rate: rate, overridden: false, group: 'materials', ...extra })

const answer = (extra = {}) => ({
  project: { built_up_area_sqft: 1000 },
  cost_summary: { material_cost: 500000, labor_cost: 150000, waste_cost: 0, fittings_cost: 250000, subtotal: 900000, total_cost: 900000 },
  boq: { materials: [{ material: 'cement', quantity: 10, unit: 'bag', rate: 420, total_cost: 4200 }] },
  fittings: { items: [{ key: 'door_main', label: 'Main door, fitted', quantity: 1, unit: 'door', rate: 18000, total_cost: 18000, basis: 'count of entrance doors' }] },
  rates: [row('cement', 'Cement', 420), row('door_main', 'Main door, fitted', 18000)],
  exclusions: ['Land and registration', "GST and the contractor's profit"],
  ...extra,
})

const bodies = (spy) => spy.mock.calls.map(([, init]) => JSON.parse(init.body))

async function calculate(response = answer()) {
  const spy = mockFetch({ [QUICK]: () => jsonResponse(200, response) })
  render(<EstimatePanel candidate={null} />)
  await userEvent.click(screen.getByRole('button', { name: 'Calculate cost' }))
  await screen.findByText('Cost summary')
  return spy
}

describe('EstimatePanel', () => {
  it('keeps what the total leaves out beside the total', async () => {
    await calculate()

    expect(screen.getByText('Not included in this total')).toBeInTheDocument()
    expect(screen.getByText('Land and registration')).toBeInTheDocument()
    expect(screen.getByText('count of entrance doors')).toBeInTheDocument()
    expect(screen.getByText('Fittings and services')).toBeInTheDocument()
    expect(screen.getByText(/not a quotation/)).toBeInTheDocument()
  })

  it('warns when an older estimator counts materials only', async () => {
    await calculate(answer({ fittings: undefined, rates: undefined, exclusions: undefined }))

    expect(screen.getByText('This total leaves a lot out')).toBeInTheDocument()
    expect(screen.queryByText('Rates used')).not.toBeInTheDocument()
  })

  it('recalculates with a changed rate and remembers it', async () => {
    const spy = await calculate()
    expect(bodies(spy)[0].rate_overrides).toBeUndefined()

    const input = screen.getByLabelText('Rate: Cement')
    await userEvent.clear(input)
    await userEvent.type(input, '500')
    expect(screen.getByText(/does not include your changes yet/)).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Recalculate with these rates' }))
    await screen.findByText('Cost summary')

    expect(bodies(spy)[1].rate_overrides).toEqual({ cement: 500 })
    expect(rateStore.overrides({ finishTier: 'standard', flooring: 'standard' })).toEqual({ cement: 500 })
    expect(rateStore.overrides({ finishTier: 'luxury', flooring: 'standard' })).toEqual({})
  })

  it('goes back to the default rates', async () => {
    rateStore.save({ cement: 500 }, { finishTier: 'standard', flooring: 'standard' })
    const spy = await calculate(answer({ rates: [row('cement', 'Cement', 500, { default_rate: 420, overridden: true })] }))
    expect(bodies(spy)[0].rate_overrides).toEqual({ cement: 500 })

    await userEvent.click(screen.getByRole('button', { name: 'Use default rates' }))
    await screen.findByText('Cost summary')

    expect(bodies(spy)[1].rate_overrides).toBeUndefined()
  })

  it('refuses a negative rate', async () => {
    await calculate()

    const input = screen.getByLabelText('Rate: Cement')
    await userEvent.clear(input)
    await userEvent.type(input, '-5')

    expect(screen.getByRole('button', { name: 'Recalculate with these rates' })).toBeDisabled()
    expect(screen.getByRole('alert')).toHaveTextContent('cannot be negative')
  })
})

describe('rateStore', () => {
  const tiers = { finishTier: 'premium', flooring: 'luxury' }

  it('keeps flooring with the flooring finish', () => {
    rateStore.save({ flooring: 300, cement: 450 }, tiers)

    expect(rateStore.overrides(tiers)).toEqual({ flooring: 300, cement: 450 })
    expect(rateStore.overrides({ finishTier: 'premium', flooring: 'standard' })).toEqual({ cement: 450 })
  })

  it('ignores what does not belong there', () => {
    localStorage.setItem('earchitect.rates.v1', JSON.stringify({
      'cement:premium': -1, 'gold:premium': 5, 'sand:platinum': 5, 'bricks:premium': '9', 'window:premium': 700,
    }))
    expect(rateStore.overrides(tiers)).toEqual({ window: 700 })

    localStorage.setItem('earchitect.rates.v1', 'not json')
    expect(rateStore.overrides(tiers)).toEqual({})
  })
})

describe('projectInputFromCandidate', () => {
  it('adds up all floors', () => {
    const floor = (area, length, types) => ({
      rooms: types.map((type, i) => ({ id: `${type}_${i}`, type })),
      measurements: { built_up_area_sqft: area, total_wall_length_m: length },
    })
    const candidate = { ...floor(1000, 50, ['living', 'toilet', 'parking']), upper_floors: [floor(800, 40, ['bedroom', 'toilet'])] }

    const project = projectInputFromCandidate(candidate, {})

    expect(project.built_up_area_sqft).toBe(1800)
    expect(project.wall_length_ft).toBeCloseTo(90 * 3.280839895)
    expect(project.rooms).toBe(4)
    expect(project.bathrooms).toBe(2)
  })
})
