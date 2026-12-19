import { Component } from 'react'

export default class ErrorBoundary extends Component {
  state = { failed: false }

  static getDerivedStateFromError() {
    return { failed: true }
  }

  componentDidCatch(error) {
    // Log for developers; never render error text (it may contain user input).
    console.error('UI crashed', error)
  }

  render() {
    if (!this.state.failed) return this.props.children
    return (
      <div role="alert" className="mx-auto mt-24 max-w-md rounded-xl border border-red-400/30 bg-red-500/10 p-6 text-center text-red-100">
        <h1 className="text-lg font-semibold">Something went wrong</h1>
        <p className="mt-2 text-sm opacity-80">Your projects are saved in this browser. Reload the page to continue.</p>
        <button
          type="button"
          className="mt-4 rounded-lg bg-white/10 px-4 py-2 text-sm hover:bg-white/20"
          onClick={() => window.location.assign('/')}
        >
          Back to projects
        </button>
      </div>
    )
  }
}
