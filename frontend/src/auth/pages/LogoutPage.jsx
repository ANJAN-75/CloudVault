import { useState } from 'react'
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
    <section className="account-card">
      <h1>Log out</h1>
      <p>Do you want to end your current session?</p>
      {error && <p className="auth-error" role="alert">{error}</p>}
      <div className="account-actions">
        <a href="/">Cancel</a>
        <button className="action-button" type="button" disabled={submitting} onClick={handleLogout}>
          {submitting ? 'Logging out…' : 'Log out'} <span aria-hidden="true">↗</span>
        </button>
      </div>
    </section>
  )
}
