import assert from 'node:assert/strict'
import { randomBytes, randomUUID } from 'node:crypto'
import { HeadObjectCommand } from '@aws-sdk/client-s3'
import supertest from 'supertest'
import { afterAll, afterEach, beforeAll, beforeEach, test, vi } from 'vitest'
import { createApp } from '../src/app.js'
import { connectDatabase } from '../src/config/database.js'
import { loadConfig } from '../src/config/env.js'
import { createS3Service } from '../src/integrations/aws/s3.service.js'
import { reconcileFileUpload } from '../src/modules/file/file.cleanup.js'
import { processStorageCleanup } from '../src/modules/file/file.quota-cleanup.js'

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

async function storage(userId) {
  const user = await stores.users.findById(userId).lean()
  return {
    storageLimit: user.storageLimit,
    usedStorage: user.usedStorage,
    reservedStorage: user.reservedStorage,
  }
}

function readQuota(session) {
  return api.get('/api/files/quota').set('Cookie', session.cookie)
}

test('returns only the signed-in user quota and uses the persisted limit and counters', async () => {
  assert.equal((await api.get('/api/files/quota')).status, 401)
  const owner = await createSession()
  const other = await createSession()
  await stores.users.updateOne({ _id: owner.userId }, { $set: { storageLimit: 100, usedStorage: 30, reservedStorage: 20 } })
  await stores.users.updateOne({ _id: other.userId }, { $set: { storageLimit: 500 } })

  const quota = await readQuota(owner).query({ userId: other.userId })
  assert.equal(quota.status, 200)
  assert.equal(quota.headers['cache-control'], 'no-store')
  assert.deepEqual(quota.body, { totalBytes: 100, usedBytes: 30, reservedBytes: 20, availableBytes: 50 })
  assert.deepEqual((await readQuota(other)).body, { totalBytes: 500, usedBytes: 0, reservedBytes: 0, availableBytes: 500 })
  assert.equal(sendHead.mock.calls.length, 0)
})

test('clamps over-limit availability at zero and rejects uninitialized quota', async () => {
  const owner = await createSession()
  await stores.users.updateOne({ _id: owner.userId }, { $set: { storageLimit: 0, usedStorage: 30, reservedStorage: 20 } })
  assert.deepEqual((await readQuota(owner)).body, { totalBytes: 0, usedBytes: 30, reservedBytes: 20, availableBytes: 0 })

  await stores.users.updateOne({ _id: owner.userId }, { $unset: { quotaVersion: 1 } })
  const quota = await readQuota(owner)
  assert.equal(quota.status, 503)
  assert.deepEqual(quota.body, { error: 'Storage accounting is not ready. Try again later.' })
})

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
  assert.equal((await storage(session.userId)).reservedStorage, 0)
  assert.equal(await stores.attempts.countDocuments({ _id: { $regex: '^file-upload:' + session.userId + ':' } }), 0)
})

test('lists only the session owner’s confirmed uploads and exposes only public fields', async () => {
  assert.equal((await api.get('/api/files')).status, 401)
  const owner = await createSession()
  const other = await createSession()
  const pending = await createPendingFile(owner)
  const otherFile = await createPendingFile(other)
  const failed = await createPendingFile(owner)
  await stores.files.updateOne({ _id: failed._id }, { $set: { status: 'failed' } })
  assert.equal((await complete(String(otherFile._id), other)).status, 200)

  function listOwnerFiles() {
    return api.get('/api/files').set('Cookie', owner.cookie)
  }

  assert.deepEqual((await listOwnerFiles()).body, { files: [], nextCursor: null })
  assert.equal((await complete(String(pending._id), owner)).status, 200)
  const headCalls = sendHead.mock.calls.length
  const response = await listOwnerFiles()
  assert.equal(response.status, 200)
  assert.equal(response.headers['cache-control'], 'no-store')
  assert.deepEqual(response.body, {
    files: [{
      id: String(pending._id), name: metadata.fileName, mimeType: metadata.mimeType,
      size: metadata.size, createdAt: pending.createdAt.toISOString(),
    }],
    nextCursor: null,
  })
  assert.equal(sendHead.mock.calls.length, headCalls)

  await stores.files.updateOne({ _id: pending._id }, { $set: { status: 'deleting' } })
  assert.deepEqual((await listOwnerFiles()).body, { files: [], nextCursor: null })
})

