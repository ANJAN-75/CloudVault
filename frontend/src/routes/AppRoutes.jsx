import { lazy, Suspense } from 'react'
import { Route, Routes } from 'react-router'
import ThemeProvider from '../components/theme/ThemeProvider.jsx'
import { StatusMessage } from '../components/ui/status-message'

const Auth = lazy(() => import('../auth/Auth'))
const DashboardPage = lazy(() => import('../features/dashboard/pages/DashboardPage'))
const LandingPage = lazy(() => import('../features/landing/pages/LandingPage'))

export default function AppRoutes() {
  return (
    <ThemeProvider>
      <Suspense fallback={<StatusMessage busy className="p-5">Loading page…</StatusMessage>}>
        <Routes>
          <Route path="/" element={<LandingPage />} />
          <Route path="/account" element={<DashboardPage />} />
          <Route path="*" element={<Auth />} />
        </Routes>
      </Suspense>
    </ThemeProvider>
  )
}
