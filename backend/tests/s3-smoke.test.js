import assert from 'node:assert/strict'
import { HeadObjectCommand, PutObjectCommand } from '@aws-sdk/client-s3'
import { afterEach, beforeEach, test, vi } from 'vitest'
import { runS3SmokeTest } from '../scripts/test-s3.js'
import { getS3Client } from '../src/integrations/aws/s3.client.js'

vi.mock('../src/integrations/aws/s3.client.js', () => ({ getS3Client: vi.fn() }))

const bucket = 'cloudvault-storage-dev-2026'
const client = { send: vi.fn(), destroy: vi.fn() }

beforeEach(() => {
  client.send.mockReset()
  client.destroy.mockClear()
  getS3Client.mockReset().mockReturnValue(client)
  vi.stubEnv('AWS_REGION', 'us-east-1')
  vi.stubEnv('AWS_S3_BUCKET', bucket)
  vi.spyOn(console, 'log').mockImplementation(() => {})
  vi.spyOn(console, 'error').mockImplementation(() => {})
})

afterEach(() => {
  vi.unstubAllEnvs()
  vi.restoreAllMocks()
})

test('requires the execute flag and the dedicated development bucket before creating a client', async () => {
  assert.equal(await runS3SmokeTest([]), 0)
  assert.equal(await runS3SmokeTest(['--wrong-flag']), 1)
  vi.stubEnv('AWS_S3_BUCKET', 'another-bucket')
  assert.equal(await runS3SmokeTest(['--execute']), 1)
  vi.stubEnv('AWS_REGION', '')
  assert.equal(await runS3SmokeTest(['--execute']), 1)
  assert.equal(getS3Client.mock.calls.length, 0)
})

test('verifies the exact test object and reports its key and version for cleanup', async () => {
  client.send
    .mockResolvedValueOnce({ VersionId: 'test-version' })
    .mockImplementationOnce(() => {
      const { ContentLength, ContentType, Metadata } = client.send.mock.calls[0][0].input
      return { ContentLength, ContentType, Metadata }
    })

  assert.equal(await runS3SmokeTest(['--execute']), 0)
  assert.equal(getS3Client.mock.calls.length, 1)
  assert.equal(client.send.mock.calls.length, 2)
  const [[put], [head]] = client.send.mock.calls
  assert.ok(put instanceof PutObjectCommand)
  assert.ok(head instanceof HeadObjectCommand)
  assert.equal(put.input.Bucket, bucket)
  assert.match(put.input.Key, /^smoke-tests\/[a-f0-9-]{36}\.txt$/)
  assert.equal(put.input.IfNoneMatch, '*')
  assert.equal(put.input.ContentLength, put.input.Body.length)
  assert.equal(put.input.ContentType, 'text/plain')
  assert.equal(
    put.input.Metadata['cloudvault-smoke-test-id'],
    put.input.Key.slice('smoke-tests/'.length, -'.txt'.length),
  )
  assert.deepEqual(head.input, { Bucket: bucket, Key: put.input.Key })
  assert.ok(console.log.mock.calls.some(([line]) => line.includes(put.input.Key)))
  assert.ok(console.log.mock.calls.some(([line]) => line.includes('test-version')))
  assert.equal(client.destroy.mock.calls.length, 1)
})

test('fails verification when HEAD metadata does not match', async () => {
  client.send.mockResolvedValueOnce({}).mockResolvedValueOnce({ ContentLength: 0 })
  assert.equal(await runS3SmokeTest(['--execute']), 1)
  assert.match(console.error.mock.calls[0][0], /HeadObject verification failed/)
})

test('reports which AWS operation failed without exposing raw AWS error details', async () => {
  const error = Object.assign(new Error('Sensitive diagnostic'), { $metadata: { httpStatusCode: 403 } })
  client.send.mockRejectedValueOnce(error)
  assert.equal(await runS3SmokeTest(['--execute']), 1)
  assert.equal(client.send.mock.calls.length, 1)
  assert.match(console.error.mock.calls[0][0], /^PutObject failed\. Access denied/)
  assert.doesNotMatch(console.error.mock.calls[0][0], /Sensitive diagnostic/)

  client.send.mockResolvedValueOnce({}).mockRejectedValueOnce(error)
  assert.equal(await runS3SmokeTest(['--execute']), 1)
  assert.match(console.error.mock.calls[1][0], /^HeadObject failed\. Access denied/)
  assert.doesNotMatch(console.error.mock.calls[1][0], /Sensitive diagnostic/)
})
