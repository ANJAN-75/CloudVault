import { useEffect, useState } from 'react'
import { StatusMessage } from '../../components/ui/status-message'
import { authRequest } from '../authApi'

export default function SessionGate({ children, renderError }) {
  const [session, setSession] = useState(null)
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    const request = new AbortController()
    authRequest('session', { signal: request.signal })
      .then(({ user }) => {
        if (!request.signal.aborted) setSession({ user })
      })
      .catch((error) => {
        if (request.signal.aborted) return
        if (error.status === 401) window.location.replace('/login')
        else setSession({ error: error.message })
      })
    return () => request.abort()
  }, [attempt])

  function retry() {
    setSession(null)
    setAttempt((current) => current + 1)
  }

  if (session?.error) {
    return renderError ? renderError(session.error, retry) : <StatusMessage tone="error">{session.error}</StatusMessage>
  }
  if (!session?.user) return <StatusMessage busy>Checking your session…</StatusMessage>
  return children(session.user)
}
