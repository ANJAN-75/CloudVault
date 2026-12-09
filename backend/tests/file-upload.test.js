import assert from 'node:assert/strict'
import { randomBytes, randomUUID } from 'node:crypto'
import { HeadObjectCommand } from '@aws-sdk/client-s3'
import supertest from 'supertest'
import { afterAll, afterEach, beforeAll, beforeEach, test, vi } from 'vitest'
import { createApp } from '../src/app.js'
import { connectDatabase } from '../src/config/database.js'
import { loadConfig } from '../src/config/env.js'
import { createS3Service } from '../src/integrations/aws/s3.service.js'

const databaseName = 'cloudvault_upload_test_' + randomUUID().replaceAll('-', '')
const origin = 'https://cloudvault.test'
const bucket = 'cloudvault-storage-dev-2026'
const metadata = { fileName: 'report.pdf', mimeType: 'application/pdf', size: 2048 }
const objectMetadata = { ContentLength: metadata.size, ContentType: metadata.mimeType }
const sign = vi.fn()
const sendHead = vi.fn()
const windowMs = 15 * 60 * 1000
let stores
let api
let nextAuthIp = 1

function fakePresign(_client, command, { expiresIn, signableHeaders }) {
  const url = new URL('https://s3.example.test/' + command.input.Key)
  url.searchParams.set('X-Amz-Expires', String(expiresIn))
  url.searchParams.set('X-Amz-SignedHeaders', [...signableHeaders].join(';'))
  return url.href
}

beforeAll(async () => {
  const config = loadConfig({
    MONGODB_URI: process.env.TEST_MONGODB_URI ?? 'mongodb://127.0.0.1:27017',
    MONGODB_DATABASE: databaseName,
    APP_ORIGIN: origin,
    NODE_ENV: 'production',
    TRUST_PROXY: 'loopback',
    JWT_SECRET: randomBytes(32).toString('hex'),
    PASSWORD_PEPPER: randomBytes(32).toString('hex'),
  })
  stores = await connectDatabase(config)
  const s3 = createS3Service({ client: { send: sendHead }, bucket, sign })
  api = supertest(createApp(config, stores, { s3 }))
}, 15000)

beforeEach(() => {
  sign.mockReset().mockImplementation(fakePresign)
  sendHead.mockReset().mockResolvedValue(objectMetadata)
})

afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
})

afterAll(async () => {
  const connection = stores?.connection
  try {
    if (connection?.db.databaseName === databaseName) await connection.db.dropDatabase()
  } finally {
    await connection?.close()
  }
})

async function createSession() {
  const ip = '192.0.2.' + nextAuthIp++
  const email = randomUUID() + '@example.test'
  const password = 'Upload tests only password'
  const register = await api.post('/api/auth/register')
    .set('Origin', origin).set('X-Forwarded-For', ip)
    .send({ name: 'Upload Test User', email, password })
  assert.equal(register.status, 201)
  const login = await api.post('/api/auth/login')
    .set('Origin', origin).set('X-Forwarded-For', ip)
    .send({ email, password })
  assert.equal(login.status, 200)
  return { userId: login.body.user.id, cookie: login.headers['set-cookie'][0].split(';')[0] }
}

function upload({ cookie, body = metadata, requestOrigin = origin } = {}) {
  const request = api.post('/api/files/upload-url').set('X-Forwarded-For', '192.0.2.100').send(body)
  if (requestOrigin) request.set('Origin', requestOrigin)
  if (cookie) request.set('Cookie', cookie)
  return request
}

function complete(fileId, { cookie, body, requestOrigin = origin } = {}) {
  const request = api.post('/api/files/' + fileId + '/complete')
  if (requestOrigin) request.set('Origin', requestOrigin)
  if (cookie) request.set('Cookie', cookie)
  if (body !== undefined) request.send(body)
  return request
}

async function createPendingFile(session) {
  const response = await upload(session)
  assert.equal(response.status, 201)
  return stores.files.findById(response.body.fileId).lean()
}

test('requires an authenticated session and the exact app origin', async () => {
  assert.equal((await upload()).status, 401)
  const session = await createSession()
  for (const requestOrigin of ['https://other.example.test', null]) {
    const response = await upload({ ...session, requestOrigin })
    assert.equal(response.status, 403)
    assert.equal(response.headers['cache-control'], 'no-store')
  }
  assert.equal(sign.mock.calls.length, 0)
  assert.equal(await stores.files.countDocuments({ userId: session.userId }), 0)
  assert.equal(await stores.attempts.countDocuments({ _id: { $regex: '^file-upload:' + session.userId + ':' } }), 0)
})

