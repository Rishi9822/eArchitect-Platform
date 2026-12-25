import { useEffect, useMemo, useReducer, useRef, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import EstimatePanel from '../components/EstimatePanel.jsx'
import ErrorPanel from '../components/ErrorPanel.jsx'
import PlotPanel from '../components/PlotPanel.jsx'
import ProgrammePanel from '../components/ProgrammePanel.jsx'
import ResultsPanel from '../components/ResultsPanel.jsx'
import { loadScene } from '../components/scene/loadScene.js'
import PlanThumb from '../components/PlanThumb.jsx'
import StepNav from '../components/StepNav.jsx'
import { compactPlan } from '../api/engine.js'
import { Alert, Button, Card, Spinner } from '../components/ui.jsx'
import { deviceQuality } from '../lib/scene/quality.js'
import { floorCount } from '../lib/floors.js'
import { fmtNumber, sqmToSqft } from '../lib/units.js'
import { buildGenerateRequest, validateProject } from '../lib/validation.js'
import { projectReducer } from '../state/projectReducer.js'
import { projectStore } from '../state/storage.js'
import { useGenerate } from '../state/useGenerate.js'
import { usePlanEditing } from '../state/usePlanEditing.js'

const STEPS = [
  { key: 'plot', name: 'Plot', title: 'Draw your plot', help: 'Set the shape of your land and the side the road is on.' },
  { key: 'programme', name: 'Rooms', title: 'Choose your rooms', help: 'Pick a house size, then add or remove what you like.' },
  { key: 'results', name: 'Layouts', title: 'Compare your floor plans', help: 'Choose an option, change it if you want, and download it.' },
  { key: 'estimate', name: 'Cost', title: 'Estimate the cost', help: 'A planning estimate for the option you chose.' },
]

export default function EditorPage() {
  const { id } = useParams()
  const stored = useMemo(() => projectStore.get(id), [id])
  if (!stored) {
    return (
      <Alert tone="bad" title="Project not found" actions={<Link className="underline" to="/">Back to projects</Link>}>
        It may have been deleted or saved in another browser.
      </Alert>
    )
  }
  return <Editor key={id} initial={stored} />
}

function Editor({ initial }) {
  const navigate = useNavigate()
  const [project, dispatch] = useReducer(projectReducer, initial)
  const [step, setStep] = useState(initial.savedPlan ? 'results' : 'plot')
  const [selectedId, setSelectedId] = useState(null)
  const [saveState, setSaveState] = useState('saved')
  const generation = useGenerate()
  // What the shown layouts were made from; the form may have changed since.
  const [source, setSource] = useState(null) // { inputs, key }
  const first = useRef(true)
  const headingRef = useRef(null)
  const shownStep = useRef(step)

  const validation = useMemo(() => validateProject(project), [project])
  const requestKey = useMemo(() => (validation.ok ? JSON.stringify(buildGenerateRequest(project)) : null), [project, validation.ok])
  const stale = generation.result && source !== null && source.key !== requestKey
  const request = useMemo(() => (source ? JSON.parse(source.key) : null), [source])

  const result = generation.result
  const base = result?.candidates.find((c) => c.id === selectedId) ?? result?.candidates[0]
  const editing = usePlanEditing(request, base)
  const selected = editing.current

  // Debounced autosave.
  useEffect(() => {
    if (first.current) {
      first.current = false
      return undefined
    }
    setSaveState('saving')
    const t = setTimeout(() => {
      const res = projectStore.save(project)
      setSaveState(res.ok ? 'saved' : 'error')
    }, 500)
    return () => clearTimeout(t)
  }, [project])

  // A new step starts at its heading, for the eye and for a screen reader.
  useEffect(() => {
    if (shownStep.current === step) return
    shownStep.current = step
    headingRef.current?.focus()
  }, [step])

  // Reopen the plan the project was left with.
  const { restore } = generation
  useEffect(() => {
    const plan = initial.savedPlan
    if (!plan) return
    restore(plan).then((restored) => {
      if (restored) setSource({ inputs: plan.inputs, key: JSON.stringify(buildGenerateRequest(plan.inputs)) })
    })
  }, [initial, restore])

  // The plan on the screen is the one that is saved, with the inputs it belongs to.
  useEffect(() => {
    if (selected && source) dispatch({ type: 'plan/save', plan: { ...compactPlan(selected), inputs: source.inputs } })
  }, [selected, source])

  const generate = async () => {
    if (!validation.ok) {
      setStep(validation.plot.errors.length ? 'plot' : 'programme')
      return
    }
    if (editing.anyEdited && !window.confirm('New layouts replace the plan you edited. Continue?')) return
    setStep('results')
    // Fetch the 3D view while the engine plans; if that fails, the drawing is shown instead.
    if (deviceQuality().tier !== 'none') loadScene().catch(() => {})
    const { plot, rooms, entrance, preferences, candidateCount } = project
    const made = await generation.run(project)
    if (made) {
      editing.clear()
      setSource({ inputs: { plot, rooms, entrance, preferences, candidateCount }, key: requestKey })
      setSelectedId(made.best_candidate_id ?? made.candidates[0]?.id ?? null)
    }
  }

  const restoring = generation.status === 'loading' && generation.task === 'restore'
  const loading = generation.status === 'loading'

  const stepIndex = STEPS.findIndex((s) => s.key === step)
  const current = STEPS[stepIndex]
  const previous = STEPS[stepIndex - 1]
  const next = STEPS[stepIndex + 1]
  const plotProblems = validation.plot.errors.length
  const roomProblems = validation.programme.errors.length
  const problems = (n) => `${n} thing${n > 1 ? 's' : ''} to fix`
  const roomCount = `${validation.programme.totalRooms} rooms${floorCount(project.preferences) === 2 ? ' on 2 floors' : ''}`
  const plotSize = `${fmtNumber(sqmToSqft(validation.plot.area || 0), 0)} sq ft`
  const status = {
    plot: plotProblems ? { state: 'problem', text: problems(plotProblems) } : { state: 'done', text: plotSize },
    programme: roomProblems ? { state: 'problem', text: problems(roomProblems) } : { state: 'done', text: roomCount },
    results: loading ? { state: 'busy', text: restoring ? 'Opening…' : 'Planning…' }
      : result && stale ? { state: 'problem', text: 'Out of date' }
        : result ? { state: 'done', text: `${result.candidates.length} option${result.candidates.length > 1 ? 's' : ''}` }
          : { state: 'todo', text: 'Not planned yet' },
    estimate: { state: 'todo', text: selected ? 'Ready to estimate' : 'After the layouts' },
  }
  const generateFirst = step === 'programme' || (step === 'results' && (!result || stale))

  return (
    <div className="space-y-5">
      <div className="no-print flex flex-wrap items-center gap-x-3 gap-y-1">
        <Button variant="ghost" onClick={() => navigate('/')}><span aria-hidden="true">←</span> All projects</Button>
        <input
          aria-label="Project name"
          className="min-w-0 flex-1 rounded-lg border border-transparent bg-transparent px-2 py-1 text-xl font-semibold text-plum-800 hover:border-ash-300 focus:border-clay-500 focus:bg-white focus:outline-none"
          value={project.name}
          maxLength={80}
          onChange={(e) => dispatch({ type: 'rename', name: e.target.value })}
        />
        <span className={`text-xs ${saveState === 'error' ? 'text-red-700' : 'text-ash-600'}`} role="status">
          {saveState === 'saving' ? 'Saving…' : saveState === 'error' ? 'Could not save (storage full?)' : '✓ Saved'}
        </span>
      </div>

      <StepNav steps={STEPS} current={step} status={status} onSelect={setStep} />

      <header className="no-print">
        <h1 ref={headingRef} tabIndex={-1} className="text-2xl font-semibold text-plum-800 outline-none">{current.title}</h1>
        <p className="text-sm text-ash-600">{current.help}</p>
      </header>

      {step === 'plot' && <PlotPanel plot={project.plot} dispatch={dispatch} validation={validation.plot} />}
      {step === 'programme' && (
        <ProgrammePanel project={project} dispatch={dispatch} validation={validation.programme} plotAreaSqm={validation.plot.area} />
      )}

      {step === 'results' && (
        <div className="space-y-4">
          {restoring && <Alert tone="info" title="Opening your saved plan…" />}
          {loading && !restoring && <Planning plot={project.plot.points} elapsedMs={generation.elapsedMs} />}
          <ErrorPanel error={generation.error} onRetry={generate} onChangeInputs={() => setStep('programme')} />
          {stale && !loading && (
            <Alert tone="warn" title="Inputs changed since this layout was generated" actions={<Button size="sm" onClick={generate}>Regenerate</Button>} />
          )}
          {!result && !loading && !generation.error && (
            <Card className="text-center">
              <PlanThumb plot={project.plot.points} className="mx-auto h-32 w-48" />
              <h2 className="mt-3 text-lg font-semibold text-plum-800">No layouts yet</h2>
              <p className="mt-1 text-sm text-ash-600">
                {validation.ok ? `Press “Generate layouts” below to plan ${roomCount} on your ${plotSize} plot.` : 'Fix the marked problems on the Plot and Rooms steps first.'}
              </p>
            </Card>
          )}
          {result && (
            <ResultsPanel
              result={result}
              selectedId={selected?.id}
              onSelect={setSelectedId}
              projectName={project.name}
              editing={editing}
              fresh={generation.task === 'generate' && generation.status === 'success'}
              onEstimate={() => setStep('estimate')}
              askedFloors={floorCount(source?.inputs.preferences)}
            />
          )}
        </div>
      )}

      {step === 'estimate' && (
        selected ? <EstimatePanel key={selected.id} candidate={selected} /> : (
          <Alert tone="info" title="Generate a layout first">
            Cost is estimated from the selected layout’s areas and wall lengths. You can also use the{' '}
            <Link className="underline" to="/estimate">quick estimate</Link>.
          </Alert>
        )
      )}

      <div className="no-print sticky bottom-0 z-10 -mx-4 border-t border-ash-200 bg-white/95 px-4 py-3 backdrop-blur" role="group" aria-label="Continue">
        <div className="flex flex-wrap items-center justify-end gap-2">
          {previous && <Button className="mr-auto" onClick={() => setStep(previous.key)}><span aria-hidden="true">←</span> Back{' '}<span className="sr-only">to {previous.name}</span></Button>}
          <p className={`text-sm max-md:sr-only ${previous ? '' : 'mr-auto'} ${validation.ok ? 'text-ash-600' : 'font-medium text-red-700'}`}>
            {validation.ok ? `${plotSize} plot · ${roomCount}` : `${problems(plotProblems + roomProblems)} on ${plotProblems ? 'the Plot step' : 'the Rooms step'}`}
          </p>
          {loading && <Button variant="danger" onClick={generation.cancel}>Cancel</Button>}
          {next && step !== 'programme' && (step !== 'results' || selected) && (
            <Button variant={generateFirst || step === 'results' ? 'secondary' : 'primary'} className={step === 'plot' ? 'order-last' : ''} onClick={() => setStep(next.key)}>
              Next: {next.name.toLowerCase()} <span aria-hidden="true">→</span>
            </Button>
          )}
          <Button variant={generateFirst ? 'primary' : 'secondary'} disabled={loading} onClick={generate}>
            {loading ? <><Spinner /> {restoring ? 'Opening…' : 'Generating…'} {Math.floor(generation.elapsedMs / 1000)}s</> : 'Generate layouts'}
          </Button>
        </div>
      </div>
    </div>
  )
}

function Planning({ plot, elapsedMs }) {
  return (
    <Card className="text-center">
      <PlanThumb plot={plot} className="mx-auto h-32 w-48 animate-pulse" />
      <div role="status">
        <h2 className="mt-3 text-lg font-semibold text-plum-800">Planning layouts…</h2>
        <p className="mt-1 text-sm text-ash-600">Trying many arrangements on your plot and checking each one. Irregular plots can take up to about 30 seconds.</p>
      </div>
      <p className="mt-2 text-sm tabular-nums text-ash-600" aria-hidden="true">{Math.floor(elapsedMs / 1000)} s</p>
    </Card>
  )
}
