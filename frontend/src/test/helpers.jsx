import { render } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { vi } from 'vitest'
import EditorPage from '../pages/EditorPage.jsx'
import ProjectsPage from '../pages/ProjectsPage.jsx'
import QuickEstimatePage from '../pages/QuickEstimatePage.jsx'
import fixture from './fixtures/layout_response.json'

export const layoutResponse = () => structuredClone(fixture)

export const jsonResponse = (status, body) =>
  Promise.resolve(new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } }))

/** Route-aware fetch mock: handlers keyed by "METHOD path". */
export function mockFetch(handlers) {
  const spy = vi.spyOn(globalThis, 'fetch').mockImplementation((url, init = {}) => {
    const key = `${init.method ?? 'GET'} ${url}`
    const handler = handlers[key]
    if (!handler) return Promise.reject(new TypeError(`unexpected fetch ${key}`))
    return typeof handler === 'function' ? handler(init) : handler
  })
  return spy
}

export function renderApp(path) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/" element={<ProjectsPage />} />
        <Route path="/project/:id" element={<EditorPage />} />
        <Route path="/estimate" element={<QuickEstimatePage />} />
      </Routes>
    </MemoryRouter>,
  )
}
