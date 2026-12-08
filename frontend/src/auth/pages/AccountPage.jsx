import { useEffect, useState } from 'react'
import { authRequest } from '../authApi'

export default function AccountPage() {
  const [user, setUser] = useState(null)
  const [error, setError] = useState('')

  useEffect(() => {
    const request = new AbortController()
    authRequest('session', { signal: request.signal })
      .then((data) => setUser(data.user))
      .catch((error) => {
        if (request.signal.aborted) return
        if (error.status === 401) window.location.replace('/login')
        else setError(error.message)
      })
    return () => request.abort()
  }, [])

  if (error) return <p role="alert">{error}</p>
  if (!user) return <p role="status">Checking your session…</p>

  return (
    <section className="account-card">
      <h1>Your account</h1>
      <p>Signed in as <strong>{user.email}</strong>.</p>
      <a className="action-button" href="/logout">Log out <span aria-hidden="true">↗</span></a>
    </section>
  )
}
