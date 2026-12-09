import { requireOwnedKey } from '../../integrations/aws/s3.service.js'
import { quotaTransaction } from './file.quota.js'

export async function migrateUserStorage({ connection, users, files, s3, userId, defaultStorageLimit, apply }) {
  const filter = { _id: userId, quotaVersion: { $ne: 1 } }
  const user = await users.findOne(filter).read('primary').lean()
  if (!user) return { status: 'skipped' }
  const storageLimit = user.storageLimit ?? defaultStorageLimit
  if (!Number.isSafeInteger(storageLimit) || storageLimit < 0) throw new Error('Invalid existing storage limit.')

  const records = await files.find({ userId }).read('primary').lean()
  let usedStorage = 0
  let reservedStorage = 0
  const updates = []
  for (const file of records) {
    requireOwnedKey(String(userId), file.objectKey)
    if (file.quotaState || !['pending', 'uploaded', 'failed'].includes(file.status) ||
        !Number.isSafeInteger(file.size) || file.size < 1) {
      throw new Error('Legacy file metadata requires review.')
    }
    const bucket = file.bucket ?? s3.bucket
    const object = await s3.headObject(file.objectKey, bucket)
    if (object.status === 'unavailable' ||
        (object.status === 'found' && (!Number.isSafeInteger(object.size) || object.size < 0))) {
      throw new Error('Legacy S3 object could not be verified.')
    }

    const uploaded = file.status === 'uploaded'
    if (uploaded && (object.status !== 'found' || object.size !== file.size || object.mimeType !== file.mimeType)) {
      throw new Error('Legacy confirmed object does not match its metadata.')
    }
    const accountedBytes = Math.max(file.size, object.size ?? 0)
    const set = { bucket, accountedBytes, quotaState: uploaded ? 'used' : 'reserved' }
    if (uploaded) {
      usedStorage += accountedBytes
    } else {
      reservedStorage += accountedBytes
      set.cleanupAt = file.status === 'failed' ? new Date() : file.confirmationDeadlineAt
      if (!(set.cleanupAt instanceof Date) || !Number.isFinite(set.cleanupAt.getTime())) {
        throw new Error('Legacy file deadline requires review.')
      }
    }
    updates.push({ updateOne: {
      filter: {
        _id: file._id,
        userId,
        status: file.status,
        updatedAt: file.updatedAt ?? { $exists: false },
        quotaState: { $exists: false },
      },
      update: { $set: set },
    } })
  }

  if (!Number.isSafeInteger(usedStorage + reservedStorage)) throw new Error('Legacy storage totals require review.')
  const totals = { storageLimit, usedStorage, reservedStorage }
  if (!apply) return { status: 'preview', ...totals }

  return quotaTransaction(connection, async (session) => {
    const updated = await users.updateOne(
      { ...filter, storageLimit: user.storageLimit ?? null },
      { $set: { ...totals, quotaVersion: 1 } },
      { session },
    )
    if (!updated.modifiedCount) {
      if (await users.exists({ _id: userId, quotaVersion: 1 }).session(session)) return { status: 'skipped' }
      throw new Error('Legacy user changed during migration.')
    }
    if (await files.countDocuments({ userId }).session(session) !== records.length) {
      throw new Error('Legacy file records changed during migration.')
    }
    if (updates.length) {
      const result = await files.bulkWrite(updates, { session })
      if (result.matchedCount !== updates.length) throw new Error('Legacy file records changed during migration.')
    }
    return { status: 'migrated', ...totals }
  })
}