test('rejects invalid metadata and client-supplied ownership, keys, and status', async () => {
  const session = await createSession()
  for (const fields of [
    { size: 26_214_401 }, { mimeType: 'image/png' }, { userId: session.userId },
    { objectKey: 'users/other/report.pdf' }, { status: 'uploaded' },
  ]) {
    const response = await upload({ ...session, body: { ...metadata, ...fields } })
    assert.equal(response.status, 400)
    assert.deepEqual(response.body, { error: 'Enter a valid file name, MIME type, and size.' })
  }
  const malformed = await api.post('/api/files/upload-url')
    .set('Origin', origin).set('Cookie', session.cookie).type('json').send('{')
  assert.equal(malformed.status, 400)
  assert.equal(malformed.headers['cache-control'], 'no-store')
  assert.equal(sign.mock.calls.length, 0)
  assert.equal(await stores.files.countDocuments({ userId: session.userId }), 0)
})

test('stores a pending file before signing and returns a no-store upload permission', async () => {
  const session = await createSession()
  sign.mockImplementationOnce(async (client, command, options) => {
    const file = await stores.files.findOne({ objectKey: command.input.Key })
    assert.ok(file)
    assert.equal(file.status, 'pending')
    assert.equal(String(file.userId), session.userId)
    assert.equal(file.originalName, metadata.fileName)
    assert.equal(file.mimeType, metadata.mimeType)
    assert.equal(file.size, metadata.size)
    assert.equal(file.uploadExpiresAt.getTime() - options.signingDate.getTime(), 300_000)
    assert.equal(file.confirmationDeadlineAt.getTime() - options.signingDate.getTime(), 86_400_000)
    return fakePresign(client, command, options)
  })

  const first = await upload({ ...session, body: { ...metadata, fileName: '  report.pdf  ' } })
  assert.equal(first.status, 201)
  assert.equal(first.headers['cache-control'], 'no-store')
  const stored = await stores.files.findById(first.body.fileId)
  assert.ok(stored)
  assert.match(stored.objectKey, new RegExp('^users/' + session.userId + '/[a-f0-9-]{36}$'))
  const [, command, options] = sign.mock.calls[0]
  assert.deepEqual(first.body, {
    fileId: String(stored._id),
    uploadUrl: fakePresign(null, command, options),
    expiresIn: 300,
    headers: { 'Content-Type': metadata.mimeType, 'If-None-Match': '*' },
  })
  assert.equal(command.input.ContentLength, metadata.size)
  assert.equal(command.input.IfNoneMatch, '*')

  const second = await upload(session)
  assert.equal(second.status, 201)
  const nextFile = await stores.files.findById(second.body.fileId)
  assert.notEqual(nextFile.objectKey, stored.objectKey)
})

test('returns a safe error and skips signing when the pending insert fails', async () => {
  const session = await createSession()
  vi.spyOn(stores.files, 'create').mockRejectedValueOnce(new Error('Private database diagnostic'))
  const response = await upload(session)
  assert.equal(response.status, 503)
  assert.deepEqual(response.body, { error: 'Could not save upload metadata. Try again later.' })
  assert.equal(sign.mock.calls.length, 0)
  assert.equal(await stores.files.countDocuments({ userId: session.userId }), 0)
})

test('returns a safe error and marks the pending record failed when signing fails', async () => {
  const session = await createSession()
  sign.mockRejectedValueOnce(new Error('Private AWS diagnostic'))
  const response = await upload(session)
  assert.equal(response.status, 503)
  assert.deepEqual(response.body, { error: 'Could not sign the S3 upload.' })
  assert.equal((await stores.files.findOne({ userId: session.userId })).status, 'failed')
})

test('keeps a reconcilable pending record when the failure update cannot be saved', async () => {
  const session = await createSession()
  sign.mockRejectedValueOnce(new Error('Private AWS diagnostic'))
  vi.spyOn(stores.files, 'updateOne').mockRejectedValueOnce(new Error('Private database diagnostic'))
  const response = await upload(session)
  assert.equal(response.status, 503)
  assert.deepEqual(response.body, { error: 'Could not sign the S3 upload.' })
  assert.equal((await stores.files.findOne({ userId: session.userId })).status, 'pending')
})

