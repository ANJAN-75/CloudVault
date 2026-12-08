export async function authRequest(path, { body, signal } = {}) {
  const response = await fetch('/api/auth/' + path, {
    method: body === undefined ? 'GET' : 'POST',
    headers: body === undefined ? undefined : { 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
    signal,
    credentials: 'same-origin',
  })

  if (response.status === 204) return null
  const data = response.headers.get('content-type')?.includes('application/json') ? await response.json() : null
  if (!response.ok || !data) {
    const error = new Error(data?.error || 'Unable to reach the authentication service. Please try again.')
    error.status = response.status
    throw error
  }

  return data
}
