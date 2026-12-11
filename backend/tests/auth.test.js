import assert from 'node:assert/strict'
import { createHash, randomBytes, randomUUID, scryptSync } from 'node:crypto'
import jwt from 'jsonwebtoken'
import mongoose from 'mongoose'
import supertest from 'supertest'
import { afterAll, beforeAll, test, vi } from 'vitest'
import { createApp } from '../src/app.js'
import { connectDatabase } from '../src/config/database.js'
import { loadConfig } from '../src/config/env.js'

const uri = process.env.TEST_MONGODB_URI ?? 'mongodb://127.0.0.1:27017'
const databaseName = 'cloudvault_auth_test_' + randomUUID().replaceAll('-', '')
const origin = 'https://cloudvault.test'
const jwtSecret = randomBytes(32).toString('hex')
const jwtContext = { issuer: 'cloudvault', audience: 'cloudvault-web' }
const environment = {
  MONGODB_URI: uri,
  MONGODB_DATABASE: databaseName,
  NODE_ENV: 'production',
  APP_ORIGIN: origin,
  TRUST_PROXY: 'loopback',
  JWT_SECRET: jwtSecret,
  PASSWORD_PEPPER: randomBytes(32).toString('hex'),
  PORT: '0',
}
const password = 'A password for auth tests only'
const successfulRegistration = { status: 201, body: { message: 'Account created.' } }
const sessionDuration = 7 * 24 * 60 * 60 * 1000
let database
let connection
let api
let sessionStore

beforeAll(async () => {
  const config = loadConfig(environment)
  const openConnection = mongoose.createConnection.bind(mongoose)
  const monitor = vi.spyOn(mongoose, 'createConnection').mockImplementationOnce((uri, options) =>
    openConnection(uri, { ...options, monitorCommands: true }))
  try {
    const stores = await connectDatabase(config)
    connection = stores.connection
    database = connection.db
    sessionStore = stores.sessions
    api = supertest(createApp(config, stores))
  } finally {
    monitor.mockRestore()
  }
}, 15000)

afterAll(async () => {
  try {
    if (database?.databaseName === databaseName) await database.dropDatabase()
  } finally {
    await connection?.close()
  }
})

function createAccountData() {
  return { name: 'Test User', email: randomUUID() + '@example.test', password }
}

async function request(path, { body, cookie, ip = '192.0.2.1', requestOrigin = origin } = {}) {
  const endpoint = '/api/auth/' + path
  const pending = body === undefined ? api.get(endpoint) : api.post(endpoint).send(body)
  pending.set('Origin', requestOrigin).set('X-Forwarded-For', ip)
  if (cookie) pending.set('Cookie', cookie)
  const response = await pending

  return {
    status: response.status,
    headers: {
      get(name) {
        const value = response.headers[name]
        return Array.isArray(value) ? value[0] : value ?? null
      },
    },
    body: response.status === 204 ? null : response.body,
  }
}

async function register(ip) {
  const account = createAccountData()
  const result = await request('register', { body: account, ip })
  assert.equal(result.status, 201)
  assert.deepEqual(result.body, successfulRegistration.body)
  return account
}

async function login(account, ip) {
  const result = await request('login', { body: { email: account.email, password: account.password }, ip })
  assert.equal(result.status, 200)
  assert.ok(result.headers.get('set-cookie'))
  return result
}

function sessionHash(cookie) {
  return createHash('sha256').update(cookieToken(cookie)).digest('hex')
}

function cookieToken(cookie) {
  return cookie.slice(cookie.indexOf('=') + 1)
}

async function captureSessionWrites(run) {
  const client = connection.getClient()
  const writes = []
  const capture = ({ commandName, command }) => {
    const sessionWrite = ['delete', 'insert'].includes(commandName) && command[commandName] === 'auth_sessions'
    if (!sessionWrite && commandName !== 'commitTransaction') return
    writes.push({
      name: commandName,
      writeConcern: command.writeConcern?.w,
      transaction: command.autocommit === false ? command.txnNumber?.toString() : null,
    })
  }
  client.on('commandStarted', capture)
  try {
    return { response: await run(), writes }
  } finally {
    client.off('commandStarted', capture)
  }
}

