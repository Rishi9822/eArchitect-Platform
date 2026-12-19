// Small fetch wrapper: timeouts, cancellation and normalised errors.

export class ApiError extends Error {
  constructor({ code, message, status = 0, details = null }) {
    super(message)
    this.name = 'ApiError'
    this.code = code
    this.status = status
    this.details = details
  }
}

export const isAbort = (err) => err instanceof ApiError && err.code === 'ABORTED'

function combineSignals(signals) {
  const list = signals.filter(Boolean)
  if (list.length === 1) return list[0]
  if (typeof AbortSignal.any === 'function') return AbortSignal.any(list)
  const controller = new AbortController()
  for (const s of list) {
    if (s.aborted) controller.abort()
    else s.addEventListener('abort', () => controller.abort(), { once: true })
  }
  return controller.signal
}

/**
 * @param {string} baseUrl  e.g. "/engine"
 * @param {string} path     e.g. "/api/v1/health"
 * @param {{method?: string, body?: unknown, signal?: AbortSignal, timeoutMs?: number}} [options]
 */
export async function request(baseUrl, path, options = {}) {
  const { method = 'GET', body, signal, timeoutMs = 30_000 } = options
  const timeoutController = new AbortController()
  const timer = setTimeout(() => timeoutController.abort(), timeoutMs)
  const combined = combineSignals([signal, timeoutController.signal])

  let response
  try {
    response = await fetch(`${baseUrl}${path}`, {
      method,
      headers: body === undefined ? { Accept: 'application/json' } : {
        Accept: 'application/json',
        'Content-Type': 'application/json',
      },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: combined,
      credentials: 'omit',
    })
  } catch (err) {
    if (timeoutController.signal.aborted) {
      throw new ApiError({ code: 'TIMEOUT', message: 'The request timed out.' })
    }
    if (signal?.aborted || err?.name === 'AbortError') {
      throw new ApiError({ code: 'ABORTED', message: 'The request was cancelled.' })
    }
    throw new ApiError({ code: 'NETWORK', message: 'The service could not be reached.' })
  } finally {
    clearTimeout(timer)
  }

  let payload = null
  const text = await response.text()
  if (text) {
    try {
      payload = JSON.parse(text)
    } catch {
      if (response.ok) {
        throw new ApiError({ code: 'BAD_RESPONSE', message: 'The service returned invalid JSON.', status: response.status })
      }
    }
  }

  if (!response.ok) {
    const code = payload?.error_code ?? errorCodeForStatus(response.status)
    let message = payload?.message
    if (typeof message !== 'string') message = typeof payload?.detail === 'string' ? payload.detail : `Request failed (${response.status}).`
    throw new ApiError({
      code,
      message,
      status: response.status,
      details: payload?.details ?? (Array.isArray(payload?.detail) ? { errors: payload.detail } : null),
    })
  }
  return payload
}

function errorCodeForStatus(status) {
  if (status === 504 || status === 408) return 'REQUEST_TIMEOUT'
  if (status === 422) return 'INVALID_REQUEST'
  if (status >= 500) return 'INTERNAL_ERROR'
  return 'REQUEST_FAILED'
}