test('limits URL requests per user and resets the count at the next window', async () => {
  const first = await createSession()
  const second = await createSession()
  const nextWindow = (Math.floor(Date.now() / windowMs) + 2) * windowMs
  vi.setSystemTime(nextWindow - 60_000)

  for (let count = 0; count < 10; count++) {
    assert.equal((await upload(first)).status, 201)
  }
  const blocked = await upload(first)
  assert.equal(blocked.status, 429)
  assert.equal(blocked.headers['retry-after'], '60')
  assert.equal(sign.mock.calls.length, 10)
  assert.equal((await upload(second)).status, 201)

  vi.setSystemTime(nextWindow)
  assert.equal((await upload(first)).status, 201)
})

test('checks auth, origin, route ID, request fields and ownership before issuing HEAD', async () => {
  const owner = await createSession()
  const other = await createSession()
  const file = await createPendingFile(owner)
  const id = String(file._id)

  assert.equal((await complete(id)).status, 401)
  assert.equal((await complete(id, { ...owner, requestOrigin: 'https://other.example.test' })).status, 403)
  assert.equal((await complete(id, { ...owner, requestOrigin: null })).status, 403)
  assert.equal((await complete('invalid-file-id', owner)).status, 400)
  const invalidEncoding = await complete('%FF', owner)
  assert.equal(invalidEncoding.status, 400)
  assert.deepEqual(invalidEncoding.body, { error: 'Enter a valid file ID.' })
  const injected = await complete(id, { ...owner, body: { userId: owner.userId, status: 'uploaded' } })
  assert.equal(injected.status, 400)

  const forbidden = await complete(id, other)
  const unknown = await complete('507f1f77bcf86cd799439011', owner)
  assert.equal(forbidden.status, 404)
  assert.equal(unknown.status, 404)
  assert.deepEqual(forbidden.body, unknown.body)
  assert.equal(sendHead.mock.calls.length, 0)
  assert.equal((await stores.files.findById(id)).status, 'pending')
})

test('confirms matching S3 metadata and returns the same success after both deadlines', async () => {
  const session = await createSession()
  const file = await createPendingFile(session)
  const id = String(file._id)
  const response = await complete(id, { ...session, body: {} })
  assert.equal(response.status, 200)
  assert.equal(response.headers['cache-control'], 'no-store')
  assert.deepEqual(response.body, { fileId: id, status: 'uploaded' })
  assert.equal((await stores.files.findById(id)).status, 'uploaded')

  const [[command]] = sendHead.mock.calls
  assert.ok(command instanceof HeadObjectCommand)
  assert.deepEqual(command.input, { Bucket: bucket, Key: file.objectKey })
  vi.setSystemTime(file.confirmationDeadlineAt.getTime() + 1000)
  const retry = await complete(id, session)
  assert.equal(retry.status, 200)
  assert.deepEqual(retry.body, response.body)
  assert.equal(sendHead.mock.calls.length, 1)
})

test('returns 409 or 410 for a missing object and allows a verified object after URL expiry', async () => {
  const session = await createSession()
  const file = await createPendingFile(session)
  const id = String(file._id)
  const missing = Object.assign(new Error('Private S3 diagnostic'), { $metadata: { httpStatusCode: 404 } })
  sendHead.mockRejectedValueOnce(missing).mockRejectedValueOnce(missing)

  assert.equal((await complete(id, session)).status, 409)
  assert.equal((await stores.files.findById(id)).status, 'pending')
  vi.setSystemTime(file.uploadExpiresAt)
  assert.equal((await complete(id, session)).status, 410)
  assert.equal((await stores.files.findById(id)).status, 'pending')
  assert.equal((await complete(id, session)).status, 200)
})

test('enforces the confirmation deadline before HEAD and again before writing', async () => {
  const session = await createSession()
  const file = await createPendingFile(session)
  const id = String(file._id)
  sendHead.mockImplementationOnce(async () => {
    vi.setSystemTime(file.confirmationDeadlineAt)
    return objectMetadata
  })

  assert.equal((await complete(id, session)).status, 410)
  assert.equal((await stores.files.findById(id)).status, 'pending')
  assert.equal((await complete(id, session)).status, 410)
  assert.equal(sendHead.mock.calls.length, 1)
})

