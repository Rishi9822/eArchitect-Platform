const MARK = { done: '✓', problem: '!' }
const CIRCLE = {
  done: 'bg-ash-600 text-white',
  problem: 'bg-red-700 text-white',
  busy: 'bg-sand-300 text-sand-950 animate-pulse',
  todo: 'bg-ash-100 text-ash-700',
}

/** The steps of a project. Every step can be opened at any time; the marks show what is ready and what needs attention. */
export default function StepNav({ steps, current, status, onSelect }) {
  return (
    <nav className="no-print" aria-label="Steps">
      <ol className="grid grid-cols-4 gap-1.5 sm:gap-3">
        {steps.map(({ key, name }, i) => {
          const active = key === current
          const { state, text } = status[key]
          return (
            <li key={key}>
              <button
                type="button"
                aria-label={`${i + 1} · ${name}`}
                aria-describedby={`step-${key}`}
                aria-current={active ? 'step' : undefined}
                onClick={() => onSelect(key)}
                className={`flex h-full w-full cursor-pointer flex-col items-center gap-1 rounded-xl border px-1 py-2 text-center transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-clay-500 sm:flex-row sm:gap-3 sm:px-3 sm:text-left ${
                  active ? 'border-clay-500 bg-clay-50' : 'border-ash-200 bg-white hover:border-clay-300'
                }`}
              >
                <span aria-hidden="true" className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-sm font-semibold ${active && state !== 'problem' ? 'bg-clay-600 text-white' : CIRCLE[state]}`}>
                  {active && state !== 'problem' ? i + 1 : MARK[state] ?? i + 1}
                </span>
                <span className="min-w-0">
                  <span className="block text-sm font-semibold text-plum-800">{name}</span>
                  <span id={`step-${key}`} className={`block text-xs max-sm:sr-only ${state === 'problem' ? 'font-medium text-red-700' : 'text-ash-600'}`}>{text}</span>
                </span>
              </button>
            </li>
          )
        })}
      </ol>
    </nav>
  )
}
