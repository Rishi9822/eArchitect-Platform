import { request } from './client.js'
import { FT_PER_M, sqmToSqft } from '../lib/units.js'

export const ESTIMATOR_URL = import.meta.env.VITE_ESTIMATOR_URL ?? '/estimator'

export const quickEstimate = (project, { signal } = {}) =>
  request(ESTIMATOR_URL, '/api/v1/estimates/quick', { method: 'POST', body: { project }, signal })

export const layoutEstimate = (project, layout, { signal } = {}) =>
  request(ESTIMATOR_URL, '/api/v1/estimates/layout', {
    method: 'POST',
    body: { project, layout },
    signal,
    timeoutMs: 45_000,
  })

/** Derive the estimator's ProjectInput from a candidate and user choices. */
export function projectInputFromCandidate(candidate, options) {
  const m = candidate.measurements ?? {}
  const habitable = candidate.rooms.filter((r) => r.type !== 'parking')
  const bathrooms = habitable.filter((r) => ['toilet', 'bathroom', 'attached_toilet', 'common_toilet'].includes(r.type)).length
  return {
    built_up_area_sqft: Number(m.built_up_area_sqft ?? sqmToSqft(m.built_up_area_sqm ?? 0)),
    wall_length_ft: Number(m.total_wall_length_m ?? 0) * FT_PER_M,
    ceiling_height_ft: options.ceilingHeightFt,
    rooms: Math.max(1, habitable.length),
    bathrooms,
    wall_thickness_in: options.wallThicknessIn,
    flooring: options.flooring,
    city: options.city,
    finish_tier: options.finishTier,
  }
}