test('marks a size or MIME mismatch failed and rejects later attempts', async () => {
  const session = await createSession()
  for (const actual of [{ ContentLength: 1 }, { ContentType: 'text/plain' }]) {
    const file = await createPendingFile(session)
    const id = String(file._id)
    sendHead.mockResolvedValueOnce({ ...objectMetadata, ...actual })
    const rejected = await complete(id, session)
    assert.equal(rejected.status, 422)
    assert.equal((await stores.files.findById(id)).status, 'failed')
    const retry = await complete(id, session)
    assert.equal(retry.status, 422)
    assert.deepEqual(retry.body, rejected.body)
  }
  assert.equal(sendHead.mock.calls.length, 2)
})

test('leaves pending uploads retryable after S3 errors or an update failure', async () => {
  const session = await createSession()
  const file = await createPendingFile(session)
  const id = String(file._id)
  sendHead
    .mockRejectedValueOnce(Object.assign(new Error('Private S3 diagnostic'), { $metadata: { httpStatusCode: 403 } }))
    .mockRejectedValueOnce(new Error('Private timeout diagnostic'))
  for (let attempt = 0; attempt < 2; attempt++) {
    const response = await complete(id, session)
    assert.equal(response.status, 503)
    assert.deepEqual(response.body, { error: 'Could not verify the uploaded object. Try again later.' })
    assert.equal((await stores.files.findById(id)).status, 'pending')
  }

  const updateOne = stores.files.updateOne.bind(stores.files)
  vi.spyOn(stores.files, 'updateOne')
    .mockRejectedValueOnce(new Error('Private database diagnostic'))
    .mockImplementationOnce(async (...args) => {
      await updateOne(...args)
      throw new Error('Update response was lost')
    })
  const databaseFailure = await complete(id, session)
  assert.equal(databaseFailure.status, 503)
  assert.deepEqual(databaseFailure.body, { error: 'Could not record upload confirmation. Try again later.' })
  assert.equal((await stores.files.findById(id)).status, 'pending')
  const ambiguous = await complete(id, session)
  assert.equal(ambiguous.status, 503)
  assert.equal((await stores.files.findById(id)).status, 'uploaded')
  assert.equal((await complete(id, session)).status, 200)
  assert.equal(sendHead.mock.calls.length, 4)
})

test('concurrent confirmation requests return the same success with one status transition', async () => {
  const session = await createSession()
  const file = await createPendingFile(session)
  const id = String(file._id)
  let bothHeadsStarted
  const bothHeads = new Promise((resolve) => { bothHeadsStarted = resolve })
  sendHead.mockImplementation(async () => {
    if (sendHead.mock.calls.length === 2) bothHeadsStarted()
    await bothHeads
    return objectMetadata
  })
  const changes = []
  const updateOne = stores.files.updateOne.bind(stores.files)
  vi.spyOn(stores.files, 'updateOne').mockImplementation(async (...args) => {
    const result = await updateOne(...args)
    changes.push(result.modifiedCount)
    return result
  })

  const responses = await Promise.all([complete(id, session), complete(id, session)])
  for (const response of responses) {
    assert.equal(response.status, 200)
    assert.deepEqual(response.body, { fileId: id, status: 'uploaded' })
  }
  assert.deepEqual(changes.sort(), [0, 1])
  assert.equal((await stores.files.findById(id)).status, 'uploaded')
})

test('limits confirmations per user independently of URL issuance and resets at the next window', async () => {
  const first = await createSession()
  const second = await createSession()
  const nextWindow = (Math.floor(Date.now() / windowMs) + 2) * windowMs
  vi.setSystemTime(nextWindow - 60_000)
  const file = await createPendingFile(first)
  const id = String(file._id)

  for (let count = 0; count < 30; count++) {
    assert.equal((await complete(id, first)).status, 200)
  }
  const blocked = await complete(id, first)
  assert.equal(blocked.status, 429)
  assert.equal(blocked.headers['retry-after'], '60')
  assert.equal(sendHead.mock.calls.length, 1)
  assert.equal((await upload(first)).status, 201)
  const otherFile = await createPendingFile(second)
  assert.equal((await complete(String(otherFile._id), second)).status, 200)

  vi.setSystemTime(nextWindow)
  assert.equal((await complete(id, first)).status, 200)
})
