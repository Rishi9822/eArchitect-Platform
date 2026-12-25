import { act, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useImperativeHandle } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { compactPlan, parseLayoutResponse } from '../api/engine.js'
import { defaultProject } from '../lib/presets.js'
import { deviceQuality } from '../lib/scene/quality.js'
import { projectStore } from '../state/storage.js'
import { jsonResponse, layoutResponse, mockFetch, renderApp } from '../test/helpers.jsx'
import PlanStage from './PlanStage.jsx'

vi.mock('../lib/scene/quality.js', async (original) => ({ ...(await original()), deviceQuality: vi.fn(() => ({ tier: 'none' })) }))

// Stands in for the WebGL view, which jsdom cannot draw.
const scene = vi.hoisted(() => ({ props: [], toPlan: null }))
vi.mock('./scene/loadScene.js', () => ({
  loadScene: () => Promise.resolve({
    default: function FakeScene({ ref, ...props }) {
      scene.props.push(props)
      useImperativeHandle(ref, () => ({ toPlan: scene.toPlan }), [])
      return (
        <div data-testid="scene">
          <button type="button" onClick={props.onPlayed}>assembled</button>
          <button type="button" onClick={props.onUnavailable}>lose context</button>
        </div>
      )
    },
  }),
}))

const fresh = () => parseLayoutResponse(layoutResponse())
const motion = (reduced) => vi.stubGlobal('matchMedia', (query) => ({ matches: reduced && query.includes('reduced') }))
const drawing = () => screen.getByRole('img', { name: /^floor plan with/i })
const assembling = () => screen.queryByRole('img', { name: /assembling the floor plan/i })
const stage = (result, props = {}) => <PlanStage result={result} candidate={result.candidates[0]} units="sqft" fresh {...props} />
const last = () => scene.props.at(-1)

beforeEach(() => {
  scene.props = []
  scene.toPlan = vi.fn(() => Promise.resolve())
})
afterEach(() => vi.unstubAllGlobals())

describe('without 3D', () => {
  beforeEach(() => deviceQuality.mockReturnValue({ tier: 'none' }))

  it('assembles the drawing once, and again on request', async () => {
    motion(false)
    const result = fresh()
    const { rerender } = render(stage(result))
    expect(await screen.findByRole('img', { name: /assembling the floor plan/i })).toBeInTheDocument()
    expect(screen.queryByRole('group', { name: 'View' })).not.toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Skip' }))
    expect(assembling()).not.toBeInTheDocument()
    expect(drawing()).toBeInTheDocument()

    rerender(stage(result, { units: 'sqm' }))
    expect(assembling()).not.toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Replay assembly' }))
    expect(await screen.findByRole('img', { name: /assembling the floor plan/i })).toBeInTheDocument()
  })

  it('moves every piece along the screen only, from outside the drawing', async () => {
    motion(false)
    render(stage(fresh()))
    const svg = await screen.findByRole('img', { name: /assembling the floor plan/i })
    const [minX, , width] = svg.getAttribute('viewBox').split(' ').map(Number)
    const flying = [...svg.querySelectorAll('.assemble-in')]
    expect(flying.length).toBeGreaterThan(30)
    for (const piece of flying) {
      const shift = parseFloat(piece.style.getPropertyValue('--from'))
      const xs = [...piece.querySelectorAll('polygon')].flatMap((p) => p.getAttribute('points').split(' ').map((q) => Number(q.split(',')[0])))
      if (xs.length === 0) continue
      if (shift < 0) expect(Math.max(...xs) + shift).toBeLessThan(minX)
      else expect(Math.min(...xs) + shift).toBeGreaterThan(minX + width)
    }
  })

  it('shows the drawing straight away when less motion is asked for', () => {
    motion(true)
    render(stage(fresh()))
    expect(assembling()).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Replay assembly' })).not.toBeInTheDocument()
    expect(drawing()).toBeInTheDocument()
  })

  it('does not assemble a saved plan that is reopened', () => {
    motion(false)
    render(stage(fresh(), { fresh: false }))
    expect(assembling()).not.toBeInTheDocument()
  })
})

