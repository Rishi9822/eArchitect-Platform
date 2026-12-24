import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { parseLayoutResponse } from '../api/engine.js'
import { serializeSvg } from '../lib/export.js'
import { defaultProject } from '../lib/presets.js'
import { buildGenerateRequest, validateProject } from '../lib/validation.js'
import { layoutResponse } from '../test/helpers.jsx'
import LayoutViewer from './LayoutViewer.jsx'
import PlotPanel from './PlotPanel.jsx'
import ProgrammePanel from './ProgrammePanel.jsx'
import ResultsPanel from './ResultsPanel.jsx'
import WarningsList from './WarningsList.jsx'
import ErrorPanel from './ErrorPanel.jsx'
import { ApiError } from '../api/client.js'

const result = () => parseLayoutResponse(layoutResponse())

describe('LayoutViewer', () => {
  it('draws every room with its label and area', () => {
    const r = result()
    const c = r.candidates[0]
    const { container } = render(<LayoutViewer result={r} candidate={c} units="sqm" />)
    expect(screen.getByRole('img', { name: /floor plan with \d+ rooms/i })).toBeInTheDocument()
    expect(screen.getAllByText(/Bedroom/).length).toBeGreaterThanOrEqual(2)
    expect(screen.getByText('Living room')).toBeInTheDocument()
    expect(container.querySelectorAll('svg > g polygon[fill-opacity]').length).toBe(c.rooms.length)
    expect(container.querySelectorAll('[data-wall]').length).toBeGreaterThan(0)
  })

  it('can hide the rooms layer', async () => {
    const r = result()
    render(<LayoutViewer result={r} candidate={r.candidates[0]} />)
    await userEvent.click(screen.getByLabelText('Rooms'))
    expect(screen.queryByText('Living room')).not.toBeInTheDocument()
  })

  it('shows areas in sq ft by default and m² on request', () => {
    const r = result()
    const { rerender } = render(<LayoutViewer result={r} candidate={r.candidates[0]} units="sqft" />)
    expect(screen.getAllByText(/sq ft/).length).toBeGreaterThan(0)
    rerender(<LayoutViewer result={r} candidate={r.candidates[0]} units="sqm" />)
    expect(screen.getAllByText(/m²/).length).toBeGreaterThan(0)
  })

  it('draws the walls to scale and the furniture, which can be hidden', async () => {
    const r = result()
    const c = r.candidates[0]
    const { container } = render(<LayoutViewer result={r} candidate={c} />)
    expect(container.querySelectorAll('[data-wall]')).toHaveLength(c.wall_outlines.length)
    expect(container.querySelectorAll('[data-furniture]')).toHaveLength(c.furniture.length)
    expect(container.querySelector('[data-furniture="stairs"] title')).toHaveTextContent(/Stairs to the roof/)
    await userEvent.click(screen.getByLabelText('Furniture'))
    expect(container.querySelectorAll('[data-furniture]')).toHaveLength(0)
  })

  it('leaves the edit handles out of an exported drawing', () => {
    const r = result()
    const edit = { selected: ['living_0'], locked: ['living_0'], busy: null, onSelect() {}, onMoveWall() {} }
    const { container } = render(<LayoutViewer result={r} candidate={r.candidates[0]} edit={edit} />)
    expect(screen.getAllByRole('slider').length).toBe(r.candidates[0].movable_walls.length)
    const text = serializeSvg(container.querySelector('svg'))
    expect(text).not.toMatch(/slider|🔒/)
    expect(text).toMatch(/Living room/)
  })

  it('does not crash when a door references an unknown wall', () => {
    const r = result()
    r.candidates[0].doors[0].wall_id = 'missing'
    expect(() => render(<LayoutViewer result={r} candidate={r.candidates[0]} />)).not.toThrow()
  })
})

