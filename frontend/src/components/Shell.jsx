import { useEffect, useState } from 'react'
import { Link, NavLink, Outlet } from 'react-router-dom'
import { engineHealth } from '../api/engine.js'

const STATUS = {
  checking: ['bg-ash-400', 'Connecting…'],
  online: ['bg-ash-600', 'Ready to plan'],
  offline: ['bg-red-600', 'Planner is offline'],
}

function EngineStatus() {
  const [status, setStatus] = useState('checking')
  useEffect(() => {
    const controller = new AbortController()
    engineHealth(controller.signal)
      .then(() => setStatus('online'))
      .catch((e) => e?.code !== 'ABORTED' && setStatus('offline'))
    return () => controller.abort()
  }, [])
  const [tone, text] = STATUS[status]
  return (
    <span className="flex items-center gap-1.5 text-xs text-ash-600" title="Layout engine status" role="status">
      <span className={`h-2 w-2 rounded-full ${tone}`} aria-hidden="true" />
      <span className="max-sm:sr-only">{text}</span>
    </span>
  )
}

const link = ({ isActive }) =>
  `rounded-lg px-3 py-1.5 text-sm font-medium focus-visible:outline-2 focus-visible:outline-clay-500 ${isActive ? 'bg-clay-50 text-clay-700' : 'text-ash-700 hover:bg-ash-100'}`

export default function Shell() {
  return (
    <div className="min-h-screen">
      <a href="#main" className="sr-only focus:not-sr-only focus:absolute focus:left-3 focus:top-3 focus:z-50 focus:rounded-lg focus:bg-white focus:px-3 focus:py-2 focus:shadow">Skip to content</a>
      <header className="no-print border-b border-ash-200 bg-white">
        <div className="mx-auto flex max-w-7xl items-center gap-3 px-4 py-3 sm:gap-6">
          <Link to="/" className="flex items-center gap-2 text-lg font-semibold tracking-tight text-plum-800">
            <svg viewBox="0 0 24 24" className="h-7 w-7" aria-hidden="true">
              <path d="M3 9 12 3l9 5-3 13H6z" fill="#eedfdd" stroke="#894d43" strokeWidth="1.8" strokeLinejoin="round" />
              <path d="M12 3v9M4.500 13.500 19.700 12" stroke="#894d43" strokeWidth="1.5" />
            </svg>
            <span><span className="text-clay-600">e</span>Architect</span>
          </Link>
          <nav className="flex gap-1" aria-label="Main">
            <NavLink to="/" end className={link}>Projects</NavLink>
            <NavLink to="/estimate" className={link}>Quick estimate</NavLink>
          </nav>
          <div className="ml-auto"><EngineStatus /></div>
        </div>
      </header>
      <main id="main" className="mx-auto max-w-7xl px-4 py-6">
        <Outlet />
      </main>
    </div>
  )
}
