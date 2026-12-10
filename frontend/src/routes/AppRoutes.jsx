import { lazy, Suspense } from 'react'
import { Route, Routes } from 'react-router'
import { StatusMessage } from '../components/ui/status-message'

const Auth = lazy(() => import('../auth/Auth'))
const LandingPage = lazy(() => import('../features/landing/pages/LandingPage'))

export default function AppRoutes() {
  return (
    <Suspense fallback={<StatusMessage busy className="p-5">Loading page…</StatusMessage>}>
      <Routes>
        <Route path="/" element={<LandingPage />} />
        <Route path="*" element={<Auth />} />
      </Routes>
    </Suspense>
  )
}
