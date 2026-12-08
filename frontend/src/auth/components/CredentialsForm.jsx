import { useState } from 'react'
import { authRequest } from '../authApi'

export default function CredentialsForm({ registration = false }) {
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const action = registration ? 'Create account' : 'Log in'

  async function handleSubmit(event) {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    const body = { email: form.get('email'), password: form.get('password') }
    if (registration) body.name = form.get('name')
    setSubmitting(true)
    setError('')

    try {
      await authRequest(registration ? 'register' : 'login', { body })
      window.location.replace(registration ? '/login?registered=1' : '/')
    } catch (error) {
      setError(error.message)
      setSubmitting(false)
    }
  }

  return (
    <form className="auth-form" onSubmit={handleSubmit}>
      {registration && (
        <>
          <label htmlFor="name">Name</label>
          <input id="name" name="name" autoComplete="name" maxLength={100} required />
        </>
      )}
      <label htmlFor="email">Email address</label>
      <input id="email" name="email" type="email" autoComplete="email" maxLength={254} required />
      <label htmlFor="password">Password</label>
      <div className="password-field">
        <input
          id="password"
          name="password"
          type={showPassword ? 'text' : 'password'}
          autoComplete={registration ? 'new-password' : 'current-password'}
          aria-describedby={registration ? 'password-help' : undefined}
          autoCapitalize="none"
          spellCheck={false}
          minLength={registration ? 15 : undefined}
          maxLength={128}
          required
        />
        <button
          className="password-toggle"
          type="button"
          aria-controls="password"
          aria-label={showPassword ? 'Hide password' : 'Show password'}
          onClick={() => setShowPassword((visible) => !visible)}
        >
          {showPassword ? 'Hide' : 'Show'}
        </button>
      </div>
      {registration && <small id="password-help">Use at least 15 characters.</small>}
      {error && <p className="auth-error" role="alert">{error}</p>}
      <button className="action-button" type="submit" disabled={submitting}>
        {submitting ? (registration ? 'Creating account…' : 'Logging in…') : action}
        <span aria-hidden="true">↗</span>
      </button>
    </form>
  )
}
