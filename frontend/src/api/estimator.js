import { request } from './client.js'
import { FT_PER_M, sqmToSqft } from '../lib/units.js'

export const ESTIMATOR_URL = import.meta.env.VITE_ESTIMATOR_URL ?? '/estimator'

const rates = (overrides) => (overrides && Object.keys(overrides).length ? { rate_overrides: overrides } : {})

export const quickEstimate = (project, { signal, overrides } = {}) =>
  request(ESTIMATOR_URL, '/api/v1/estimates/quick', { method: 'POST', body: { project, ...rates(overrides) }, signal })

export const layoutEstimate = (project, layout, { signal, overrides } = {}) =>
  request(ESTIMATOR_URL, '/api/v1/estimates/layout', {
    method: 'POST',
    body: { project, layout, ...rates(overrides) },
    signal,
    timeoutMs: 45_000,
  })

/** Derive the estimator's ProjectInput from a candidate and user choices. */
export function projectInputFromCandidate(candidate, options) {
  const floors = [candidate, ...(candidate.upper_floors ?? [])]
  const sum = (value) => floors.reduce((total, floor) => total + value(floor.measurements ?? {}), 0)
  const habitable = floors.flatMap((floor) => floor.rooms).filter((r) => r.type !== 'parking')
  const bathrooms = habitable.filter((r) => ['toilet', 'bathroom', 'attached_toilet', 'common_toilet'].includes(r.type)).length
  return {
    built_up_area_sqft: sum((m) => Number(m.built_up_area_sqft ?? sqmToSqft(m.built_up_area_sqm ?? 0))),
    wall_length_ft: sum((m) => Number(m.total_wall_length_m ?? 0)) * FT_PER_M,
    ceiling_height_ft: options.ceilingHeightFt,
    rooms: Math.max(1, habitable.length),
    bathrooms,
    wall_thickness_in: options.wallThicknessIn,
    flooring: options.flooring,
    city: options.city,
    finish_tier: options.finishTier,
  }
}
