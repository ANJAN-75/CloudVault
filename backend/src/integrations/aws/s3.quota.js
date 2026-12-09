import {
  DeleteObjectCommand,
  GetBucketVersioningCommand,
  HeadObjectCommand,
  ListObjectVersionsCommand,
  PutObjectCommand,
} from '@aws-sdk/client-s3'
import { isObjectETag, requireOwnedKey } from './s3.service.js'

const closedFileMetadata = 'cloudvault-closed-file'

export function createS3QuotaService(client) {
  async function head(input, abortSignal) {
    try {
      return await client.send(new HeadObjectCommand(input), { abortSignal })
    } catch (error) {
      if (error?.$metadata?.httpStatusCode === 404) return null
      throw error
    }
  }

  async function* versions(input, abortSignal) {
    let markers = {}
    for (;;) {
      const result = await client.send(new ListObjectVersionsCommand({
        Bucket: input.Bucket, Prefix: input.Key, ...markers,
      }), { abortSignal })
      for (const version of result.Versions ?? []) {
        if (version.Key === input.Key) yield version
      }
      if (!result.IsTruncated) return
      if (!result.NextKeyMarker ||
          (result.NextKeyMarker === markers.KeyMarker && result.NextVersionIdMarker === markers.VersionIdMarker)) {
        throw new Error('Could not enumerate S3 object versions.')
      }
      markers = { KeyMarker: result.NextKeyMarker, VersionIdMarker: result.NextVersionIdMarker }
    }
  }

  async function sealFile({ fileId, userId, bucket, key }) {
    requireOwnedKey(userId, key)
    if (!bucket) throw new Error('Cannot reconcile a file without its original bucket.')
    const abortSignal = AbortSignal.timeout(90_000)
    const input = { Bucket: bucket, Key: key }
    const isClosed = (object) => object?.ContentLength === 0 && object.Metadata?.[closedFileMetadata] === fileId
    const current = await head(input, abortSignal)
    if (!isClosed(current)) {
      if (current && !isObjectETag(current.ETag)) throw new Error('Could not identify S3 object.')
      await client.send(new PutObjectCommand({
        ...input,
        Body: Buffer.alloc(0),
        ContentLength: 0,
        Metadata: { [closedFileMetadata]: fileId },
        ...(current ? { IfMatch: current.ETag } : { IfNoneMatch: '*' }),
      }), { abortSignal })
    }

    const sealed = await head(input, abortSignal)
    if (!isClosed(sealed)) throw new Error('Could not verify the closed S3 key.')
    const versioning = await client.send(new GetBucketVersioningCommand({ Bucket: bucket }), { abortSignal })
    if (!versioning.Status && !sealed.VersionId) return

    if (!sealed.VersionId) throw new Error('Could not verify the S3 marker version.')
    for await (const version of versions(input, abortSignal)) {
      if (version.VersionId === sealed.VersionId) continue
      if (!version.VersionId || version.IsLatest) throw new Error('S3 object version changed during cleanup.')
      await client.send(new DeleteObjectCommand({ ...input, VersionId: version.VersionId }), { abortSignal })
    }
    let foundMarker = false
    for await (const version of versions(input, abortSignal)) {
      if (version.VersionId !== sealed.VersionId) throw new Error('S3 object versions still need cleanup.')
      foundMarker = true
    }
    const verified = await head(input, abortSignal)
    if (!foundMarker || !isClosed(verified) || verified.VersionId !== sealed.VersionId) {
      throw new Error('S3 key changed during cleanup.')
    }
  }

  return { sealFile }
}