describe('with 3D', () => {
  beforeEach(() => {
    deviceQuality.mockReturnValue({ tier: 'high' })
    motion(false)
  })

  it('assembles a new result in 3D, each option once, and keeps the drawing for exports', async () => {
    const result = fresh()
    const svgRef = { current: null }
    const { rerender } = render(stage(result, { svgRef }))
    expect(await screen.findByTestId('scene')).toBeInTheDocument()
    expect(last().play).toBe(true)
    expect(svgRef.current?.tagName.toLowerCase()).toBe('svg')
    await userEvent.click(screen.getByRole('button', { name: 'assembled' }))
    expect(last().play).toBe(false)

    rerender(<PlanStage result={result} candidate={result.candidates[1]} units="sqft" fresh svgRef={svgRef} />)
    expect(last().play).toBe(true)
    rerender(stage(result, { svgRef }))
    expect(last().play).toBe(false)
  })

  it('turns to the drawing, and back, on request', async () => {
    const result = fresh()
    render(stage(result))
    await screen.findByTestId('scene')
    await userEvent.click(screen.getByRole('button', { name: '2D plan' }))
    expect(scene.toPlan).toHaveBeenCalled()
    expect(screen.queryByTestId('scene')).not.toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: '3D model' }))
    expect(await screen.findByTestId('scene')).toBeInTheDocument()
    expect(last().enterFromPlan).toBe(true)
  })

  it('edits on the drawing, and shows an edited plan without the animation', async () => {
    const result = fresh()
    const { rerender } = render(stage(result))
    await screen.findByTestId('scene')
    const edit = { selected: [], locked: [], busy: null, onSelect() {}, onMoveWall() {} }
    await act(async () => rerender(stage(result, { edit })))
    expect(screen.queryByTestId('scene')).not.toBeInTheDocument()
    expect(drawing()).toBeInTheDocument()

    const moved = { ...result.candidates[0], id: 'edit_1' }
    await act(async () => rerender(<PlanStage result={result} candidate={moved} units="sqft" fresh />))
    await userEvent.click(screen.getByRole('button', { name: '3D model' }))
    await screen.findByTestId('scene')
    expect(last().play).toBe(false)
  })

  it('opens a saved plan on the drawing', () => {
    render(stage(fresh(), { fresh: false }))
    expect(screen.queryByTestId('scene')).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: '2D plan' })).toHaveAttribute('aria-pressed', 'true')
  })

  it('falls back to the drawing when the 3D view stops working', async () => {
    render(stage(fresh()))
    await userEvent.click(await screen.findByRole('button', { name: 'lose context' }))
    expect(screen.queryByTestId('scene')).not.toBeInTheDocument()
    expect(screen.getByText(/could not be drawn here/)).toBeInTheDocument()
    expect(drawing()).toBeInTheDocument()
  })
})

describe('in the editor', () => {
  it('does not take a reopened plan for a new one while the next is being planned', async () => {
    deviceQuality.mockReturnValue({ tier: 'none' })
    motion(false)
    const p = defaultProject('Saved')
    const { plot, rooms, entrance, preferences, candidateCount } = p
    p.savedPlan = { ...compactPlan(fresh().candidates[0]), inputs: { plot, rooms, entrance, preferences, candidateCount } }
    projectStore.save(p)
    let answer
    mockFetch({
      'GET /engine/api/v1/health': jsonResponse(200, {}),
      'POST /engine/api/v1/layouts/edit': () => jsonResponse(200, layoutResponse()),
      'POST /engine/api/v1/layouts/generate': () => new Promise((resolve) => { answer = resolve }),
    })
    renderApp(`/project/${p.id}`)
    await screen.findByRole('img', { name: /^floor plan with/i })
    await userEvent.click(screen.getByRole('button', { name: 'Generate layouts' }))
    expect(assembling()).not.toBeInTheDocument()
    await act(async () => answer(await jsonResponse(200, layoutResponse())))
    expect(await screen.findByRole('img', { name: /assembling the floor plan/i })).toBeInTheDocument()
  })
})
