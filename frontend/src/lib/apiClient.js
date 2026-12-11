export class ApiError extends Error {
  constructor(message, { status, retryAfter } = {}) {
    super(message)
    this.name = 'ApiError'
    this.status = status
    this.retryAfter = retryAfter
  }
}

export async function apiRequest(path, {
  method = 'GET',
  body,
  signal,
  expectJson = true,
  returnStatus = false,
  fallback = 'Unable to reach the service. Please try again.',
} = {}) {
  let response
  try {
    response = await fetch(path, {
      method,
      headers: body === undefined ? undefined : { 'Content-Type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal,
      mode: 'same-origin',
      credentials: 'same-origin',
      redirect: 'error',
      cache: 'no-store',
    })
  } catch (error) {
    if (signal?.aborted || error?.name === 'AbortError') throw error
    throw new ApiError(fallback)
  }

  if (response.ok && returnStatus) return response.status
  if (response.status === 204 || (response.ok && !expectJson)) return null

  let data
  if (response.headers.get('content-type')?.includes('application/json')) {
    try {
      data = await response.json()
    } catch (error) {
      if (signal?.aborted || error?.name === 'AbortError') throw error
    }
  }

  if (!response.ok || !data) {
    const errorText = typeof data?.error === 'string' && data.error ? data.error : fallback
    throw new ApiError(errorText, {
      status: response.status,
      retryAfter: response.headers.get('Retry-After') ?? undefined,
    })
  }

  return data
}
