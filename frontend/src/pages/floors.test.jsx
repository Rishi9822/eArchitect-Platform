import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import { defaultProject } from '../lib/presets.js'
import { projectStore } from '../state/storage.js'
import twoFloorResponse from '../test/fixtures/two_floor_response.json'
import { jsonResponse, layoutResponse, mockFetch, renderApp } from '../test/helpers.jsx'

const GENERATE = 'POST /engine/api/v1/layouts/generate'
const EDIT = 'POST /engine/api/v1/layouts/edit'

async function twoFloorProject(answer = twoFloorResponse, handlers = {}) {
  const p = defaultProject('Two floors')
  projectStore.save(p)
  const spy = mockFetch({ [GENERATE]: () => jsonResponse(200, structuredClone(answer)), ...handlers })
  renderApp(`/project/${p.id}`)
  await userEvent.click(screen.getByRole('button', { name: /Next: rooms/ }))
  await userEvent.click(screen.getByRole('button', { name: 'Two floors' }))
  const sent = (path) => spy.mock.calls.filter(([u]) => String(u).endsWith(path)).map(([, init]) => JSON.parse(init.body))
  return { sent }
}

const generate = () => userEvent.click(screen.getByRole('button', { name: 'Generate layouts' }))

describe('a house of two floors', () => {
  it('lets each room be put on a floor and keeps the staircase on', async () => {
    const { sent } = await twoFloorProject()
    expect(screen.getByRole('checkbox', { name: 'Staircase' })).toBeDisabled()
    const kitchen = screen.getAllByRole('combobox', { name: /floor$/ })
    expect(kitchen.length).toBeGreaterThan(3)
    await generate()
    await screen.findByRole('group', { name: 'Floor' })
    const [body] = sent('/generate')
    expect(body.upper_rooms.length).toBeGreaterThan(0)
    expect(body.rooms.map((r) => r.type)).toContain('kitchen')
  })

  it('shows one floor at a time, the first floor with its terrace', async () => {
    await twoFloorProject()
    await generate()
    const tabs = within(await screen.findByRole('group', { name: 'Floor' }))
    expect(screen.getByRole('img', { name: /^Floor plan with/ })).toBeInTheDocument()
    expect(screen.getByText(/2 floors · /)).toBeInTheDocument()
    await userEvent.click(tabs.getByRole('button', { name: 'First floor' }))
    const plan = screen.getByRole('img', { name: /^First floor plan with/ })
    expect(plan.querySelectorAll('[data-site="terrace"]').length).toBeGreaterThan(0)
    expect(plan.querySelector('[data-site="driveway"]')).toBeNull()
    expect(screen.getByRole('heading', { name: /Measurements · first floor/ })).toBeInTheDocument()
    expect(screen.queryByRole('cell', { name: 'Kitchen' })).not.toBeInTheDocument()
    // no land upstairs: what is left free is terrace, not garden
    expect(screen.getByText('open to the sky')).toBeInTheDocument()
    expect(screen.queryByText('yard / garden')).not.toBeInTheDocument()
    expect(screen.queryByText('After setback')).not.toBeInTheDocument()
    expect(screen.queryByText(/stays open as garden/)).not.toBeInTheDocument()
    await userEvent.click(tabs.getByRole('button', { name: 'Ground floor' }))
    expect(screen.getByText('yard / garden')).toBeInTheDocument()
  })

  it('changes the floor on the screen, never its staircase', async () => {
    const { sent } = await twoFloorProject(twoFloorResponse, { [EDIT]: () => jsonResponse(200, structuredClone(twoFloorResponse)) })
    await generate()
    const tabs = within(await screen.findByRole('group', { name: 'Floor' }))
    await userEvent.click(tabs.getByRole('button', { name: 'First floor' }))
    await userEvent.click(screen.getByRole('button', { name: 'Edit plan' }))
    const panel = within(screen.getByRole('region', { name: 'Edit plan' }))
    const rooms = within(panel.getByRole('group', { name: 'Rooms' }))
    expect(rooms.queryByRole('button', { name: 'Staircase' })).not.toBeInTheDocument()
    await userEvent.click(rooms.getByRole('button', { name: 'Study' }))
    await userEvent.click(panel.getByRole('button', { name: 'Lock' }))
    await userEvent.click(panel.getByRole('button', { name: 'Regenerate the rest' }))
    const [body] = sent('/edit')
    expect(body.operation).toEqual({ kind: 'replan', floor: 1, locked: ['f1_study_0'], attempt: 0 })
    expect(body.upper_rooms.length).toBeGreaterThan(0)
    expect(body.plan.upper.rooms.map((r) => r.id)).toContain('f1_study_0')
  })

  it('says so when the engine is too old to plan a first floor', async () => {
    await twoFloorProject(layoutResponse())
    await generate()
    expect(await screen.findByText('Only a ground floor was planned')).toBeInTheDocument()
    expect(screen.queryByRole('group', { name: 'Floor' })).not.toBeInTheDocument()
  })
})
