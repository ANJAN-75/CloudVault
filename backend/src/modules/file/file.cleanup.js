import { sha256 } from '../../utils/hash.js'

const cleanupGraceMs = 60 * 60 * 1000

export async function reconcileFileUpload({ files, s3, fileId, expectedObject }) {
  const cutoff = new Date(Date.now() - cleanupGraceMs)
  const deadlines = {
    uploadExpiresAt: { $lte: cutoff },
    confirmationDeadlineAt: { $lte: cutoff },
    quotaState: { $exists: false },
  }
  const file = await files.findOne({
    _id: fileId,
    status: { $in: ['pending', 'failed'] },
    ...deadlines,
  }).read('primary').lean()
  if (!file) return { status: 'ineligible', fileId }

  const target = { userId: String(file.userId), key: file.objectKey }
  const report = { fileId, bucket: s3.bucket, key: target.key }
  const object = await s3.inspectObject(target)
  if (object.status === 'unavailable') return { ...report, status: 'unavailable', operation: 'HeadObject' }

  const reviewedObject = sha256(JSON.stringify([
    s3.bucket, fileId, target.userId, target.key, object.status, object.versionId, object.etag, object.lastModified,
  ]))
  if (expectedObject === undefined) {
    return { ...report, status: 'preview', objectStatus: object.status, versionId: object.versionId, reviewedObject }
  }
  if (expectedObject !== reviewedObject) {
    // A retry after an already-deleted object is a no-op. Keep the record for follow-up.
    const status = object.status === 'missing' && file.status === 'failed' ? 'missing' : 'changed'
    return { ...report, status }
  }

  const filter = { _id: fileId, userId: file.userId, objectKey: target.key, ...deadlines }
  if (file.status === 'pending') {
    await files.updateOne({ ...filter, status: 'pending' }, { $set: { status: 'failed' } })
  }
  const failed = await files.findOne({ ...filter, status: 'failed' }).read('primary').lean()
  if (!failed) return { ...report, status: 'ineligible' }
  if (object.status === 'missing') return { ...report, status: 'missing' }

  const deletion = await s3.deleteObject(target, object)
  return { ...report, versionId: object.versionId, ...deletion, operation: 'DeleteObject' }
}