describe('ResultsPanel', () => {
  it('switches between candidates and shows measurements', async () => {
    const r = result()
    const onSelect = vi.fn()
    render(<ResultsPanel result={r} selectedId={r.candidates[0].id} onSelect={onSelect} projectName="T" onEstimate={() => {}} />)
    const options = screen.getAllByRole('button', { name: /^Option \d/ })
    expect(options).toHaveLength(3)
    expect(options[0]).toHaveAttribute('aria-pressed', 'true')
    await userEvent.click(options[1])
    expect(onSelect).toHaveBeenCalledWith(r.candidates[1].id)
    expect(screen.getByText('Measurements')).toBeInTheDocument()
    expect(screen.getByText('Room schedule')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Estimate cost/ })).toBeInTheDocument()
  })

  it('shows a picture of every option and marks the best one', () => {
    const r = result()
    r.best_candidate_id = r.candidates[1].id
    render(<ResultsPanel result={r} selectedId={r.candidates[0].id} onSelect={() => {}} projectName="T" />)
    const options = screen.getAllByRole('button', { name: /^Option \d/ })
    options.forEach((o, i) => expect(o.querySelectorAll('svg polygon')).toHaveLength(r.candidates[i].rooms.length + 1))
    expect(options.map((o) => /Best match/.test(o.textContent))).toEqual([false, true, false])
  })

  it('toggles units', async () => {
    const r = result()
    render(<ResultsPanel result={r} selectedId={r.candidates[0].id} onSelect={() => {}} projectName="T" />)
    await userEvent.click(screen.getByRole('button', { name: 'm²' }))
    expect(screen.getByRole('button', { name: 'm²' })).toHaveAttribute('aria-pressed', 'true')
  })

  it('exports JSON through a download', async () => {
    const r = result()
    const create = vi.fn(() => 'blob:x')
    globalThis.URL.createObjectURL = create
    globalThis.URL.revokeObjectURL = vi.fn()
    render(<ResultsPanel result={r} selectedId={r.candidates[0].id} onSelect={() => {}} projectName="My plan" />)
    await userEvent.click(screen.getByRole('button', { name: 'JSON' }))
    expect(create).toHaveBeenCalledTimes(1)
    expect(create.mock.calls[0][0]).toBeInstanceOf(Blob)
  })

  it('exports DXF and shows the Vastu report', async () => {
    const r = result()
    const create = vi.fn(() => 'blob:x')
    globalThis.URL.createObjectURL = create
    globalThis.URL.revokeObjectURL = vi.fn()
    render(<ResultsPanel result={r} selectedId={r.candidates[0].id} onSelect={() => {}} projectName="My plan" />)
    await userEvent.click(screen.getByRole('button', { name: 'DXF' }))
    expect(create.mock.calls[0][0].type).toBe('image/vnd.dxf')
    expect(screen.getByText(/^Vastu · \d+ \/ 100$/)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Edit plan' })).not.toBeInTheDocument()
  })

  it('says so when an option does without the car parking', () => {
    const r = result()
    r.candidates[0].validation.warnings = [{ code: 'OPTIONAL_ROOM_OMITTED', details: { room_id: 'parking_0' } }]
    render(<ResultsPanel result={r} selectedId={r.candidates[0].id} onSelect={() => {}} projectName="T" />)
    expect(screen.getByText('Parking was left out')).toBeInTheDocument()
  })

  it('lists validation problems of an invalid option', () => {
    const r = result()
    r.candidates[0].validation = { valid: false, errors: [{ code: 'X', message: 'Toilet has no door' }], warnings: [] }
    render(<ResultsPanel result={r} selectedId={r.candidates[0].id} onSelect={() => {}} projectName="T" />)
    expect(screen.getByText('Toilet has no door')).toBeInTheDocument()
  })
})