test('limits file pages, sorts tied dates by ID, and rejects malformed queries', async () => {
  const owner = await createSession()
  const date = new Date('2026-12-10T10:00:00.000Z')
  const records = await stores.files.insertMany(Array.from({ length: 23 }, (_, index) => ({
    userId: owner.userId, originalName: `test-${index}.pdf`, mimeType: metadata.mimeType,
    size: metadata.size, status: 'uploaded', objectKey: randomUUID(),
    uploadExpiresAt: date, confirmationDeadlineAt: date,
    createdAt: index === 0 ? new Date('2026-12-11T10:00:00.000Z') : date,
  })))
  const expected = [String(records[0]._id), ...records.slice(1).map(({ _id }) => String(_id)).sort().reverse()]

  function listFiles() {
    return api.get('/api/files').set('Cookie', owner.cookie)
  }

  const first = await listFiles()
  assert.equal(first.status, 200)
  assert.deepEqual(first.body.files.map(({ id }) => id), expected.slice(0, 20))
  assert.equal(typeof first.body.nextCursor, 'string')
  const second = await listFiles().query({ cursor: first.body.nextCursor })
  assert.equal(second.status, 200)
  assert.deepEqual(second.body.files.map(({ id }) => id), expected.slice(20))
  assert.equal(second.body.nextCursor, null)

  for (const query of [{ cursor: 'bad' }, { cursor: [first.body.nextCursor, first.body.nextCursor] }, { userId: owner.userId }]) {
    const invalid = await listFiles().query(query)
    assert.equal(invalid.status, 400)
    assert.deepEqual(invalid.body, { error: 'Enter a valid file list cursor.' })
  }
  assert.equal(sendHead.mock.calls.length, 0)
  const indexes = await stores.files.listIndexes()
  assert.ok(indexes.some(({ key }) => JSON.stringify(key) === JSON.stringify({ userId: 1, status: 1, createdAt: -1, _id: -1 })))
})

test('rejects a revoked session on both file routes without contacting S3', async () => {
  const session = await createSession()
  const file = await createPendingFile(session)
  const logout = await api.post('/api/auth/logout').set('Origin', origin).set('Cookie', session.cookie)
  assert.equal(logout.status, 204)
  sign.mockClear()

  for (const request of [() => upload(session), () => complete(String(file._id), session)]) {
    const response = await request()
    assert.equal(response.status, 401)
    assert.equal(response.headers['cache-control'], 'no-store')
  }
  assert.equal(sign.mock.calls.length, 0)
  assert.equal(sendHead.mock.calls.length, 0)
  assert.equal(await stores.files.countDocuments({ userId: session.userId }), 1)
  assert.equal((await stores.files.findById(file._id)).status, 'pending')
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
  const oversizedBody = await upload({ ...session, body: { ...metadata, fileName: 'a'.repeat(4096) } })
  assert.equal(oversizedBody.status, 413)
  assert.equal(oversizedBody.headers['cache-control'], 'no-store')
  assert.equal(sign.mock.calls.length, 0)
  assert.equal(await stores.files.countDocuments({ userId: session.userId }), 0)
})

