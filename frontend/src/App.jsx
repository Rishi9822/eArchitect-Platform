import { BrowserRouter, Route, Routes } from 'react-router-dom'
import ErrorBoundary from './components/ErrorBoundary.jsx'
import Shell from './components/Shell.jsx'
import EditorPage from './pages/EditorPage.jsx'
import ProjectsPage from './pages/ProjectsPage.jsx'
import QuickEstimatePage from './pages/QuickEstimatePage.jsx'

export function AppRoutes() {
  return (
    <Routes>
      <Route element={<Shell />}>
        <Route index element={<ProjectsPage />} />
        <Route path="project/:id" element={<EditorPage />} />
        <Route path="estimate" element={<QuickEstimatePage />} />
        <Route path="*" element={<p className="text-sm text-gray-400">Page not found.</p>} />
      </Route>
    </Routes>
  )
}

export default function App() {
  return (
    <ErrorBoundary>
      <BrowserRouter>
        <AppRoutes />
      </BrowserRouter>
    </ErrorBoundary>
  )
}
