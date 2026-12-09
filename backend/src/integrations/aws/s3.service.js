import { DeleteObjectCommand, HeadObjectCommand, PutObjectCommand } from '@aws-sdk/client-s3'
import { getSignedUrl } from '@aws-sdk/s3-request-presigner'
import { loadS3Config } from '../../config/env.js'
import { HttpError } from '../../utils/http-error.js'
import { getS3Client } from './s3.client.js'

const expiresIn = 300
const maxUploadSize = 25 * 1024 * 1024
const requiredHeaders = ['content-length', 'content-type', 'if-none-match']
const uploadKeyPattern = /^users\/([a-f0-9]{24})\/[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/

export function requireOwnedKey(userId, key) {
  const match = typeof key === 'string' && uploadKeyPattern.exec(key)
  if (!match || match[0] !== key || match[1] !== userId) throw new TypeError('Invalid server-assigned upload key.')
}

async function readObject(client, input) {
  try {
    return { status: 'found', object: await client.send(new HeadObjectCommand(input)) }
  } catch (error) {
    if (error?.$metadata?.httpStatusCode === 404) return { status: 'missing' }
    return { status: 'unavailable' }
  }
}

export function createS3Service({
  client = getS3Client(),
  bucket = loadS3Config().bucket,
  sign = getSignedUrl,
} = {}) {
  async function signUpload({ userId, key, size, mimeType, signingDate }) {
    requireOwnedKey(userId, key)
    if (!Number.isInteger(size) || size < 1 || size > maxUploadSize) {
      throw new TypeError('Invalid upload size.')
    }
    if (typeof mimeType !== 'string' || /^[a-z]+\/[a-z0-9.+-]+$/i.exec(mimeType)?.[0] !== mimeType) {
      throw new TypeError('Invalid upload content type.')
    }

    const command = new PutObjectCommand({
      Bucket: bucket,
      Key: key,
      ContentLength: size,
      ContentType: mimeType,
      IfNoneMatch: '*',
    })

    try {
      const uploadUrl = await sign(client, command, {
        expiresIn,
        signableHeaders: new Set(requiredHeaders),
        ...(signingDate && { signingDate }),
      })
      const url = new URL(uploadUrl)
      const signedHeaders = url.searchParams.get('X-Amz-SignedHeaders')?.split(';') ?? []
      if (url.protocol !== 'https:' || url.searchParams.get('X-Amz-Expires') !== String(expiresIn) ||
          !requiredHeaders.every((header) => signedHeaders.includes(header))) {
        throw new Error('Invalid signed upload URL.')
      }

      return {
        uploadUrl,
        expiresIn,
        headers: { 'Content-Type': mimeType, 'If-None-Match': '*' },
      }
    } catch {
      throw new HttpError(503, 'Could not sign the S3 upload.')
    }
  }

  async function headObject(key, targetBucket = bucket) {
    const result = await readObject(client, { Bucket: targetBucket, Key: key })
    if (result.status !== 'found') return result
    return { status: 'found', size: result.object.ContentLength, mimeType: result.object.ContentType }
  }

  return { bucket, signUpload, headObject, uploadUrlExpiresIn: expiresIn }
}

export function isObjectETag(value) {
  return typeof value === 'string' && /^"[^"\p{Cc}]+"$/u.exec(value)?.[0] === value
}

export function createS3CleanupService({ client, bucket }) {
  async function inspectObject({ userId, key }) {
    requireOwnedKey(userId, key)
    const result = await readObject(client, { Bucket: bucket, Key: key })
    if (result.status !== 'found') return result

    const { ETag: etag, VersionId: versionId, LastModified: lastModified } = result.object
    const hasValidVersion = versionId === undefined || (typeof versionId === 'string' && versionId.length > 0)
    if (!isObjectETag(etag) || !hasValidVersion ||
        !(lastModified instanceof Date) || !Number.isFinite(lastModified.getTime())) {
      return { status: 'unavailable' }
    }
    return { status: 'found', etag, versionId, lastModified: lastModified.toISOString() }
  }

  async function deleteObject({ userId, key }, { etag, versionId }) {
    requireOwnedKey(userId, key)
    if (!isObjectETag(etag)) throw new TypeError('An exact S3 object ETag is required.')

    try {
      const result = await client.send(new DeleteObjectCommand({
        Bucket: bucket,
        Key: key,
        VersionId: versionId,
        // A named version is immutable. The current or null version needs an ETag condition.
        IfMatch: !versionId || versionId === 'null' ? etag : undefined,
      }))
      if (result.DeleteMarker && !versionId) return { status: 'delete-marker' }
      return { status: 'deleted' }
    } catch (error) {
      const status = error?.$metadata?.httpStatusCode
      if (status === 404) return { status: 'missing' }
      if (status === 409 || status === 412) return { status: 'changed' }
      return { status: 'unavailable' }
    }
  }

  return { bucket, inspectObject, deleteObject }
}