test('01 registers a normalized user with a bcrypt password hash, timestamp, and default role', async () => {
  const account = createAccountData()
  const result = await request('register', {
    body: { ...account, name: '  Test User  ', email: ' ' + account.email.toUpperCase() + ' ', role: 'admin' },
  })
  assert.equal(result.status, successfulRegistration.status)
  assert.deepEqual(result.body, successfulRegistration.body)
  assert.equal(result.headers.get('set-cookie'), null)

  const user = await database.collection('users').findOne({ email: account.email })
  assert.equal(user.name, 'Test User')
  assert.equal(user.role, 'user')
  assert.ok(user.createdAt instanceof Date)
  assert.match(user.password, /^bcrypt-hmac-sha384:\$2b\$12\$/)
  assert.equal(await database.collection('users').countDocuments({ email: account.email }), 1)
})

test('02 rejects invalid registration data and duplicate email addresses', async () => {
  const ip = '192.0.2.2'
  const account = createAccountData()
  for (const invalid of [{ name: '  ' }, { email: 'invalid' }, { password: 'short' }]) {
    const result = await request('register', { body: { ...account, ...invalid }, ip })
    assert.equal(result.status, 400)
  }
  assert.equal(await database.collection('users').findOne({ email: account.email }), null)

  const saved = await register(ip)
  const duplicate = await request('register', { body: { ...saved, email: saved.email.toUpperCase() }, ip })
  assert.equal(duplicate.status, 409)
  assert.equal(await database.collection('users').countDocuments({ email: saved.email }), 1)
})

test('03 rejects bad credentials and issues a signed JWT in a secure cookie for valid credentials', async () => {
  const ip = '192.0.2.3'
  const account = await register(ip)
  const wrong = await request('login', { body: { ...account, password: 'Wrong password' }, ip })
  const unknown = await request('login', { body: createAccountData(), ip })
  assert.equal(wrong.status, 401)
  assert.equal(unknown.status, 401)
  assert.deepEqual(wrong.body, unknown.body)
  assert.equal(wrong.headers.get('set-cookie'), null)
  assert.equal(unknown.headers.get('set-cookie'), null)

  const result = await login(account, ip)
  assert.deepEqual(result.body.user, { id: result.body.user.id, email: account.email })
  assert.match(result.headers.get('set-cookie'), /^__Host-cloudvault_session=[\w-]+\.[\w-]+\.[\w-]+;/)
  for (const attribute of ['HttpOnly', 'Secure', 'SameSite=Lax', 'Path=/']) {
    assert.ok(result.headers.get('set-cookie').includes('; ' + attribute))
  }
  const cookie = result.headers.get('set-cookie').split(';')[0]
  const claims = jwt.verify(cookieToken(cookie), jwtSecret, { ...jwtContext, algorithms: ['HS256'] })
  assert.equal(claims.sub, result.body.user.id)
  assert.equal(claims.exp - claims.iat, sessionDuration / 1000)
  assert.equal(typeof claims.jti, 'string')
  assert.equal(claims.email, undefined)
  assert.equal(claims.password, undefined)
  const session = await database.collection('auth_sessions').findOne({ _id: sessionHash(cookie) })
  assert.equal(String(session.userId), result.body.user.id)
  assert.equal(session.expiresAt.getTime(), claims.exp * 1000)
})

test('04 accepts both existing scrypt password formats', async () => {
  const salt = randomBytes(16).toString('hex')
  const hash = scryptSync(password, salt, 64, { N: 32768, r: 8, p: 3, maxmem: 64 * 1024 * 1024 }).toString('hex')
  for (const storedPassword of [{ salt, hash }, salt + ':' + hash]) {
    const account = createAccountData()
    await database.collection('users').insertOne({
      email: account.email,
      password: storedPassword,
      createdAt: new Date(),
    })
    const result = await login(account, '192.0.2.4')
    assert.equal(result.body.user.email, account.email)
  }
})

test('05 requires an active session and hides password data from the session response', async () => {
  const ip = '192.0.2.5'
  assert.equal((await request('session', { ip })).status, 401)
  assert.equal((await request('session', { ip, cookie: '__Host-cloudvault_session=invalid' })).status, 401)
  const account = await register(ip)
  const result = await login(account, ip)
  const cookie = result.headers.get('set-cookie').split(';')[0]
  const active = await request('session', { ip, cookie })
  assert.equal(active.status, 200)
  assert.equal(active.headers.get('cache-control'), 'no-store')
  assert.deepEqual(active.body, {
    user: { id: result.body.user.id, email: account.email, name: account.name },
  })
})

