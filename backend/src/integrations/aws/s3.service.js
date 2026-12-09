import { HeadObjectCommand, PutObjectCommand } from '@aws-sdk/client-s3'
import { getSignedUrl } from '@aws-sdk/s3-request-presigner'

const expiresIn = 300
const requiredHeaders = ['content-length', 'content-type', 'if-none-match']

export function createS3Service({ client, bucket, sign = getSignedUrl }) {
  async function signUpload({ key, size, mimeType }) {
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
      })
      const signedHeaders = new URL(uploadUrl).searchParams.get('X-Amz-SignedHeaders')?.split(';') ?? []
      if (!requiredHeaders.every((header) => signedHeaders.includes(header))) {
        throw new Error('Missing required signed upload headers.')
      }

      return {
        uploadUrl,
        expiresIn,
        headers: { 'Content-Type': mimeType, 'If-None-Match': '*' },
      }
    } catch {
      throw new Error('Could not sign the S3 upload.')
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

  return { signUpload, headObject }
}
