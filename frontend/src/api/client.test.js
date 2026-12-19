import { afterEach, describe, expect, it, vi } from 'vitest'
import { ApiError, isAbort, request } from './client.js'
import { parseLayoutResponse } from './engine.js'
import fixture from '../test/fixtures/layout_response.json'

const json = (status, body) =>
  Promise.resolve(new Response(typeof body === 'string' ? body : JSON.stringify(body), { status }))

afterEach(() => vi.restoreAllMocks())

describe('request', () => {
  it('returns parsed JSON and sends credentials: omit', async () => {
    const spy = vi.spyOn(globalThis, 'fetch').mockImplementation(() => json(200, { ok: 1 }))
    await expect(request('/engine', '/x', { method: 'POST', body: { a: 1 } })).resolves.toEqual({ ok: 1 })
    const [url, init] = spy.mock.calls[0]
    expect(url).toBe('/engine/x')
    expect(init.credentials).toBe('omit')
    expect(init.headers['Content-Type']).toBe('application/json')
    expect(init.body).toBe('{"a":1}')
  })

  it('normalises engine errors', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation(() =>
      json(422, { error_code: 'LAYOUT_INFEASIBLE', message: 'no fit', details: { candidates_tried: 3 } }),
    )
    const err = await request('/engine', '/x').catch((e) => e)
    expect(err).toBeInstanceOf(ApiError)
    expect(err).toMatchObject({ code: 'LAYOUT_INFEASIBLE', status: 422, message: 'no fit' })
    expect(err.details.candidates_tried).toBe(3)
  })

  it('maps plain FastAPI errors and unknown 5xx', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementationOnce(() => json(422, { detail: [{ loc: ['body'], msg: 'bad' }] }))
    const a = await request('/e', '/x').catch((e) => e)
    expect(a.code).toBe('INVALID_REQUEST')
    expect(a.details.errors).toHaveLength(1)
    vi.spyOn(globalThis, 'fetch').mockImplementationOnce(() => json(502, 'Bad gateway'))
    const b = await request('/e', '/x').catch((e) => e)
    expect(b.code).toBe('INTERNAL_ERROR')
    vi.spyOn(globalThis, 'fetch').mockImplementationOnce(() => json(504, {}))
    expect((await request('/e', '/x').catch((e) => e)).code).toBe('REQUEST_TIMEOUT')
  })

  it('reports network failures without leaking details', async () => {
    vi.spyOn(globalThis, 'fetch').mockRejectedValue(new TypeError('Failed to fetch http://secret'))
    const err = await request('/e', '/x').catch((e) => e)
    expect(err.code).toBe('NETWORK')
    expect(err.message).not.toContain('secret')
  })

  it('rejects invalid JSON on success', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation(() => json(200, '<html>'))
    expect((await request('/e', '/x').catch((e) => e)).code).toBe('BAD_RESPONSE')
  })

  it('distinguishes user cancellation from timeout', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation((_u, init) =>
      new Promise((_, reject) => {
        init.signal.addEventListener('abort', () => reject(new DOMException('x', 'AbortError')))
      }),
    )
    const controller = new AbortController()
    const p = request('/e', '/x', { signal: controller.signal, timeoutMs: 5000 }).catch((e) => e)
    controller.abort()
    expect(isAbort(await p)).toBe(true)
    const t = await request('/e', '/x', { timeoutMs: 20 }).catch((e) => e)
    expect(t.code).toBe('TIMEOUT')
  })
})

describe('parseLayoutResponse', () => {
  it('accepts a real engine response', () => {
    const parsed = parseLayoutResponse(structuredClone(fixture))
    expect(parsed.candidates).toHaveLength(3)
    expect(parsed.candidates[0].walls.length).toBeGreaterThan(0)
  })
  it('rejects malformed payloads', () => {
    expect(() => parseLayoutResponse(null)).toThrow()
    expect(() => parseLayoutResponse({ candidates: 'x' })).toThrow()
    const bad = structuredClone(fixture)
    bad.candidates[0].rooms[0].polygon = [{ x: 'a', y: 1 }]
    expect(() => parseLayoutResponse(bad)).toThrow(/invalid rooms/)
    const noPlot = structuredClone(fixture)
    delete noPlot.plot
    expect(() => parseLayoutResponse(noPlot)).toThrow(/plot/)
  })
  it('fills missing optional arrays', () => {
    const slim = structuredClone(fixture)
    delete slim.candidates[0].doors
    delete slim.candidates[0].measurements
    const parsed = parseLayoutResponse(slim)
    expect(parsed.candidates[0].doors).toEqual([])
    expect(parsed.candidates[0].measurements).toEqual({})
  })
})
