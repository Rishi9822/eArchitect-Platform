// The user's own cost rates, kept in this browser. A rate is stored per finish,
// because a premium door costs something else than a standard one.
import { FINISH_TIERS, MAX_LABOUR_PERCENT, MAX_RATE, RATE_KEYS } from '../lib/limits.js'

const KEY = 'earchitect.rates.v1'

const slot = (key, tiers) => `${key}:${key === 'flooring' ? tiers.flooring : tiers.finishTier}`

export function usableRate(key, value) {
  return Number.isFinite(value) && value >= 0 && value <= (key === 'labour_percent' ? MAX_LABOUR_PERCENT : MAX_RATE)
}

function readAll() {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? '{}')
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {}
    return Object.fromEntries(Object.entries(raw).filter(([name, value]) => {
      const [key, tier] = name.split(':')
      return RATE_KEYS.includes(key) && FINISH_TIERS.includes(tier) && usableRate(key, value)
    }))
  } catch {
    return {}
  }
}

export const rateStore = {
  /** The user's rates that apply to these finishes, by rate key. */
  overrides(tiers) {
    const all = readAll()
    return Object.fromEntries(RATE_KEYS.filter((key) => slot(key, tiers) in all).map((key) => [key, all[slot(key, tiers)]]))
  },
  /** Keep the changed rates; `null` (or an unusable number) returns a rate to its default. */
  save(changes, tiers) {
    const all = readAll()
    for (const [key, value] of Object.entries(changes)) {
      if (!RATE_KEYS.includes(key)) continue
      if (usableRate(key, value)) all[slot(key, tiers)] = value
      else delete all[slot(key, tiers)]
    }
    try {
      localStorage.setItem(KEY, JSON.stringify(all))
      return true
    } catch {
      return false
    }
  },
  /** Back to the default rates for these finishes. */
  reset(tiers) {
    return this.save(Object.fromEntries(RATE_KEYS.map((key) => [key, null])), tiers)
  },
}
