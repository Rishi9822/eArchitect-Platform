import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { defaultProject } from '../lib/presets.js'
import { projectStore } from '../state/storage.js'
import { jsonResponse, layoutResponse, mockFetch, renderApp } from '../test/helpers.jsx'

const GENERATE = 'POST /engine/api/v1/layouts/generate'
const HEALTH = 'GET /engine/api/v1/health'

function seed(mutate) {
  const p = defaultProject('Seeded')
  mutate?.(p)
  projectStore.save(p)
  return p
}

describe('ProjectsPage', () => {
  it('shows an empty state and creates a project', async () => {
    mockFetch({ [HEALTH]: jsonResponse(200, { status: 'ok' }) })
    renderApp('/')
    expect(screen.getByText(/No projects yet/)).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: '+ New project' }))
    expect(projectStore.list()).toHaveLength(1)
    expect(await screen.findByLabelText('Project name')).toBeInTheDocument()
  })

  it('lists, duplicates and deletes projects (after confirmation)', async () => {
    seed()
    renderApp('/')
    expect(screen.getByText('Seeded')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Duplicate' }))
    expect(await screen.findByText('Seeded (copy)')).toBeInTheDocument()

    vi.spyOn(window, 'confirm').mockReturnValueOnce(false)
    await userEvent.click(screen.getByRole('button', { name: 'Delete Seeded' }))
    expect(projectStore.list()).toHaveLength(2)

    vi.spyOn(window, 'confirm').mockReturnValueOnce(true)
    await userEvent.click(screen.getByRole('button', { name: 'Delete Seeded' }))
    await waitFor(() => expect(projectStore.list()).toHaveLength(1))
  })

  it('rejects an invalid import file with a clear message', async () => {
    renderApp('/')
    const file = new File(['not json'], 'x.json', { type: 'application/json' })
    await userEvent.upload(screen.getByLabelText('Import project file'), file)
    expect(await screen.findByText(/not valid JSON/)).toBeInTheDocument()
  })
})

describe('EditorPage', () => {
  it('reports an unknown project', () => {
    renderApp('/project/nope')
    expect(screen.getByText('Project not found')).toBeInTheDocument()
  })

  it('does not call the engine when the project is invalid', async () => {
    const p = seed((x) => { x.rooms = [] })
    const spy = mockFetch({ [HEALTH]: jsonResponse(200, {}) })
    renderApp(`/project/${p.id}`)
    await userEvent.click(screen.getByRole('button', { name: 'Generate layouts' }))
    expect(spy.mock.calls.some(([, init]) => init?.method === 'POST')).toBe(false)
    expect(screen.getByText(/Add at least one room/)).toBeInTheDocument()
  })

  it('generates layouts, shows results and keeps the request contract', async () => {
    const p = seed()
    const spy = mockFetch({ [GENERATE]: jsonResponse(200, layoutResponse()) })
    renderApp(`/project/${p.id}`)
    await userEvent.click(screen.getByRole('button', { name: 'Generate layouts' }))
    expect(await screen.findByText('Room schedule')).toBeInTheDocument()
    const body = JSON.parse(spy.mock.calls.find(([, i]) => i?.method === 'POST')[1].body)
    expect(body.plot.facing).toBe('south')
    expect(body.rooms.length).toBe(p.rooms.length)
    expect(screen.getAllByRole('button', { name: /^Option \d/ })).toHaveLength(3)
  })

  it('shows a plain-language message when no layout fits, and can retry', async () => {
    const p = seed()
    let calls = 0
    mockFetch({
      [GENERATE]: () => {
        calls += 1
        return calls === 1
          ? jsonResponse(422, { error_code: 'LAYOUT_INFEASIBLE', message: 'x', details: {} })
          : jsonResponse(200, layoutResponse())
      },
    })
    renderApp(`/project/${p.id}`)
    await userEvent.click(screen.getByRole('button', { name: 'Generate layouts' }))
    expect(await screen.findByText('The programme does not fit this plot')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Try again' }))
    expect(await screen.findByText('Room schedule')).toBeInTheDocument()
    expect(screen.queryByText('The programme does not fit this plot')).not.toBeInTheDocument()
  })

  it('handles a network failure and a malformed response', async () => {
    const p = seed()
    mockFetch({ [GENERATE]: () => Promise.reject(new TypeError('boom')) })
    renderApp(`/project/${p.id}`)
    await userEvent.click(screen.getByRole('button', { name: 'Generate layouts' }))
    expect(await screen.findByText('Cannot reach the layout engine')).toBeInTheDocument()
  })

  it('rejects a response the viewer cannot draw', async () => {
    const p = seed()
    mockFetch({ [GENERATE]: jsonResponse(200, { candidates: [{ rooms: [{ polygon: 'x' }] }], plot: {} }) })
    renderApp(`/project/${p.id}`)
    await userEvent.click(screen.getByRole('button', { name: 'Generate layouts' }))
    expect(await screen.findByText('Unexpected response')).toBeInTheDocument()
  })

  it('can cancel a running generation', async () => {
    const p = seed()
    mockFetch({
      [GENERATE]: (init) =>
        new Promise((_, reject) => init.signal.addEventListener('abort', () => reject(new DOMException('a', 'AbortError')))),
    })
    renderApp(`/project/${p.id}`)
    await userEvent.click(screen.getByRole('button', { name: 'Generate layouts' }))
    expect(await screen.findByText('Planning layouts…')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Cancel' }))
    await waitFor(() => expect(screen.queryByText('Planning layouts…')).not.toBeInTheDocument())
    expect(screen.queryByText('Cannot reach the layout engine')).not.toBeInTheDocument()
  })

  it('marks results stale after the inputs change', async () => {
    const p = seed()
    mockFetch({ [GENERATE]: jsonResponse(200, layoutResponse()) })
    renderApp(`/project/${p.id}`)
    await userEvent.click(screen.getByRole('button', { name: 'Generate layouts' }))
    await screen.findByText('Room schedule')
    await userEvent.click(screen.getByRole('button', { name: '2 · Rooms' }))
    await userEvent.click(screen.getByRole('button', { name: '1 BHK' }))
    await userEvent.click(screen.getByRole('button', { name: '3 · Layouts' }))
    expect(await screen.findByText('Inputs changed since this layout was generated')).toBeInTheDocument()
  })

  it('leads through the steps and says what is ready', async () => {
    const p = seed()
    mockFetch({ [GENERATE]: jsonResponse(200, layoutResponse()) })
    renderApp(`/project/${p.id}`)
    expect(screen.getByRole('heading', { name: 'Draw your plot' })).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: /^Next: rooms/ }))
    expect(screen.getByRole('heading', { name: 'Choose your rooms' })).toHaveFocus()
    expect(screen.getByRole('button', { name: '3 · Layouts' })).toHaveAccessibleDescription('Not planned yet')
    await userEvent.click(screen.getByRole('button', { name: 'Generate layouts' }))
    await screen.findByText('Room schedule')
    expect(screen.getByRole('button', { name: '3 · Layouts' })).toHaveAccessibleDescription('3 options')
    await userEvent.click(screen.getByRole('button', { name: /^Next: cost/ }))
    expect(screen.getByRole('button', { name: 'Calculate cost' })).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: /Back to Layouts/ }))
    expect(screen.getByText('Room schedule')).toBeInTheDocument()
  })

  it('points to the step that needs attention', () => {
    const p = seed((x) => { x.rooms = [] })
    renderApp(`/project/${p.id}`)
    expect(screen.getByRole('button', { name: '2 · Rooms' })).toHaveAccessibleDescription('1 thing to fix')
    expect(screen.getByText('1 thing to fix on the Rooms step')).toBeInTheDocument()
  })

  it('leads from "does not fit" back to the rooms', async () => {
    const p = seed()
    mockFetch({ [GENERATE]: jsonResponse(422, { error_code: 'LAYOUT_INFEASIBLE', message: 'x', details: {} }) })
    renderApp(`/project/${p.id}`)
    await userEvent.click(screen.getByRole('button', { name: 'Generate layouts' }))
    await userEvent.click(await screen.findByRole('button', { name: 'Change the rooms' }))
    expect(screen.getByRole('heading', { name: 'Choose your rooms' })).toBeInTheDocument()
  })

  it('autosaves edits to storage', async () => {
    const p = seed()
    renderApp(`/project/${p.id}`)
    const name = screen.getByLabelText('Project name')
    await userEvent.clear(name)
    await userEvent.type(name, 'Renamed')
    await waitFor(() => expect(projectStore.get(p.id).name).toBe('Renamed'), { timeout: 2000 })
  })
})

