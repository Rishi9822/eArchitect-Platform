export const SQFT_PER_SQM = 10.7639104167
export const FT_PER_M = 3.280839895

export const sqmToSqft = (v) => v * SQFT_PER_SQM
export const sqftToSqm = (v) => v / SQFT_PER_SQM
export const mToFt = (v) => v * FT_PER_M

export function round(value, digits = 2) {
  const f = 10 ** digits
  return Math.round((value + Number.EPSILON) * f) / f
}

export function fmtNumber(value, digits = 1) {
  if (value === null || value === undefined || !Number.isFinite(value)) return '—'
  return value.toLocaleString('en-IN', {
    minimumFractionDigits: 0,
    maximumFractionDigits: digits,
  })
}

export function fmtPercent(fraction, digits = 0) {
  if (fraction === null || fraction === undefined || !Number.isFinite(fraction)) return '—'
  return `${(fraction * 100).toFixed(digits)}%`
}

export function fmtCurrency(value, currency = 'INR') {
  if (!Number.isFinite(value)) return '—'
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency,
    maximumFractionDigits: 0,
  }).format(value)
}