test('06 logs out by clearing the cookie and revoking the saved session', async () => {
  const ip = '192.0.2.6'
  const loggedIn = await login(await register(ip), ip)
  const cookie = loggedIn.headers.get('set-cookie').split(';')[0]
  const { response: logout, writes } = await captureSessionWrites(() => request('logout', { body: {}, cookie, ip }))
  assert.equal(logout.status, 204)
  assert.deepEqual(writes, [{ name: 'delete', writeConcern: 'majority', transaction: null }])
  assert.match(logout.headers.get('set-cookie'), /^__Host-cloudvault_session=;/)
  assert.equal(await database.collection('auth_sessions').findOne({ _id: sessionHash(cookie) }), null)
  assert.equal((await request('session', { ip, cookie })).status, 401)
})

test('07 rejects an expired session even before MongoDB removes it', async () => {
  const ip = '192.0.2.7'
  const loggedIn = await login(await register(ip), ip)
  const cookie = loggedIn.headers.get('set-cookie').split(';')[0]
  const sessions = database.collection('auth_sessions')
  assert.equal((await sessions.updateOne({ _id: sessionHash(cookie) }, { $set: { expiresAt: new Date(0) } })).matchedCount, 1)
  assert.equal((await request('session', { ip, cookie })).status, 401)
  for (const collection of [sessions, database.collection('auth_attempts')]) {
    const indexes = await collection.indexes()
    assert.ok(indexes.some((index) => index.key.expiresAt === 1 && index.expireAfterSeconds === 0))
  }
})

test('08 blocks register, login, and logout requests from another origin', async () => {
  const ip = '192.0.2.8'
  const account = await register(ip)
  const result = await login(account, ip)
  const cookie = result.headers.get('set-cookie').split(';')[0]
  for (const path of ['register', 'login', 'logout']) {
    const blocked = await request(path, { body: account, cookie, ip, requestOrigin: 'https://other.test' })
    assert.equal(blocked.status, 403)
  }
  assert.equal((await request('session', { ip, cookie })).status, 200)
})

test('09 shares the 15-request rate limit across login and registration for each IP', async () => {
  const ip = '192.0.2.9'
  for (let index = 0; index < 15; index++) {
    const result = await request(index % 2 === 0 ? 'register' : 'login', { body: {}, ip })
    assert.equal(result.status, 400)
  }

  const blocked = await request('login', { body: {}, ip })
  assert.equal(blocked.status, 429)
  assert.ok(Number(blocked.headers.get('retry-after')) > 0)
  assert.equal((await request('register', { body: {}, ip: '192.0.2.10' })).status, 400)
})

test('10 rejects expired, forged, wrong-audience, and mismatched JWTs with active session records', async () => {
  const ip = '192.0.2.11'
  const { email } = await register(ip)
  const user = await database.collection('users').findOne({ email })
  const options = { ...jwtContext, algorithm: 'HS256', subject: String(user._id), expiresIn: 300 }
  const sessions = database.collection('auth_sessions')
  const cases = [
    [jwtSecret, { expiresIn: -1 }],
    [randomBytes(32).toString('hex'), {}],
    [jwtSecret, { audience: 'other-service' }],
    [jwtSecret, { subject: 'different-user' }],
    [jwtSecret, { algorithm: 'HS384' }],
  ]

  for (const [secret, overrides] of cases) {
    const token = jwt.sign({}, secret, { ...options, ...overrides, jwtid: randomUUID() })
    const cookie = '__Host-cloudvault_session=' + token
    await sessions.insertOne({ _id: sessionHash(cookie), userId: user._id, expiresAt: new Date(Date.now() + 300000) })
    assert.equal((await request('session', { ip, cookie })).status, 401)
  }
})

test('11 accepts existing session cookies and replaces them with JWTs on login', async () => {
  const ip = '192.0.2.12'
  const account = await register(ip)
  const user = await database.collection('users').findOne({ email: account.email })
  const oldCookie = '__Host-cloudvault_session=' + randomBytes(32).toString('hex')
  await database.collection('auth_sessions').insertOne({
    _id: sessionHash(oldCookie),
    userId: user._id,
    expiresAt: new Date(Date.now() + 300000),
  })
  assert.equal((await request('session', { ip, cookie: oldCookie })).status, 200)

  const result = await request('login', { ip, cookie: oldCookie, body: account })
  assert.equal(result.status, 200)
  const newCookie = result.headers.get('set-cookie').split(';')[0]
  assert.equal(cookieToken(newCookie).split('.').length, 3)
  assert.equal((await request('session', { ip, cookie: oldCookie })).status, 401)
  assert.equal((await request('session', { ip, cookie: newCookie })).status, 200)
})

