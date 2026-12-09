import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { Types } from 'mongoose'
import { afterAll, beforeAll, test, vi } from 'vitest'
import { connectDatabase } from '../src/config/database.js'
import { loadConfig, loadStorageConfig } from '../src/config/env.js'
import { migrateUserStorage } from '../src/modules/file/file.quota-migration.js'

const databaseName = 'cloudvault_quota_migrate_test_' + randomUUID().replaceAll('-', '')
const bucket = 'cloudvault-storage-dev-2026'
const limit = 1024 ** 3
const mimeType = 'application/pdf'
let stores

beforeAll(async () => {
  stores = await connectDatabase({
    databaseUri: process.env.TEST_MONGODB_URI ?? 'mongodb://127.0.0.1:27017',
    databaseName,
    defaultStorageLimit: 4096,
  })
}, 15000)

afterAll(async () => {
  const connection = stores?.connection
  try {
    if (connection?.db.databaseName === databaseName) await connection.db.dropDatabase()
  } finally {
    await connection?.close()
  }
})

async function createLegacyUser(fields = {}) {
  const _id = new Types.ObjectId()
  await stores.users.collection.insertOne({
    _id, name: 'Legacy User', email: randomUUID() + '@example.test', password: 'legacy-fixture', ...fields,
  })
  return _id
}

async function legacyFile(userId, status, size) {
  return stores.files.create({
    userId,
    objectKey: 'users/' + userId + '/' + randomUUID(),
    originalName: 'legacy.pdf',
    mimeType,
    size,
    status,
    uploadExpiresAt: new Date(Date.now() + 300_000),
    confirmationDeadlineAt: new Date(Date.now() + 86_400_000),
  })
}

function migrate(userId, headObject, apply = true) {
  return migrateUserStorage({
    ...stores, userId, defaultStorageLimit: limit, apply, s3: { bucket, headObject },
  })
}

test('validates the default quota configuration and persists it for new users', async () => {
  const environment = {
    MONGODB_URI: 'mongodb://localhost:27017',
    JWT_SECRET: 'x'.repeat(32),
    PASSWORD_PEPPER: 'y'.repeat(32),
  }
  assert.equal(loadConfig(environment).defaultStorageLimit, limit)
  assert.equal(loadConfig({ ...environment, DEFAULT_STORAGE_LIMIT_BYTES: '4096' }).defaultStorageLimit, 4096)
  assert.deepEqual(loadStorageConfig({ MONGODB_URI: environment.MONGODB_URI }), {
    databaseName: 'cloudvault', databaseUri: environment.MONGODB_URI, defaultStorageLimit: limit,
  })
  assert.throws(() => loadConfig({ ...environment, DEFAULT_STORAGE_LIMIT_BYTES: '2.5' }), /DEFAULT_STORAGE_LIMIT_BYTES/)
  const user = await stores.users.create({
    name: 'New User', email: 'new-user-quota@example.test', password: 'test-fixture',
  })
  assert.equal(user.storageLimit, 4096)
  assert.equal(user.usedStorage, 0)
  assert.equal(user.reservedStorage, 0)
  assert.equal(user.quotaVersion, 1)
})

test('previews and backfills verified legacy bytes without resetting explicit limits or double-counting', async () => {
  const userId = await createLegacyUser({ storageLimit: 10 })
  const uploaded = await legacyFile(userId, 'uploaded', 11)
  const pending = await legacyFile(userId, 'pending', 9)
  const failed = await legacyFile(userId, 'failed', 5)
  const headObject = vi.fn(async (key) => {
    if (key === uploaded.objectKey) return { status: 'found', size: uploaded.size, mimeType }
    if (key === failed.objectKey) return { status: 'found', size: 20, mimeType }
    return { status: 'missing' }
  })

  const totals = { storageLimit: 10, usedStorage: 11, reservedStorage: 29 }
  assert.deepEqual(await migrate(userId, headObject, false), { status: 'preview', ...totals })
  assert.equal((await stores.users.findById(userId).lean()).quotaVersion, undefined)
  assert.equal((await stores.files.findById(pending._id).lean()).quotaState, undefined)
  assert.deepEqual(await migrate(userId, headObject), { status: 'migrated', ...totals })
  assert.equal((await stores.files.findById(uploaded._id).lean()).quotaState, 'used')
  assert.equal((await stores.files.findById(pending._id).lean()).quotaState, 'reserved')
  assert.equal((await stores.files.findById(failed._id).lean()).accountedBytes, 20)
  assert.deepEqual(await migrate(userId, headObject), { status: 'skipped' })
  const saved = await stores.users.findById(userId).lean()
  assert.equal(saved.usedStorage, totals.usedStorage)
  assert.equal(saved.reservedStorage, totals.reservedStorage)
  assert.equal(saved.storageLimit, totals.storageLimit)
})

test('an unverifiable object or failed migration transaction leaves legacy accounting untouched', async () => {
  const userId = await createLegacyUser()
  const file = await legacyFile(userId, 'uploaded', 11)
  await assert.rejects(migrate(userId, async () => ({ status: 'unavailable' })))
  const write = vi.spyOn(stores.files, 'bulkWrite').mockRejectedValueOnce(new Error('Database write failed'))
  try {
    await assert.rejects(migrate(userId, async () => ({ status: 'found', size: 11, mimeType })))
  } finally {
    write.mockRestore()
  }
  assert.equal((await stores.users.findById(userId).lean()).quotaVersion, undefined)
  assert.equal((await stores.files.findById(file._id).lean()).quotaState, undefined)
})
