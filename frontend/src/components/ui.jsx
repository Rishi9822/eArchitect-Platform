import { useId } from 'react'

const cx = (...parts) => parts.filter(Boolean).join(' ')

const BUTTON_STYLES = {
  primary: 'bg-indigo-500 text-white hover:bg-indigo-400 disabled:bg-indigo-500/40',
  secondary: 'bg-white/10 text-gray-100 hover:bg-white/15 disabled:opacity-40',
  ghost: 'text-gray-300 hover:bg-white/10 disabled:opacity-40',
  danger: 'bg-red-500/15 text-red-300 hover:bg-red-500/25 disabled:opacity-40',
}

export function Button({ variant = 'secondary', size = 'md', className, type = 'button', ...props }) {
  return (
    <button
      type={type}
      className={cx(
        'inline-flex items-center justify-center gap-2 rounded-lg font-medium transition-colors',
        'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-400',
        'disabled:cursor-not-allowed',
        size === 'sm' ? 'px-2.5 py-1 text-xs' : 'px-3.5 py-2 text-sm',
        BUTTON_STYLES[variant],
        className,
      )}
      {...props}
    />
  )
}

export function Card({ title, actions, children, className }) {
  return (
    <section className={cx('rounded-xl border border-white/10 bg-white/[0.03] p-4', className)}>
      {(title || actions) && (
        <header className="mb-3 flex items-center justify-between gap-3">
          {title && <h2 className="text-sm font-semibold tracking-wide text-gray-200">{title}</h2>}
          {actions}
        </header>
      )}
      {children}
    </section>
  )
}

const INPUT = 'w-full rounded-lg border border-white/10 bg-[#11151f] px-2.5 py-1.5 text-sm text-gray-100 ' +
  'placeholder:text-gray-500 focus-visible:outline-2 focus-visible:outline-indigo-400 disabled:opacity-50'

export function Field({ label, hint, error, children }) {
  const id = useId()
  return (
    <div className="space-y-1">
      <label htmlFor={id} className="block text-xs font-medium text-gray-400">
        {label}
      </label>
      {children(id, INPUT + (error ? ' border-red-400/60' : ''))}
      {hint && !error && <p className="text-xs text-gray-500">{hint}</p>}
      {error && (
        <p role="alert" className="text-xs text-red-300">
          {error}
        </p>
      )}
    </div>
  )
}

export function NumberInput({ value, onChange, min, max, step = 'any', ...props }) {
  return (
    <input
      type="number"
      inputMode="decimal"
      value={Number.isFinite(value) ? value : ''}
      min={min}
      max={max}
      step={step}
      onChange={(e) => {
        const raw = e.target.value
        onChange(raw === '' ? Number.NaN : Number(raw))
      }}
      {...props}
    />
  )
}

export function Badge({ tone = 'neutral', children }) {
  const tones = {
    neutral: 'bg-white/10 text-gray-300',
    good: 'bg-emerald-500/15 text-emerald-300',
    warn: 'bg-amber-500/15 text-amber-300',
    bad: 'bg-red-500/15 text-red-300',
    info: 'bg-indigo-500/15 text-indigo-300',
  }
  return <span className={cx('rounded-full px-2 py-0.5 text-xs font-medium', tones[tone])}>{children}</span>
}

export function Alert({ tone = 'info', title, children, actions }) {
  const tones = {
    info: 'border-indigo-400/30 bg-indigo-500/10 text-indigo-100',
    warn: 'border-amber-400/30 bg-amber-500/10 text-amber-100',
    bad: 'border-red-400/40 bg-red-500/10 text-red-100',
    good: 'border-emerald-400/30 bg-emerald-500/10 text-emerald-100',
  }
  return (
    <div role={tone === 'bad' ? 'alert' : 'status'} className={cx('rounded-lg border p-3 text-sm', tones[tone])}>
      {title && <p className="font-semibold">{title}</p>}
      {children && <div className="mt-1 text-[0.8125rem] opacity-90">{children}</div>}
      {actions && <div className="mt-2 flex gap-2">{actions}</div>}
    </div>
  )
}

export function Stat({ label, value, sub }) {
  return (
    <div className="rounded-lg bg-white/[0.04] px-3 py-2">
      <p className="text-[0.7rem] uppercase tracking-wide text-gray-500">{label}</p>
      <p className="text-base font-semibold text-gray-100">{value}</p>
      {sub && <p className="text-xs text-gray-500">{sub}</p>}
    </div>
  )
}

export function Spinner({ className }) {
  return (
    <span
      aria-hidden="true"
      className={cx('inline-block h-4 w-4 animate-spin rounded-full border-2 border-white/30 border-t-white', className)}
    />
  )
}
