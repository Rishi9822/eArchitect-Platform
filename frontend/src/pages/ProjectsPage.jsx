import { useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import PlanThumb from '../components/PlanThumb.jsx'
import { Alert, Badge, Button, Card } from '../components/ui.jsx'
import { defaultProject } from '../lib/presets.js'
import { download, safeFilename } from '../lib/export.js'
import { fmtNumber } from '../lib/units.js'
import { polygonArea } from '../lib/geometry.js'
import { projectStore } from '../state/storage.js'

const HOW = [
  ['Draw your plot', 'Pick a shape and drag its corners. Any number of sides works.'],
  ['Choose the rooms', 'Start from 1, 2 or 3 BHK, then add parking, a study, pooja and more.'],
  ['Get floor plans', 'Compare up to three plans, change one, download it and estimate its cost.'],
]

export default function ProjectsPage() {
  const navigate = useNavigate()
  const [projects, setProjects] = useState(() => projectStore.list())
  const [message, setMessage] = useState(null)
  const fileRef = useRef(null)
  const refresh = () => setProjects(projectStore.list())

  const create = () => {
    const res = projectStore.save(defaultProject(`Project ${projects.length + 1}`))
    if (!res.ok) return setMessage({ tone: 'bad', text: res.error })
    navigate(`/project/${res.project.id}`)
  }

  const remove = (p) => {
    if (!window.confirm(`Delete “${p.name}”? This cannot be undone.`)) return
    const res = projectStore.remove(p.id)
    if (!res.ok) setMessage({ tone: 'bad', text: res.error })
    refresh()
  }

  const duplicate = (p) => {
    const res = projectStore.duplicate(p.id)
    if (!res.ok) setMessage({ tone: 'bad', text: res.error })
    refresh()
  }

  const onImport = async (e) => {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    if (file.size > 1_000_000) return setMessage({ tone: 'bad', text: 'That file is too large.' })
    const res = projectStore.importText(await file.text())
    if (!res.ok) return setMessage({ tone: 'bad', text: res.error })
    setMessage({ tone: 'good', text: `Imported “${res.project.name}”.` })
    refresh()
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <div>
          <h1 className="text-2xl font-semibold text-plum-800">Projects</h1>
          <p className="text-sm text-ash-600">Plan floor layouts for any plot shape. Projects are stored in this browser.</p>
        </div>
        <div className="ml-auto flex gap-2">
          <input ref={fileRef} type="file" accept="application/json,.json" className="sr-only" aria-label="Import project file" onChange={onImport} />
          <Button onClick={() => fileRef.current?.click()}>Import</Button>
          <Button variant="primary" onClick={create}>+ New project</Button>
        </div>
      </div>

      {message && <Alert tone={message.tone}>{message.text}</Alert>}

      {projects.length === 0 ? (
        <Card>
          <div className="mx-auto max-w-3xl py-6 text-center">
            <h2 className="text-xl font-semibold text-plum-800">A floor plan that follows your plot, whatever its shape</h2>
            <p className="mt-1 text-sm text-ash-600">No projects yet. Create one to draw a plot and generate layouts.</p>
            <ol className="mt-6 grid gap-4 text-left sm:grid-cols-3">
              {HOW.map(([title, text], i) => (
                <li key={title} className="rounded-xl bg-ash-50 p-4">
                  <span aria-hidden="true" className="flex h-8 w-8 items-center justify-center rounded-full bg-clay-100 font-semibold text-clay-700">{i + 1}</span>
                  <h3 className="mt-3 font-semibold text-plum-800">{title}</h3>
                  <p className="mt-1 text-sm text-ash-600">{text}</p>
                </li>
              ))}
            </ol>
            <Button variant="primary" size="lg" className="mt-6" onClick={create}>Start planning</Button>
          </div>
        </Card>
      ) : (
        <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {projects.map((p) => (
            <li key={p.id}>
              <Card className="h-full">
                <button type="button" className="block w-full cursor-pointer rounded-lg text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-clay-500" onClick={() => navigate(`/project/${p.id}`)}>
                  <PlanThumb plot={p.savedPlan?.inputs?.plot?.points ?? p.plot.points} rooms={p.savedPlan?.rooms} className="mb-3 h-36 w-full rounded-lg bg-ash-50 p-2" />
                  <h2 className="truncate text-base font-semibold text-plum-800">{p.name}</h2>
                  <p className="mt-1 text-sm text-ash-700">
                    {p.plot.points.length} corners · {fmtNumber(polygonArea(p.plot.points), 0)} m² ·{' '}
                    {p.rooms.reduce((s, r) => s + r.count, 0)} rooms
                  </p>
                  <p className="mt-1 text-xs text-ash-600">Edited {new Date(p.updatedAt).toLocaleString()}</p>
                </button>
                <div className="mt-3 flex flex-wrap items-center gap-1.5">
                  <Badge tone="info">Road {p.plot.roadSide}</Badge>
                  <span className="ml-auto flex gap-1">
                    <Button size="sm" variant="ghost" onClick={() => duplicate(p)}>Duplicate</Button>
                    <Button size="sm" variant="ghost" onClick={() => download(safeFilename(p.name, 'json'), new Blob([projectStore.exportText(p)], { type: 'application/json' }))}>Export</Button>
                    <Button size="sm" variant="danger" aria-label={`Delete ${p.name}`} onClick={() => remove(p)}>Delete</Button>
                  </span>
                </div>
              </Card>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
