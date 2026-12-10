import { useState } from 'react'
import { Button } from '../../components/ui/button'
import { Card } from '../../components/ui/card'
import { StatusMessage } from '../../components/ui/status-message'
import { authRequest } from '../authApi'

export default function LogoutPage() {
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState('')

  async function handleLogout() {
    setSubmitting(true)
    setError('')

    try {
      await authRequest('logout', { body: {} })
      window.location.replace('/login?loggedOut=1')
    } catch (error) {
      setError(error.message)
      setSubmitting(false)
    }
  }

  return (
    <Card as="section" className="auth-card">
      <h1>Log out</h1>
      <p className="auth-copy">Do you want to end your current session?</p>
      <StatusMessage tone="error">{error}</StatusMessage>
      <div className="auth-actions">
        <Button asChild variant="outline" className="min-h-11"><a href="/account">Cancel</a></Button>
        <Button variant="solid" className="min-h-11" disabled={submitting} onClick={handleLogout}>
          {submitting ? 'Logging out…' : 'Log out'}
        </Button>
      </div>
    </Card>
  )
}
