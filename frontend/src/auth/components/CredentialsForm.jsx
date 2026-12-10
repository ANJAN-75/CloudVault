import { useState } from 'react'
import { Button } from '../../components/ui/button'
import { Input } from '../../components/ui/input'
import { StatusMessage } from '../../components/ui/status-message'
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
      window.location.replace(registration ? '/login?registered=1' : '/account')
    } catch (error) {
      setError(error.message)
      setSubmitting(false)
    }
  }

  return (
    <form className="auth-form" onSubmit={handleSubmit}>
      {registration && (
        <div className="auth-field">
          <label htmlFor="name">Name</label>
          <Input id="name" name="name" autoComplete="name" maxLength={100} required />
        </div>
      )}
      <div className="auth-field">
        <label htmlFor="email">Email address</label>
        <Input id="email" name="email" type="email" autoComplete="email" maxLength={254} required />
      </div>
      <div className="auth-field">
        <label htmlFor="password">Password</label>
        <div className="auth-password">
          <Input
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
          <Button
            className="min-h-11"
            variant="outline"
            aria-controls="password"
            aria-label={showPassword ? 'Hide password' : 'Show password'}
            onClick={() => setShowPassword((visible) => !visible)}
          >
            {showPassword ? 'Hide' : 'Show'}
          </Button>
        </div>
        {registration && <small id="password-help">Use at least 15 characters.</small>}
      </div>
      <StatusMessage tone="error">{error}</StatusMessage>
      <Button className="min-h-11" variant="solid" type="submit" disabled={submitting}>
        {submitting ? (registration ? 'Creating account…' : 'Logging in…') : action}
      </Button>
    </form>
  )
}