describe('WarningsList / ErrorPanel', () => {
  it('names every room that was left out', () => {
    const left = (room_type) => ({ code: 'OPTIONAL_ROOM_OMITTED', details: { room_id: `${room_type}_0`, room_type } })
    render(<WarningsList warnings={[left('study'), left('store'), left('study')]} />)
    expect(screen.getAllByText('Study was left out')).toHaveLength(1)
    expect(screen.getByText('Store was left out')).toBeInTheDocument()
  })

  it('translates warning codes and de-duplicates them', () => {
    render(<WarningsList warnings={[{ code: 'OPTIONAL_ROOM_OMITTED' }, { code: 'OPTIONAL_ROOM_OMITTED' }, { code: 'PROGRAM_DEGRADED' }]} />)
    expect(screen.getAllByText('Parking was left out')).toHaveLength(1)
    expect(screen.getByText('A smaller programme was planned')).toBeInTheDocument()
  })

  it('shows a friendly infeasible message and never raw server text', () => {
    const err = new ApiError({ code: 'LAYOUT_INFEASIBLE', message: 'internal /srv/app/trace', status: 422 })
    render(<ErrorPanel error={err} onRetry={() => {}} />)
    expect(screen.getByText('The programme does not fit this plot')).toBeInTheDocument()
    expect(screen.queryByText(/srv\/app/)).not.toBeInTheDocument()
  })

  it('shows the error reference for unexpected failures', () => {
    const err = new ApiError({ code: 'INTERNAL_ERROR', message: 'x', status: 500, details: { error_id: 'abc123' } })
    render(<ErrorPanel error={err} />)
    expect(screen.getByText(/abc123/)).toBeInTheDocument()
  })
})

describe('ProgrammePanel', () => {
  function Harness({ project }) {
    const dispatch = vi.fn()
    Harness.dispatch = dispatch
    return <ProgrammePanel project={project} dispatch={dispatch} validation={validateProject(project).programme} plotAreaSqm={200} />
  }

  it('dispatches add / remove / update actions', async () => {
    const project = defaultProject()
    render(<Harness project={project} />)
    await userEvent.click(screen.getByRole('button', { name: '+ Add room' }))
    expect(Harness.dispatch).toHaveBeenCalledWith({ type: 'rooms/add' })
    await userEvent.click(screen.getByRole('button', { name: 'Remove row 1' }))
    expect(Harness.dispatch).toHaveBeenCalledWith({ type: 'rooms/remove', key: project.rooms[0].key })
    await userEvent.click(screen.getByRole('button', { name: '3 BHK' }))
    expect(Harness.dispatch).toHaveBeenCalledWith({ type: 'rooms/preset', id: '3bhk' })
  })

  it('lets living and dining be one room, automatic unless chosen', async () => {
    render(<Harness project={defaultProject()} />)
    const choice = screen.getByLabelText('Living and dining')
    expect(choice).toHaveValue('auto')
    await userEvent.selectOptions(choice, 'combined')
    expect(Harness.dispatch).toHaveBeenCalledWith({ type: 'preferences/set', patch: { living_dining: 'combined' } })
  })

  it('marks the chosen house size', () => {
    render(<Harness project={defaultProject()} />)
    expect(screen.getByRole('button', { name: '2 BHK' })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByRole('button', { name: '3 BHK' })).toHaveAttribute('aria-pressed', 'false')
  })

  it('adds an extra room, or one more of a room that is already there', async () => {
    const project = defaultProject()
    const { rerender } = render(<Harness project={project} />)
    await userEvent.click(screen.getByRole('button', { name: 'Add study' }))
    expect(Harness.dispatch).toHaveBeenCalledWith({ type: 'rooms/add', roomType: 'study' })
    const study = { ...project.rooms[0], key: 'k', type: 'study', count: 1 }
    rerender(<Harness project={{ ...project, rooms: [study] }} />)
    await userEvent.click(screen.getByRole('button', { name: 'Add study' }))
    expect(Harness.dispatch).toHaveBeenCalledWith({ type: 'rooms/update', key: 'k', patch: { count: 2 } })
  })

  it('changes the number of rooms with the plus and minus buttons', async () => {
    const project = defaultProject()
    render(<Harness project={project} />)
    expect(screen.getByRole('button', { name: 'Row 1 one fewer' })).toBeDisabled()
    await userEvent.click(screen.getByRole('button', { name: 'Row 1 one more' }))
    expect(Harness.dispatch).toHaveBeenCalledWith({ type: 'rooms/update', key: project.rooms[0].key, patch: { count: 2 } })
  })

  it('switches the staircase and Vastu', async () => {
    render(<Harness project={defaultProject()} />)
    const stairs = screen.getByLabelText('Staircase to the roof')
    expect(stairs).toBeChecked()
    await userEvent.click(stairs)
    expect(Harness.dispatch).toHaveBeenCalledWith({ type: 'preferences/set', patch: { staircase: false } })
    await userEvent.click(screen.getByLabelText('Prefer Vastu directions'))
    expect(Harness.dispatch).toHaveBeenCalledWith({ type: 'preferences/set', patch: { vastu: true } })
  })

  it('shows programme errors', () => {
    const project = { ...defaultProject(), rooms: [] }
    render(<Harness project={project} />)
    expect(screen.getByText(/Add at least one room/)).toBeInTheDocument()
  })

  it('summarises the requested area against the plot', () => {
    render(<Harness project={defaultProject()} />)
    expect(screen.getByText(/Requested ≈/)).toBeInTheDocument()
  })
})

