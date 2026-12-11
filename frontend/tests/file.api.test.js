import assert from 'node:assert/strict'
import { test } from 'node:test'
import { authRequest } from '../src/auth/authApi.js'
import { cancelUpload, completeUpload, deleteFile, requestUploadUrl } from '../src/features/files/api/file.api.js'
import { ApiError } from '../src/lib/apiClient.js'

const fileId = '0123456789abcdef01234567'
const metadata = { fileName: 'fixture.txt', mimeType: 'text/plain', size: 7 }
const grant = {
  fileId,
  uploadUrl: 'https://storage.example.test/synthetic?signature=fixture',
  expiresIn: 297,
  headers: { 'Content-Type': 'text/plain', 'If-None-Match': '*' },
}

function json(data, status, headers) {
  return Response.json(data, { status, headers })
}

function mockFetch(context, response) {
  return context.mock.method(globalThis, 'fetch', async () => response)
}

function mockNavigation(context) {
  const destinations = []
  const original = Object.getOwnPropertyDescriptor(globalThis, 'window')
  Object.defineProperty(globalThis, 'window', {
    configurable: true,
    value: { location: { replace: (path) => destinations.push(path) } },
  })
  context.after(() => {
    if (original) Object.defineProperty(globalThis, 'window', original)
    else delete globalThis.window
  })
  return destinations
}

test('requests an upload permission with same-origin JSON containing only approved metadata', async (context) => {
  const fetch = mockFetch(context, json(grant, 201))
  const signal = new AbortController().signal
  const result = await requestUploadUrl({ ...metadata, userId: fileId, objectKey: 'ignored' }, { signal })

  assert.deepEqual(result, grant)
  assert.equal(fetch.mock.callCount(), 1)
  const [path, options] = fetch.mock.calls[0].arguments
  assert.equal(path, '/api/files/upload-url')
  assert.equal(options.method, 'POST')
  assert.equal(options.mode, 'same-origin')
  assert.equal(options.credentials, 'same-origin')
  assert.equal(options.redirect, 'error')
  assert.equal(options.cache, 'no-store')
  assert.deepEqual(options.headers, { 'Content-Type': 'application/json' })
  assert.deepEqual(JSON.parse(options.body), metadata)
  assert.equal(options.signal, signal)
})

test('confirms upload through a bodyless authenticated POST', async (context) => {
  const completion = { fileId, status: 'uploaded' }
  const fetch = mockFetch(context, json(completion, 200))
  const signal = new AbortController().signal

  assert.deepEqual(await completeUpload(fileId, { signal }), completion)
  const [path, options] = fetch.mock.calls[0].arguments
  assert.equal(path, `/api/files/${fileId}/complete`)
  assert.equal(options.method, 'POST')
  assert.equal(options.credentials, 'same-origin')
  assert.equal(options.body, undefined)
  assert.equal(options.headers, undefined)
  assert.equal(options.signal, signal)
})

test('rejects invalid completion IDs before requesting a route', async (context) => {
  const fetch = mockFetch(context, json({}, 200))
  for (const invalid of ['..', `${fileId}\n`, 'invalid', undefined]) {
    await assert.rejects(completeUpload(invalid), { status: 400, message: 'Enter a valid file ID.' })
  }
  assert.equal(fetch.mock.callCount(), 0)
})

test('rejects an uploaded response for a different file', async (context) => {
  mockFetch(context, json({ fileId: 'abcdef0123456789abcdef01', status: 'uploaded' }, 200))
  await assert.rejects(completeUpload(fileId), {
    name: 'ApiError',
    message: 'Unexpected response from the file service. Please try again.',
  })
})

test('cancels a known file with a bodyless POST and accepts both pending and completed cleanup', async (context) => {
  let calls = 0
  const fetch = context.mock.method(globalThis, 'fetch', async () => new Response(null, { status: calls++ === 0 ? 202 : 204 }))
  const signal = new AbortController().signal

  assert.equal(await cancelUpload(fileId, { signal }), null)
  assert.equal(await cancelUpload(fileId), null)
  await assert.rejects(cancelUpload('..'), { status: 400 })
  assert.equal(fetch.mock.callCount(), 2)
  const [path, options] = fetch.mock.calls[0].arguments
  assert.equal(path, `/api/files/${fileId}/cancel`)
  assert.equal(options.method, 'POST')
  assert.equal(options.body, undefined)
  assert.equal(options.credentials, 'same-origin')
  assert.equal(options.signal, signal)
})

test('deletes a known file with a same-origin bodyless DELETE and preserves cleanup status', async (context) => {
  const replies = [202, 204, 200]
  const fetch = context.mock.method(globalThis, 'fetch', async () => new Response(null, { status: replies.shift() }))
  const signal = new AbortController().signal

  assert.equal(await deleteFile(fileId, { signal }), 202)
  assert.equal(await deleteFile(fileId), 204)
  await assert.rejects(deleteFile(fileId), { message: 'Unexpected deletion response. Try deleting the file again.' })
  await assert.rejects(deleteFile('..'), { status: 400 })
  assert.equal(fetch.mock.callCount(), 3)
  const [path, options] = fetch.mock.calls[0].arguments
  assert.equal(path, `/api/files/${fileId}`)
  assert.equal(options.method, 'DELETE')
  assert.equal(options.body, undefined)
  assert.equal(options.credentials, 'same-origin')
  assert.equal(options.signal, signal)
})