test('12 uses all UTF-8 password bytes when hashing credentials longer than bcrypt’s limit', async () => {
  const ip = '192.0.2.13'
  const sharedPrefix = 'é'.repeat(50)
  const account = { ...createAccountData(), password: sharedPrefix + 'x' }
  assert.equal((await request('register', { body: account, ip })).status, 201)

  const wrong = await request('login', { body: { ...account, password: sharedPrefix + 'y' }, ip })
  assert.equal(wrong.status, 401)
  assert.equal((await login(account, ip)).body.user.email, account.email)
})

test('13 validates startup settings without including secrets in configuration errors', () => {
  const invalidKey = 'invalid-test-key'
  assert.throws(
    () => loadConfig({ ...environment, PASSWORD_PEPPER: invalidKey }),
    (error) => error.message.includes('PASSWORD_PEPPER') && !error.message.includes(invalidKey),
  )
  assert.throws(() => loadConfig({ ...environment, APP_ORIGIN: 'http://cloudvault.test' }), /must use HTTPS/)
  assert.throws(() => loadConfig({ ...environment, PORT: 'not-a-port' }), /PORT/)
  const { PORT: _port, ...defaults } = environment
  assert.equal(loadConfig(defaults).port, 3000)
})

test('14 keeps the current session when credentials are wrong or the replacement insert fails', async () => {
  const ip = '192.0.2.14'
  const account = await register(ip)
  const loggedIn = await login(account, ip)
  const cookie = loggedIn.headers.get('set-cookie').split(';')[0]
  const user = await database.collection('users').findOne({ email: account.email })

  const wrong = await request('login', { ip, cookie, body: { ...account, password: 'Wrong password' } })
  assert.equal(wrong.status, 401)
  assert.equal(wrong.headers.get('set-cookie'), null)
  assert.equal((await request('session', { ip, cookie })).status, 200)

  await database.command({ collMod: 'auth_sessions', validator: { userId: { $ne: user._id } } })
  try {
    const failed = await request('login', { ip, cookie, body: account })
    assert.equal(failed.status, 500)
    assert.equal(failed.headers.get('set-cookie'), null)
    assert.equal((await request('session', { ip, cookie })).status, 200)
    assert.equal(await database.collection('auth_sessions').countDocuments({ userId: user._id }), 1)
  } finally {
    await database.command({ collMod: 'auth_sessions', validator: {} })
  }
})

test('15 keeps the cookie and session usable when logout cannot acknowledge revocation', async () => {
  const ip = '192.0.2.15'
  const loggedIn = await login(await register(ip), ip)
  const cookie = loggedIn.headers.get('set-cookie').split(';')[0]
  const deleteOne = vi.spyOn(sessionStore, 'deleteOne').mockRejectedValueOnce(new Error('Revocation unavailable'))
  try {
    const logout = await request('logout', { body: {}, cookie, ip })
    assert.equal(logout.status, 500)
    assert.equal(logout.headers.get('set-cookie'), null)
    assert.equal((await request('session', { ip, cookie })).status, 200)
  } finally {
    deleteOne.mockRestore()
  }
})

test('16 rotates the old and new sessions in one majority-acknowledged transaction', async () => {
  const ip = '192.0.2.16'
  const account = await register(ip)
  const first = await login(account, ip)
  const oldCookie = first.headers.get('set-cookie').split(';')[0]
  const { response: rotated, writes } = await captureSessionWrites(() =>
    request('login', { body: account, cookie: oldCookie, ip }))

  assert.equal(rotated.status, 200)
  assert.deepEqual(writes.map(({ name }) => name), ['delete', 'insert', 'commitTransaction'])
  const [deleted, inserted, committed] = writes
  assert.ok(deleted.transaction)
  assert.equal(inserted.transaction, deleted.transaction)
  assert.equal(committed.transaction, deleted.transaction)
  assert.equal(deleted.writeConcern, undefined)
  assert.equal(inserted.writeConcern, undefined)
  assert.equal(committed.writeConcern, 'majority')
  const newCookie = rotated.headers.get('set-cookie').split(';')[0]
  assert.equal((await request('session', { ip, cookie: oldCookie })).status, 401)
  assert.equal((await request('session', { ip, cookie: newCookie })).status, 200)
})
