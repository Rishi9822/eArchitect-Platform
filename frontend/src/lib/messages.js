// Human-readable text for engine warning/error codes.
import { ROOM_LABELS } from './limits.js'

const WARNINGS = {
  OPTIONAL_ROOM_OMITTED: (w) => {
    const type = w?.details?.room_type ?? String(w?.details?.room_id ?? 'parking').replace(/_\d+$/, '')
    const name = ROOM_LABELS[type] ?? 'A room'
    return {
      title: `${name} was left out`,
      body: `${name} does not fit on this plot together with the other rooms. Make a room smaller, remove one, or lower the setback to make space.`,
    }
  },
  TWO_WHEELER_PARKING: () => ({
    title: 'Parking for two-wheelers only',
    body: 'A car does not fit on this plot together with these rooms, so a space for motorcycles and scooters is planned at the entrance. For a car, remove or shrink a room, lower the setback, or use a larger plot.',
  }),
  LIVING_DINING_COMBINED: () => ({
    title: 'Living and dining are one room',
    body: 'They were combined so that the rest of your request fits. Choose “Two separate rooms” to keep them apart.',
  }),
  STAIRCASE_OMITTED: () => ({
    title: 'No room for a staircase',
    body: 'The house and a staircase do not fit on this plot together. The roof needs an outside stair, or plan fewer or smaller rooms.',
  }),
  PROGRAM_DEGRADED: () => ({
    title: 'A smaller programme was planned',
    body: 'The full programme did not fit this plot, so the engine planned a reduced version (fewer bedrooms or no dining). Try a larger plot, smaller setback or fewer rooms for the full programme.',
  }),
  ENTRANCE_WIDTH_CLAMPED: () => ({
    title: 'Entrance width reduced',
    body: 'Entrances wider than 2.4 m are not planned; the width was reduced to 2.4 m.',
  }),
  FEWER_THAN_3_DISTINCT_VALID: () => ({
    title: 'Fewer than 3 distinct layouts',
    body: 'This plot only allows a limited number of genuinely different valid layouts, so fewer options are shown.',
  }),
}

export function describeWarning(w) {
  const code = w?.code ?? 'WARNING'
  const make = WARNINGS[code]
  if (make) return { code, ...make(w) }
  return { code, title: code.replace(/_/g, ' ').toLowerCase(), body: w?.message ?? '' }
}

const ERRORS = {
  INVALID_REQUEST: {
    title: 'The engine rejected the input',
    body: 'Some values are outside the supported limits. Check the plot and room list.',
  },
  LAYOUT_INFEASIBLE: {
    title: 'The programme does not fit this plot',
    body: 'No valid layout exists for these rooms on this plot after the setback. Reduce the number or size of rooms, lower the setback, or use a larger plot.',
  },
  EDIT_INVALID: {
    title: 'That change is not possible',
  },
  EDIT_NO_ALTERNATIVE: {
    title: 'No other arrangement found',
    body: 'No other good arrangement keeps the locked rooms where they are. Unlock a room, or move a wall first.',
  },
  REQUEST_TIMEOUT: {
    title: 'Generation took too long',
    body: 'The engine stopped after its time limit. Try a simpler plot outline or fewer rooms.',
  },
  INTERNAL_ERROR: {
    title: 'The engine hit an unexpected problem',
    body: 'Nothing was generated. You can retry; if it keeps happening, report the reference below.',
  },
  NETWORK: {
    title: 'Cannot reach the layout engine',
    body: 'Check that the engine is running and the proxy target is correct.',
  },
  TIMEOUT: {
    title: 'No response from the engine',
    body: 'The request timed out in the browser. Try again.',
  },
  BAD_RESPONSE: {
    title: 'Unexpected response',
    body: 'The engine returned data this app does not understand.',
  },
}

export function describeError(err) {
  const code = err?.code ?? 'INTERNAL_ERROR'
  const base = ERRORS[code] ?? {
    title: 'Request failed',
    body: err?.message ?? 'Something went wrong.',
  }
  // Only the edit messages are written by the engine for the user to read.
  const body = code === 'EDIT_INVALID' ? err.message : base.body
  return { code, ...base, body, errorId: err?.details?.error_id, fieldErrors: err?.details?.errors }
}
