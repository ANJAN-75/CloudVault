import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { DeleteObjectCommand, HeadObjectCommand } from '@aws-sdk/client-s3'
import { Types } from 'mongoose'
import { afterAll, afterEach, beforeAll, beforeEach, test, vi } from 'vitest'
import { connectDatabase } from '../src/config/database.js'
import { createS3CleanupService } from '../src/integrations/aws/s3.service.js'
import { reconcileFileUpload } from '../src/modules/file/file.cleanup.js'

const hour = 60 * 60 * 1000
const databaseName = 'cloudvault_cleanup_test_' + randomUUID().replaceAll('-', '')
const bucket = 'cloudvault-storage-dev-2026'
const observedObject = { ETag: '"reviewed-hash"', LastModified: new Date('2025-01-01T00:00:00Z') }
const send = vi.fn()
const s3 = createS3CleanupService({ client: { send }, bucket })
let stores

beforeAll(async () => {
  stores = await connectDatabase({
    databaseUri: process.env.TEST_MONGODB_URI ?? 'mongodb://127.0.0.1:27017',
    databaseName,
  })
}, 15000)

beforeEach(() => {
  send.mockReset()
})

afterEach(() => {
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

function createFile(overrides = {}) {
  const userId = new Types.ObjectId()
  return stores.files.create({
    userId,
    objectKey: 'users/' + userId + '/' + randomUUID(),
    originalName: 'cleanup-test.pdf',
    mimeType: 'application/pdf',
    size: 100,
    status: 'pending',
    uploadExpiresAt: new Date(Date.now() - 26 * hour),
    confirmationDeadlineAt: new Date(Date.now() - 2 * hour),
    ...overrides,
  })
}

function reconcile(file, expectedObject) {
  return reconcileFileUpload({ files: stores.files, s3, fileId: String(file._id), expectedObject })
}

function s3Error(httpStatusCode) {
  return Object.assign(new Error('Private AWS diagnostic'), { $metadata: { httpStatusCode } })
}

function commands(Command) {
  return send.mock.calls.map(([command]) => command).filter((command) => command instanceof Command)
}

test('excludes confirmed uploads, active URLs, open windows, and attempts within the grace period', async () => {
  for (const overrides of [
    { status: 'uploaded' },
    { status: 'failed', uploadExpiresAt: new Date(Date.now() + 1000) },
    { confirmationDeadlineAt: new Date(Date.now() + 1000) },
    { uploadExpiresAt: new Date(Date.now() - hour / 2) },
    { confirmationDeadlineAt: new Date(Date.now() - hour / 2) },
  ]) {
    const file = await createFile(overrides)
    assert.equal((await reconcile(file, 'unused')).status, 'ineligible')
    assert.equal((await stores.files.findById(file._id)).status, file.status)
  }
  assert.equal(send.mock.calls.length, 0)
})

test('previews without writes, then conditionally deletes the reviewed object and keeps its record', async () => {
  const file = await createFile()
  send.mockImplementation(async (command) => {
    if (command instanceof HeadObjectCommand) return observedObject
    assert.equal((await stores.files.findById(file._id)).status, 'failed')
    return {}
  })

  const preview = await reconcile(file)
  assert.equal(preview.status, 'preview')
  assert.equal(preview.objectStatus, 'found')
  assert.equal(preview.key, file.objectKey)
  assert.match(preview.reviewedObject, /^[a-f0-9]{64}$/)
  assert.equal((await stores.files.findById(file._id)).status, 'pending')
  assert.equal(commands(DeleteObjectCommand).length, 0)

  assert.equal((await reconcile(file, preview.reviewedObject)).status, 'deleted')
  const [deletion] = commands(DeleteObjectCommand)
  assert.equal(deletion.input.Bucket, bucket)
  assert.equal(deletion.input.Key, file.objectKey)
  assert.equal(deletion.input.IfMatch, observedObject.ETag)
  assert.equal(deletion.input.VersionId, undefined)
  assert.equal((await stores.files.findById(file._id)).status, 'failed')

  send.mockRejectedValueOnce(s3Error(404))
  assert.equal((await reconcile(file, preview.reviewedObject)).status, 'missing')
  send.mockResolvedValueOnce({ ...observedObject, LastModified: new Date('2025-01-02T00:00:00Z') })
  assert.equal((await reconcile(file, preview.reviewedObject)).status, 'changed')
  assert.equal(commands(DeleteObjectCommand).length, 1)
})

test('targets an exact reviewed version and requires a new preview for replacement versions', async () => {
  const file = await createFile({ status: 'failed' })
  send.mockResolvedValueOnce({ ...observedObject, VersionId: 'reviewed-version' })
  const preview = await reconcile(file)
  assert.equal(preview.versionId, 'reviewed-version')

  send.mockResolvedValueOnce({ ...observedObject, VersionId: 'replacement-version' })
  assert.equal((await reconcile(file, preview.reviewedObject)).status, 'changed')
  assert.equal(commands(DeleteObjectCommand).length, 0)

  send.mockResolvedValueOnce({ ...observedObject, VersionId: 'reviewed-version' }).mockResolvedValueOnce({})
  assert.equal((await reconcile(file, preview.reviewedObject)).status, 'deleted')
  const [deletion] = commands(DeleteObjectCommand)
  assert.equal(deletion.input.VersionId, 'reviewed-version')
  assert.equal(deletion.input.IfMatch, undefined)
})

test('treats forbidden HEAD as unverifiable and retains absent uploads for late-object inspection', async () => {
  const file = await createFile()
  send.mockRejectedValueOnce(s3Error(403))
  assert.deepEqual(await reconcile(file), {
    status: 'unavailable', operation: 'HeadObject', fileId: String(file._id), key: file.objectKey, bucket,
  })
  assert.equal((await stores.files.findById(file._id)).status, 'pending')

  send.mockRejectedValueOnce(s3Error(404)).mockRejectedValueOnce(s3Error(404))
  const preview = await reconcile(file)
  assert.equal(preview.objectStatus, 'missing')
  assert.equal((await reconcile(file, preview.reviewedObject)).status, 'missing')
  assert.equal((await stores.files.findById(file._id)).status, 'failed')
  assert.equal(commands(DeleteObjectCommand).length, 0)

  send.mockResolvedValueOnce(observedObject)
  assert.equal((await reconcile(file, preview.reviewedObject)).status, 'changed')
})

test('stops without deleting when the MongoDB claim fails or the file is confirmed before the claim', async () => {
  const file = await createFile()
  send.mockResolvedValue(observedObject)
  const preview = await reconcile(file)
  vi.spyOn(stores.files, 'updateOne').mockRejectedValueOnce(new Error('Database write failed'))
  await assert.rejects(reconcile(file, preview.reviewedObject), { message: 'Database write failed' })
  assert.equal((await stores.files.findById(file._id)).status, 'pending')
  assert.equal(commands(DeleteObjectCommand).length, 0)

  send.mockImplementationOnce(async () => {
    await stores.files.updateOne({ _id: file._id }, { $set: { status: 'uploaded' } })
    return observedObject
  })
  assert.equal((await reconcile(file, preview.reviewedObject)).status, 'ineligible')
  assert.equal((await stores.files.findById(file._id)).status, 'uploaded')
  assert.equal(commands(DeleteObjectCommand).length, 0)
})

test('allows a retry after deletion failure and reports precondition failures and delete markers', async () => {
  const file = await createFile()
  send.mockResolvedValueOnce(observedObject)
  const preview = await reconcile(file)

  send.mockResolvedValueOnce(observedObject).mockRejectedValueOnce(s3Error(503))
  const failed = await reconcile(file, preview.reviewedObject)
  assert.equal(failed.status, 'unavailable')
  assert.equal(failed.operation, 'DeleteObject')
  assert.equal((await stores.files.findById(file._id)).status, 'failed')

  send.mockResolvedValueOnce(observedObject).mockRejectedValueOnce(s3Error(412))
  assert.equal((await reconcile(file, preview.reviewedObject)).status, 'changed')

  send.mockResolvedValueOnce(observedObject).mockResolvedValueOnce({ DeleteMarker: true })
  assert.equal((await reconcile(file, preview.reviewedObject)).status, 'delete-marker')
  assert.equal(commands(DeleteObjectCommand).length, 3)
  assert.equal((await stores.files.findById(file._id)).status, 'failed')
})

test('an uncertain delete can be retried without deleting another file or a replacement object', async () => {
  const file = await createFile()
  const other = await createFile()
  send.mockResolvedValueOnce(observedObject).mockResolvedValueOnce(observedObject)
  const preview = await reconcile(file)
  assert.equal((await reconcile(other, preview.reviewedObject)).status, 'changed')
  assert.equal((await stores.files.findById(other._id)).status, 'pending')
  assert.equal(commands(DeleteObjectCommand).length, 0)

  send.mockResolvedValueOnce(observedObject).mockRejectedValueOnce(new Error('Delete response was lost'))
  assert.equal((await reconcile(file, preview.reviewedObject)).status, 'unavailable')
  assert.equal((await stores.files.findById(file._id)).status, 'failed')

  send.mockRejectedValueOnce(s3Error(404))
  assert.equal((await reconcile(file, preview.reviewedObject)).status, 'missing')
  send.mockResolvedValueOnce({ ...observedObject, ETag: '"replacement-hash"' })
  assert.equal((await reconcile(file, preview.reviewedObject)).status, 'changed')
  const deletes = commands(DeleteObjectCommand)
  assert.equal(deletes.length, 1)
  assert.equal(deletes[0].input.Key, file.objectKey)
})

test('rejects unsafe keys and HEAD responses without exact object metadata', async () => {
  const unsafe = await createFile({ objectKey: 'smoke-tests/unrelated.txt' })
  await assert.rejects(reconcile(unsafe), { message: 'Invalid server-assigned upload key.' })
  assert.equal(send.mock.calls.length, 0)

  const file = await createFile()
  send.mockResolvedValueOnce({ ETag: '"hash"' }).mockResolvedValueOnce({ ...observedObject, ETag: '*' })
  for (let attempt = 0; attempt < 2; attempt++) {
    assert.equal((await reconcile(file)).status, 'unavailable')
  }
  assert.equal(commands(DeleteObjectCommand).length, 0)
})
