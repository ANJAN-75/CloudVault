import { randomUUID } from 'node:crypto'
import { adjustStorage, logStorageFailure, quotaTransaction } from './file.quota.js'

const leaseMs = 2 * 60 * 1000
const retryMs = 60 * 1000

export async function processStorageCleanup({ connection, users, files, s3, fileId }) {
  const now = new Date()
  const leaseId = randomUUID()
  const file = await files.findOneAndUpdate({
    ...(fileId && { _id: fileId }),
    cleanupAt: { $lte: now },
    $and: [
      { $or: [{ cleanupLeaseUntil: { $exists: false } }, { cleanupLeaseUntil: { $lte: now } }] },
      { $or: [
        { quotaState: 'reserved', status: 'pending', confirmationDeadlineAt: { $lte: now } },
        { quotaState: 'reserved', status: { $in: ['failed', 'cancelled', 'expired'] } },
        { quotaState: 'used', status: 'deleting' },
      ] },
    ],
  }, [{
    $set: {
      status: { $cond: [{ $eq: ['$status', 'pending'] }, 'expired', '$status'] },
      cleanupLeaseId: leaseId,
      cleanupLeaseUntil: new Date(now.getTime() + leaseMs),
    },
  }], {
    updatePipeline: true,
    returnDocument: 'after',
    sort: { cleanupAt: 1, _id: 1 },
    writeConcern: { w: 'majority' },
  }).lean()
  if (!file) return null

  const ids = { fileId: String(file._id), userId: String(file.userId) }
  const claim = { _id: file._id, cleanupLeaseId: leaseId, quotaState: file.quotaState, status: file.status }
  let sealed = false
  try {
    if (!Number.isSafeInteger(file.accountedBytes) || file.accountedBytes < 1) {
      throw new Error('Invalid file accounting amount.')
    }
    await s3.sealFile({ ...ids, bucket: file.bucket, key: file.objectKey })
    sealed = true
    const released = await quotaTransaction(connection, async (session) => {
      const updated = await files.updateOne(claim, {
        $set: { quotaState: 'released', status: file.status === 'deleting' ? 'deleted' : file.status },
        $unset: { cleanupAt: 1, cleanupLeaseId: 1, cleanupLeaseUntil: 1 },
      }, { session })
      if (!updated.modifiedCount) return false
      const delta = { [file.quotaState]: -file.accountedBytes }
      await adjustStorage(users, file.userId, delta, session)
      return true
    })
    return { ...ids, status: released ? 'released' : 'claim-lost' }
  } catch {
    logStorageFailure(sealed ? 'storage_cleanup_commit_failed' : 'storage_cleanup_seal_failed', ids)
    try {
      await files.updateOne(claim, {
        $set: { cleanupAt: new Date(Date.now() + retryMs) },
        $unset: { cleanupLeaseId: 1, cleanupLeaseUntil: 1 },
      }, { writeConcern: { w: 'majority' } })
    } catch {
      logStorageFailure('storage_cleanup_reschedule_failed', ids)
    }
    return { ...ids, status: 'deferred' }
  }
}
