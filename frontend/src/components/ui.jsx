import { useId } from 'react'

const cx = (...parts) => parts.filter(Boolean).join(' ')

const BUTTON_STYLES = {
  primary: 'bg-clay-600 text-white shadow-sm hover:bg-clay-700 disabled:bg-clay-300',
  secondary: 'border border-ash-300 bg-white text-ash-800 hover:border-ash-400 hover:bg-ash-50 disabled:opacity-45',
  ghost: 'text-ash-700 hover:bg-ash-100 disabled:opacity-45',
  danger: 'text-red-700 hover:bg-red-50 disabled:opacity-45',
}

export function Button({ variant = 'secondary', size = 'md', className, type = 'button', ...props }) {
  return (
    <button
      type={type}
      className={cx(
        'inline-flex cursor-pointer items-center justify-center gap-2 rounded-lg font-medium transition-colors',
        'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-clay-500',
        'disabled:cursor-not-allowed',
        size === 'sm' ? 'px-2.5 py-1.5 text-xs' : size === 'lg' ? 'px-5 py-2.5 text-base' : 'px-3.5 py-2 text-sm',
        BUTTON_STYLES[variant],
        className,
      )}
      {...props}
    />
  )
}

export function Card({ title, hint, actions, children, className }) {
  return (
    <section className={cx('rounded-2xl border border-ash-200 bg-white p-4 shadow-sm sm:p-5', className)}>
      {(title || actions) && (
        <header className="mb-4 flex flex-wrap items-start justify-between gap-x-3 gap-y-2">
          <div>
            {title && <h2 className="text-base font-semibold text-plum-800">{title}</h2>}
            {hint && <p className="mt-0.5 text-sm text-ash-600">{hint}</p>}
          </div>
          {actions}
        </header>
      )}
      {children}
    </section>
  )
}

export const INPUT = 'w-full rounded-lg border border-ash-500 bg-white px-3 py-2 text-sm text-ash-900 ' +
  'placeholder:text-ash-500 focus-visible:border-clay-500 focus-visible:outline-2 focus-visible:outline-clay-300 disabled:opacity-50'

export function Field({ label, hint, error, children }) {
  const id = useId()
  return (
    <div className="space-y-1.5">
      <label htmlFor={id} className="block text-sm font-medium text-ash-800">
        {label}
      </label>
      {children(id, cx(INPUT, error && 'border-red-600'))}
      {hint && !error && <p className="text-xs text-ash-600">{hint}</p>}
      {error && (
        <p role="alert" className="text-xs text-red-700">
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

/** A checkbox drawn as a switch, with an optional explanation. */
export function Switch({ label, hint, checked, onChange, disabled = false }) {
  const hintId = useId()
  return (
    <label className={cx('flex items-start justify-between gap-3', disabled ? 'cursor-default' : 'cursor-pointer')}>
      <span>
        <span className="block text-sm font-medium text-ash-800">{label}</span>
        {hint && <span id={hintId} className="block text-xs text-ash-600">{hint}</span>}
      </span>
      <span className="relative mt-0.5 inline-flex shrink-0">
        <input
          type="checkbox"
          aria-label={label}
          aria-describedby={hint ? hintId : undefined}
          className="peer absolute inset-0 z-10 h-full w-full cursor-pointer opacity-0 disabled:cursor-default"
          disabled={disabled}
          checked={!!checked}
          onChange={(e) => onChange(e.target.checked)}
        />
        <span aria-hidden="true" className="h-6 w-10 rounded-full bg-ash-500 transition-colors peer-checked:bg-clay-600 peer-disabled:opacity-60 peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-clay-500" />
        <span aria-hidden="true" className="absolute left-0.5 top-0.5 h-5 w-5 rounded-full bg-white shadow transition-transform peer-checked:translate-x-4" />
      </span>
    </label>
  )
}

/** A choice between a few options shown side by side. */
export function Choice({ active, className, ...props }) {
  return (
    <button
      type="button"
      aria-pressed={active}
      className={cx(
        'flex cursor-pointer flex-col items-stretch justify-start rounded-xl border p-3 text-left transition-colors',
        'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-clay-500',
        active ? 'border-clay-500 bg-clay-50 ring-1 ring-clay-500' : 'border-ash-200 bg-white hover:border-clay-300 hover:bg-clay-50/50',
        className,
      )}
      {...props}
    />
  )
}

export function Badge({ tone = 'neutral', children }) {
  const tones = {
    neutral: 'bg-ash-100 text-ash-700',
    good: 'bg-ash-100 text-ash-800',
    warn: 'bg-sand-100 text-sand-800',
    bad: 'bg-red-50 text-red-700',
    info: 'bg-plum-50 text-plum-700',
    accent: 'bg-clay-600 text-white',
  }
  return <span className={cx('whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-medium', tones[tone])}>{children}</span>
}

const ALERTS = {
  info: ['border-plum-200 bg-plum-50 text-plum-800', 'i', 'bg-plum-600'],
  warn: ['border-sand-300 bg-sand-50 text-sand-800', '!', 'bg-sand-700'],
  bad: ['border-red-200 bg-red-50 text-red-900', '!', 'bg-red-700'],
  good: ['border-ash-200 bg-ash-50 text-ash-800', '✓', 'bg-ash-600'],
}

export function Alert({ tone = 'info', title, children, actions }) {
  const [box, mark, dot] = ALERTS[tone]
  return (
    <div role={tone === 'bad' ? 'alert' : 'status'} className={cx('flex gap-3 rounded-xl border p-3 text-sm', box)}>
      <span aria-hidden="true" className={cx('mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-xs font-bold text-white', dot)}>{mark}</span>
      <div className="min-w-0">
        {title && <p className="font-semibold">{title}</p>}
        {children && <div className={title ? 'mt-0.5' : 'mt-px'}>{children}</div>}
        {actions && <div className="mt-2 flex gap-2">{actions}</div>}
      </div>
    </div>
  )
}

export function Stat({ label, value, sub }) {
  return (
    <div className="rounded-xl bg-ash-50 px-3 py-2.5">
      <p className="text-xs text-ash-600">{label}</p>
      <p className="text-base font-semibold text-plum-800">{value}</p>
      {sub && <p className="text-xs text-ash-600">{sub}</p>}
    </div>
  )
}

export function Spinner({ className }) {
  return (
    <span
      aria-hidden="true"
      className={cx('inline-block h-4 w-4 animate-spin rounded-full border-2 border-current border-t-transparent', className)}
    />
  )
}
