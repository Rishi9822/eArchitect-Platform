import { act, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { compactPlan } from '../api/engine.js'
import { defaultProject } from '../lib/presets.js'
import { projectStore } from '../state/storage.js'
import { jsonResponse, layoutResponse, mockFetch, renderApp } from '../test/helpers.jsx'

const GENERATE = 'POST /engine/api/v1/layouts/generate'
const EDIT = 'POST /engine/api/v1/layouts/edit'

/** What the engine answers to an edit: the first plan with another id and look. */
function edited(kind, ids = ['edit_1_0'], change = () => {}) {
  const body = layoutResponse()
  const [source] = body.candidates
  body.candidates = ids.map((id) => ({ ...structuredClone(source), id, strategy: 'edited', variation: kind }))
  body.candidates.forEach(change)
  return { ...body, operation: kind, best_candidate_id: ids[0] }
}

async function open(handlers) {
  const p = defaultProject('Editing')
  projectStore.save(p)
  const spy = mockFetch({ [GENERATE]: () => jsonResponse(200, layoutResponse()), ...handlers })
  renderApp(`/project/${p.id}`)
  await userEvent.click(screen.getByRole('button', { name: 'Generate layouts' }))
  await userEvent.click(await screen.findByRole('button', { name: 'Edit plan' }))
  const sent = () => spy.mock.calls.filter(([u]) => String(u).endsWith('/edit')).map(([, init]) => JSON.parse(init.body))
  return { project: p, sent, panel: within(screen.getByRole('region', { name: 'Edit plan' })) }
}

describe('editing a plan', () => {
  it('moves a wall with the keyboard, and undo brings the original back', async () => {
    const { sent } = await open({ [EDIT]: () => jsonResponse(200, edited('move_wall')) })
    const wall = layoutResponse().candidates[0].movable_walls.findIndex((w) => w.max >= 0.1)
    const handle = screen.getAllByRole('slider')[wall]
    act(() => handle.focus())
    await userEvent.keyboard('{ArrowUp}{ArrowUp}')
    expect(handle).toHaveAttribute('aria-valuetext', '+0.10 m')
    expect(sent()).toHaveLength(0)
    await userEvent.keyboard('{Enter}')
    expect(await screen.findByText(/Option 1 \(edited\)/)).toBeInTheDocument()
    const [body] = sent()
    const { start, end } = layoutResponse().candidates[0].movable_walls[wall]
    expect(body.operation).toEqual({ kind: 'move_wall', start, end, distance: 0.1 })
    expect(body.plan).toEqual(compactPlan(layoutResponse().candidates[0]))
    expect(body.plot.facing).toBe('south')
    expect(JSON.stringify(body)).not.toMatch(/Editing|"key"/)

    await userEvent.keyboard('{Control>}z{/Control}')
    expect(screen.queryByText(/\(edited\)/)).not.toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Redo' }))
    expect(screen.getByText(/\(edited\)/)).toBeInTheDocument()
  })

  it('never moves a wall further than the engine allows, and Escape cancels', async () => {
    const { sent } = await open({})
    const [wall] = layoutResponse().candidates[0].movable_walls
    const [handle] = screen.getAllByRole('slider')
    act(() => handle.focus())
    await userEvent.keyboard(`{Shift>}${'{ArrowUp}'.repeat(60)}{/Shift}`)
    expect(Number(handle.getAttribute('aria-valuenow'))).toBeCloseTo(wall.max)
    await userEvent.keyboard('{Escape}{Enter}')
    expect(sent()).toHaveLength(0)
  })

  it('swaps exactly two rooms and names them in the problems', async () => {
    const { panel, sent } = await open({
      [EDIT]: () => jsonResponse(200, edited('swap_rooms', ['e'], (c) => {
        c.validation = { valid: false, warnings: [], errors: [{ code: 'ROOM_SIZE', message: "Room 'bedroom_0' is too small" }] }
      })),
    })
    const swap = panel.getByRole('button', { name: 'Swap two rooms' })
    expect(swap).toBeDisabled()
    await userEvent.click(panel.getByRole('button', { name: 'Kitchen' }))
    await userEvent.click(panel.getByRole('button', { name: 'Dining' }))
    await userEvent.click(swap)
    expect(await screen.findByText('Room Bedroom 1 is too small')).toBeInTheDocument()
    expect([sent()[0].operation.room_a, sent()[0].operation.room_b].sort()).toEqual(['dining_0', 'kitchen_0'])
  })

  it('locks rooms, regenerates the rest and offers the arrangements', async () => {
    const { panel, sent } = await open({ [EDIT]: () => jsonResponse(200, edited('replan', ['e1', 'e2', 'e3'])) })
    await userEvent.click(panel.getByRole('button', { name: 'Living room' }))
    await userEvent.click(panel.getByRole('button', { name: 'Lock' }))
    await userEvent.click(panel.getByRole('button', { name: 'Regenerate the rest' }))
    const second = await screen.findByRole('button', { name: /Arrangement 2/ })
    await userEvent.click(second)
    expect(second).toHaveAttribute('aria-pressed', 'true')
    await userEvent.click(screen.getByRole('button', { name: 'Show others' }))
    await waitFor(() => expect(sent()).toHaveLength(2))
    expect(sent().map((b) => [b.operation.locked, b.operation.attempt])).toEqual([[['living_0'], 0], [['living_0'], 1]])
  })

  it('explains a refused change and keeps the plan', async () => {
    await open({ [EDIT]: () => jsonResponse(422, { error_code: 'EDIT_INVALID', message: "'toilet_0' would be cut in pieces or disappear.", details: {} }) })
    const handle = screen.getAllByRole('slider').find((h) => Number(h.getAttribute('aria-valuemax')) > 0)
    act(() => handle.focus())
    await userEvent.keyboard('{ArrowUp}{Enter}')
    expect(await screen.findByText(/^Toilet \/ bath \d would be cut in pieces or disappear\.$/)).toBeInTheDocument()
    expect(screen.queryByText(/\(edited\)/)).not.toBeInTheDocument()
  })

  it('asks before new layouts replace an edited plan', async () => {
    const { panel } = await open({ [EDIT]: () => jsonResponse(200, edited('replan', ['e1'])) })
    await userEvent.click(panel.getByRole('button', { name: 'Rearrange all rooms' }))
    await screen.findByText(/\(edited\)/)
    const confirm = vi.spyOn(window, 'confirm').mockReturnValueOnce(false)
    await userEvent.click(screen.getByRole('button', { name: 'Generate layouts' }))
    expect(confirm).toHaveBeenCalledTimes(1)
    expect(screen.getByText(/\(edited\)/)).toBeInTheDocument()
  })
})

describe('saved plan', () => {
  function withPlan(change = () => {}) {
    const p = defaultProject('Kept')
    const { plot, rooms, entrance, preferences, candidateCount } = p
    p.savedPlan = { ...compactPlan(layoutResponse().candidates[0]), inputs: { plot, rooms, entrance, preferences, candidateCount } }
    change(p)
    return projectStore.save(p).project
  }

  it('is stored with the project and reopened through a check by the engine', async () => {
    const { project } = await open({})
    await waitFor(() => expect(projectStore.get(project.id).savedPlan).not.toBeNull(), { timeout: 2000 })
    expect(projectStore.get(project.id).savedPlan.rooms).toEqual(compactPlan(layoutResponse().candidates[0]).rooms)
  })

  it('opens again without a new generation, and says when the inputs have changed since', async () => {
    const p = withPlan((x) => { x.entrance = { side: 'left', width: 1.2 } })
    const spy = mockFetch({ [EDIT]: () => jsonResponse(200, edited('check')) })
    renderApp(`/project/${p.id}`)
    await userEvent.click(screen.getByRole('button', { name: '3 · Layouts' }))
    expect(await screen.findByText('Your saved plan')).toBeInTheDocument()
    expect(screen.getByText('Inputs changed since this layout was generated')).toBeInTheDocument()
    const body = JSON.parse(spy.mock.calls[0][1].body)
    expect(body.operation).toEqual({ kind: 'check' })
    expect(body.entrance.side).toBe('front')
    expect(projectStore.get(p.id).updatedAt).toBe(p.updatedAt)
  })
})
