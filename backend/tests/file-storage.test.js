import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { HeadObjectCommand, PutObjectCommand, S3Client } from '@aws-sdk/client-s3'
import { test, vi } from 'vitest'
import { connectDatabase } from '../src/config/database.js'
import { loadS3Config } from '../src/config/env.js'
import { getS3Client } from '../src/integrations/aws/s3.client.js'
import { createS3Service } from '../src/integrations/aws/s3.service.js'

const bucket = 'cloudvault-storage-dev-2026'
const region = 'us-east-1'
const userId = '507f1f77bcf86cd799439011'
const upload = { userId, key: 'users/' + userId + '/' + randomUUID(), size: 2048, mimeType: 'application/pdf' }
const expectedSignedHeaders = ['content-length', 'content-type', 'if-none-match']
const mockUploadUrl = 'https://example.test/?X-Amz-Expires=300&X-Amz-SignedHeaders=' +
  encodeURIComponent(expectedSignedHeaders.join(';'))

test('validates S3 settings without requiring credential variables', () => {
  const config = loadS3Config({ AWS_REGION: ' ' + region, AWS_S3_BUCKET: bucket })
  assert.deepEqual(config, { region, bucket })
  assert.throws(() => loadS3Config({}), /AWS_REGION, AWS_S3_BUCKET/)
  assert.throws(
    () => loadS3Config({ AWS_REGION: 'invalid-region', AWS_S3_BUCKET: 'invalid/bucket' }),
    { message: 'Invalid or missing backend environment settings: AWS_REGION, AWS_S3_BUCKET' },
  )
})

test('initializes the S3 client lazily and reuses it with the configured region', async () => {
  vi.stubEnv('AWS_S3_BUCKET', bucket)
  vi.stubEnv('AWS_REGION', '')
  try {
    assert.throws(() => getS3Client(), /AWS_REGION/)
    vi.stubEnv('AWS_REGION', region)

    const client = getS3Client()
    assert.ok(client instanceof S3Client)
    assert.equal(getS3Client(), client)
    assert.equal(await client.config.region(), region)
    assert.equal(await client.config.requestChecksumCalculation(), 'WHEN_REQUIRED')
  } finally {
    vi.unstubAllEnvs()
  }
})

test('signs the assigned S3 key with conditional creation and exact metadata', async () => {
  const client = {}
  const s3 = createS3Service({
    client,
    bucket,
    async sign(receivedClient, command, options) {
      assert.equal(receivedClient, client)
      assert.ok(command instanceof PutObjectCommand)
      assert.deepEqual(command.input, {
        Bucket: bucket,
        Key: upload.key,
        ContentLength: upload.size,
        ContentType: upload.mimeType,
        IfNoneMatch: '*',
      })
      assert.deepEqual(options, { expiresIn: 300, signableHeaders: new Set(expectedSignedHeaders) })
      return mockUploadUrl
    },
  })

  assert.deepEqual(await s3.signUpload(upload), {
    uploadUrl: mockUploadUrl,
    expiresIn: 300,
    headers: { 'Content-Type': upload.mimeType, 'If-None-Match': '*' },
  })
})

test('defaults to the configured bucket and reuses the shared S3 client', async () => {
  vi.stubEnv('AWS_REGION', region)
  vi.stubEnv('AWS_S3_BUCKET', bucket)
  try {
    const sign = vi.fn().mockResolvedValue(mockUploadUrl)
    await createS3Service({ sign }).signUpload(upload)
    const [client, command] = sign.mock.calls[0]
    assert.equal(client, getS3Client())
    assert.equal(command.input.Bucket, bucket)
  } finally {
    vi.unstubAllEnvs()
  }
})

test('rejects malformed keys, mismatched owners, and invalid metadata before signing', async () => {
  const sign = vi.fn().mockResolvedValue(mockUploadUrl)
  const s3 = createS3Service({ client: {}, bucket, sign })
  for (const key of [
    'smoke-tests/' + randomUUID(), 'users/' + userId + '/report.pdf',
    'users/' + userId + '/../' + randomUUID(), upload.key + '\n',
  ]) {
    await assert.rejects(s3.signUpload({ ...upload, key }), { message: 'Invalid server-assigned upload key.' })
  }
  await assert.rejects(s3.signUpload({ ...upload, userId: '507f1f77bcf86cd799439012' }), {
    message: 'Invalid server-assigned upload key.',
  })
  for (const size of [0, 1.5, '2048', 26_214_401]) {
    await assert.rejects(s3.signUpload({ ...upload, size }), { message: 'Invalid upload size.' })
  }
  for (const mimeType of [undefined, 'application/pdf\n']) {
    await assert.rejects(s3.signUpload({ ...upload, mimeType }), { message: 'Invalid upload content type.' })
  }
  assert.equal(sign.mock.calls.length, 0)

  for (const size of [1, 26_214_400]) {
    await s3.signUpload({ ...upload, size })
  }
  assert.deepEqual(sign.mock.calls.map(([, command]) => command.input.ContentLength), [1, 26_214_400])
})