describe('PlotPanel', () => {
  it('edits corner coordinates and the road side', async () => {
    const project = defaultProject()
    const dispatch = vi.fn()
    render(<PlotPanel plot={project.plot} dispatch={dispatch} validation={validateProject(project).plot} />)
    const x = screen.getByLabelText('Corner 2 X')
    await userEvent.clear(x)
    await userEvent.type(x, '30')
    expect(dispatch).toHaveBeenCalledWith(expect.objectContaining({ type: 'plot/movePoint', index: 1 }))
    await userEvent.click(screen.getByLabelText('East →'))
    expect(dispatch).toHaveBeenCalledWith({ type: 'plot/set', patch: { roadSide: 'east' } })
  })

  it('offers the plot shapes as pictures and marks the current one', async () => {
    const project = defaultProject()
    const dispatch = vi.fn()
    render(<PlotPanel plot={project.plot} dispatch={dispatch} validation={validateProject(project).plot} />)
    expect(screen.getByRole('button', { name: 'L-shape' })).toHaveAttribute('aria-pressed', 'true')
    await userEvent.click(screen.getByRole('button', { name: 'Hexagon' }))
    expect(dispatch).toHaveBeenCalledWith({ type: 'plot/preset', id: 'hexagon' })
  })

  it('disables removing corners of a triangle', () => {
    const project = defaultProject()
    const plot = { ...project.plot, points: project.plot.points.slice(0, 3) }
    render(<PlotPanel plot={plot} dispatch={vi.fn()} validation={validateProject({ ...project, plot }).plot} />)
    expect(screen.getByRole('button', { name: 'Remove corner 1' })).toBeDisabled()
  })

  it('moves a focused corner with the arrow keys', async () => {
    const project = defaultProject()
    const dispatch = vi.fn()
    render(<PlotPanel plot={project.plot} dispatch={dispatch} validation={validateProject(project).plot} />)
    const corner = screen.getByRole('button', { name: /Corner 1 at/ })
    corner.focus()
    await userEvent.keyboard('{ArrowRight}')
    expect(dispatch).toHaveBeenCalledWith({ type: 'plot/movePoint', index: 0, x: 0.5, y: 0 })
  })

  it('flags a self-crossing outline', () => {
    const project = defaultProject()
    const plot = { ...project.plot, points: [{ x: 0, y: 0 }, { x: 10, y: 8 }, { x: 10, y: 0 }, { x: 0, y: 12 }] }
    render(<PlotPanel plot={plot} dispatch={vi.fn()} validation={validateProject({ ...project, plot }).plot} />)
    expect(screen.getAllByText(/crosses itself/).length).toBeGreaterThan(0)
  })
})

describe('request building', () => {
  it('never sends internal UI keys to the engine', () => {
    const body = JSON.stringify(buildGenerateRequest(defaultProject()))
    expect(body).not.toMatch(/"key"/)
  })
})
