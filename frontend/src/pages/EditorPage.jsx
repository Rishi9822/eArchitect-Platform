import { useEffect, useMemo, useReducer, useRef, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import EstimatePanel from '../components/EstimatePanel.jsx'
import ErrorPanel from '../components/ErrorPanel.jsx'
import PlotPanel from '../components/PlotPanel.jsx'
import ProgrammePanel from '../components/ProgrammePanel.jsx'
import ResultsPanel from '../components/ResultsPanel.jsx'
import { compactPlan } from '../api/engine.js'
import { Alert, Button, Spinner } from '../components/ui.jsx'
import { buildGenerateRequest, validateProject } from '../lib/validation.js'
import { projectReducer } from '../state/projectReducer.js'
import { projectStore } from '../state/storage.js'
import { useGenerate } from '../state/useGenerate.js'
import { usePlanEditing } from '../state/usePlanEditing.js'

const STEPS = [
  ['plot', '1 · Plot'],
  ['programme', '2 · Rooms'],
  ['results', '3 · Layouts'],
  ['estimate', '4 · Cost'],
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
  const [step, setStep] = useState('plot')
  const [selectedId, setSelectedId] = useState(null)
  const [saveState, setSaveState] = useState('saved')
  const generation = useGenerate()
  // What the shown layouts were made from; the form may have changed since.
  const [source, setSource] = useState(null) // { inputs, key }
  const first = useRef(true)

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

  return (
    <div className="space-y-4">
      <div className="no-print flex flex-wrap items-center gap-3">
        <input
          aria-label="Project name"
          className="min-w-0 flex-1 rounded-lg border border-transparent bg-transparent px-2 py-1 text-xl font-semibold hover:border-white/10 focus:border-indigo-400 focus:bg-[#11151f] focus:outline-none"
          value={project.name}
          maxLength={80}
          onChange={(e) => dispatch({ type: 'rename', name: e.target.value })}
        />
        <span className="text-xs text-gray-500" role="status">
          {saveState === 'saving' ? 'Saving…' : saveState === 'error' ? 'Could not save (storage full?)' : 'Saved'}
        </span>
        <Button variant="ghost" onClick={() => navigate('/')}>All projects</Button>
        {loading ? (
          <Button variant="danger" onClick={generation.cancel}>Cancel</Button>
        ) : null}
        <Button variant="primary" disabled={loading} onClick={generate}>
          {loading ? <><Spinner /> {restoring ? 'Opening…' : 'Generating…'} {Math.floor(generation.elapsedMs / 1000)}s</> : 'Generate layouts'}
        </Button>
      </div>

      <nav className="no-print flex gap-1 border-b border-white/10" aria-label="Steps">
        {STEPS.map(([key, label]) => (
          <button
            key={key}
            type="button"
            aria-current={step === key ? 'step' : undefined}
            onClick={() => setStep(key)}
            className={`-mb-px border-b-2 px-3 py-2 text-sm ${step === key ? 'border-indigo-400 text-white' : 'border-transparent text-gray-400 hover:text-gray-200'}`}
          >
            {label}
          </button>
        ))}
      </nav>

      {step === 'plot' && <PlotPanel plot={project.plot} dispatch={dispatch} validation={validation.plot} />}
      {step === 'programme' && (
        <ProgrammePanel project={project} dispatch={dispatch} validation={validation.programme} plotAreaSqm={validation.plot.area} />
      )}

      {step === 'results' && (
        <div className="space-y-4">
          {restoring && <Alert tone="info" title="Opening your saved plan…" />}
          {loading && !restoring && (
            <Alert tone="info" title="Planning layouts…">
              Trying several architectural arrangements for your plot. Irregular plots can take up to about 30 seconds.
            </Alert>
          )}
          <ErrorPanel error={generation.error} onRetry={generate} />
          {stale && !loading && (
            <Alert tone="warn" title="Inputs changed since this layout was generated" actions={<Button size="sm" onClick={generate}>Regenerate</Button>} />
          )}
          {!result && !loading && !generation.error && (
            <Alert tone="info" title="No layouts yet">
              {validation.ok ? 'Press “Generate layouts” to plan your rooms on this plot.' : 'Fix the highlighted problems on the Plot and Rooms steps first.'}
            </Alert>
          )}
          {result && (
            <ResultsPanel
              result={result}
              selectedId={selected?.id}
              onSelect={setSelectedId}
              projectName={project.name}
              editing={editing}
              onEstimate={() => setStep('estimate')}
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
    </div>
  )
}
