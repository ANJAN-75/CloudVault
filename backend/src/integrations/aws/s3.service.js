import { HeadObjectCommand, PutObjectCommand } from '@aws-sdk/client-s3'
import { getSignedUrl } from '@aws-sdk/s3-request-presigner'
import { loadS3Config } from '../../config/env.js'
import { HttpError } from '../../utils/http-error.js'
import { getS3Client } from './s3.client.js'

const expiresIn = 300
const maxUploadSize = 25 * 1024 * 1024
const requiredHeaders = ['content-length', 'content-type', 'if-none-match']
const uploadKeyPattern = /^users\/([a-f0-9]{24})\/[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/

export function createS3Service({
  client = getS3Client(),
  bucket = loadS3Config().bucket,
  sign = getSignedUrl,
} = {}) {
  async function signUpload({ userId, key, size, mimeType, signingDate }) {
    const keyMatch = typeof key === 'string' && uploadKeyPattern.exec(key)
    if (!keyMatch || keyMatch[0] !== key || keyMatch[1] !== userId) {
      throw new TypeError('Invalid server-assigned upload key.')
    }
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

  async function headObject(key) {
    try {
      const object = await client.send(new HeadObjectCommand({ Bucket: bucket, Key: key }))
      return { status: 'found', size: object.ContentLength, mimeType: object.ContentType }
    } catch (error) {
      if (error?.$metadata?.httpStatusCode === 404) return { status: 'missing' }
      return { status: 'unavailable' }
    }
  }

  return { signUpload, headObject, uploadUrlExpiresIn: expiresIn }
}
