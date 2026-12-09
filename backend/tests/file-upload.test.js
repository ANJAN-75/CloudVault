import assert from 'node:assert/strict'
import { randomBytes, randomUUID } from 'node:crypto'
import supertest from 'supertest'
import { afterAll, afterEach, beforeAll, beforeEach, test, vi } from 'vitest'
import { createApp } from '../src/app.js'
import { connectDatabase } from '../src/config/database.js'
import { loadConfig } from '../src/config/env.js'
import { createS3Service } from '../src/integrations/aws/s3.service.js'

const databaseName = 'cloudvault_upload_test_' + randomUUID().replaceAll('-', '')
const origin = 'https://cloudvault.test'
const metadata = { fileName: 'report.pdf', mimeType: 'application/pdf', size: 2048 }
const sign = vi.fn()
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
  const s3 = createS3Service({ client: {}, bucket: 'cloudvault-storage-dev-2026', sign })
  api = supertest(createApp(config, stores, { s3 }))
}, 15000)

beforeEach(() => {
  sign.mockReset().mockImplementation(fakePresign)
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
  assert.equal((await api.post('/api/files/' + second.body.fileId + '/complete')).status, 404)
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