test('redirects a file API 401 to login and preserves the backend error', async (context) => {
  const destinations = mockNavigation(context)
  mockFetch(context, json({ error: 'Log in to continue.' }, 401))

  await assert.rejects(requestUploadUrl(metadata), { status: 401, message: 'Log in to continue.' })
  assert.deepEqual(destinations, ['/login'])
})

test('preserves CSRF, validation, quota, expiry, rate-limit, and server errors without retrying or redirecting', async (context) => {
  const destinations = mockNavigation(context)
  const cases = [
    [403, 'Request origin is not allowed.'],
    [400, 'Enter a valid file name, MIME type, and size.'],
    [409, 'Not enough storage available.'],
    [410, 'The upload URL has expired.'],
    [422, 'This upload cannot be confirmed.'],
    [429, 'Too many upload requests. Try again later.', '45'],
    [503, 'Could not verify the uploaded object. Try again later.'],
  ]
  let index = 0
  const fetch = context.mock.method(globalThis, 'fetch', async () => {
    const [status, error, retryAfter] = cases[index++]
    return json({ error }, status, retryAfter ? { 'Retry-After': retryAfter } : undefined)
  })

  for (const [status, message, retryAfter] of cases) {
    const request = [410, 422, 503].includes(status) ? completeUpload(fileId) : requestUploadUrl(metadata)
    await assert.rejects(request, { name: 'ApiError', status, message, retryAfter })
  }
  assert.equal(fetch.mock.callCount(), cases.length)
  assert.deepEqual(destinations, [])
})

test('uses a safe fallback for network and invalid gateway responses', async (context) => {
  let calls = 0
  context.mock.method(globalThis, 'fetch', async () => {
    if (calls++ === 0) throw new TypeError('internal failure')
    return new Response('<html>upstream details</html>', { status: 502, headers: { 'Content-Type': 'text/html' } })
  })

  const message = 'Unable to reach the file service. Please try again.'
  await assert.rejects(requestUploadUrl(metadata), { name: 'ApiError', message })
  await assert.rejects(completeUpload(fileId), { name: 'ApiError', message, status: 502 })
})

test('rejects mismatched response shapes with a generic error', async (context) => {
  let calls = 0
  context.mock.method(globalThis, 'fetch', async () => calls++ === 0
    ? json({ ...grant, expiresIn: 0 }, 201)
    : json({ fileId, status: 'pending' }, 200))

  const message = 'Unexpected response from the file service. Please try again.'
  await assert.rejects(requestUploadUrl(metadata), { name: 'ApiError', message })
  await assert.rejects(completeUpload(fileId), { name: 'ApiError', message })
})

test('preserves abort errors from Fetch', async (context) => {
  const abort = new AbortController()
  const error = new DOMException('Cancelled', 'AbortError')
  abort.abort(error)
  context.mock.method(globalThis, 'fetch', async (_path, options) => { throw options.signal.reason })

  await assert.rejects(completeUpload(fileId, { signal: abort.signal }), (caught) => caught === error)
})

test('auth still uses GET for session, JSON POST for credentials and logout, and preserves errors', async (context) => {
  const destinations = mockNavigation(context)
  const user = { user: { id: fileId } }
  const responses = [json(user, 200), json(user, 201), json(user, 200), new Response(null, { status: 204 }), json({ error: 'Invalid credentials.' }, 401)]
  const fetch = context.mock.method(globalThis, 'fetch', async () => responses.shift())
  const credentials = { email: 'fixture@example.test', password: 'fixture password' }

  assert.deepEqual(await authRequest('session'), user)
  assert.deepEqual(await authRequest('register', { body: { name: 'Fixture', ...credentials } }), user)
  assert.deepEqual(await authRequest('login', { body: credentials }), user)
  assert.equal(await authRequest('logout', { body: {} }), null)
  await assert.rejects(authRequest('login', { body: credentials }), (error) =>
    error instanceof ApiError && error.status === 401 && error.message === 'Invalid credentials.')

  const requests = fetch.mock.calls.map(({ arguments: [path, { method, body, credentials }] }) => [method, path, body ? JSON.parse(body) : undefined, credentials])
  assert.deepEqual(requests, [
    ['GET', '/api/auth/session', undefined, 'same-origin'],
    ['POST', '/api/auth/register', { name: 'Fixture', ...credentials }, 'same-origin'],
    ['POST', '/api/auth/login', credentials, 'same-origin'],
    ['POST', '/api/auth/logout', {}, 'same-origin'],
    ['POST', '/api/auth/login', credentials, 'same-origin'],
  ])
  assert.deepEqual(destinations, [])
})
