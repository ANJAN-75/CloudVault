import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import {
  DeleteObjectCommand,
  GetBucketVersioningCommand,
  HeadObjectCommand,
  ListObjectVersionsCommand,
  PutObjectCommand,
} from '@aws-sdk/client-s3'
import { test, vi } from 'vitest'
import { createS3QuotaService } from '../src/integrations/aws/s3.quota.js'

const userId = '507f1f77bcf86cd799439011'
const file = {
  userId,
  fileId: '507f1f77bcf86cd799439012',
  bucket: 'cloudvault-storage-dev-2026',
  key: 'users/' + userId + '/' + randomUUID(),
}
const object = { Bucket: file.bucket, Key: file.key }
const marker = { ContentLength: 0, Metadata: { 'cloudvault-closed-file': file.fileId }, ETag: '"marker"' }
const s3Error = (httpStatusCode) => Object.assign(new Error('Mock S3 error'), { $metadata: { httpStatusCode } })

test('occupies a missing key with a zero-byte marker and rejects replay in the conditional S3 mock', async () => {
  let current
  const client = {
    send: vi.fn(async (command) => {
      if (command instanceof HeadObjectCommand) {
        if (!current) throw s3Error(404)
        return current
      }
      if (command instanceof GetBucketVersioningCommand) return {}
      assert.ok(command instanceof PutObjectCommand)
      assert.equal(command.input.IfNoneMatch, '*')
      if (current) throw s3Error(412)
      current = { ContentLength: command.input.ContentLength, Metadata: command.input.Metadata }
      return {}
    }),
  }
  const s3 = createS3QuotaService(client)
  await s3.sealFile(file)
  await assert.rejects(client.send(new PutObjectCommand({ ...object, ContentLength: 150, IfNoneMatch: '*' })))
  await s3.sealFile(file)
  assert.equal(current.ContentLength, 0)
  assert.deepEqual(current.Metadata, marker.Metadata)
  assert.equal(client.send.mock.calls.filter(([command]) => command instanceof PutObjectCommand).length, 2)
})

test('conditionally replaces payloads and removes only non-marker versions at the exact key', async () => {
  const previous = { Key: file.key, VersionId: 'payload-version', Size: 150, IsLatest: false }
  const latest = { Key: file.key, VersionId: 'closed-version', Size: 0, IsLatest: true }
  let replaced = false
  let payloadDeleted = false
  const client = {
    send: vi.fn(async (command) => {
      if (command instanceof HeadObjectCommand) {
        return replaced ? { ...marker, VersionId: 'closed-version' } : { ContentLength: 150, ETag: '"original"' }
      }
      if (command instanceof PutObjectCommand) {
        assert.equal(command.input.IfMatch, '"original"')
        assert.equal(command.input.ContentLength, 0)
        replaced = true
        return {}
      }
      if (command instanceof GetBucketVersioningCommand) return { Status: 'Enabled' }
      if (command instanceof ListObjectVersionsCommand) {
        assert.equal(command.input.Prefix, file.key)
        return { Versions: [latest, ...(payloadDeleted ? [] : [previous]), { ...previous, Key: file.key + '-other' }] }
      }
      assert.ok(command instanceof DeleteObjectCommand)
      assert.deepEqual(command.input, { ...object, VersionId: previous.VersionId })
      payloadDeleted = true
      return {}
    }),
  }
  await createS3QuotaService(client).sealFile(file)
  assert.equal(payloadDeleted, true)
})

test('retries from a verified marker after an ambiguous replace and fails closed on unavailable S3', async () => {
  const send = vi.fn()
    .mockResolvedValueOnce({ ContentLength: 100, ETag: '"original"' })
    .mockRejectedValueOnce(new Error('Put response lost'))
    .mockResolvedValueOnce(marker)
    .mockResolvedValueOnce(marker)
    .mockResolvedValueOnce({})
    .mockRejectedValueOnce(s3Error(403))
  const service = createS3QuotaService({ send })
  await assert.rejects(service.sealFile(file))
  await service.sealFile(file)
  await assert.rejects(service.sealFile(file))
  assert.equal(send.mock.calls.filter(([command]) => command instanceof PutObjectCommand).length, 1)
  assert.equal(send.mock.calls.filter(([command]) => command instanceof DeleteObjectCommand).length, 0)
})