describe('Estimate flow', () => {
  const ESTIMATE = {
    metadata: { estimate_id: 'e', created_at: '2026-01-01T00:00:00Z', currency: 'INR' },
    mode: 'layout',
    project: { built_up_area_sqft: 1000 },
    quantities: {},
    material_costs: {},
    boq: { materials: [{ material: 'cement', quantity: 120, unit: 'bag', rate: 420, total_cost: 50400 }], sources: [] },
    labor: {},
    waste: {},
    cost_summary: { material_cost: 500000, labor_cost: 150000, waste_cost: 25000, subtotal: 675000, total_cost: 700000 },
  }

  it('estimates the selected layout through the estimator', async () => {
    const p = seed()
    const spy = mockFetch({
      [GENERATE]: jsonResponse(200, layoutResponse()),
      'POST /estimator/api/v1/estimates/layout': jsonResponse(200, ESTIMATE),
    })
    renderApp(`/project/${p.id}`)
    await userEvent.click(screen.getByRole('button', { name: 'Generate layouts' }))
    await userEvent.click(await screen.findByRole('button', { name: /Estimate cost/ }))
    await userEvent.click(screen.getByRole('button', { name: 'Calculate cost' }))
    expect(await screen.findByText(/7,00,000/)).toBeInTheDocument()
    expect(screen.getByText('cement')).toBeInTheDocument()
    const sent = JSON.parse(spy.mock.calls.find(([u]) => String(u).includes('/estimator'))[1].body)
    expect(sent.project.city).toBe('Nagpur')
    expect(sent.project.built_up_area_sqft).toBeGreaterThan(0)
    expect(sent.layout.id).toBeTruthy()
  })

  it('shows a helpful message if the estimator is down', async () => {
    mockFetch({ 'POST /estimator/api/v1/estimates/quick': () => Promise.reject(new TypeError('down')) })
    renderApp('/estimate')
    await userEvent.click(screen.getByRole('button', { name: 'Calculate cost' }))
    expect(await screen.findByText('Cannot reach the estimator')).toBeInTheDocument()
  })
})