test('fails closed on insecure URLs, incorrect expiry, and missing signed headers', async () => {
  const sign = vi.fn()
  const s3 = createS3Service({ client: {}, bucket, sign })
  const incompleteUrls = expectedSignedHeaders.map((header) => {
    const url = new URL(mockUploadUrl)
    url.searchParams.set('X-Amz-SignedHeaders', expectedSignedHeaders.filter((name) => name !== header).join(';'))
    return url.href
  })
  for (const url of [
    'not a URL', mockUploadUrl.replace('https:', 'http:'), mockUploadUrl.replace('=300', '=900'), ...incompleteUrls,
  ]) {
    sign.mockResolvedValueOnce(url)
    await assert.rejects(s3.signUpload(upload), { status: 503, message: 'Could not sign the S3 upload.' })
  }
})

test('maps signer failures to a safe service-unavailable error', async () => {
  const sign = vi.fn().mockRejectedValue(new Error('Private signer diagnostic'))
  const s3 = createS3Service({ client: {}, bucket, sign })
  await assert.rejects(s3.signUpload(upload), { status: 503, message: 'Could not sign the S3 upload.' })
})

test('generates a five-minute S3 URL with all required headers offline', async () => {
  const client = new S3Client({
    region,
    credentials: { accessKeyId: 'test-access-key', secretAccessKey: randomUUID() },
    requestChecksumCalculation: 'WHEN_REQUIRED',
    requestHandler: { handle() { throw new Error('Network disabled for this test') }, destroy() {} },
  })
  try {
    const signingDate = new Date('2025-01-01T00:00:00.000Z')
    const result = await createS3Service({ client, bucket }).signUpload({ ...upload, signingDate })
    const url = new URL(result.uploadUrl)
    assert.equal(url.hostname, bucket + '.s3.' + region + '.amazonaws.com')
    assert.equal(url.pathname, '/' + upload.key)
    assert.equal(url.searchParams.get('X-Amz-Expires'), '300')
    assert.equal(url.searchParams.get('X-Amz-Date'), '20250101T000000Z')
    assert.deepEqual(url.searchParams.get('X-Amz-SignedHeaders').split(';'), [
      'content-length', 'content-type', 'host', 'if-none-match',
    ])
    assert.equal([...url.searchParams.keys()].some((name) => name.includes('checksum')), false)
  } finally {
    client.destroy()
  }
})

test('maps HeadObject metadata, confirmed absence, and unavailable verification', async () => {
  const client = {
    async send(command) {
      assert.ok(command instanceof HeadObjectCommand)
      assert.deepEqual(command.input, { Bucket: bucket, Key: upload.key })
      return { ContentLength: upload.size, ContentType: upload.mimeType }
    },
  }
  const s3 = createS3Service({ client, bucket })
  assert.deepEqual(await s3.headObject(upload.key), {
    status: 'found', size: upload.size, mimeType: upload.mimeType,
  })

  for (const [code, status] of [[404, 'missing'], [403, 'unavailable'], [503, 'unavailable']]) {
    client.send = async () => { throw { $metadata: { httpStatusCode: code } } }
    assert.deepEqual(await s3.headObject(upload.key), { status })
  }
})

test('validates file metadata, populates the owner, and enforces indexes', async () => {
  const databaseName = 'cloudvault_file_test_' + randomUUID().replaceAll('-', '')
  const { connection, files, users } = await connectDatabase({
    databaseUri: process.env.TEST_MONGODB_URI ?? 'mongodb://127.0.0.1:27017',
    databaseName,
  })

  try {
    assert.equal(connection.models.File, files)
    assert.equal(files.collection.name, 'files')
    const owner = await users.create({
      name: 'Test File Owner',
      email: 'file-owner@example.test',
      password: 'unused-test-password',
    })
    const metadata = {
      userId: owner._id,
      originalName: 'test.pdf',
      objectKey: upload.key,
      mimeType: upload.mimeType,
      size: upload.size,
      status: 'pending',
      uploadExpiresAt: new Date(Date.now() + 300_000),
      confirmationDeadlineAt: new Date(Date.now() + 86_400_000),
    }
    await assert.rejects(new files().validate(), (error) =>
      Object.keys(metadata).every((field) => error.errors[field]?.kind === 'required'))
    for (const size of [0, 1.5, 26_214_401]) {
      await assert.rejects(new files({ ...metadata, size }).validate(), (error) => !!error.errors?.size)
    }
    for (const size of [1, 26_214_400]) {
      await new files({ ...metadata, size }).validate()
    }
    for (const status of ['pending', 'uploaded', 'failed']) {
      await new files({ ...metadata, status }).validate()
    }
    await assert.rejects(new files({ ...metadata, status: 'complete' }).validate(), { name: 'ValidationError' })
    const saved = await files.create(metadata)
    assert.ok(saved.createdAt instanceof Date && saved.updatedAt instanceof Date)
    const withOwner = await files.findById(saved._id).populate('userId', 'email').lean()
    assert.deepEqual(withOwner.userId, { _id: owner._id, email: owner.email })

    const indexes = await files.collection.indexes()
    assert.ok(indexes.some(({ key }) => key.userId === 1))
    assert.ok(indexes.some(({ key, unique }) => key.objectKey === 1 && unique))
    await assert.rejects(files.create(metadata), { code: 11000 })
  } finally {
    try {
      if (connection.db.databaseName === databaseName) await connection.db.dropDatabase()
    } finally {
      await connection.close()
    }
  }
})