test('stores a pending file before signing and returns a no-store upload permission', async () => {
  const session = await createSession()
  vi.setSystemTime(Math.floor(Date.now() / 1000) * 1000)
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

test('reports the remaining signed lifetime after URL generation is delayed', async () => {
  const session = await createSession()
  sign.mockImplementationOnce((client, command, options) => {
    vi.setSystemTime(options.signingDate.getTime() + 120_500)
    return fakePresign(client, command, options)
  })

  const response = await upload(session)
  assert.equal(response.status, 201)
  assert.equal(response.body.expiresIn, 179)
  assert.equal(new URL(response.body.uploadUrl).searchParams.get('X-Amz-Expires'), '300')
  const file = await stores.files.findById(response.body.fileId).lean()
  assert.equal(file.uploadExpiresAt.getTime() - Date.now(), 179_500)
})

test('withholds an upload URL that expires during signing and releases its reservation', async () => {
  const session = await createSession()
  sign.mockImplementationOnce((client, command, options) => {
    vi.setSystemTime(options.signingDate.getTime() + 300_000)
    return fakePresign(client, command, options)
  })

  const response = await upload(session)
  assert.equal(response.status, 503)
  assert.deepEqual(response.body, { error: 'Could not sign the S3 upload.' })
  const file = await stores.files.findOne({ userId: session.userId }).lean()
  assert.equal(file.status, 'failed')
  assert.equal(file.quotaState, 'released')
  assert.equal((await storage(session.userId)).reservedStorage, 0)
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
  const logs = vi.spyOn(console, 'error').mockImplementation(() => {})
  const diagnostic = 'https://s3.example.test/object?X-Amz-Signature=synthetic-private-value'
  sign.mockRejectedValueOnce(new Error(diagnostic))
  const response = await upload(session)
  assert.equal(response.status, 503)
  assert.deepEqual(response.body, { error: 'Could not sign the S3 upload.' })
  assert.equal((await stores.files.findOne({ userId: session.userId })).status, 'failed')
  assert.equal((await storage(session.userId)).reservedStorage, 0)
  assert.ok(!JSON.stringify(logs.mock.calls).includes('synthetic-private-value'))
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

test('fails closed and suppresses sensitive diagnostics when a counter or file lookup fails', async () => {
  const session = await createSession()
  const file = await createPendingFile(session)
  const id = String(file._id)
  const diagnostic = 'synthetic-private-database-diagnostic'
  const logError = vi.spyOn(console, 'error').mockImplementation(() => {})
  sign.mockClear()
  vi.spyOn(stores.attempts, 'findOneAndUpdate')
    .mockRejectedValueOnce(new Error(diagnostic))
    .mockRejectedValueOnce(new Error(diagnostic))

  for (const request of [() => upload(session), () => complete(id, session)]) {
    const response = await request()
    assert.equal(response.status, 500)
    assert.equal(response.headers['cache-control'], 'no-store')
    assert.deepEqual(response.body, { error: 'Something went wrong. Please try again.' })
  }

  vi.spyOn(stores.files, 'findOne').mockImplementationOnce(() => {
    throw new Error(diagnostic)
  })
  const lookupFailure = await complete(id, session)
  assert.equal(lookupFailure.status, 503)
  assert.deepEqual(lookupFailure.body, { error: 'Could not verify upload metadata. Try again later.' })
  assert.ok(!JSON.stringify(logError.mock.calls).includes(diagnostic))
  assert.equal(sign.mock.calls.length, 0)
  assert.equal(sendHead.mock.calls.length, 0)
  assert.equal(await stores.files.countDocuments({ userId: session.userId }), 1)
  assert.equal((await stores.files.findById(id)).status, 'pending')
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

test('enforces one issuance counter for simultaneous requests in a fresh window', async () => {
  const session = await createSession()
  const windowEnd = (Math.floor(Date.now() / windowMs) + 2) * windowMs
  vi.setSystemTime(windowEnd - 60_000)

  const responses = await Promise.all(
    Array.from({ length: 12 }, () => upload(session).timeout({ deadline: 4_000 })),
  )
  const allowed = responses.filter(({ status }) => status === 201)
  const blocked = responses.filter(({ status }) => status === 429)
  assert.equal(allowed.length, 10)
  assert.equal(blocked.length, 2)
  assert.ok(blocked.every(({ headers }) => headers['retry-after'] === '60'))
  assert.equal(sign.mock.calls.length, 10)
  const saved = await stores.files.find({ userId: session.userId }).lean()
  assert.equal(saved.length, 10)
  assert.equal(new Set(saved.map(({ objectKey }) => objectKey)).size, 10)
  const counter = await stores.attempts.findOne({ _id: 'file-upload:' + session.userId + ':' + windowEnd })
  assert.equal(counter.count, 12)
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

  vi.spyOn(stores.files, 'updateOne').mockRejectedValueOnce(new Error('Private database diagnostic'))
  const databaseFailure = await complete(id, session)
  assert.equal(databaseFailure.status, 503)
  assert.deepEqual(databaseFailure.body, { error: 'Could not record upload confirmation. Try again later.' })
  assert.equal((await stores.files.findById(id)).status, 'pending')
  assert.equal((await storage(session.userId)).reservedStorage, metadata.size)
  const transaction = stores.connection.transaction.bind(stores.connection)
  vi.spyOn(stores.connection, 'transaction').mockImplementationOnce(async (...args) => {
    await transaction(...args)
    throw new Error('Commit response was lost')
  })
  const ambiguous = await complete(id, session)
  assert.equal(ambiguous.status, 503)
  assert.equal((await stores.files.findById(id)).status, 'uploaded')
  assert.equal((await complete(id, session)).status, 200)
  assert.equal(sendHead.mock.calls.length, 4)
  assert.deepEqual(await storage(session.userId), {
    storageLimit: 1024 ** 3, reservedStorage: 0, usedStorage: metadata.size,
  })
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
  assert.equal((await storage(session.userId)).usedStorage, metadata.size)
  assert.equal((await storage(session.userId)).reservedStorage, 0)
})

test('reserves quota atomically across concurrent upload requests and permits an exact fit', async () => {
  const session = await createSession()
  const limit = metadata.size * 2
  await stores.users.updateOne({ _id: session.userId }, { $set: { storageLimit: limit } })
  const responses = await Promise.all(Array.from({ length: 6 }, () => upload(session)))
  assert.deepEqual(responses.map(({ status }) => status).sort(), [201, 201, 409, 409, 409, 409])
  assert.equal(sign.mock.calls.length, 2)
  assert.equal(await stores.files.countDocuments({ userId: session.userId }), 2)
  assert.deepEqual(await storage(session.userId), { storageLimit: limit, usedStorage: 0, reservedStorage: limit })
})

test('keeps space reserved until cancellation disables the key, then reuses the free space once', async () => {
  const session = await createSession()
  const other = await createSession()
  const file = await createPendingFile(session)
  const id = String(file._id)
  await stores.users.updateOne({ _id: session.userId }, { $set: { storageLimit: file.size } })
  const cancel = (account) => api.post('/api/files/' + id + '/cancel')
    .set('Origin', origin).set('Cookie', account.cookie)
  assert.equal((await cancel(other)).status, 404)
  assert.equal((await cancel(session)).status, 202)
  assert.equal((await cancel(session)).status, 202)
  assert.deepEqual((await readQuota(session)).body, { totalBytes: file.size, usedBytes: 0, reservedBytes: file.size, availableBytes: 0 })
  assert.equal((await complete(id, session)).status, 409)
  assert.equal((await upload(session)).status, 409)

  const sealFile = vi.fn().mockRejectedValueOnce(new Error('Temporary S3 failure')).mockResolvedValue(undefined)
  const cleanup = () => processStorageCleanup({ ...stores, fileId: id, s3: { sealFile } })
  assert.equal((await cleanup()).status, 'deferred')
  assert.equal((await storage(session.userId)).reservedStorage, file.size)
  vi.setSystemTime(Date.now() + 61_000)
  const results = await Promise.all([cleanup(), cleanup()])
  assert.deepEqual(results.map((result) => result?.status ?? 'idle').sort(), ['idle', 'released'])
  assert.equal(sealFile.mock.calls.length, 2)
  assert.equal(await cleanup(), null)
  assert.equal((await storage(session.userId)).reservedStorage, 0)
  assert.equal((await cancel(session)).status, 204)
  assert.equal((await readQuota(session)).body.availableBytes, file.size)
  assert.equal((await upload(session)).status, 201)
})

test('keeps confirmed bytes charged until deletion settles, then lets the owner reuse space', async () => {
  const session = await createSession()
  const other = await createSession()
  const file = await createPendingFile(session)
  const id = String(file._id)
  await stores.users.updateOne({ _id: session.userId }, { $set: { storageLimit: file.size } })
  assert.equal((await readQuota(session)).body.reservedBytes, file.size)
  assert.equal((await complete(id, session)).status, 200)
  assert.deepEqual((await readQuota(session)).body, { totalBytes: file.size, usedBytes: file.size, reservedBytes: 0, availableBytes: 0 })
  const remove = (account) => api.delete('/api/files/' + id).set('Origin', origin).set('Cookie', account.cookie)
  assert.equal((await api.delete('/api/files/' + id).set('Origin', origin)).status, 401)
  assert.equal((await remove(session).set('Origin', 'https://other.example.test')).status, 403)
  assert.equal((await remove(other)).status, 404)
  assert.equal((await stores.files.findById(id)).status, 'uploaded')
  assert.equal((await storage(session.userId)).usedStorage, file.size)
  assert.equal((await remove(session)).status, 202)
  assert.equal((await remove(session)).status, 202)
  assert.equal((await upload(session)).status, 409)
  assert.equal((await storage(session.userId)).usedStorage, file.size)

  const sealFile = vi.fn().mockResolvedValue(undefined)
  const cleanup = () => processStorageCleanup({ ...stores, fileId: id, s3: { sealFile } })
  vi.spyOn(stores.users, 'updateOne').mockRejectedValueOnce(new Error('Quota write failed'))
  assert.equal((await cleanup()).status, 'deferred')
  assert.equal((await storage(session.userId)).usedStorage, file.size)
  assert.equal((await stores.files.findById(id)).status, 'deleting')

  vi.setSystemTime(Date.now() + 61_000)
  assert.equal((await cleanup()).status, 'released')
  assert.equal(await cleanup(), null)
  assert.equal((await remove(session)).status, 204)
  assert.equal((await readQuota(session)).body.availableBytes, file.size)
  assert.equal((await storage(session.userId)).usedStorage, 0)
  assert.equal((await upload(session)).status, 201)
})

test('reconciles expired reservations and holds the actual bytes of an invalid upload until cleanup', async () => {
  const session = await createSession()
  const invalid = await createPendingFile(session)
  const expiring = await createPendingFile(session)
  const actualSize = metadata.size + 1
  sendHead.mockResolvedValueOnce({ ...objectMetadata, ContentLength: actualSize })
  assert.equal((await complete(String(invalid._id), session)).status, 422)
  assert.equal((await storage(session.userId)).reservedStorage, actualSize + expiring.size)

  const sealFile = vi.fn().mockResolvedValue(undefined)
  const cleanup = (file) => processStorageCleanup({ ...stores, fileId: String(file._id), s3: { sealFile } })
  assert.equal(await cleanup(expiring), null)
  assert.equal((await cleanup(invalid)).status, 'released')
  assert.equal((await storage(session.userId)).reservedStorage, expiring.size)
  vi.setSystemTime(expiring.confirmationDeadlineAt)
  assert.equal((await cleanup(expiring)).status, 'released')
  assert.equal((await stores.files.findById(expiring._id)).status, 'expired')
  assert.equal((await storage(session.userId)).reservedStorage, 0)

  vi.setSystemTime(Date.now() + 2 * 60 * 60 * 1000)
  const inspectObject = vi.fn()
  const legacy = await reconcileFileUpload({
    files: stores.files, s3: { bucket, inspectObject }, fileId: String(invalid._id),
  })
  assert.equal(legacy.status, 'ineligible')
  assert.equal(inspectObject.mock.calls.length, 0)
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
