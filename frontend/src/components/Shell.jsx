import { useEffect, useState } from 'react'
import { Link, NavLink, Outlet } from 'react-router-dom'
import { engineHealth } from '../api/engine.js'

function EngineStatus() {
  const [status, setStatus] = useState('checking')
  useEffect(() => {
    const controller = new AbortController()
    engineHealth(controller.signal)
      .then(() => setStatus('online'))
      .catch((e) => e?.code !== 'ABORTED' && setStatus('offline'))
    return () => controller.abort()
  }, [])
  const tone = { checking: 'bg-gray-500', online: 'bg-emerald-400', offline: 'bg-red-400' }[status]
  return (
    <span className="flex items-center gap-1.5 text-xs text-gray-400" title="Layout engine status">
      <span className={`h-2 w-2 rounded-full ${tone}`} aria-hidden="true" />
      Engine {status}
    </span>
  )
}

const link = ({ isActive }) =>
  `rounded-md px-2.5 py-1 text-sm ${isActive ? 'bg-white/10 text-white' : 'text-gray-400 hover:text-white'}`

export default function Shell() {
  return (
    <div className="min-h-screen bg-[#0B0E14] text-gray-100">
      <header className="no-print border-b border-white/10">
        <div className="mx-auto flex max-w-7xl items-center gap-4 px-4 py-3">
          <Link to="/" className="text-sm font-semibold tracking-tight">
            <span className="text-indigo-400">e</span>Architect
          </Link>
          <nav className="flex gap-1" aria-label="Main">
            <NavLink to="/" end className={link}>Projects</NavLink>
            <NavLink to="/estimate" className={link}>Quick estimate</NavLink>
          </nav>
          <div className="ml-auto"><EngineStatus /></div>
        </div>
      </header>
      <main className="mx-auto max-w-7xl px-4 py-6">
        <Outlet />
      </main>
    </div>
  )
}
