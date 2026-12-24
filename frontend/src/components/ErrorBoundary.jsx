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
      <div role="alert" className="mx-auto mt-24 max-w-md rounded-xl border border-red-200 bg-white p-6 text-center text-ash-900 shadow-sm">
        <h1 className="text-lg font-semibold">Something went wrong</h1>
        <p className="mt-2 text-sm opacity-80">Your projects are saved in this browser. Reload the page to continue.</p>
        <button
          type="button"
          className="mt-4 cursor-pointer rounded-lg bg-clay-600 px-4 py-2 text-sm text-white hover:bg-clay-700"
          onClick={() => window.location.assign('/')}
        >
          Back to projects
        </button>
      </div>
    )
  }
}
